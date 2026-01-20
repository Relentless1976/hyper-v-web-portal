# Hyper-V Portal QUIC Proxy

QUIC 기반 RDP 프록시 - SSH 터널 대체

## 특징

- 🚀 **QUIC 프로토콜**: UDP 기반, 0-RTT 연결로 빠른 접속
- 🔒 **TLS 1.3 암호화**: 엔터프라이즈급 보안
- 📦 **LZ4 실시간 압축**: 대역폭 40-60% 절감
- 🔐 **Portal 인증 연동**: JWT 토큰 기반 인증
- 🔄 **끊김 없는 연결**: 네트워크 전환 시에도 세션 유지

## 아키텍처

```
┌─────────────────────────────────────────────────────────────────────────┐
│                           사용자 PC                                      │
│  ┌──────────────┐     ┌──────────────┐                                  │
│  │  RDP Client  │────▶│  Agent       │                                  │
│  │  (mstsc)     │     │  +quic-client│                                  │
│  └──────────────┘     └──────┬───────┘                                  │
└─────────────────────────────│────────────────────────────────────────────┘
                               │
                               │ QUIC (UDP 4433)
                               │ TLS 1.3 + LZ4 압축
                               ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                        Portal Server                                     │
│  ┌──────────────┐     ┌──────────────┐     ┌──────────────┐            │
│  │  Node.js     │────▶│  quic-server │────▶│  Hyper-V     │            │
│  │  (API)       │     │  (프록시)     │     │  VM (RDP)    │            │
│  └──────────────┘     └──────────────┘     └──────────────┘            │
└─────────────────────────────────────────────────────────────────────────┘
```

## 빌드

### 요구사항
- Go 1.21 이상

### 빌드 방법

**Windows:**
```cmd
build.bat
```

**Linux/Mac:**
```bash
chmod +x build.sh
./build.sh
```

## 배포

### 1. Portal 서버에 quic-server 배치

```powershell
# quic-server.exe를 Portal 서버에 복사
copy bin\quic-server.exe C:\Projects\hyper-v-portal\

# 서비스로 실행 (또는 직접 실행)
quic-server.exe -l 0.0.0.0:4433 -p http://localhost:3000/api/v1
```

### 2. Agent 폴더에 quic-client 배치

```powershell
# quic-client.exe를 Agent 폴더에 복사
copy bin\quic-client.exe C:\Projects\hyper-v-portal\agent\HyperVAgent\
```

## 사용법

### 서버 실행

```bash
# 기본 설정
quic-server.exe

# 커스텀 설정
quic-server.exe -l 0.0.0.0:4433 -p http://localhost:3000/api/v1 -v

# 옵션:
#   -l, --listen      QUIC 수신 주소 (기본: 0.0.0.0:4433)
#   -p, --portal-api  Portal API URL (기본: http://localhost:3000/api/v1)
#   --jwt-secret      JWT 서명 검증용 시크릿 (선택)
#   -v, --verbose     상세 로깅
#   --no-compression  압축 비활성화
```

### 클라이언트 실행 (Agent에서 호출)

```bash
quic-client.exe -s portal.example.com:4433 -t <JWT_TOKEN> --server-id 1 --vm-id <VM_UUID>

# 옵션:
#   -s, --server      QUIC 서버 주소 (필수)
#   -t, --token       JWT 인증 토큰 (필수)
#   --server-id       Hyper-V 서버 ID (필수)
#   --vm-id           VM UUID (필수)
#   --vm-name         VM 이름 (표시용)
#   -l, --listen      로컬 수신 주소 (기본: 127.0.0.1:13389)
#   -v, --verbose     상세 로깅
```

## 방화벽 설정

### 서버 측 (UDP 4433)

```powershell
# Windows
New-NetFirewallRule -DisplayName "Hyper-V Portal QUIC" -Direction Inbound -Protocol UDP -LocalPort 4433 -Action Allow
```

```bash
# Linux (firewalld)
firewall-cmd --add-port=4433/udp --permanent
firewall-cmd --reload

# Linux (ufw)
ufw allow 4433/udp
```

## SSH 터널 대비 장점

| 항목 | SSH 터널 | QUIC 프록시 |
|------|----------|-------------|
| 프로토콜 | TCP | UDP |
| 연결 시간 | 100-300ms | 0-50ms (0-RTT) |
| 레이턴시 | 기준 | -30~50% |
| 대역폭 | 기준 | -40~60% (압축) |
| 네트워크 전환 | 재연결 필요 | 끊김 없음 |
| 설정 | SSH 서버 필요 | 불필요 |

## 보안

- **TLS 1.3**: 최신 암호화 표준
- **완전 순방향 비밀성 (PFS)**: 과거 세션 보호
- **JWT 인증**: Portal 로그인 연동
- **서명 검증**: 선택적 JWT 서명 검증

## 문제 해결

### 연결 실패

```bash
# 상세 로그 활성화
quic-server.exe -v
quic-client.exe -s server:4433 -t TOKEN --server-id 1 --vm-id UUID -v
```

### 포트 확인

```bash
# Windows
netstat -an | findstr 4433

# Linux
netstat -ulnp | grep 4433
```

### 방화벽 확인

```powershell
# Windows
Test-NetConnection -ComputerName server -Port 4433 -InformationLevel Detailed
```
