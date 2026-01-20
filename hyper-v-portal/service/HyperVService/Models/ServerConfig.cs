using System.Collections.Generic;

namespace HyperVService.Models
{
    public class ServerConfig
    {
        public string Host { get; set; } = "localhost";
        public int Port { get; set; } = 5985;
        public string Username { get; set; } = "";
        public string Password { get; set; } = "";
        public bool UseSsl { get; set; } = false;
    }

    public class ServerResources
    {
        public double CpuUsage { get; set; }
        public int CpuCores { get; set; }
        public int CpuThreads { get; set; }
        public long MemoryTotal { get; set; }
        public long MemoryUsed { get; set; }
        public double MemoryUsage { get; set; }
        public string Uptime { get; set; } = "";
        public List<DiskInfo> Disks { get; set; } = new();
    }

    public class DiskInfo
    {
        public string Letter { get; set; } = "";
        public long Total { get; set; }
        public long Used { get; set; }
        public double Usage { get; set; }
    }
}