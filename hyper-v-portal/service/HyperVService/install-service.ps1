# 1. 실행 파일 경로 확인
$exePath = Join-Path (Get-Location) "bin\Publish\HyperVService.exe"

if (-not (Test-Path $exePath)) {
    Write-Error "? 실행 파일을 찾을 수 없습니다: $exePath"
    Write-Warning "빌드가 되었는지 확인해주세요: dotnet publish -c Release -r win-x64 --self-contained -o bin\Publish"
} else {
    Write-Host "? 실행 파일 확인됨: $exePath"

    # 2. 기존 서비스 정리
    Write-Host "?? 기존 서비스 정리 중..."
    sc.exe stop HyperVManagementService
    sc.exe delete HyperVManagementService
    Start-Sleep -Seconds 2

    # 3. 서비스 등록 (주의: sc.exe create 사용)
    Write-Host "?? 서비스 등록 중..."
    $binPath = "`"$exePath`""  # 경로에 공백이 있을 수 있으므로 따옴표 처리
    sc.exe create HyperVManagementService binPath= $binPath start= auto DisplayName= "Hyper-V Management Service"
    
    # 4. 서비스 설명 추가
    sc.exe description HyperVManagementService "Hyper-V Management Background Service"

    # 5. 서비스 시작
    Write-Host "?? 서비스 시작 중..."
    sc.exe start HyperVManagementService
    
    # 6. 결과 확인
    Start-Sleep -Seconds 1
    Get-Service HyperVManagementService
}
