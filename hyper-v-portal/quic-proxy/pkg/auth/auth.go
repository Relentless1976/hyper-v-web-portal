package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"strings"
	"time"
)

// TokenPayload JWT 토큰 페이로드
type TokenPayload struct {
	UserID    int    `json:"id"`       // [수정] userId -> id (백엔드와 필드명 일치)
	Username  string `json:"username"`
	Role      string `json:"role"`
	ExpiresAt int64  `json:"exp"`
	IssuedAt  int64  `json:"iat"`
}

// ConnectionRequest 연결 요청 정보
type ConnectionRequest struct {
	Token    string `json:"token"`    // JWT 토큰
	ServerID int    `json:"serverId"` // Hyper-V 서버 ID
	VMID     string `json:"vmId"`     // VM ID
	VMName   string `json:"vmName"`   // VM 이름 (표시용)
}

// ConnectionResponse 연결 응답
type ConnectionResponse struct {
	Success bool   `json:"success"`
	Message string `json:"message"`
	VMIP    string `json:"vmIp"`   // VM IP 주소
	VMPort  int    `json:"vmPort"` // RDP 포트 (기본 3389)
}

// ValidateToken JWT 토큰 검증 (간단 버전 - 서명 검증 없이 만료만 확인)
// 실제 운영 시에는 서버와 동일한 시크릿으로 서명 검증 필요
func ValidateToken(tokenString string) (*TokenPayload, error) {
	// [추가] 토큰 앞뒤 공백 제거
	tokenString = strings.TrimSpace(tokenString)

	parts := strings.Split(tokenString, ".")
	if len(parts) != 3 {
		return nil, fmt.Errorf("invalid token format")
	}

	// 페이로드 디코딩 (RawURL 인코딩 우선 시도)
	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		// 패딩이 있는 경우를 대비해 일반 URLEncoding으로 재시도
		payloadBytes, err = base64.URLEncoding.DecodeString(parts[1])
		if err != nil {
			return nil, fmt.Errorf("failed to decode payload: %v", err)
		}
	}

	var payload TokenPayload
	if err := json.Unmarshal(payloadBytes, &payload); err != nil {
		return nil, fmt.Errorf("failed to parse payload: %v", err)
	}

	// 만료 확인
	if payload.ExpiresAt < time.Now().Unix() {
		return nil, fmt.Errorf("token expired")
	}

	return &payload, nil
}

// ValidateTokenWithSecret JWT 토큰 검증 (서명 검증 포함)
func ValidateTokenWithSecret(tokenString string, secret string) (*TokenPayload, error) {
	// [추가] 토큰 앞뒤 공백 제거
	tokenString = strings.TrimSpace(tokenString)

	parts := strings.Split(tokenString, ".")
	if len(parts) != 3 {
		return nil, fmt.Errorf("invalid token format")
	}

	// 서명 검증
	signatureInput := parts[0] + "." + parts[1]
	expectedSig := computeHMAC(signatureInput, secret)
	actualSig := parts[2]

	if expectedSig != actualSig {
		return nil, fmt.Errorf("invalid signature")
	}

	// 페이로드 디코딩
	payloadBytes, err := base64.RawURLEncoding.DecodeString(parts[1])
	if err != nil {
		payloadBytes, err = base64.URLEncoding.DecodeString(parts[1])
		if err != nil {
			return nil, fmt.Errorf("failed to decode payload: %v", err)
		}
	}

	var payload TokenPayload
	if err := json.Unmarshal(payloadBytes, &payload); err != nil {
		return nil, fmt.Errorf("failed to parse payload: %v", err)
	}

	// 만료 확인
	if payload.ExpiresAt < time.Now().Unix() {
		return nil, fmt.Errorf("token expired")
	}

	return &payload, nil
}

func computeHMAC(message, secret string) string {
	h := hmac.New(sha256.New, []byte(secret))
	h.Write([]byte(message))
	return base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}

// EncodeRequest 연결 요청 인코딩
func EncodeRequest(req *ConnectionRequest) ([]byte, error) {
	return json.Marshal(req)
}

// DecodeRequest 연결 요청 디코딩
func DecodeRequest(data []byte) (*ConnectionRequest, error) {
	var req ConnectionRequest
	if err := json.Unmarshal(data, &req); err != nil {
		return nil, err
	}
	// [추가] 토큰 공백 제거
	req.Token = strings.TrimSpace(req.Token)
	return &req, nil
}

// EncodeResponse 연결 응답 인코딩
func EncodeResponse(resp *ConnectionResponse) ([]byte, error) {
	return json.Marshal(resp)
}

// DecodeResponse 연결 응답 디코딩
func DecodeResponse(data []byte) (*ConnectionResponse, error) {
	var resp ConnectionResponse
	if err := json.Unmarshal(data, &resp); err != nil {
		return nil, err
	}
	return &resp, nil
}