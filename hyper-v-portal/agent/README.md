# Hyper-V Portal Agent

사용자 PC에서 실행되는 Agent입니다. 웹 포털에서 클릭 한 번으로 VM에 바로 접속할 수 있게 해줍니다.

## 기능

- **원격 데스크톱 연결 (RDP)**: VM의 IP로 직접 mstsc.exe 실행
- **자격 증명 관리**: Windows Credential Manager를 통한 자동 로그인
- **RDP 파일 자동 삭제**: 연결 후 임시 RDP 파일 즉시 삭제

## 요구 사항

- Windows 10/11 64bit
- .NET 8.0 Runtime (Self-contained 빌드 시 불필요)

## 빌드

```bash
cd agent/HyperVAgent
dotnet restore
dotnet publish -c Release -r win-x64 --self-contained true
```

빌드 결과물: `bin/Release/net8.0-windows/win-x64/publish/HyperVAgent.exe`

## 설치

1. 빌드된 `HyperVAgent.exe`를 원하는 폴더에 복사
2. `HyperVAgent.exe` 실행
3. 시스템 트레이에 아이콘이 표시됨
4. (선택) 우클릭 → "Windows 시작 시 자동 실행" 체크

## 트레이 메뉴

- **상태: 실행 중** - Agent 상태 표시
- **Windows 시작 시 자동 실행** - 체크박스로 on/off
- **종료** - Agent 종료

## API 엔드포인트

Agent는 로컬 HTTP 서버(포트 23847)를 실행합니다.

### GET /api/status
Agent 상태 확인

### POST /api/connect/rdp
원격 데스크톱 연결

**Request:**
```json
{
  "host": "192.168.1.100",
  "port": 3389,
  "username": "user",
  "password": "pass"
}
```

## 배포

빌드 후 `HyperVAgent.exe`를 Backend의 `downloads` 폴더에 복사:

```
backend/downloads/HyperVAgent.exe
```

웹 포털에서 "Agent 다운로드" 클릭 시 이 파일이 다운로드됩니다.

## 라이선스

MIT License
