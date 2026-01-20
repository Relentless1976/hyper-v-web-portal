# Hyper-V Management Service

PowerShell Runspace Pool을 사용하여 Hyper-V를 효율적으로 관리하는 Windows 서비스입니다.

## 아키텍처

```
┌─────────────────────────────────────────────────────────────────┐
│                        사용자 브라우저                           │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼
┌─────────────────────────────────────────────────────────────────┐
│                     Node.js Backend                              │
│                   (API Gateway + Frontend)                       │
│                      포트: 3000 (HTTPS)                          │
└─────────────────────────────────────────────────────────────────┘
                                │
                                ▼ HTTP (localhost:5100)
┌─────────────────────────────────────────────────────────────────┐
│              HyperVManagementService (C#)                        │
│                   Windows Service                                │
│                                                                  │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐          │
│  │ PowerShell   │  │   Session    │  │   HyperV     │          │
│  │   Pool       │  │   Manager    │  │   Manager    │          │
│  │  (Runspace)  │  │   (Cache)    │  │              │          │
│  └──────────────┘  └──────────────┘  └──────────────┘          │
└─────────────────────────────────────────────────────────────────┘
                                │
                    ┌───────────┴───────────┐
                    ▼                       ▼
            ┌──────────────┐        ┌──────────────┐
            │  로컬 서버    │        │  원격 서버    │
            │  (localhost)  │        │   (WinRM)    │
            │   Hyper-V    │        │   Hyper-V    │
            └──────────────┘        └──────────────┘
```

## 장점

### 기존 방식 (매번 PowerShell 프로세스 생성)
- 매 요청마다 새로운 PowerShell.exe 프로세스 생성
- WinRM 연결 오버헤드 발생
- CPU/메모리 부하 큼
- 응답 시간 느림 (2-5초)

### 새로운 방식 (Runspace Pool)
- 단일 프로세스 내에서 Runspace 재사용
- WinRM 세션 캐싱
- 최소한의 리소스 사용
- 빠른 응답 (100-500ms)
- 결과 캐싱으로 추가 최적화

## 빌드 및 설치

### 요구사항
- .NET 8.0 SDK
- Windows 10/11 또는 Windows Server 2019+
- 관리자 권한

### 빌드

```powershell
cd service\HyperVService
dotnet publish -c Release -r win-x64 --self-contained
```

빌드 결과: `bin\Release\net8.0-windows\win-x64\publish\`

### 서비스 설치

1. 빌드된 파일을 원하는 위치에 복사 (예: `C:\Services\HyperVService\`)
2. 관리자 권한으로 `install-service.bat` 실행

```powershell
# 또는 수동 설치
sc create HyperVManagementService binPath= "C:\Services\HyperVService\HyperVService.exe" start= auto
sc start HyperVManagementService
```

### 서비스 제거

```powershell
# install-service.bat와 같은 위치의 uninstall-service.bat 실행
# 또는 수동 제거
sc stop HyperVManagementService
sc delete HyperVManagementService
```

## API 엔드포인트

서비스는 `http://localhost:5100`에서 REST API를 제공합니다.

### 상태 확인
```
GET /health
```

### 서버 관리
```
POST /api/servers/register     - 서버 등록 (연결 풀 생성)
POST /api/servers/unregister   - 서버 등록 해제
POST /api/servers/test         - 연결 테스트
POST /api/servers/resources    - 리소스 사용량 조회
```

### VM 관리
```
POST /api/vms/list       - VM 목록 조회
POST /api/vms/get        - 단일 VM 조회
POST /api/vms/start      - VM 시작
POST /api/vms/stop       - VM 정지
POST /api/vms/force-stop - VM 강제 종료
POST /api/vms/restart    - VM 재시작
POST /api/vms/network    - VM 네트워크 정보 조회
```

### 스냅샷 관리
```
POST /api/snapshots/list    - 스냅샷 목록 조회
POST /api/snapshots/create  - 스냅샷 생성
POST /api/snapshots/restore - 스냅샷 복원
POST /api/snapshots/delete  - 스냅샷 삭제
```

### 캐시 관리
```
POST /api/cache/invalidate  - 캐시 무효화
```

## 요청 예시

### 서버 등록
```json
POST /api/servers/register
{
  "ServerId": 1,
  "Config": {
    "Id": 1,
    "Name": "내부서버",
    "Type": "internal",
    "Hostname": "172.30.1.83",
    "Port": 5985,
    "Username": "admin",
    "Password": "password",
    "UseSsl": false
  }
}
```

### VM 목록 조회
```json
POST /api/vms/list
{
  "ServerId": 1
}
```

### VM 시작
```json
POST /api/vms/start
{
  "ServerId": 1,
  "VmId": "ff94e7e0-9ade-492a-8fff-049f6224d273"
}
```

## 설정

`appsettings.json`:
```json
{
  "Logging": {
    "LogLevel": {
      "Default": "Information"
    }
  },
  "ApiPort": 5100
}
```

## 로그 확인

Windows 이벤트 뷰어에서 확인:
- 응용 프로그램 및 서비스 로그 → .NET Runtime

또는 콘솔 모드로 실행:
```powershell
.\HyperVService.exe
```

## 문제 해결

### 서비스가 시작되지 않음
1. 관리자 권한 확인
2. .NET 8.0 런타임 설치 확인
3. 포트 5100 사용 가능 여부 확인

### 연결 실패
1. WinRM 서비스 실행 확인
2. 방화벽 설정 확인
3. 자격 증명 확인

### 성능 문제
1. 캐시 TTL 조정
2. Runspace Pool 크기 조정 (기본: 1-5)
