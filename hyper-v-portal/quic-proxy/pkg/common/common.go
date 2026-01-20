package common

import (
	"bytes"
	"compress/gzip"
	"crypto/rand"
	"crypto/rsa"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/binary"
	"fmt"
	"io"
	"math/big"
	"sync/atomic"
	"time"

	"github.com/quic-go/quic-go"
)

// 패킷 타입 정의
const (
	PacketTypeData           uint8 = 0x01
	PacketTypeCompressedData uint8 = 0x02
	PacketTypePing           uint8 = 0x03
	PacketTypePong           uint8 = 0x04
	PacketTypeClose          uint8 = 0x05
	PacketTypeAuth           uint8 = 0x10
	PacketTypeAuthOK         uint8 = 0x11
	PacketTypeAuthFail       uint8 = 0x12
)

// 압축 임계값
const CompressionThreshold = 128

// 최대 패킷 크기
const MaxPacketSize = 65536

// 전역 세션 캐시 (0-RTT 연결 복구용)
var clientSessionCache = tls.NewLRUClientSessionCache(100)

// PacketHeader 프록시 프로토콜 헤더
type PacketHeader struct {
	PacketType     uint8
	Sequence       uint64
	OriginalSize   uint32
	CompressedSize uint32
	Timestamp      int64
}

// HeaderSize 헤더 크기 (고정)
const HeaderSize = 1 + 8 + 4 + 4 + 8 // 25 bytes

// Encode 헤더를 바이트로 인코딩
func (h *PacketHeader) Encode() []byte {
	buf := make([]byte, HeaderSize)
	buf[0] = h.PacketType
	binary.BigEndian.PutUint64(buf[1:9], h.Sequence)
	binary.BigEndian.PutUint32(buf[9:13], h.OriginalSize)
	binary.BigEndian.PutUint32(buf[13:17], h.CompressedSize)
	binary.BigEndian.PutUint64(buf[17:25], uint64(h.Timestamp))
	return buf
}

// DecodeHeader 바이트에서 헤더 디코딩
func DecodeHeader(buf []byte) (*PacketHeader, error) {
	if len(buf) < HeaderSize {
		return nil, fmt.Errorf("buffer too small for header")
	}
	return &PacketHeader{
		PacketType:     buf[0],
		Sequence:       binary.BigEndian.Uint64(buf[1:9]),
		OriginalSize:   binary.BigEndian.Uint32(buf[9:13]),
		CompressedSize: binary.BigEndian.Uint32(buf[13:17]),
		Timestamp:      int64(binary.BigEndian.Uint64(buf[17:25])),
	}, nil
}

// Compress GZip 압축
func Compress(data []byte) ([]byte, bool) {
	if len(data) < CompressionThreshold {
		return data, false
	}

	var buf bytes.Buffer
	writer, err := gzip.NewWriterLevel(&buf, gzip.BestSpeed)
	if err != nil {
		return data, false
	}
	
	if _, err := writer.Write(data); err != nil {
		return data, false
	}
	
	if err := writer.Close(); err != nil {
		return data, false
	}

	compressed := buf.Bytes()
	if len(compressed) >= len(data) {
		return data, false
	}

	return compressed, true
}

// Decompress GZip 압축 해제
func Decompress(compressed []byte, originalSize int) ([]byte, error) {
	reader, err := gzip.NewReader(bytes.NewReader(compressed))
	if err != nil {
		return nil, err
	}
	defer reader.Close()

	decompressed := make([]byte, originalSize)
	n, err := io.ReadFull(reader, decompressed)
	if err != nil && err != io.ErrUnexpectedEOF {
		return nil, err
	}
	return decompressed[:n], nil
}

// Stats 통계 추적
type Stats struct {
	BytesSent     atomic.Uint64
	BytesReceived atomic.Uint64
	BytesSaved    atomic.Uint64
	PacketsSent   atomic.Uint64
	PacketsRecv   atomic.Uint64
	StartTime     time.Time
}

// NewStats 새 통계 객체 생성
func NewStats() *Stats {
	return &Stats{
		StartTime: time.Now(),
	}
}

// UpdateSent 송신 통계 업데이트
func (s *Stats) UpdateSent(original, compressed int) {
	s.BytesSent.Add(uint64(compressed))
	if original > compressed {
		s.BytesSaved.Add(uint64(original - compressed))
	}
	s.PacketsSent.Add(1)
}

// UpdateReceived 수신 통계 업데이트
func (s *Stats) UpdateReceived(bytes int) {
	s.BytesReceived.Add(uint64(bytes))
	s.PacketsRecv.Add(1)
}

