using System;

namespace HyperVService.Models
{
    public class VmInfo
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        public string State { get; set; } = ""; // e.g. Running, Off
        public string Status { get; set; } = ""; // e.g. Operating normally
        public long MemoryAssigned { get; set; }
        public int CPUUsage { get; set; }
        public string Uptime { get; set; } = "";
        public int Generation { get; set; }
        public DateTime CreationTime { get; set; }
        public bool HasGpu { get; set; } // [추가] GPU 할당 여부
    }
}