using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Threading;
using System.Threading.Tasks;
using Newtonsoft.Json;

namespace HyperVAgent.Services
{
    public class AutoUpdateService
    {
        private static readonly HttpClient _httpClient = new HttpClient();
        private readonly string _serverBaseUrl;
        private readonly int _checkIntervalSeconds;
        private readonly bool _autoUpdate;
        private CancellationTokenSource? _cts;
        private Task? _checkTask;

        public static string CurrentVersion => "1.2.0";

        public event EventHandler<UpdateAvailableEventArgs>? UpdateAvailable;

        public AutoUpdateService(string serverBaseUrl, bool autoUpdate = true, int checkIntervalSeconds = 3600)
        {
            _serverBaseUrl = serverBaseUrl.TrimEnd('/');
            _autoUpdate = autoUpdate;
            _checkIntervalSeconds = checkIntervalSeconds;
        }

        public void StartPeriodicCheck()
        {
            if (!_autoUpdate)
            {
                Logger.Info("자동 업데이트가 비활성화되어 있습니다.");
                return;
            }

            _cts = new CancellationTokenSource();
            _checkTask = Task.Run(async () =>
            {
                // 시작 후 10초 대기 후 첫 체크
                await Task.Delay(10000, _cts.Token);

                while (!_cts.Token.IsCancellationRequested)
                {
                    try
                    {
                        await CheckForUpdatesAsync();
                    }
                    catch (Exception ex)
                    {
                        Logger.Error("업데이트 확인 실패", ex);
                    }

                    await Task.Delay(_checkIntervalSeconds * 1000, _cts.Token);
                }
            }, _cts.Token);

            Logger.Info($"자동 업데이트 체크 시작 (간격: {_checkIntervalSeconds}초)");
        }

        public void Stop()
        {
            _cts?.Cancel();
            Logger.Info("자동 업데이트 체크 중지");
        }

        public async Task<UpdateCheckResult> CheckForUpdatesAsync()
        {
            try
            {
                var url = $"{_serverBaseUrl}/api/v1/agent/version";
                Logger.Info($"업데이트 확인 중: {url}");

                var response = await _httpClient.GetStringAsync(url);
                var result = JsonConvert.DeserializeObject<VersionResponse>(response);

                if (result?.Data == null)
                {
                    return new UpdateCheckResult { HasUpdate = false, Message = "버전 정보를 가져올 수 없습니다." };
                }

                var serverVersion = new Version(result.Data.Version);
                var currentVersion = new Version(CurrentVersion);

                if (serverVersion > currentVersion)
                {
                    Logger.Info($"새 버전 발견: {result.Data.Version} (현재: {CurrentVersion})");
                    
                    UpdateAvailable?.Invoke(this, new UpdateAvailableEventArgs
                    {
                        NewVersion = result.Data.Version,
                        CurrentVersion = CurrentVersion,
                        DownloadUrl = result.Data.DownloadUrl,
                        ReleaseNotes = result.Data.ReleaseNotes
                    });

                    return new UpdateCheckResult
                    {
                        HasUpdate = true,
                        NewVersion = result.Data.Version,
                        DownloadUrl = result.Data.DownloadUrl,
                        ReleaseNotes = result.Data.ReleaseNotes,
                        Message = $"새 버전 {result.Data.Version}이 있습니다."
                    };
                }

                Logger.Info($"최신 버전입니다. (현재: {CurrentVersion})");
                return new UpdateCheckResult { HasUpdate = false, Message = "최신 버전입니다." };
            }
            catch (Exception ex)
            {
                Logger.Error("업데이트 확인 실패", ex);
                return new UpdateCheckResult { HasUpdate = false, Message = $"업데이트 확인 실패: {ex.Message}" };
            }
        }

        public async Task<bool> DownloadAndInstallUpdateAsync(string downloadUrl)
        {
            try
            {
                Logger.Info($"업데이트 다운로드 시작: {downloadUrl}");

                // 임시 파일 경로
                var tempPath = Path.Combine(Path.GetTempPath(), "HyperVAgent_Update.exe");

                // 다운로드
                var response = await _httpClient.GetAsync(downloadUrl);
                response.EnsureSuccessStatusCode();

                using (var fileStream = File.Create(tempPath))
                {
                    await response.Content.CopyToAsync(fileStream);
                }

                Logger.Info($"다운로드 완료: {tempPath}");

                // 업데이트 스크립트 생성 및 실행
                var batchPath = Path.Combine(Path.GetTempPath(), "update_agent.bat");
                var currentExePath = Process.GetCurrentProcess().MainModule?.FileName ?? "";
                var currentDir = Path.GetDirectoryName(currentExePath) ?? "";

                var batchContent = $@"@echo off
timeout /t 2 /nobreak >nul
taskkill /f /im HyperVAgent.exe >nul 2>&1
timeout /t 1 /nobreak >nul
copy /y ""{tempPath}"" ""{currentExePath}""
start """" ""{currentExePath}""
del ""{tempPath}""
del ""%~f0""
";
                File.WriteAllText(batchPath, batchContent);

                // 배치 파일 실행
                Process.Start(new ProcessStartInfo
                {
                    FileName = batchPath,
                    WindowStyle = ProcessWindowStyle.Hidden,
                    CreateNoWindow = true
                });

                Logger.Info("업데이트 설치 시작, 프로그램을 종료합니다.");
                return true;
            }
            catch (Exception ex)
            {
                Logger.Error("업데이트 설치 실패", ex);
                return false;
            }
        }
    }

    public class UpdateCheckResult
    {
        public bool HasUpdate { get; set; }
        public string? NewVersion { get; set; }
        public string? DownloadUrl { get; set; }
        public string? ReleaseNotes { get; set; }
        public string? Message { get; set; }
    }

    public class UpdateAvailableEventArgs : EventArgs
    {
        public string NewVersion { get; set; } = "";
        public string CurrentVersion { get; set; } = "";
        public string? DownloadUrl { get; set; }
        public string? ReleaseNotes { get; set; }
    }

    public class VersionResponse
    {
        public bool Success { get; set; }
        public VersionData? Data { get; set; }
    }

    public class VersionData
    {
        public string Version { get; set; } = "";
        public string DownloadUrl { get; set; } = "";
        public string? ReleaseNotes { get; set; }
    }
}
