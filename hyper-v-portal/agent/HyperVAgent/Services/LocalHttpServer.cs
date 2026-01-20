using System;
using System.Collections.Generic;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;
using System.Diagnostics; // Process 클래스 사용을 위해 추가

namespace HyperVAgent.Services
{
    // ... (기존 클래스 선언 및 생성자 유지) ...
    public class LocalHttpServer
    {
        private readonly HttpListener _listener;
        private readonly int _port;
        private CancellationTokenSource? _cts;
        private Task? _listenerTask;

        public LocalHttpServer(int port)
        {
            _port = port;
            _listener = new HttpListener();
            _listener.Prefixes.Add($"http://localhost:{port}/");
            _listener.Prefixes.Add($"http://127.0.0.1:{port}/");
        }

        // ... (StartAsync, Stop, ProcessRequestAsync 등 기존 메소드 유지) ...
        public async Task StartAsync()
        {
            _cts = new CancellationTokenSource();
            _listener.Start();
            Logger.Info($"HTTP 서버 시작됨 (포트: {_port})");

            _listenerTask = Task.Run(async () =>
            {
                while (!_cts.Token.IsCancellationRequested)
                {
                    try
                    {
                        var context = await _listener.GetContextAsync();
                        _ = ProcessRequestAsync(context);
                    }
                    catch (HttpListenerException) when (_cts.Token.IsCancellationRequested)
                    {
                        break;
                    }
                    catch (Exception ex)
                    {
                        Logger.Error("HTTP 요청 처리 오류", ex);
                    }
                }
            }, _cts.Token);

            await Task.CompletedTask;
        }

        public void Stop()
        {
            _cts?.Cancel();
            _listener.Stop();
            QuicTunnelService.CloseAllTunnels();
            Logger.Info("HTTP 서버 중지됨");
        }

        private async Task ProcessRequestAsync(HttpListenerContext context)
        {
            var request = context.Request;
            var response = context.Response;

            response.Headers.Add("Access-Control-Allow-Origin", "*");
            response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
            response.Headers.Add("Access-Control-Allow-Headers", "Content-Type, Authorization");

            try
            {
                if (request.HttpMethod == "OPTIONS")
                {
                    response.StatusCode = 200;
                    response.Close();
                    return;
                }

                var path = request.Url?.AbsolutePath ?? "";
                Logger.Info($"요청: {request.HttpMethod} {path}");

                object? result = path switch
                {
                    "/api/status" => HandleStatus(),
                    "/api/connect/rdp" => await HandleRdpConnect(request),
                    "/api/connect/rdp-with-tunnel" => await HandleRdpWithTunnel(request),
                    "/api/tunnel/create" => await HandleCreateTunnel(request),
                    "/api/tunnel/list" => HandleListTunnels(),
                    "/api/tunnel/close" => await HandleCloseTunnel(request),
                    "/api/tunnel/close-all" => HandleCloseAllTunnels(),
                    "/api/credential/save" => await HandleSaveCredential(request),
                    "/api/credential/delete" => await HandleDeleteCredential(request),
                    _ => new { success = false, message = "Unknown endpoint" }
                };

                await SendJsonResponse(response, result);
            }
            catch (Exception ex)
            {
                Logger.Error("요청 처리 실패", ex);
                await SendJsonResponse(response, new { success = false, message = ex.Message }, 500);
            }
        }
        
        // ... (HandleStatus, HandleRdpConnect 등 기존 메소드 유지) ...
        private object HandleStatus()
        {
            var tunnels = QuicTunnelService.GetActiveTunnels();
            return new
            {
                success = true,
                data = new
                {
                    status = "running",
                    version = AutoUpdateService.CurrentVersion,
                    timestamp = DateTime.Now,
                    activeTunnels = tunnels.Count
                }
            };
        }

        private async Task<object> HandleRdpConnect(HttpListenerRequest request)
        {
            var body = await ReadRequestBody(request);
            var data = JsonConvert.DeserializeObject<RdpConnectRequest>(body);

            if (data == null)
                return new { success = false, message = "Invalid request body" };

            Logger.Info($"RDP 연결 요청: {data.Host}:{data.Port}");
            var connector = new RdpConnector();
            var result = await connector.ConnectRdp(data);
            return new { success = result.Success, message = result.Message };
        }

