package main

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"sync"
	"syscall"
	"time"

	"quic-proxy/pkg/auth"
	"quic-proxy/pkg/common"

	"github.com/quic-go/quic-go"
)

var (
	listenAddr    string
	portalAPIURL  string
	verbose       bool
	noCompression bool
	jwtSecret     string
	certFile      string // [추가] 인증서 파일 경로
	keyFile       string // [추가] 키 파일 경로
)

func init() {
	flag.StringVar(&listenAddr, "listen", "0.0.0.0:4433", "Address to listen for QUIC connections")
	flag.StringVar(&listenAddr, "l", "0.0.0.0:4433", "Listen address (shorthand)")
	flag.StringVar(&portalAPIURL, "portal-api", "http://localhost:3000/api/v1", "Portal API URL")
	flag.StringVar(&portalAPIURL, "p", "http://localhost:3000/api/v1", "Portal API (shorthand)")
	flag.StringVar(&jwtSecret, "jwt-secret", "", "JWT secret for token validation (optional)")
	
	// [추가] SSL 인증서 파일 경로 옵션
	flag.StringVar(&certFile, "cert", "", "Path to SSL certificate file (CRT/PEM)")
	flag.StringVar(&keyFile, "key", "", "Path to SSL private key file (KEY)")

	flag.BoolVar(&verbose, "verbose", false, "Enable verbose logging")
	flag.BoolVar(&verbose, "v", false, "Verbose (shorthand)")
	flag.BoolVar(&noCompression, "no-compression", false, "Disable compression")
}

