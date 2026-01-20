using System;
using System.IO;
using System.Net;
using System.Text;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Newtonsoft.Json;
using HyperVService.Models;

namespace HyperVService.Services
{
    public class HttpApiService : BackgroundService
    {
        private readonly ILogger<HttpApiService> _logger;
        private readonly IHyperVManager _hyperVManager;
        private readonly SessionManager _sessionManager;
        private readonly HttpListener _listener;
        private const int Port = 5100;

        public HttpApiService(
            ILogger<HttpApiService> logger,
            IHyperVManager hyperVManager,
            SessionManager sessionManager)
        {
            _logger = logger;
            _hyperVManager = hyperVManager;
            _sessionManager = sessionManager;
            _listener = new HttpListener();
            _listener.Prefixes.Add($"http://*:{Port}/");
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            try
            {
                _listener.Start();
                _logger.LogInformation($"HTTP API Server started on port {Port}");

                while (!stoppingToken.IsCancellationRequested)
                {
                    try
                    {
                        var context = await _listener.GetContextAsync();
                        _ = HandleRequestAsync(context);
                    }
                    catch (HttpListenerException) when (stoppingToken.IsCancellationRequested)
                    {
                        break;
                    }
                    catch (Exception ex)
                    {
                        _logger.LogError(ex, "Error accepting connection");
                    }
                }
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Failed to start HTTP API Server");
            }
            finally
            {
                if (_listener.IsListening)
                    _listener.Stop();
            }
        }

        private async Task HandleRequestAsync(HttpListenerContext context)
        {
            var request = context.Request;
            var response = context.Response;
            
            // CORS 설정
            response.Headers.Add("Access-Control-Allow-Origin", "*");
            response.Headers.Add("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
            response.Headers.Add("Access-Control-Allow-Headers", "Content-Type");

            if (request.HttpMethod == "OPTIONS")
            {
                response.StatusCode = 200;
                response.Close();
                return;
            }

            try
            {
                var path = request.Url?.AbsolutePath.ToLower();
                object result = null;

                switch (path)
                {
                    case "/status":
                        result = ApiResponse.Ok("Running");
                        break;

                    // [추가] 백엔드(/health) 호환성을 위해 추가
                    case "/health":
                        result = ApiResponse.Ok("Healthy");
                        break;
                    
                    case "/api/server/register":
                        result = await HandleRegisterServer(request);
                        break;

                    case "/api/server/remove":
                        result = await HandleRemoveServer(request);
                        break;

                    case "/api/server/test":
                        result = await HandleTestConnection(request);
                        break;

                    case "/api/server/resources":
                        result = await HandleGetResources(request);
                        break;

                    case "/api/vm/list":
                        result = await HandleGetVMs(request);
                        break;

                    case "/api/vm/detail":
                        result = await HandleGetVM(request);
                        break;

                    case "/api/vm/start":
                        result = await HandleVmAction(request, _hyperVManager.StartVMAsync);
                        break;

                    case "/api/vm/stop":
                        result = await HandleVmAction(request, _hyperVManager.StopVMAsync);
                        break;

                    case "/api/vm/forcestop":
                        result = await HandleVmAction(request, _hyperVManager.ForceStopVMAsync);
                        break;

                    case "/api/vm/restart":
                        result = await HandleVmAction(request, _hyperVManager.RestartVMAsync);
                        break;
                    
                    case "/api/vm/network":
                        result = await HandleGetVmNetwork(request);
                        break;

                    case "/api/snapshot/list":
                        result = await HandleGetSnapshots(request);
                        break;

                    case "/api/snapshot/create":
                        result = await HandleCreateSnapshot(request);
                        break;

                    case "/api/snapshot/restore":
                        result = await HandleSnapshotAction(request, _hyperVManager.RestoreSnapshotAsync);
                        break;

                    case "/api/snapshot/delete":
                        result = await HandleSnapshotAction(request, _hyperVManager.DeleteSnapshotAsync);
                        break;
                    
                    case "/api/cache/clear":
                        result = HandleClearCache(request);
                        break;

                    default:
                        response.StatusCode = 404;
                        result = ApiResponse.Error("Endpoint not found");
                        break;
                }

                await SendResponseAsync(response, result);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Error handling request");
                await SendResponseAsync(response, ApiResponse.Error(ex.Message), 500);
            }
        }

        private async Task<object> HandleRegisterServer(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<RegisterServerRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            _sessionManager.RegisterServer(data.ServerId, data.Config);
            return ApiResponse.Ok("Server registered");
        }

        private async Task<object> HandleRemoveServer(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request); // ServerId만 필요하므로 재사용
            if (data == null) return ApiResponse.Error("Invalid body");

            _sessionManager.RemoveServer(data.ServerId);
            return ApiResponse.Ok("Server removed");
        }

