#!/bin/bash

echo "========================================"
echo " Hyper-V Portal QUIC Proxy Build"
echo "========================================"
echo

# Go 모듈 다운로드
echo "Downloading dependencies..."
go mod tidy

# 출력 디렉토리 생성
mkdir -p bin

# Windows 빌드
echo "Building for Windows..."
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o bin/quic-server.exe ./cmd/server
GOOS=windows GOARCH=amd64 go build -ldflags="-s -w" -o bin/quic-client.exe ./cmd/client

# Linux 빌드
echo "Building for Linux..."
GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o bin/quic-server-linux ./cmd/server
GOOS=linux GOARCH=amd64 go build -ldflags="-s -w" -o bin/quic-client-linux ./cmd/client

echo
echo "========================================"
echo " Build Complete!"
echo "========================================"
echo
echo "Output:"
echo "  bin/quic-server.exe / bin/quic-server-linux"
echo "  bin/quic-client.exe / bin/quic-client-linux"
echo