func main() {
	flag.Parse()

	fmt.Println("🚀 Hyper-V Portal QUIC Proxy Server")
	fmt.Println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
	fmt.Printf("   QUIC Listen: %s (UDP)\n", listenAddr)
	fmt.Printf("   Portal API: %s\n", portalAPIURL)
	if certFile != "" && keyFile != "" {
		fmt.Printf("   SSL Cert: %s\n", certFile)
	} else {
		fmt.Println("   SSL Cert: Self-signed (Generated)")
	}
	fmt.Printf("   Compression: %v\n", !noCompression)
	fmt.Println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")

	// TLS 설정 생성 (파일 로드 vs 자체 생성)
	var tlsConfig *tls.Config
	var err error

	if certFile != "" && keyFile != "" {
		// 파일에서 인증서 로드 (Let's Encrypt 등)
		tlsConfig, err = common.LoadTLSConfig(certFile, keyFile)
		if err != nil {
			fmt.Printf("❌ Failed to load SSL certificate: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("✅ Loaded SSL certificate from file")
	} else {
		// 자체 서명 인증서 생성
		tlsConfig, err = common.GenerateTLSConfig()
		if err != nil {
			fmt.Printf("❌ Failed to generate TLS config: %v\n", err)
			os.Exit(1)
		}
		fmt.Println("⚠️  Using self-signed certificate")
	}

	// QUIC 리스너 시작
	quicConfig := common.QUICConfig()
	listener, err := quic.ListenAddr(listenAddr, tlsConfig, quicConfig)
	if err != nil {
		fmt.Printf("❌ Failed to listen: %v\n", err)
		os.Exit(1)
	}
	defer listener.Close()

	fmt.Printf("✅ QUIC server listening on %s\n", listenAddr)
	fmt.Println("   Waiting for connections...")

	// 종료 시그널 처리
	ctx, cancel := context.WithCancel(context.Background())
	sigChan := make(chan os.Signal, 1)
	signal.Notify(sigChan, syscall.SIGINT, syscall.SIGTERM)
	go func() {
		<-sigChan
		fmt.Println("\n🛑 Shutting down...")
		cancel()
		listener.Close()
	}()

	// 연결 수락 루프
	for {
		conn, err := listener.Accept(ctx)
		if err != nil {
			select {
			case <-ctx.Done():
				return
			default:
				if verbose {
					fmt.Printf("⚠️  Accept error: %v\n", err)
				}
				continue
			}
		}

		fmt.Printf("📥 New QUIC connection from %s\n", conn.RemoteAddr())
		go handleQUICConnection(ctx, conn)
	}
}

func handleQUICConnection(ctx context.Context, quicConn quic.Connection) {
	defer quicConn.CloseWithError(0, "connection closed")

	for {
		stream, err := quicConn.AcceptStream(ctx)
		if err != nil {
			if verbose {
				fmt.Printf("⚠️  Stream accept error: %v\n", err)
			}
			return
		}

		go handleStream(ctx, stream)
	}
}

func handleStream(ctx context.Context, stream quic.Stream) {
	defer stream.Close()

	// 1. 인증 요청 수신
	header, data, err := common.ReceivePacket(stream)
	if err != nil {
		fmt.Printf("❌ Failed to receive auth request: %v\n", err)
		return
	}

	if header.PacketType != common.PacketTypeAuth {
		fmt.Printf("❌ Expected auth packet, got type %d\n", header.PacketType)
		sendAuthFail(stream, "authentication required")
		return
	}

	// 2. 연결 요청 파싱
	connReq, err := auth.DecodeRequest(data)
	if err != nil {
		fmt.Printf("❌ Failed to parse connection request: %v\n", err)
		sendAuthFail(stream, "invalid request format")
		return
	}

	fmt.Printf("🔐 Auth request: Server=%d, VM=%s\n", connReq.ServerID, connReq.VMName)

	// 3. 토큰 검증
	var tokenPayload *auth.TokenPayload
	if jwtSecret != "" {
		tokenPayload, err = auth.ValidateTokenWithSecret(connReq.Token, jwtSecret)
	} else {
		tokenPayload, err = auth.ValidateToken(connReq.Token)
	}
	if err != nil {
		fmt.Printf("❌ Token validation failed: %v\n", err)
		sendAuthFail(stream, "invalid or expired token")
		return
	}

	fmt.Printf("✅ User authenticated: %s (role: %s)\n", tokenPayload.Username, tokenPayload.Role)

	// 4. Portal API를 통해 VM 접속 정보 조회
	vmInfo, err := getVMConnectionInfo(connReq.Token, connReq.ServerID, connReq.VMID)
	if err != nil {
		fmt.Printf("❌ Failed to get VM info: %v\n", err)
		sendAuthFail(stream, fmt.Sprintf("failed to get VM info: %v", err))
		return
	}

	// 5. 인증 성공 응답
	sendAuthOK(stream, vmInfo)

	fmt.Printf("🔗 Connecting to VM RDP: %s:%d\n", vmInfo.VMIP, vmInfo.VMPort)

	// 6. RDP 프록시 시작
	stats := common.NewStats()
	defer stats.Print()

	rdpTarget := fmt.Sprintf("%s:%d", vmInfo.VMIP, vmInfo.VMPort)
	tcpConn, err := net.DialTimeout("tcp", rdpTarget, 10*time.Second)
	if err != nil {
		fmt.Printf("❌ Failed to connect to VM RDP: %v\n", err)
		return
	}
	defer tcpConn.Close()

	fmt.Printf("✅ Connected to VM RDP at %s\n", rdpTarget)

	// 양방향 전송
	var wg sync.WaitGroup
	wg.Add(2)

	// QUIC -> TCP (클라이언트에서 VM으로)
	go func() {
		defer wg.Done()
		forwardQUICtoTCP(stream, tcpConn, stats)
	}()

	// TCP -> QUIC (VM에서 클라이언트로)
	go func() {
		defer wg.Done()
		forwardTCPtoQUIC(tcpConn, stream, stats)
	}()

	wg.Wait()
	fmt.Println("🔌 RDP session closed")
}

func sendAuthFail(stream quic.Stream, message string) {
	resp := &auth.ConnectionResponse{
		Success: false,
		Message: message,
	}
	respData, _ := auth.EncodeResponse(resp)
	header := &common.PacketHeader{
		PacketType:     common.PacketTypeAuthFail,
		CompressedSize: uint32(len(respData)),
		Timestamp:      time.Now().UnixMilli(),
	}
	common.SendPacket(stream, header, respData)
}

func sendAuthOK(stream quic.Stream, vmInfo *auth.ConnectionResponse) {
	respData, _ := auth.EncodeResponse(vmInfo)
	header := &common.PacketHeader{
		PacketType:     common.PacketTypeAuthOK,
		CompressedSize: uint32(len(respData)),
		Timestamp:      time.Now().UnixMilli(),
	}
	common.SendPacket(stream, header, respData)
}

// Portal API를 통해 VM 접속 정보 조회 (내부 서비스 API 사용)
func getVMConnectionInfo(token string, serverID int, vmID string) (*auth.ConnectionResponse, error) {
	// serverId가 0이면 vmID가 IP:PORT 형식임 - API 호출 없이 직접 반환
	if serverID == 0 {
		// vmID가 "172.30.1.85:3389" 형식일 수 있음
		parts := strings.Split(vmID, ":")
		ip := parts[0]
		port := 3389
		if len(parts) > 1 {
			if p, err := strconv.Atoi(parts[1]); err == nil {
				port = p
			}
		}
		
		fmt.Printf("   Using direct IP from vmID: %s:%d\n", ip, port)
		return &auth.ConnectionResponse{
			Success: true,
			Message: "connected",
			VMIP:    ip,
			VMPort:  port,
		}, nil
	}

	// 내부 서비스 API 호출 (인증 불필요)
	url := fmt.Sprintf("%s/internal/servers/%d/vms/%s/network", portalAPIURL, serverID, vmID)
	
	req, err := http.NewRequest("GET", url, nil)
	if err != nil {
		return nil, err
	}
	// 내부 API이므로 Authorization 헤더 불필요

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()

	if resp.StatusCode != 200 {
		body, _ := io.ReadAll(resp.Body)
		return nil, fmt.Errorf("API error %d: %s", resp.StatusCode, string(body))
	}

	var apiResp struct {
		Success bool `json:"success"`
		Data    struct {
			IP   string `json:"ip"`
			Port int    `json:"port"`
		} `json:"data"`
	}

	if err := json.NewDecoder(resp.Body).Decode(&apiResp); err != nil {
		return nil, err
	}

	if !apiResp.Success || apiResp.Data.IP == "" {
		return nil, fmt.Errorf("VM network info not available")
	}

	port := apiResp.Data.Port
	if port == 0 {
		port = 3389
	}

	return &auth.ConnectionResponse{
		Success: true,
		Message: "connected",
		VMIP:    apiResp.Data.IP,
		VMPort:  port,
	}, nil
}

func forwardQUICtoTCP(stream quic.Stream, tcpConn net.Conn, stats *common.Stats) {
	for {
		header, data, err := common.ReceivePacket(stream)
		if err != nil {
			if err != io.EOF && verbose {
				fmt.Printf("⚠️  QUIC read error: %v\n", err)
			}
			return
		}

		if header.PacketType == common.PacketTypeClose {
			if verbose {
				fmt.Println("   Received close packet")
			}
			return
		}

		// 압축 해제
		var originalData []byte
		if header.PacketType == common.PacketTypeCompressedData {
			originalData, err = common.Decompress(data, int(header.OriginalSize))
			if err != nil {
				fmt.Printf("❌ Decompress error: %v\n", err)
				return
			}
		} else {
			originalData = data
		}

		// RDP 서버로 전송
		if _, err := tcpConn.Write(originalData); err != nil {
			if verbose {
				fmt.Printf("⚠️  TCP write error: %v\n", err)
			}
			return
		}

		stats.UpdateReceived(int(header.CompressedSize) + common.HeaderSize)

		if verbose {
			fmt.Printf("   → To RDP: %d bytes\n", len(originalData))
		}
	}
}

func forwardTCPtoQUIC(tcpConn net.Conn, stream quic.Stream, stats *common.Stats) {
	buffer := make([]byte, common.MaxPacketSize)
	var sequence uint64

	for {
		n, err := tcpConn.Read(buffer)
		if err != nil {
			if err != io.EOF && verbose {
				fmt.Printf("⚠️  TCP read error: %v\n", err)
			}
			// Close 패킷 전송
			header := &common.PacketHeader{
				PacketType: common.PacketTypeClose,
				Sequence:   sequence,
				Timestamp:  time.Now().UnixMilli(),
			}
			common.SendPacket(stream, header, nil)
			return
		}

		data := buffer[:n]
		packetType := common.PacketTypeData
		compressed := data

		// 압축 시도
		if !noCompression {
			if compressedData, ok := common.Compress(data); ok {
				compressed = compressedData
				packetType = common.PacketTypeCompressedData
			}
		}

		// 패킷 전송
		header := &common.PacketHeader{
			PacketType:     packetType,
			Sequence:       sequence,
			OriginalSize:   uint32(n),
			CompressedSize: uint32(len(compressed)),
			Timestamp:      time.Now().UnixMilli(),
		}

		if err := common.SendPacket(stream, header, compressed); err != nil {
			if verbose {
				fmt.Printf("⚠️  QUIC write error: %v\n", err)
			}
			return
		}

		stats.UpdateSent(n, len(compressed)+common.HeaderSize)
		sequence++

		if verbose {
			ratio := float64(len(compressed)) / float64(n) * 100
			fmt.Printf("   ← From RDP: %d bytes (%.1f%%)\n", len(compressed), ratio)
		}
	}
}