        // [핵심 수정] RDP 종료 감지 및 터널 종료 로직 추가
        private async Task<object> HandleRdpWithTunnel(HttpListenerRequest request)
        {
            var body = await ReadRequestBody(request);
            Logger.Info($"RDP with Tunnel 요청 수신: {body}");
            var data = JsonConvert.DeserializeObject<RdpWithTunnelRequest>(body);

            if (data == null)
                return new { success = false, message = "Invalid request body" };

            try
            {
                // QUIC 터널 정보가 있는 경우
                if (data.QuicTunnel != null && !string.IsNullOrEmpty(data.QuicTunnel.QuicHost))
                {
                    Logger.Info($"QUIC 터널 정보: Host={data.QuicTunnel.QuicHost}, Port={data.QuicTunnel.QuicPort}, Token길이={data.QuicTunnel.Token?.Length ?? 0}");
                    var canConnectDirectly = await NetworkDetector.ShouldConnectDirectlyAsync(data.Host, data.Port);

                    if (canConnectDirectly)
                    {
                        Logger.Info($"내부망 감지! 직접 RDP 연결: {data.Host}:{data.Port}");
                        var rdpRequest = new RdpConnectRequest
                        {
                            VmName = data.VmName,
                            Host = data.Host,
                            Port = data.Port,
                            Username = data.Username,
                            Password = data.Password,
                            Domain = data.Domain
                        };
                        var connector = new RdpConnector();
                        var result = await connector.ConnectRdp(rdpRequest);
                        return new { success = result.Success, message = result.Message, connectionType = "direct" };
                    }
                    else
                    {
                        Logger.Info($"외부망 감지! QUIC 터널을 통한 RDP 연결: {data.QuicTunnel.QuicHost}:{data.QuicTunnel.QuicPort} -> {data.Host}:{data.Port}");
                        var tunnelService = new QuicTunnelService();
                        var tunnelResult = await tunnelService.CreateTunnelAsync(
                            data.QuicTunnel.QuicHost,
                            data.QuicTunnel.QuicPort,
                            data.Host,
                            data.Port,
                            data.QuicTunnel.Token ?? ""
                        );

                        Logger.Info($"QUIC 터널 생성 결과: Success={tunnelResult.Success}, LocalPort={tunnelResult.LocalPort}, Message={tunnelResult.Message}");

                        if (!tunnelResult.Success)
                            return new { success = false, message = tunnelResult.Message };

                        Logger.Info($"RDP 연결 시작: 127.0.0.1:{tunnelResult.LocalPort}");
                        var rdpRequest = new RdpConnectRequest
                        {
                            VmName = data.VmName,
                            Host = "127.0.0.1",
                            Port = tunnelResult.LocalPort,
                            Username = data.Username,
                            Password = data.Password,
                            Domain = data.Domain
                        };
                        var rdpConnector = new RdpConnector();
                        var rdpResult = await rdpConnector.ConnectRdp(rdpRequest);
                        Logger.Info($"RDP 연결 결과: Success={rdpResult.Success}, Message={rdpResult.Message}");

                        // [추가] RDP 프로세스가 종료되면 터널도 닫는 백그라운드 작업 시작
                        if (rdpResult.Success && rdpResult.Process != null)
                        {
                            var rdpProcess = rdpResult.Process;
                            var localPort = tunnelResult.LocalPort;
                            
                            // HTTP 응답을 막지 않기 위해 별도 Task로 실행
                            _ = Task.Run(async () =>
                            {
                                try
                                {
                                    Logger.Info($"RDP 프로세스(PID: {rdpProcess.Id}) 종료 대기 중...");
                                    await rdpProcess.WaitForExitAsync();
                                    Logger.Info($"RDP 프로세스 종료됨. 터널(Port: {localPort})을 닫습니다.");
                                    
                                    // 터널 종료 (quic-client.exe 프로세스 킬)
                                    QuicTunnelService.CloseTunnel(localPort);
                                }
                                catch (Exception ex)
                                {
                                    Logger.Error($"RDP 종료 감지 중 오류: {ex.Message}");
                                    // 오류 발생 시에도 안전하게 터널 종료 시도
                                    QuicTunnelService.CloseTunnel(localPort);
                                }
                            });
                        }

                        return new
                        {
                            success = rdpResult.Success,
                            message = rdpResult.Message,
                            tunnelPort = tunnelResult.LocalPort,
                            connectionType = "quic-tunnel"
                        };
                    }
                }
                else
                {
                    // ... (기존 직접 연결 로직 유지) ...
                    Logger.Info($"직접 RDP 연결 요청: {data.Host}:{data.Port}");
                    var rdpRequest = new RdpConnectRequest
                    {
                        VmName = data.VmName,
                        Host = data.Host,
                        Port = data.Port,
                        Username = data.Username,
                        Password = data.Password,
                        Domain = data.Domain
                    };
                    var connector = new RdpConnector();
                    var result = await connector.ConnectRdp(rdpRequest);
                    return new { success = result.Success, message = result.Message, connectionType = "direct" };
                }
            }
            catch (Exception ex)
            {
                Logger.Error("RDP 연결 실패", ex);
                return new { success = false, message = ex.Message };
            }
        }
        
        // ... (나머지 메소드 및 DTO 클래스들은 기존과 동일하므로 유지) ...
        private async Task<object> HandleCreateTunnel(HttpListenerRequest request)
        {
            var body = await ReadRequestBody(request);
            var data = JsonConvert.DeserializeObject<CreateTunnelRequest>(body);

            if (data == null)
                return new { success = false, message = "Invalid request body" };

            var tunnelService = new QuicTunnelService();
            var result = await tunnelService.CreateTunnelAsync(
                data.QuicHost,
                data.QuicPort,
                data.TargetHost,
                data.TargetPort,
                data.Token ?? ""
            );

            return new
            {
                success = result.Success,
                message = result.Message,
                localPort = result.LocalPort,
                tunnelId = result.TunnelId
            };
        }

