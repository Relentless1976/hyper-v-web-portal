using System;
using System.Collections.Generic;
using System.Linq;
using System.Management.Automation;
using System.Threading.Tasks;
using HyperVService.Models;
using Newtonsoft.Json;

namespace HyperVService.Services
{
    public interface IHyperVManager
    {
        Task<bool> TestConnectionAsync(int serverId);
        Task<ServerResources?> GetServerResourcesAsync(int serverId);
        Task<List<VmInfo>> GetVMsAsync(int serverId);
        Task<VmInfo?> GetVMAsync(int serverId, string vmId);
        Task<List<SnapshotInfo>> GetSnapshotsAsync(int serverId, string vmId);
        
        Task<bool> StartVMAsync(int serverId, string vmId);
        Task<bool> StopVMAsync(int serverId, string vmId);
        Task<bool> ForceStopVMAsync(int serverId, string vmId);
        Task<bool> RestartVMAsync(int serverId, string vmId);
        
        Task<object?> GetVMNetworkInfoAsync(int serverId, string vmId);

        Task<bool> CreateSnapshotAsync(int serverId, string vmId, string name);
        Task<bool> RestoreSnapshotAsync(int serverId, string vmId, string snapshotId);
        Task<bool> DeleteSnapshotAsync(int serverId, string vmId, string snapshotId);
    }

    public class HyperVManager : IHyperVManager
    {
        private readonly SessionManager _sessionManager;

        public HyperVManager(SessionManager sessionManager)
        {
            _sessionManager = sessionManager;
        }

        public async Task<bool> TestConnectionAsync(int serverId)
        {
            try 
            {
                var result = await ExecuteScriptAsync(serverId, "hostname");
                return !string.IsNullOrEmpty(result);
            }
            catch
            {
                return false;
            }
        }

        public async Task<ServerResources?> GetServerResourcesAsync(int serverId)
        {
            var cacheKey = SessionManager.CacheKey(serverId, "resources");
            var cached = _sessionManager.GetFromCache<ServerResources>(cacheKey);
            if (cached != null) return cached;

            // [성능 개선] CIM/WMI를 사용하여 리소스 정보를 즉시 조회 (Get-Counter 제거)
            var script = @"
                $ErrorActionPreference = 'SilentlyContinue'
                $cpuInstances = Get-CimInstance Win32_Processor
                $cpuLoad = 0
                if ($cpuInstances) { 
                    # Win32_Processor의 LoadPercentage는 순간적인 값이므로, 
                    # 정확도를 위해 Win32_PerfFormattedData_PerfOS_Processor 사용이 권장되나
                    # 호환성을 위해 기본 WMI 사용 (또는 아래 명령어로 교체 가능)
                    $cpuLoad = ($cpuInstances | Measure-Object -Property LoadPercentage -Average).Average 
                }
                
                $cpuCores = ($cpuInstances | Measure-Object -Property NumberOfCores -Sum).Sum
                $cpuThreads = ($cpuInstances | Measure-Object -Property NumberOfLogicalProcessors -Sum).Sum
                
                $os = Get-CimInstance Win32_OperatingSystem
                $memTotal = $os.TotalVisibleMemorySize * 1024
                $memFree = $os.FreePhysicalMemory * 1024
                $memUsed = $memTotal - $memFree
                $memUsage = 0
                if ($memTotal -gt 0) { $memUsage = [math]::Round(($memUsed / $memTotal) * 100, 1) }
                
                $uptimeStr = 'Unknown'
                if ($os.LastBootUpTime) {
                    $uptime = (Get-Date) - $os.LastBootUpTime
                    $uptimeStr = '{0}일 {1}시간 {2}분' -f $uptime.Days, $uptime.Hours, $uptime.Minutes
                }
                
                $disks = Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object {
                    $used = $_.Size - $_.FreeSpace
                    $usage = 0
                    if ($_.Size -gt 0) { $usage = [math]::Round(($used / $_.Size) * 100, 1) }
                    @{ letter = $_.DeviceID.TrimEnd(':'); total = $_.Size; used = $used; usage = $usage }
                }
                
                [PSCustomObject]@{
                    cpuUsage = [math]::Round($cpuLoad, 1);
                    cpuCores = $cpuCores;
                    cpuThreads = $cpuThreads;
                    memoryTotal = $memTotal;
                    memoryUsed = $memUsed;
                    memoryUsage = $memUsage;
                    uptime = $uptimeStr;
                    disks = $disks
                } | ConvertTo-Json -Compress -Depth 3
            ";

            var result = await ExecuteScriptAsync(serverId, script);
            if (string.IsNullOrEmpty(result)) return null;

            try
            {
                var resources = JsonConvert.DeserializeObject<ServerResources>(result);
                if (resources != null) _sessionManager.SetCache(cacheKey, resources, TimeSpan.FromSeconds(5));
                return resources;
            }
            catch { return null; }
        }

