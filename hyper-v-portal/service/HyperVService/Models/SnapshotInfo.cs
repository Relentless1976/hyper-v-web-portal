using System;

namespace HyperVService.Models
{
    public class SnapshotInfo
    {
        public string Id { get; set; } = "";
        public string Name { get; set; } = "";
        public DateTime CreationTime { get; set; }
        public string ParentSnapshotId { get; set; } = "";
    }
}
