@echo off
setlocal

echo ========================================
echo  Hyper-V Portal QUIC Proxy Build
echo ========================================
echo.

echo Downloading dependencies...
go mod tidy
if %errorlevel% neq 0 (
    echo Failed to download dependencies
    pause
    exit /b 1
)

if not exist "bin" mkdir bin

echo Building quic-server for Windows...
set GOOS=windows
set GOARCH=amd64
go build -ldflags="-s -w" -o bin\quic-server.exe .\cmd\server
if %errorlevel% neq 0 (
    echo Failed to build quic-server
    pause
    exit /b 1
)

echo Building quic-client for Windows...
go build -ldflags="-s -w" -o bin\quic-client.exe .\cmd\client
if %errorlevel% neq 0 (
    echo Failed to build quic-client
    pause
    exit /b 1
)

echo.
echo ========================================
echo  Build Complete!
echo ========================================
echo.
echo Output files:
echo   bin\quic-server.exe - Deploy to Portal server
echo   bin\quic-client.exe - Deploy to Agent folder
echo.
echo Usage:
echo   Server: quic-server.exe -l 0.0.0.0:4433 -p http://localhost:3000/api/v1
echo   Client: quic-client.exe -s server:4433 -t TOKEN --server-id 1 --vm-id UUID
echo.
pause
