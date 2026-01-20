package main

import (
	"context"
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"net"
	"os"
	"os/signal"
	"sync"
	"syscall"
	"time"

	"quic-proxy/pkg/auth"
	"quic-proxy/pkg/common"

	"github.com/quic-go/quic-go"
)

var (
	listenAddr    string
	serverAddr    string
	token         string
	serverID      int
	vmID          string
	vmName        string
	verbose       bool
	noCompression bool
)

func init() {
	flag.StringVar(&listenAddr, "listen", "127.0.0.1:13389", "Local address to listen for RDP connections")
	flag.StringVar(&listenAddr, "l", "127.0.0.1:13389", "Local address (shorthand)")
	flag.StringVar(&serverAddr, "server", "", "Remote QUIC proxy server address (required)")
	flag.StringVar(&serverAddr, "s", "", "Remote server (shorthand)")
	flag.StringVar(&token, "token", "", "JWT authentication token (required)")
	flag.StringVar(&token, "t", "", "Token (shorthand)")
	flag.IntVar(&serverID, "server-id", 0, "Hyper-V server ID (0 for direct IP mode)")
	flag.StringVar(&vmID, "vm-id", "", "VM ID to connect (required)")
	flag.StringVar(&vmName, "vm-name", "", "VM name (display only)")
	flag.BoolVar(&verbose, "verbose", false, "Enable verbose logging")
	flag.BoolVar(&verbose, "v", false, "Verbose (shorthand)")
	flag.BoolVar(&noCompression, "no-compression", false, "Disable compression")
}

func main() {
	flag.Parse()

	// 필수 파라미터 확인 (serverID == 0 허용)
	if serverAddr == "" || token == "" || vmID == "" {
		fmt.Println("❌ Error: Missing required parameters")
		fmt.Println("\nUsage:")
		fmt.Println("  quic-client -s <server:port> -t <token> --server-id <id> --vm-id <vmid>")
		fmt.Println("\nExample:")
		fmt.Println("  quic-client -s portal.example.com:4433 -t eyJ... --server-id 1 --vm-id abc-123")
		os.Exit(1)
	}

	if vmName == "" {
		if len(vmID) > 8 {
			vmName = vmID[:8]
		} else {
			vmName = vmID
		}
	}

	fmt.Println("🚀 Hyper-V Portal QUIC Client (Optimized)")
	fmt.Println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")
	fmt.Printf("   Local Listen: %s\n", listenAddr)
	fmt.Printf("   Remote Server: %s\n", serverAddr)
	fmt.Printf("   VM: %s (Server %d)\n", vmName, serverID)
	fmt.Printf("   Compression: %v\n", !noCompression)
	fmt.Printf("   Multiplexing: 1000 Streams\n")
	fmt.Printf("   KeepAlive: 30s\n")
	fmt.Printf("   MTU Discovery: Enabled\n")
	fmt.Println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")

	// TCP 리스너 시작
	listener, err := net.Listen("tcp", listenAddr)
	if err != nil {
		fmt.Printf("❌ Failed to listen: %v\n", err)
		os.Exit(1)
	}
	defer listener.Close()

	fmt.Printf("✅ Listening for RDP connections on %s\n", listenAddr)
	fmt.Println("   Connect with: mstsc /v:localhost:13389")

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
		conn, err := listener.Accept()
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

		fmt.Printf("📥 New RDP connection from %s\n", conn.RemoteAddr())
		go handleRDPConnection(ctx, conn)
	}
}

