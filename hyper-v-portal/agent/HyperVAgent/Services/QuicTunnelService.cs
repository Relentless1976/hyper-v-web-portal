using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace HyperVAgent.Services
{
    /// <summary>
    /// QUIC 터널링 서비스 - 외부 quic-client.exe 프로세스 래퍼
    /// 수정된 Go 기반 클라이언트를 사용하여 안정적인 연결(MTU/KeepAlive 패치 적용) 제공
    /// </summary>
    public class QuicTunnelService : IDisposable
    {
        private Process? _clientProcess;
        private readonly object _lock = new object();
        private bool _disposed = false;

        // 활성 터널 관리 (로컬 포트 -> 터널 정보)
        private static readonly Dictionary<int, QuicTunnelInfo> _activeTunnels = new Dictionary<int, QuicTunnelInfo>();
        private static int _nextLocalPort = 13389;

        /// <summary>
        /// QUIC 지원 여부 확인 (Go 바이너리 사용 시 OS 제약 없음)
        /// </summary>
        public static bool IsQuicSupported()
        {
            return true; // Go 클라이언트는 사용자 모드 UDP를 사용하므로 모든 OS 지원
        }

        public static string GetQuicNotSupportedReason()
        {
            return "";
        }

        /// <summary>
        /// QUIC 터널 생성 (간단한 인터페이스)
        /// </summary>
        public async Task<TunnelResult> CreateTunnelAsync(
            string quicHost,
            int quicPort,
            string targetHost,
            int targetPort,
            string token)
        {
            string quicServerAddress = $"{quicHost}:{quicPort}";
            return await CreateTunnel(quicServerAddress, token, 0, targetHost, $"{targetHost}:{targetPort}");
        }

        /// <summary>
        /// QUIC 터널 생성 (quic-client.exe 실행)
        /// </summary>
        public async Task<TunnelResult> CreateTunnel(
            string quicServerAddress,
            string token,
            int serverId,
            string vmId,
            string vmName)
        {
            try
            {
                Logger.Info($"QUIC 터널 프로세스 시작 요청: Server={quicServerAddress}, VM={vmName}");

                // 1. quic-client.exe 경로 확인
                string clientExePath = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "quic-client.exe");
                if (!File.Exists(clientExePath))
                {
                    // 개발 환경 등을 고려해 상위 폴더도 검색 가능하지만, 배포 기준으로는 현재 폴더
                    return new TunnelResult
                    {
                        Success = false,
                        Message = $"quic-client.exe 파일을 찾을 수 없습니다. 경로: {clientExePath}"
                    };
                }

                // 2. 로컬 포트 할당
                int localPort;
                lock (_lock)
                {
                    localPort = GetAvailablePort();
                }

                // 3. 프로세스 인자 구성
                // usage: quic-client.exe -s <server> -t <token> --server-id <id> --vm-id <uuid> -l <listen>
                var argsBuilder = new StringBuilder();
                argsBuilder.Append($"-s \"{quicServerAddress}\" ");
                argsBuilder.Append($"-t \"{token}\" ");
                argsBuilder.Append($"--server-id {serverId} ");
                argsBuilder.Append($"--vm-id \"{vmId}\" ");
                argsBuilder.Append($"-l 127.0.0.1:{localPort} ");
                argsBuilder.Append("-v"); // 상세 로그

                var startInfo = new ProcessStartInfo
                {
                    FileName = clientExePath,
                    Arguments = argsBuilder.ToString(),
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true,
                    CreateNoWindow = true,
                    StandardOutputEncoding = Encoding.UTF8,
                    StandardErrorEncoding = Encoding.UTF8
                };

                // 4. 프로세스 실행
                _clientProcess = new Process { StartInfo = startInfo };
                
                // 로그 리다이렉션
                _clientProcess.OutputDataReceived += (s, e) => { if (e.Data != null) Logger.Debug($"[QUIC-Client] {e.Data}"); };
                _clientProcess.ErrorDataReceived += (s, e) => { if (e.Data != null) Logger.Warning($"[QUIC-Client Error] {e.Data}"); };

                if (!_clientProcess.Start())
                {
                    return new TunnelResult { Success = false, Message = "quic-client.exe 프로세스를 시작할 수 없습니다." };
                }

                _clientProcess.BeginOutputReadLine();
                _clientProcess.BeginErrorReadLine();

                Logger.Info($"QUIC 클라이언트 실행됨 (PID: {_clientProcess.Id}), 로컬 포트: {localPort}");

                // 5. 연결 대기 (프로세스가 죽지 않고 포트가 열릴 때까지 잠시 대기)
                // Go 클라이언트가 초기화되고 연결을 맺는 시간을 줌
                bool portOpened = await WaitForPortAsync(localPort, 5000); // 5초 대기

                if (_clientProcess.HasExited)
                {
                    return new TunnelResult 
                    { 
                        Success = false, 
                        Message = $"QUIC 클라이언트가 즉시 종료되었습니다. 로그를 확인하세요." 
                    };
                }

                if (!portOpened)
                {
                    // 포트가 안 열렸지만 프로세스는 살아있음 -> 연결 중이거나 타임아웃
                    // 일단 성공으로 간주하되 경고, 실제 RDP 접속 시도 시 알게 됨
                    Logger.Warning($"경고: 로컬 포트 {localPort}가 아직 감지되지 않았습니다.");
                }

                // 6. 활성 터널 등록
                lock (_activeTunnels)
                {
                    _activeTunnels[localPort] = new QuicTunnelInfo
                    {
                        LocalPort = localPort,
                        QuicServer = quicServerAddress,
                        ServerId = serverId,
                        VmId = vmId,
                        VmName = vmName,
                        CreatedAt = DateTime.Now,
                        Service = this
                    };
                }

                return new TunnelResult
                {
                    Success = true,
                    LocalPort = localPort,
                    Message = "QUIC 터널이 준비되었습니다."
                };
            }
            catch (Exception ex)
            {
                Logger.Error($"QUIC 터널 생성 실패: {ex.Message}", ex);
                CloseTunnel();
                return new TunnelResult { Success = false, Message = ex.Message };
            }
        }

        /// <summary>
        /// 포트가 열릴 때까지 대기
        /// </summary>
        private async Task<bool> WaitForPortAsync(int port, int timeoutMs)
        {
            var sw = Stopwatch.StartNew();
            while (sw.ElapsedMilliseconds < timeoutMs)
            {
                try
                {
                    using (var client = new TcpClient())
                    {
                        var connectTask = client.ConnectAsync("127.0.0.1", port);
                        if (await Task.WhenAny(connectTask, Task.Delay(100)) == connectTask)
                        {
                            // 연결 성공
                            return true;
                        }
                    }
                }
                catch
                {
                    // 재시도
                }
                await Task.Delay(200);
                if (_clientProcess != null && _clientProcess.HasExited) return false;
            }
            return false;
        }

        /// <summary>
        /// 사용 가능한 로컬 포트 찾기
        /// </summary>
        private int GetAvailablePort()
        {
            lock (_lock)
            {
                for (int i = 0; i < 100; i++) // 최대 100번 시도
                {
                    int port = _nextLocalPort++;
                    if (_nextLocalPort > 60000) _nextLocalPort = 13389;

                    try
                    {
                        var listener = new TcpListener(IPAddress.Loopback, port);
                        listener.Start();
                        listener.Stop();
                        return port;
                    }
                    catch
                    {
                        continue;
                    }
                }
                throw new Exception("사용 가능한 로컬 포트를 찾을 수 없습니다.");
            }
        }

        /// <summary>
        /// 터널 종료
        /// </summary>
        public void CloseTunnel()
        {
            try
            {
                if (_clientProcess != null && !_clientProcess.HasExited)
                {
                    Logger.Info($"QUIC 프로세스 종료 중 (PID: {_clientProcess.Id})");
                    _clientProcess.Kill(true); // 트리 전체 종료
                    _clientProcess.WaitForExit(1000);
                }
                _clientProcess?.Dispose();
                _clientProcess = null;
            }
            catch (Exception ex)
            {
                Logger.Warning($"터널 종료 중 오류: {ex.Message}");
            }
        }

        /// <summary>
        /// 활성 터널 목록 조회
        /// </summary>
        public static List<QuicTunnelInfo> GetActiveTunnels()
        {
            lock (_activeTunnels)
            {
                return new List<QuicTunnelInfo>(_activeTunnels.Values);
            }
        }

        /// <summary>
        /// 특정 터널 종료
        /// </summary>
        public static bool CloseTunnel(int localPort)
        {
            lock (_activeTunnels)
            {
                if (_activeTunnels.TryGetValue(localPort, out var tunnelInfo))
                {
                    tunnelInfo.Service?.Dispose();
                    _activeTunnels.Remove(localPort);
                    return true;
                }
            }
            return false;
        }

        /// <summary>
        /// 모든 터널 종료
        /// </summary>
        public static void CloseAllTunnels()
        {
            lock (_activeTunnels)
            {
                foreach (var tunnel in _activeTunnels.Values)
                {
                    tunnel.Service?.Dispose();
                }
                _activeTunnels.Clear();
            }
            Logger.Info("모든 QUIC 터널 종료됨");
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            CloseTunnel();
        }
    }

    // [중요] 아래 DTO 클래스들이 누락되어 오류가 발생했었습니다.
    public class QuicTunnelInfo
    {
        public int LocalPort { get; set; }
        public string QuicServer { get; set; } = "";
        public int ServerId { get; set; }
        public string VmId { get; set; } = "";
        public string VmName { get; set; } = "";
        public DateTime CreatedAt { get; set; }
        public QuicTunnelService? Service { get; set; }
    }

    public class TunnelResult
    {
        public bool Success { get; set; }
        public int LocalPort { get; set; }
        public string Message { get; set; } = "";
        public string TunnelId { get; set; } = "";
    }

    public class QuicTunnelRequest
    {
        public string QuicServer { get; set; } = "";
        public string Token { get; set; } = "";
        public int ServerId { get; set; }
        public string VmId { get; set; } = "";
        public string VmName { get; set; } = "";
    }
}