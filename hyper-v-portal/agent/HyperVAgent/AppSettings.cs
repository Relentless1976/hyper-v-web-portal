using System;
using System.IO;
using Newtonsoft.Json;

namespace HyperVAgent
{
    public class AppSettings
    {
        public ApiServerSettings ApiServer { get; set; } = new();
        public AgentSettings Agent { get; set; } = new();
        public ConnectionSettings Connection { get; set; } = new();

        private static string AppDataFolder
        {
            get
            {
                var folder = Path.Combine(
                    Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                    "HyperVAgent");
                if (!Directory.Exists(folder))
                {
                    Directory.CreateDirectory(folder);
                }
                return folder;
            }
        }

        private static string SettingsPath => Path.Combine(AppDataFolder, "appsettings.json");

        public static AppSettings Load()
        {
            try
            {
                if (File.Exists(SettingsPath))
                {
                    var json = File.ReadAllText(SettingsPath);
                    return JsonConvert.DeserializeObject<AppSettings>(json) ?? new AppSettings();
                }
            }
            catch (Exception ex)
            {
                Logger.Error($"설정 로드 실패: {ex.Message}");
            }
            return new AppSettings();
        }

        public void Save()
        {
            try
            {
                var json = JsonConvert.SerializeObject(this, Formatting.Indented);
                File.WriteAllText(SettingsPath, json);
            }
            catch (Exception ex)
            {
                Logger.Error($"설정 저장 실패: {ex.Message}");
            }
        }
    }

    public class ApiServerSettings
    {
        public string BaseUrl { get; set; } = "http://localhost:4000";
        public string WebSocketUrl { get; set; } = "ws://localhost:4000";
    }

    public class AgentSettings
    {
        public int Port { get; set; } = 23847;
        public bool AutoStart { get; set; } = true;
        public bool MinimizeToTray { get; set; } = true;
        public bool AutoUpdate { get; set; } = true;
        public int UpdateCheckInterval { get; set; } = 3600; // 1시간
    }

    public class ConnectionSettings
    {
        public bool UseCredentialManager { get; set; } = true;
        public bool DeleteRdpAfterConnect { get; set; } = true;
        public int RdpTimeout { get; set; } = 5000;
    }
}