func handleRDPConnection(ctx context.Context, tcpConn net.Conn) {
	defer tcpConn.Close()

	stats := common.NewStats()
	defer stats.Print()

	var quicConn quic.Connection
	var err error

	// [조건 4] 자동 재연결: 5초 모니터링 (초기 연결 실패 시 재시도)
	maxRetries := 3
	for i := 0; i < maxRetries; i++ {
		fmt.Printf("🔗 Connecting to QUIC proxy %s (Attempt %d/%d)...\n", serverAddr, i+1, maxRetries)

		tlsConfig := common.ClientTLSConfig()
		quicConfig := common.QUICConfig()

		// [조건 1] 0-RTT 연결 시도 (DialAddrEarly 사용)
		// 이전 세션 정보가 캐시에 있다면 즉시 연결 복구 시도
		quicConn, err = quic.DialAddrEarly(ctx, serverAddr, tlsConfig, quicConfig)
		
		if err == nil {
			break
		}
		
		fmt.Printf("⚠️  Connection failed: %v. Retrying in 5s...\n", err)
		select {
		case <-ctx.Done():
			return
		case <-time.After(5 * time.Second): // 5초 대기
			continue
		}
	}

	if err != nil {
		fmt.Printf("❌ Failed to connect to QUIC server after retries: %v\n", err)
		return
	}
	defer quicConn.CloseWithError(0, "connection closed")

	// 연결 상태 로깅 (0-RTT 성공 여부 등)
	state := quicConn.ConnectionState()
	fmt.Printf("✅ QUIC tunnel established (Resumed: %v, Cipher: %x)\n", state.TLS.DidResume, state.TLS.CipherSuite)

	// 2. 스트림 열기
	stream, err := quicConn.OpenStreamSync(ctx)
	if err != nil {
		fmt.Printf("❌ Failed to open stream: %v\n", err)
		return
	}
	defer stream.Close()

	// 3. 인증 요청 전송
	connReq := &auth.ConnectionRequest{
		Token:    token,
		ServerID: serverID,
		VMID:     vmID,
		VMName:   vmName,
	}

	reqData, err := auth.EncodeRequest(connReq)
	if err != nil {
		fmt.Printf("❌ Failed to encode auth request: %v\n", err)
		return
	}

	authHeader := &common.PacketHeader{
		PacketType:     common.PacketTypeAuth,
		CompressedSize: uint32(len(reqData)),
		Timestamp:      time.Now().UnixMilli(),
	}

	if err := common.SendPacket(stream, authHeader, reqData); err != nil {
		fmt.Printf("❌ Failed to send auth request: %v\n", err)
		return
	}

	fmt.Println("🔐 Authenticating...")

	// 4. 인증 응답 수신
	respHeader, respData, err := common.ReceivePacket(stream)
	if err != nil {
		fmt.Printf("❌ Failed to receive auth response: %v\n", err)
		return
	}

	if respHeader.PacketType == common.PacketTypeAuthFail {
		var resp auth.ConnectionResponse
		json.Unmarshal(respData, &resp)
		fmt.Printf("❌ Authentication failed: %s\n", resp.Message)
		return
	}

	if respHeader.PacketType != common.PacketTypeAuthOK {
		fmt.Printf("❌ Unexpected response type: %d\n", respHeader.PacketType)
		return
	}

	var connResp auth.ConnectionResponse
	if err := json.Unmarshal(respData, &connResp); err != nil {
		fmt.Printf("❌ Failed to parse auth response: %v\n", err)
		return
	}

	fmt.Printf("✅ Connected to VM: %s:%d\n", connResp.VMIP, connResp.VMPort)
	fmt.Println("━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━")

	// 5. 양방향 RDP 프록시
	var wg sync.WaitGroup
	wg.Add(2)

	// TCP -> QUIC (RDP 클라이언트에서 서버로)
	go func() {
		defer wg.Done()
		forwardTCPtoQUIC(tcpConn, stream, stats)
	}()

	// QUIC -> TCP (서버에서 RDP 클라이언트로)
	go func() {
		defer wg.Done()
		forwardQUICtoTCP(stream, tcpConn, stats)
	}()

	wg.Wait()
	fmt.Println("🔌 RDP session closed")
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
			fmt.Printf("   → Sent: %d bytes (%.1f%% of original)\n", len(compressed), ratio)
		}
	}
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

		// TCP로 전송
		if _, err := tcpConn.Write(originalData); err != nil {
			if verbose {
				fmt.Printf("⚠️  TCP write error: %v\n", err)
			}
			return
		}

		stats.UpdateReceived(int(header.CompressedSize) + common.HeaderSize)

		if verbose {
			fmt.Printf("   ← Received: %d bytes\n", len(originalData))
		}
	}
}