        private object HandleListTunnels()
        {
            var tunnels = QuicTunnelService.GetActiveTunnels();
            return new { success = true, data = tunnels };
        }

        private async Task<object> HandleCloseTunnel(HttpListenerRequest request)
        {
            var body = await ReadRequestBody(request);
            var data = JsonConvert.DeserializeObject<CloseTunnelRequest>(body);

            if (data == null || string.IsNullOrEmpty(data.TunnelId))
                return new { success = false, message = "Tunnel ID required" };

            // TunnelId를 localPort로 파싱
            if (!int.TryParse(data.TunnelId, out var localPort))
                return new { success = false, message = "Invalid Tunnel ID format" };

            var closed = QuicTunnelService.CloseTunnel(localPort);
            return new { success = closed, message = closed ? "Tunnel closed" : "Tunnel not found" };
        }

        private object HandleCloseAllTunnels()
        {
            QuicTunnelService.CloseAllTunnels();
            return new { success = true, message = "All tunnels closed" };
        }

        private async Task<object> HandleSaveCredential(HttpListenerRequest request)
        {
            var body = await ReadRequestBody(request);
            var data = JsonConvert.DeserializeObject<SaveCredentialRequest>(body);

            if (data == null || string.IsNullOrEmpty(data.VmId))
                return new { success = false, message = "Invalid request" };

            // Domain이 있으면 username에 포함
            var username = string.IsNullOrEmpty(data.Domain) 
                ? (data.Username ?? "") 
                : $"{data.Domain}\\{data.Username ?? ""}";
            
            var credManager = new CredentialManager();
            var success = credManager.SaveCredential(data.VmId, username, data.Password ?? "");
            return new { success, message = success ? "Credential saved" : "Failed to save credential" };
        }

        private async Task<object> HandleDeleteCredential(HttpListenerRequest request)
        {
            var body = await ReadRequestBody(request);
            var data = JsonConvert.DeserializeObject<DeleteCredentialRequest>(body);

            if (data == null || string.IsNullOrEmpty(data.VmId))
                return new { success = false, message = "VM ID required" };

            var credManager = new CredentialManager();
            var deleted = credManager.DeleteCredential(data.VmId);
            return new { success = deleted, message = deleted ? "Credential deleted" : "Credential not found" };
        }

        private async Task<string> ReadRequestBody(HttpListenerRequest request)
        {
            using var reader = new StreamReader(request.InputStream, request.ContentEncoding);
            return await reader.ReadToEndAsync();
        }

        private async Task SendJsonResponse(HttpListenerResponse response, object? data, int statusCode = 200)
        {
            response.StatusCode = statusCode;
            response.ContentType = "application/json; charset=utf-8";

            var json = JsonConvert.SerializeObject(data);
            var buffer = Encoding.UTF8.GetBytes(json);

            response.ContentLength64 = buffer.Length;
            await response.OutputStream.WriteAsync(buffer, 0, buffer.Length);
            response.Close();
        }
    }
    
    // ... (DTO 클래스들 기존 유지) ...
    public class RdpConnectRequest
    {
        // VM 이름(윈도우 RDP 창 제목으로 사용)
        public string? VmName { get; set; }
        public string Host { get; set; } = "";
        public int Port { get; set; } = 3389;
        public string? Username { get; set; }
        public string? Password { get; set; }
        public string? Domain { get; set; }
    }

    public class RdpWithTunnelRequest
    {
        // VM 이름(윈도우 RDP 창 제목으로 사용)
        public string? VmName { get; set; }
        public string Host { get; set; } = "";
        public int Port { get; set; } = 3389;
        public string? Username { get; set; }
        public string? Password { get; set; }
        public string? Domain { get; set; }
        public QuicTunnelRequestInfo? QuicTunnel { get; set; }
        public SshTunnelInfo? SshTunnel { get; set; } // 하위 호환성
    }

    public class QuicTunnelRequestInfo
    {
        public string QuicHost { get; set; } = "";
        public int QuicPort { get; set; } = 4433;
        public string? Token { get; set; }
    }

    public class SshTunnelInfo
    {
        public string SshHost { get; set; } = "";
        public int SshPort { get; set; } = 22;
        public string? SshUsername { get; set; }
        public string? SshPassword { get; set; }
    }

    public class CreateTunnelRequest
    {
        public string QuicHost { get; set; } = "";
        public int QuicPort { get; set; } = 4433;
        public string TargetHost { get; set; } = "";
        public int TargetPort { get; set; } = 3389;
        public string? Token { get; set; }
    }

    public class CloseTunnelRequest
    {
        public string TunnelId { get; set; } = "";
    }

    public class SaveCredentialRequest
    {
        public string VmId { get; set; } = "";
        public string? Username { get; set; }
        public string? Password { get; set; }
        public string? Domain { get; set; }
    }

    public class DeleteCredentialRequest
    {
        public string VmId { get; set; } = "";
    }
}