        private async Task<object> HandleTestConnection(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var connected = await _hyperVManager.TestConnectionAsync(data.ServerId);
            // [수정] bool -> ConnectionTestResult 변환
            return ApiResponse<ConnectionTestResult>.Ok(new ConnectionTestResult 
            { 
                Connected = connected, 
                Message = connected ? "Connected" : "Failed to connect" 
            });
        }

        private async Task<object> HandleGetResources(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var resources = await _hyperVManager.GetServerResourcesAsync(data.ServerId);
            if (resources == null) return ApiResponse.Error("Failed to get resources");

            return ApiResponse<ServerResources>.Ok(resources);
        }

        private async Task<object> HandleGetVMs(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var vms = await _hyperVManager.GetVMsAsync(data.ServerId);
            return ApiResponse<object>.Ok(vms);
        }

        private async Task<object> HandleGetVM(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var vm = await _hyperVManager.GetVMAsync(data.ServerId, data.VmId);
            if (vm == null) return ApiResponse.Error("VM not found");

            return ApiResponse<object>.Ok(vm);
        }

        private async Task<object> HandleVmAction(HttpListenerRequest request, Func<int, string, Task<bool>> action)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var success = await action(data.ServerId, data.VmId);
            return success ? ApiResponse.Ok("Action completed") : ApiResponse.Error("Action failed");
        }

        private async Task<object> HandleGetVmNetwork(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            // [수정] object -> VmNetworkInfo 변환 (JSON 역직렬화 활용)
            var resultObj = await _hyperVManager.GetVMNetworkInfoAsync(data.ServerId, data.VmId);
            if (resultObj == null) return ApiResponse.Error("Network info not available");

            // resultObj가 이미 적절한 객체라면 그대로 반환
            return ApiResponse<object>.Ok(resultObj);
        }

        private async Task<object> HandleGetSnapshots(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<VmActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var snapshots = await _hyperVManager.GetSnapshotsAsync(data.ServerId, data.VmId);
            return ApiResponse<object>.Ok(snapshots);
        }

        private async Task<object> HandleCreateSnapshot(HttpListenerRequest request)
        {
            var data = await ReadBodyAsync<CreateSnapshotRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var success = await _hyperVManager.CreateSnapshotAsync(data.ServerId, data.VmId, data.Name);
            // [수정] bool 처리
            return success ? ApiResponse.Ok("Snapshot created") : ApiResponse.Error("Failed to create snapshot");
        }

        private async Task<object> HandleSnapshotAction(HttpListenerRequest request, Func<int, string, string, Task<bool>> action)
        {
            var data = await ReadBodyAsync<SnapshotActionRequest>(request);
            if (data == null) return ApiResponse.Error("Invalid body");

            var success = await action(data.ServerId, data.VmId, data.SnapshotId);
            return success ? ApiResponse.Ok("Action completed") : ApiResponse.Error("Action failed");
        }

        private object HandleClearCache(HttpListenerRequest request)
        {
            // [참고] 전체 캐시 삭제는 지원하지 않는 경우 개별 삭제 유도
            // _sessionManager.InvalidateAllCache(); 
            return ApiResponse.Ok("Cache cleared (not implemented)");
        }

        private async Task<T?> ReadBodyAsync<T>(HttpListenerRequest request)
        {
            if (!request.HasEntityBody) return default;
            using var reader = new StreamReader(request.InputStream, request.ContentEncoding);
            var body = await reader.ReadToEndAsync();
            return JsonConvert.DeserializeObject<T>(body);
        }

        private async Task SendResponseAsync(HttpListenerResponse response, object result, int statusCode = 200)
        {
            response.StatusCode = statusCode;
            response.ContentType = "application/json";
            
            var json = JsonConvert.SerializeObject(result);
            var buffer = Encoding.UTF8.GetBytes(json);
            
            response.ContentLength64 = buffer.Length;
            await response.OutputStream.WriteAsync(buffer, 0, buffer.Length);
            response.Close();
        }
    }
}