        public async Task<List<VmInfo>> GetVMsAsync(int serverId)
        {
            var cacheKey = SessionManager.CacheKey(serverId, "vmlist");
            var cached = _sessionManager.GetFromCache<List<VmInfo>>(cacheKey);
            if (cached != null) return cached;

            // [수정] VM 목록 조회 시 GPU 할당 여부(HasGpu)를 함께 조회하여 N+1 문제 해결
            var script = @"
                Get-VM | ForEach-Object {
                    $gpu = Get-VMGpuPartitionAdapter -VM $_ -ErrorAction SilentlyContinue
                    @{
                        Id = $_.Id.ToString()
                        Name = $_.Name
                        State = $_.State.ToString()
                        Status = $_.Status
                        MemoryAssigned = $_.MemoryAssigned
                        CPUUsage = $_.CPUUsage
                        Uptime = if ($_.Uptime) { $_.Uptime.ToString() } else { """" }
                        Generation = $_.Generation
                        CreationTime = $_.CreationTime
                        HasGpu = [bool]$gpu
                    }
                } | ConvertTo-Json -Compress
            ";

            var result = await ExecuteScriptAsync(serverId, script);
            if (string.IsNullOrEmpty(result)) return new List<VmInfo>();

            try
            {
                var vms = new List<VmInfo>();
                if (result.Trim().StartsWith("["))
                {
                    vms = JsonConvert.DeserializeObject<List<VmInfo>>(result) ?? new List<VmInfo>();
                }
                else
                {
                    var vm = JsonConvert.DeserializeObject<VmInfo>(result);
                    if (vm != null) vms.Add(vm);
                }
                _sessionManager.SetCache(cacheKey, vms, TimeSpan.FromSeconds(3));
                return vms;
            }
            catch { return new List<VmInfo>(); }
        }

        public async Task<VmInfo?> GetVMAsync(int serverId, string vmId)
        {
            var vms = await GetVMsAsync(serverId);
            return vms.FirstOrDefault(v => v.Id == vmId);
        }

        public async Task<bool> StartVMAsync(int serverId, string vmId) => await ExecuteActionAsync(serverId, $"Start-VM -Id {vmId}");
        public async Task<bool> StopVMAsync(int serverId, string vmId) => await ExecuteActionAsync(serverId, $"Stop-VM -Id {vmId} -Force");
        public async Task<bool> ForceStopVMAsync(int serverId, string vmId) => await ExecuteActionAsync(serverId, $"Stop-VM -Id {vmId} -TurnOff");
        public async Task<bool> RestartVMAsync(int serverId, string vmId) => await ExecuteActionAsync(serverId, $"Restart-VM -Id {vmId} -Force");

        public async Task<object?> GetVMNetworkInfoAsync(int serverId, string vmId)
        {
            // [참고] 문자열 보간($) 사용 시 PowerShell의 해시테이블 중괄호 @{ }는 @{{ }}로 이스케이프 해야 함
            var script = $@"
                $vm = Get-VM -Id {vmId}
                $ip = ($vm | Get-VMNetworkAdapter).IPAddresses | Where-Object {{ $_ -notmatch ':' }} | Select-Object -First 1
                [PSCustomObject]@{{
                    ip = $ip
                    port = 3389
                }} | ConvertTo-Json -Compress
            ";
            
            var result = await ExecuteScriptAsync(serverId, script);
            if (string.IsNullOrEmpty(result)) return null;
            return JsonConvert.DeserializeObject(result);
        }

        public async Task<List<SnapshotInfo>> GetSnapshotsAsync(int serverId, string vmId)
        {
            var script = $@"
                Get-VMSnapshot -VMName (Get-VM -Id {vmId}).Name | 
                Select-Object Id, Name, CreationTime, ParentSnapshotId | 
                Sort-Object CreationTime | 
                ConvertTo-Json -Compress
            ";
            var result = await ExecuteScriptAsync(serverId, script);
            
            try 
            {
                if (string.IsNullOrEmpty(result)) return new List<SnapshotInfo>();
                if (result.Trim().StartsWith("[")) return JsonConvert.DeserializeObject<List<SnapshotInfo>>(result) ?? new List<SnapshotInfo>();
                var snap = JsonConvert.DeserializeObject<SnapshotInfo>(result);
                return snap != null ? new List<SnapshotInfo> { snap } : new List<SnapshotInfo>();
            }
            catch { return new List<SnapshotInfo>(); }
        }

        public async Task<bool> CreateSnapshotAsync(int serverId, string vmId, string name)
        {
            // [수정] Checkpoint-VM의 -Id 파라미터 미지원 해결: Get-VM 파이프라인 사용
            return await ExecuteActionAsync(serverId, $"Get-VM -Id {vmId} | Checkpoint-VM -SnapshotName '{name}'");
        }

        public async Task<bool> RestoreSnapshotAsync(int serverId, string vmId, string snapshotId)
        {
            // [수정] Restore-VMSnapshot은 -Id를 받지 않으므로, VM 내에서 해당 ID의 스냅샷을 찾아 넘김
            // PowerShell의 Where-Object 블록 { }은 C# 보간 문자열에서 {{ }}로 이스케이프 필요
            var script = $@"
                Get-VM -Id {vmId} | Get-VMSnapshot | Where-Object {{ $_.Id -eq '{snapshotId}' }} | Restore-VMSnapshot -Confirm:$false
            ";
            return await ExecuteActionAsync(serverId, script);
        }

        public async Task<bool> DeleteSnapshotAsync(int serverId, string vmId, string snapshotId)
        {
            // [수정] Remove-VMSnapshot도 마찬가지로 스냅샷 객체를 파이프로 넘겨야 함
            var script = $@"
                Get-VM -Id {vmId} | Get-VMSnapshot | Where-Object {{ $_.Id -eq '{snapshotId}' }} | Remove-VMSnapshot -Confirm:$false
            ";
            return await ExecuteActionAsync(serverId, script);
        }

        private async Task<bool> ExecuteActionAsync(int serverId, string script)
        {
            try
            {
                await ExecuteScriptAsync(serverId, script);
                _sessionManager.InvalidateCache(serverId);
                return true;
            }
            catch { return false; }
        }

        private async Task<string> ExecuteScriptAsync(int serverId, string script)
        {
            var session = _sessionManager.GetSession(serverId);
            if (session == null) return string.Empty;

            return await Task.Run(() =>
            {
                try
                {
                    var pool = PowerShellPool.Instance.GetOrCreatePool(session.Config.Host, session.Config.Username, session.Config.Password, session.Config.Port);
                    using (var ps = PowerShell.Create())
                    {
                        ps.RunspacePool = pool;
                        ps.AddScript(script);
                        var psOutput = ps.Invoke();
                        
                        if (ps.Streams.Error.Count > 0)
                        {
                            foreach (var err in ps.Streams.Error) Console.WriteLine($"[PS Error] {err}");
                        }
                        if (psOutput.Count > 0) return string.Join("", psOutput.Select(o => o.ToString()));
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[Exec Error] {ex.Message}");
                }
                return string.Empty;
            });
        }
    }
}