// Print 통계 출력
func (s *Stats) Print() {
	sent := s.BytesSent.Load()
	recv := s.BytesReceived.Load()
	saved := s.BytesSaved.Load()
	packets := s.PacketsSent.Load() + s.PacketsRecv.Load()
	duration := time.Since(s.StartTime)

	totalOriginal := sent + saved
	ratio := float64(0)
	if totalOriginal > 0 {
		ratio = (1.0 - float64(sent)/float64(totalOriginal)) * 100
	}

	fmt.Printf("\n📊 Statistics:\n")
	fmt.Printf("   Duration: %v\n", duration.Round(time.Second))
	fmt.Printf("   Sent: %.2f MB\n", float64(sent)/1048576)
	fmt.Printf("   Received: %.2f MB\n", float64(recv)/1048576)
	fmt.Printf("   Saved: %.2f MB (%.1f%% compression)\n", float64(saved)/1048576, ratio)
	fmt.Printf("   Packets: %d\n", packets)
	if duration.Seconds() > 0 {
		throughput := float64(sent+recv) / duration.Seconds() / 1048576
		fmt.Printf("   Throughput: %.2f MB/s\n", throughput)
	}
}

// LoadTLSConfig 파일에서 인증서와 키를 로드하여 TLS 설정 생성 (Let's Encrypt 적용용)
func LoadTLSConfig(certFile, keyFile string) (*tls.Config, error) {
	cert, err := tls.LoadX509KeyPair(certFile, keyFile)
	if err != nil {
		return nil, err
	}

	return &tls.Config{
		Certificates: []tls.Certificate{cert},
		NextProtos:   []string{"hvp-quic"},
	}, nil
}

// GenerateTLSConfig 자체 서명 TLS 설정 생성
func GenerateTLSConfig() (*tls.Config, error) {
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		return nil, err
	}

	template := x509.Certificate{
		SerialNumber: big.NewInt(1),
		Subject: pkix.Name{
			Organization: []string{"Hyper-V Portal QUIC Proxy"},
		},
		NotBefore:             time.Now(),
		NotAfter:              time.Now().Add(365 * 24 * time.Hour),
		KeyUsage:              x509.KeyUsageKeyEncipherment | x509.KeyUsageDigitalSignature,
		ExtKeyUsage:           []x509.ExtKeyUsage{x509.ExtKeyUsageServerAuth},
		BasicConstraintsValid: true,
		DNSNames:              []string{"localhost"},
	}

	certDER, err := x509.CreateCertificate(rand.Reader, &template, &template, &key.PublicKey, key)
	if err != nil {
		return nil, err
	}

	return &tls.Config{
		Certificates: []tls.Certificate{{
			Certificate: [][]byte{certDER},
			PrivateKey:  key,
		}},
		NextProtos: []string{"hvp-quic"},
	}, nil
}

// ClientTLSConfig 클라이언트 TLS 설정 (인증서 검증 스킵 + 세션 캐시)
func ClientTLSConfig() *tls.Config {
	return &tls.Config{
		InsecureSkipVerify: true,
		NextProtos:         []string{"hvp-quic"},
		// [조건 1] 0-RTT를 위한 세션 캐시 설정
		ClientSessionCache: clientSessionCache,
	}
}

// QUICConfig 최적화된 QUIC 설정 (Flow Control & KeepAlive 튜닝)
func QUICConfig() *quic.Config {
	return &quic.Config{
		// [조건 1] 0-RTT 연결 활성화
		Allow0RTT: true,
		
		// [조건 2] 멀티플렉싱: 1000개 스트림 허용
		MaxIncomingStreams:    1000,
		MaxIncomingUniStreams: 1000,

		// [조건 3] 버퍼 크기 대폭 증가 (RDP 끊김 방지 핵심)
		InitialStreamReceiveWindow:     6 * 1024 * 1024,   // 6MB
		MaxStreamReceiveWindow:         15 * 1024 * 1024,  // 15MB
		InitialConnectionReceiveWindow: 15 * 1024 * 1024,  // 15MB
		MaxConnectionReceiveWindow:     30 * 1024 * 1024,  // 30MB
		
		// [복구] 하트비트 주기: 10초 (안전 모드 유지)
		KeepAlivePeriod: 10 * time.Second,
		
		// [유지] MTU 탐색 비활성화 (안전 모드)
		DisablePathMTUDiscovery: true, 
		
		// 타임아웃 설정
		MaxIdleTimeout: 5 * time.Minute,
		
		EnableDatagrams: true,
	}
}

// SendPacket 패킷 전송 (헤더 + 데이터)
func SendPacket(stream quic.Stream, header *PacketHeader, data []byte) error {
	// 헤더 전송
	headerBytes := header.Encode()
	if _, err := stream.Write(headerBytes); err != nil {
		return err
	}

	// 데이터 전송
	if len(data) > 0 {
		if _, err := stream.Write(data); err != nil {
			return err
		}
	}

	return nil
}

// ReceivePacket 패킷 수신 (헤더 + 데이터)
func ReceivePacket(stream quic.Stream) (*PacketHeader, []byte, error) {
	// 헤더 수신
	headerBuf := make([]byte, HeaderSize)
	if _, err := io.ReadFull(stream, headerBuf); err != nil {
		return nil, nil, err
	}

	header, err := DecodeHeader(headerBuf)
	if err != nil {
		return nil, nil, err
	}

	// 데이터 수신
	if header.CompressedSize == 0 {
		return header, nil, nil
	}

	data := make([]byte, header.CompressedSize)
	if _, err := io.ReadFull(stream, data); err != nil {
		return nil, nil, err
	}

	return header, data, nil
}