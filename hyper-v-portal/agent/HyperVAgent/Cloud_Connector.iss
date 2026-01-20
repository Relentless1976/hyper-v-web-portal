[Setup]
; 프로그램 정보
AppName=Hyper-V Cloud Connector
AppVersion=1.2.0
AppPublisher=Hyper-V Portal
DefaultDirName={autopf}\Hyper-V Cloud Connector
DefaultGroupName=Hyper-V Cloud Connector
UninstallDisplayIcon={app}\HyperVAgent.exe
Compression=lzma2
SolidCompression=yes

; [1.1] 빌드된 설치 파일 저장 경로 (백엔드 다운로드 폴더)
OutputDir=C:\Projects\hyper-v-portal\backend\downloads
OutputBaseFilename=Cloud_Connector_Setup

; [1.4] 폴더 경로 지정 가능 (기본적으로 Inno Setup은 경로 선택 페이지를 제공합니다)
DisableDirPage=no

; 아이콘 설정 (기본 아이콘 사용, 필요시 경로 변경)
SetupIconFile="C:\Projects\hyper-v-portal\agent\HyperVAgent\Resources\icon.ico"

[Languages]
Name: "korean"; MessagesFile: "compiler:Languages\Korean.isl"

[Tasks]
; [1.6] 바탕화면 바로가기 생성 옵션
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
; [1.3.1] QUIC Client 파일 포함
Source: "C:\Projects\hyper-v-portal\quic-proxy\bin\quic-client.exe"; DestDir: "{app}"; Flags: ignoreversion

; [1.3.2] Hyper-V Agent 배포 파일 전체 포함
Source: "C:\Projects\hyper-v-portal\agent\HyperVAgent\bin\Release\net8.0-windows\win-x64\publish\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
; [1.7] 시작 메뉴 바로가기
Name: "{group}\Hyper-V Cloud Connector"; Filename: "{app}\HyperVAgent.exe"
; [1.7] 프로그램 추가/삭제용 제거 바로가기
Name: "{group}\Uninstall Cloud Connector"; Filename: "{uninstallexe}"
; [1.6] 바탕화면 바로가기
Name: "{autodesktop}\Hyper-V Cloud Connector"; Filename: "{app}\HyperVAgent.exe"; Tasks: desktopicon

[Run]
; [1.5] 설치 완료 후 실행 여부 체크박스
Filename: "{app}\HyperVAgent.exe"; Description: "Hyper-V Cloud Connector 실행하기"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; [1.7] 삭제 시 잔여 파일 정리
Type: files; Name: "{app}\config.json"