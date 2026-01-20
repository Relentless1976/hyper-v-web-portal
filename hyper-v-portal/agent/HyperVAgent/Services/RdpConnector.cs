using System;
using System.Diagnostics;
using System.IO;
using System.Text;
using System.Threading.Tasks;

namespace HyperVAgent.Services
{
    public class RdpConnector
    {
        private readonly AppSettings _settings;

        public RdpConnector()
        {
            _settings = AppSettings.Load();
        }

        /// <summary>
        /// RDP 연결 (원격 데스크톱)
        /// </summary>
        public async Task<ConnectResult> ConnectRdp(RdpConnectRequest request)
        {
            try
            {
                // 자격 증명 저장
                if (_settings.Connection.UseCredentialManager && 
                    !string.IsNullOrEmpty(request.Username) && 
                    !string.IsNullOrEmpty(request.Password))
                {
                    var credManager = new CredentialManager();
                    credManager.SaveCredential($"TERMSRV/{request.Host}", request.Username, request.Password);
                }

                // RDP 파일 생성
                var rdpContent = GenerateRdpContent(request);
                // RDP 창 제목을 VM 이름으로 보이게 하기 위해 파일명을 VM 이름으로 생성
                // (mstsc.exe는 .rdp 파일로 실행 시 창/작업표시줄 제목에 파일명을 사용하는 경우가 많음)
                var rdpPath = await CreateTempRdpFile(rdpContent, request.VmName ?? request.Host);

                // mstsc.exe 실행
                var startInfo = new ProcessStartInfo
                {
                    FileName = "mstsc.exe",
                    Arguments = $"\"{rdpPath}\"",
                    UseShellExecute = true // 실행 후 프로세스 핸들을 얻기 위해 true 유지 (OS 셸 통해 실행)
                };

                // [수정] 프로세스 객체 획득
                var process = Process.Start(startInfo);
                Logger.Info($"RDP 연결 시작: {request.Host}:{request.Port}");

                // RDP 파일 삭제 (지연 후)
                if (_settings.Connection.DeleteRdpAfterConnect)
                {
                    _ = DeleteRdpFileDelayed(rdpPath, _settings.Connection.RdpTimeout);
                }

                // [수정] 성공 시 실행된 프로세스 정보 반환
                return new ConnectResult 
                { 
                    Success = true, 
                    Message = "원격 데스크톱 연결이 시작되었습니다.",
                    Process = process 
                };
            }
            catch (Exception ex)
            {
                Logger.Error("RDP 연결 실패", ex);
                return new ConnectResult { Success = false, Message = ex.Message };
            }
        }

        // ... (GenerateRdpContent, CreateTempRdpFile, DeleteRdpFileDelayed 메소드는 기존과 동일하므로 유지) ...
        
        /// <summary>
        /// RDP 파일 내용 생성
        /// </summary>
        private string GenerateRdpContent(RdpConnectRequest request)
        {
            var sb = new StringBuilder();
            sb.AppendLine($"full address:s:{request.Host}:{request.Port}");
            sb.AppendLine("prompt for credentials:i:0");
            sb.AppendLine("administrative session:i:1");
            sb.AppendLine("enablecredsspsupport:i:1");
            sb.AppendLine("use multimon:i:0");
            sb.AppendLine("desktopwidth:i:1920");
            sb.AppendLine("desktopheight:i:1080");
            sb.AppendLine("session bpp:i:32");
            sb.AppendLine("audiomode:i:0");
            sb.AppendLine("audiocapturemode:i:1");
            sb.AppendLine("videoplaybackmode:i:1");
            sb.AppendLine("redirectclipboard:i:1");
            sb.AppendLine("redirectprinters:i:1");
            sb.AppendLine("redirectsmartcards:i:0");
            sb.AppendLine("redirectcomports:i:0");
            sb.AppendLine("redirectposdevices:i:0");
            sb.AppendLine("drivestoredirect:s:*");
            sb.AppendLine("devicestoredirect:s:*");
            sb.AppendLine("camerastoredirect:s:*");
            sb.AppendLine("autoreconnection enabled:i:1");
            sb.AppendLine("authentication level:i:2");
            sb.AppendLine("negotiate security layer:i:1");
            sb.AppendLine("networkautodetect:i:1");
            sb.AppendLine("bandwidthautodetect:i:1");

            if (!string.IsNullOrEmpty(request.Username))
            {
                var fullUsername = string.IsNullOrEmpty(request.Domain) 
                    ? request.Username 
                    : $"{request.Domain}\\{request.Username}";
                sb.AppendLine($"username:s:{fullUsername}");
            }

            return sb.ToString();
        }

        /// <summary>
        /// 임시 RDP 파일 생성
        /// </summary>
        private async Task<string> CreateTempRdpFile(string content, string preferredName)
        {
            var tempDir = Path.Combine(Path.GetTempPath(), "HyperVAgent");
            if (!Directory.Exists(tempDir))
            {
                Directory.CreateDirectory(tempDir);
            }

            var safeName = SanitizeFileName(preferredName);
            // 요구사항: RDP 창 제목 = VM 이름. 따라서 GUID 등을 파일명에 붙이지 않음.
            var fileName = $"{safeName}.rdp";
            var filePath = Path.Combine(tempDir, fileName);

            await File.WriteAllTextAsync(filePath, content, Encoding.UTF8);
            Logger.Debug($"RDP 파일 생성됨: {filePath}");

            return filePath;
        }

        /// <summary>
        /// Windows 파일명에 사용할 수 없는 문자를 제거/대체
        /// </summary>
        private static string SanitizeFileName(string name)
        {
            if (string.IsNullOrWhiteSpace(name))
                return "RDP";

            var trimmed = name.Trim();
            var invalid = Path.GetInvalidFileNameChars();
            var sb = new StringBuilder(trimmed.Length);
            foreach (var ch in trimmed)
            {
                sb.Append(Array.IndexOf(invalid, ch) >= 0 ? '_' : ch);
            }

            var result = sb.ToString();
            // 너무 긴 이름은 mstsc/파일시스템에서 문제될 수 있으니 제한
            if (result.Length > 80)
                result = result.Substring(0, 80);

            // 끝 공백/점은 Windows에서 문제가 될 수 있음
            result = result.Trim().TrimEnd('.');

            return string.IsNullOrWhiteSpace(result) ? "RDP" : result;
        }

        /// <summary>
        /// 지연 후 RDP 파일 삭제
        /// </summary>
        private async Task DeleteRdpFileDelayed(string filePath, int delayMs)
        {
            await Task.Delay(delayMs);

            try
            {
                if (File.Exists(filePath))
                {
                    File.Delete(filePath);
                    Logger.Debug($"RDP 파일 삭제됨: {filePath}");
                }
            }
            catch (Exception ex)
            {
                Logger.Warning($"RDP 파일 삭제 실패: {filePath} - {ex.Message}");
            }
        }
    }

    public class ConnectResult
    {
        public bool Success { get; set; }
        public string Message { get; set; } = "";
        
        // [추가] 실행된 RDP 프로세스
        public Process? Process { get; set; }
    }
}