/**
 * Hyper-V Service (Final Fix v7)
 * - [Critical Fix] getServerResources: 디스크가 1개일 때 배열로 반환되지 않는 문제 해결 (@(...)로 강제 배열화)
 * - [Previous Fixes] ConvertTo-Json -Depth 3 유지, Snapshot ID 처리, 한글 인코딩 해결 등
 */

import { exec } from 'child_process';
import { promisify } from 'util';
import axios from 'axios';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';

const execAsync = promisify(exec);

// C# 서비스 설정
const SERVICE_URL = process.env.HYPERV_SERVICE_URL || 'http://localhost:5100';
const SERVICE_TIMEOUT = 30000;

export interface ServerCredentials {
  hostname: string;
  username: string;
  password: string;
  port?: number;
  useSsl?: boolean;
}

export interface VMInfo {
  id: string;
  name: string;
  state: string;
  cpuUsage?: number;
  memoryAssigned?: number;
  uptime?: string;
  hasGpu?: boolean;
  assignedGpu?: string; // [필수] 프론트엔드 버튼 활성화용
}

export interface SnapshotInfo {
  id: string;
  name: string;
  createdAt: string;
  parentId?: string;
}

const registeredServers = new Map<number, boolean>();

class HyperVService {
  private lastLog = new Map<string, number>();

  private shouldLog(key: string, intervalMs: number = 30000): boolean {
    const now = Date.now();
    const prev = this.lastLog.get(key) || 0;
    if (now - prev < intervalMs) return false;
    this.lastLog.set(key, now);
    return true;
  }

  private redactSecrets(text: string, secrets: string[]): string {
    let out = (text || '').toString();
    for (const s of secrets) {
      if (!s) continue;
      const escaped = s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(escaped, 'g'), '***');
    }
    return out;
  }

  private trimForLog(text: string, maxLen: number = 4000): string {
    const t = (text || '').toString();
    return t.length > maxLen ? (t.slice(0, maxLen) + '…(truncated)') : t;
  }

  private safeErrMessage(err: any, secrets: string[] = []): string {
    const raw = (err?.message || err?.toString?.() || String(err) || '').toString();
    return this.trimForLog(this.redactSecrets(raw, secrets));
  }

  private logHyperVError(op: string, credentials: ServerCredentials, serverId: number | undefined, err: any, extra?: string): void {
    const host = `${credentials.hostname}${credentials.port ? ':' + credentials.port : ''}`;
    const ssl = credentials.useSsl ?? true;
    const key = `${op}:${serverId ?? 'na'}:${credentials.hostname}`;
    if (!this.shouldLog(key)) return;

    const msg = this.safeErrMessage(err, [credentials.password]);
    console.log(`[${new Date().toISOString()}] [HyperVService] ${op} failed (serverId=${serverId ?? 'n/a'}, host=${host}, ssl=${ssl})`);
    if (extra) console.log(this.trimForLog(extra));
    if (msg) console.log(msg);

    // Axios response body (if exists) - truncated
    try {
      const data = (err as any)?.response?.data;
      if (data) {
        const body = this.trimForLog(typeof data === 'string' ? data : JSON.stringify(data));
        console.log(`[${new Date().toISOString()}] [HyperVService] response: ${body}`);
      }
    } catch {
      // ignore
    }
  }

  private serviceAvailable: boolean | null = null;
  private lastServiceCheck: number = 0;
  private readonly SERVICE_CHECK_INTERVAL = 30000; 

  private async isServiceAvailable(): Promise<boolean> {
    const now = Date.now();
    if (this.serviceAvailable !== null && (now - this.lastServiceCheck) < this.SERVICE_CHECK_INTERVAL) {
      return this.serviceAvailable;
    }
    try {
      const response = await axios.get(`${SERVICE_URL}/health`, { timeout: 2000 });
      this.serviceAvailable = response.data?.status === 'ok';
    } catch (e: any) {
      this.serviceAvailable = false;
      // log once per interval to help diagnose missing C# service
      try {
        const key = `csharp-service-unavailable:${SERVICE_URL}`;
        if (this.shouldLog(key, this.SERVICE_CHECK_INTERVAL)) {
          console.log(`[${new Date().toISOString()}] [HyperVService] C# service not reachable: ${SERVICE_URL}`);
          const msg = this.safeErrMessage(e, []);
          if (msg) console.log(msg);
        }
      } catch { /* ignore */ }
    }
    this.lastServiceCheck = now;
    return this.serviceAvailable;
  }

  // --- C# Service 등록 메서드 ---
  async registerServer(serverId: number, credentials: ServerCredentials, serverType: 'internal' | 'external' = 'external'): Promise<boolean> {
    if (!await this.isServiceAvailable()) return false;
    try {
      const response = await axios.post(`${SERVICE_URL}/api/servers/register`, {
        ServerId: serverId,
        Config: {
          Id: serverId,
          Name: `Server-${serverId}`,
          Type: serverType,
          Hostname: credentials.hostname,
          Port: credentials.port || (credentials.useSsl !== false ? 5986 : 5985),
          Username: credentials.username,
          Password: credentials.password,
          UseSsl: credentials.useSsl ?? true,
        },
      }, { timeout: SERVICE_TIMEOUT });
      if (response.data?.Success) { registeredServers.set(serverId, true); return true; }
    } catch (e) { this.logHyperVError('registerServer', credentials, serverId, e); }
    return false;
  }

  async unregisterServer(serverId: number): Promise<boolean> {
    if (!await this.isServiceAvailable()) return false;
    try { await axios.post(`${SERVICE_URL}/api/servers/unregister`, { ServerId: serverId }, { timeout: SERVICE_TIMEOUT }); registeredServers.delete(serverId); return true; } catch { return false; }
  }

  private async ensureServerRegistered(serverId: number, credentials: ServerCredentials): Promise<boolean> {
    if (!await this.isServiceAvailable()) return false;
    if (registeredServers.has(serverId)) return true;
    const serverType = this.isLocalhost(credentials.hostname) ? 'internal' : 'external';
    return await this.registerServer(serverId, credentials, serverType);
  }

  private isLocalhost(hostname: string): boolean {
    const lower = hostname.toLowerCase();
    return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '.';
  }

  /**
   * [핵심] 임시 파일 기반 PowerShell 실행
   * - 인코딩 문제를 피하기 위해 UTF-8 BOM을 추가하여 저장하거나, 스크립트 내 비-ASCII 문자 사용을 자제해야 합니다.
   */
  private async executeCommand(credentials: ServerCredentials, command: string, timeoutMs: number = 600000): Promise<string> {
    const { hostname, username, password } = credentials;
    const isLocal = this.isLocalhost(hostname);

    // Guardrail: ensure a sensible minimum timeout (prevents near-instant timeouts)
    const effectiveTimeoutMs = Math.max(3000, timeoutMs);

    let scriptContent = '';
    // Console 출력 인코딩 설정 (한글 깨짐 방지)
    scriptContent += `try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }` + os.EOL;

    if (isLocal) {
      scriptContent += command;
    } else {
      const escapedPassword = password.replace(/'/g, "''");
      scriptContent += `
        $pass = ConvertTo-SecureString '${escapedPassword}' -AsPlainText -Force
        $cred = New-Object System.Management.Automation.PSCredential ('${username}', $pass)
        $sessionOpt = New-PSSessionOption -SkipCACheck -SkipCNCheck -OperationTimeout ${Math.min(600000, Math.max(5000, effectiveTimeoutMs))} -OpenTimeout ${Math.min(600000, Math.max(5000, effectiveTimeoutMs))}
        $sess = New-PSSession -ComputerName '${hostname}' -Credential $cred -SessionOption $sessionOpt -ErrorAction Stop
        try {
            Invoke-Command -Session $sess -ScriptBlock {
                try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }
                ${command}
            }
        } finally {
            Remove-PSSession -Session $sess -ErrorAction SilentlyContinue
        }
      `;
    }

    const tempDir = os.tmpdir();
    const tempFile = path.join(tempDir, `hv-cmd-${Date.now()}-${Math.floor(Math.random() * 10000)}.ps1`);

    try {
      // UTF-8로 저장
      await fs.promises.writeFile(tempFile, scriptContent, { encoding: 'utf8' });
      
      const { stdout, stderr } = await execAsync(
        `powershell -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "${tempFile}"`,
        { timeout: effectiveTimeoutMs, maxBuffer: 50 * 1024 * 1024, encoding: 'utf8' }
      );

      // CLIXML 등 진행률 표시용 stderr는 무시
      if (stderr && stderr.trim() && !stderr.includes('#< CLIXML')) {
         console.warn('[HyperVService] PowerShell stderr:', stderr);
      }

      return stdout.trim();
    } catch (error: any) {
      const rawStderr = (error?.stderr || '').toString();
      const rawMsg = (error?.message || '').toString();
      const raw = (rawStderr && rawStderr.trim()) ? rawStderr : rawMsg;
      const safe = this.safeErrMessage(raw, [password]);
      console.error('[HyperVService] Command execution failed:', safe);
      throw new Error(`PowerShell command failed: ${safe}`);
    } finally {
      await fs.promises.unlink(tempFile).catch(() => {});
    }
  }

  // --- VM 관리 ---

  async testConnection(credentials: ServerCredentials, serverId?: number): Promise<boolean> {
    if (serverId && await this.ensureServerRegistered(serverId, credentials)) {
      try {
        const r = await axios.post(`${SERVICE_URL}/api/servers/test`, { ServerId: serverId }, { timeout: SERVICE_TIMEOUT });
        return r.data?.Data?.Success ?? false;
      } catch (e: any) {
        this.logHyperVError('testConnection(C# service)', credentials, serverId, e);
      }
    }

    try {
      const r = await this.executeCommand(credentials, 'Get-VMHost | Select-Object -ExpandProperty Name');
      return !!r;
    } catch (e: any) {
      this.logHyperVError('testConnection(PowerShell)', credentials, serverId, e);
      return false;
    }
  }
  // [Fix] assignedGpu 반환 유지
  async getVMs(credentials: ServerCredentials, serverId?: number): Promise<VMInfo[]> {
    // 1) C# Service path (preferred)
    if (serverId && await this.ensureServerRegistered(serverId, credentials)) {
      try {
        const r = await axios.post(`${SERVICE_URL}/api/vms/list`, { ServerId: serverId }, { timeout: SERVICE_TIMEOUT });
        if (r.data?.Success) {
          return r.data.Data.map((vm: any) => ({
            id: vm.Id,
            name: vm.Name,
            state: vm.State,
            cpuUsage: vm.CPUUsage,
            memoryAssigned: vm.MemoryAssigned,
            uptime: vm.Uptime,
            hasGpu: vm.HasGpu || false,
            assignedGpu: vm.AssignedGpu,
          }));
        }

        // Service responded but indicated failure
        this.logHyperVError('getVMs(C# service)', credentials, serverId, new Error('C# service returned Success=false'));
      } catch (e: any) {
        this.logHyperVError('getVMs(C# service)', credentials, serverId, e);
      }
    }

    // 2) PowerShell fallback
    const command = `
      Get-VM | ForEach-Object { 
        $gpuAdapter = Get-VMGpuPartitionAdapter -VMName $_.Name -ErrorAction SilentlyContinue | Select-Object -First 1;
        $gpuName = if ($gpuAdapter) { $gpuAdapter.Name } else { $null };
        
        [PSCustomObject]@{ 
          'id' = $_.Id.ToString(); 
          'name' = $_.Name; 
          'state' = $_.State.ToString(); 
          'cpuUsage' = $_.CPUUsage; 
          'memoryAssigned' = $_.MemoryAssigned; 
          'uptime' = if ($_.Uptime) { $_.Uptime.ToString() } else { $null }; 
          'hasGpu' = [bool]$gpuAdapter;
          'assignedGpu' = $gpuName
        } 
      } | ConvertTo-Json -Compress
    `;

    try {
      const r = await this.executeCommand(credentials, command);
      if (!r || r === 'null') return [];

      try {
        const p = JSON.parse(r);
        return Array.isArray(p) ? p : [p];
      } catch (e: any) {
        this.logHyperVError(
          'getVMs(JSON parse)',
          credentials,
          serverId,
          e,
          'Raw output (truncated): ' + this.trimForLog(String(r), 800)
        );
        return [];
      }
    } catch (e: any) {
      this.logHyperVError('getVMs(PowerShell)', credentials, serverId, e);
      return [];
    }
  }

  /**
   * [Admin/Dev] getVMs와 동일한 동작을 수행하되,
   * 연결/실행 실패 시 빈 배열을 반환하지 않고 "원인 로그"를 포함해 예외를 던집니다.
   * - 비밀번호 등 민감정보는 포함하지 않습니다.
   */
  async getVMsStrict(credentials: ServerCredentials, serverId?: number): Promise<VMInfo[]> {
    const diagnostics: string[] = [];

    // 1) C# 서비스 경유 시도
    if (serverId && await this.ensureServerRegistered(serverId, credentials)) {
      try {
        const r = await axios.post(`${SERVICE_URL}/api/vms/list`, { ServerId: serverId }, { timeout: SERVICE_TIMEOUT });
        if (r.data?.Success) {
          return r.data.Data.map((vm: any) => ({
            id: vm.Id,
            name: vm.Name,
            state: vm.State,
            cpuUsage: vm.CPUUsage,
            memoryAssigned: vm.MemoryAssigned,
            uptime: vm.Uptime,
            hasGpu: vm.HasGpu || false,
            assignedGpu: vm.AssignedGpu,
          }));
        }

        diagnostics.push(`C# service returned Success=false (serverId=${serverId})`);
      } catch (e: any) {
        diagnostics.push(`C# service error: ${e?.message || String(e)}`);
      }
    }

    // 2) PowerShell (WinRM/Local) fallback
    const command = `
      Get-VM | ForEach-Object { 
        $gpuAdapter = Get-VMGpuPartitionAdapter -VMName $_.Name -ErrorAction SilentlyContinue | Select-Object -First 1;
        $gpuName = if ($gpuAdapter) { $gpuAdapter.Name } else { $null };
        
        [PSCustomObject]@{ 
          'id' = $_.Id.ToString(); 
          'name' = $_.Name; 
          'state' = $_.State.ToString(); 
          'cpuUsage' = $_.CPUUsage; 
          'memoryAssigned' = $_.MemoryAssigned; 
          'uptime' = if ($_.Uptime) { $_.Uptime.ToString() } else { $null }; 
          'hasGpu' = [bool]$gpuAdapter;
          'assignedGpu' = $gpuName
        } 
      } | ConvertTo-Json -Compress
    `;

    try {
      const r = await this.executeCommand(credentials, command);
      // 성공했지만 VM이 없는 경우(또는 null)도 정상 취급
      if (!r || r === 'null') return [];
      const p = JSON.parse(r);
      return Array.isArray(p) ? p : [p];
    } catch (e: any) {
      diagnostics.push(`PowerShell/WinRM error: ${e?.message || String(e)}`);
      const hostInfo = `Host=${credentials.hostname}${credentials.port ? `:${credentials.port}` : ''} SSL=${credentials.useSsl ?? true}`;
      throw new Error([`Hyper-V VM list failed (${hostInfo})`, ...diagnostics].join('\n'));
    }
  }

  // [Fix] @(...)로 감싸서 디스크가 1개일 때도 강제로 배열로 반환
  async getServerResources(credentials: ServerCredentials, serverId?: number): Promise<any> {
    if (serverId && await this.ensureServerRegistered(serverId, credentials)) {
      try {
        const r = await axios.post(`${SERVICE_URL}/api/servers/resources`, { ServerId: serverId }, { timeout: SERVICE_TIMEOUT });
        if (r.data?.Success) return r.data.Data;
        this.logHyperVError('getServerResources(C# service)', credentials, serverId, new Error('C# service returned Success=false'));
      } catch (e: any) {
        this.logHyperVError('getServerResources(C# service)', credentials, serverId, e);
      }
    }
    
    const command = `
      $cpu = (Get-CimInstance Win32_PerfFormattedData_PerfOS_Processor -Filter "Name='_Total'").PercentProcessorTime;
      $os = Get-CimInstance Win32_OperatingSystem;
      $memPct = [math]::Round(($os.TotalVisibleMemorySize - $os.FreePhysicalMemory)/$os.TotalVisibleMemorySize*100);
      $memTotal = $os.TotalVisibleMemorySize * 1024;
      $memUsed = ($os.TotalVisibleMemorySize - $os.FreePhysicalMemory) * 1024;
      
      # [중요] @(...)로 감싸서 디스크가 1개여도 배열로 반환되도록 강제
      $disk = @(Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3' | ForEach-Object { 
        @{ letter=$_.DeviceID; total=$_.Size; usage=[math]::Round(($_.Size-$_.FreeSpace)/$_.Size*100) } 
      });
      
      $proc = Get-CimInstance Win32_Processor;
      $cores = ($proc | Measure-Object NumberOfCores -Sum).Sum;
      $threads = ($proc | Measure-Object NumberOfLogicalProcessors -Sum).Sum;
      
      $uptimeTimeSpan = (Get-Date) - $os.LastBootUpTime;
      $uptimeSeconds = $uptimeTimeSpan.TotalSeconds;

      [PSCustomObject]@{ 
        cpuUsage=$cpu; 
        cpuCores=$cores; 
        cpuThreads=$threads; 
        memoryUsage=$memPct; 
        memoryTotal=$memTotal; 
        memoryUsed=$memUsed; 
        disks=$disk;
        uptimeSeconds=$uptimeSeconds
      } | ConvertTo-Json -Compress -Depth 3
    `;
    
    try { 
      const r = await this.executeCommand(credentials, command); 
      if (!r) return null;
      
      const data = JSON.parse(r);
      
      // Node.js에서 한글 포맷팅 수행
      if (data.uptimeSeconds) {
        const totalSeconds = Math.floor(data.uptimeSeconds);
        const days = Math.floor(totalSeconds / 86400);
        const hours = Math.floor((totalSeconds % 86400) / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        data.uptime = `${days}일 ${hours}시간 ${minutes}분`;
      } else {
        data.uptime = '0일 0시간 0분';
      }
      
      return data;
    } catch (e: any) { this.logHyperVError('getServerResources(PowerShell)', credentials, serverId, e); return null; }
  }

  // --- 스냅샷 기능 ---
  async getSnapshots(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<SnapshotInfo[]> {
    // [Fix] PowerShell 결과의 PascalCase(Id/Name/CreationTime) → camelCase(id/name/createdAt)로 정규화
    //       또한 createdAt을 JS에서 안정적으로 파싱 가능한 ISO-8601(밀리초 3자리 + Z)로 반환
    const command = `
$vm = Get-VM -Id '${vmId}';
if (-not $vm) { @() | ConvertTo-Json -Compress; exit }
Get-VMSnapshot -VM $vm | ForEach-Object {
  [PSCustomObject]@{
    id = $_.Id.ToString()
    name = $_.Name
    createdAt = ($_.CreationTime.ToUniversalTime()).ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
  }
} | ConvertTo-Json -Compress
`.trim();

    try {
      const r = await this.executeCommand(credentials, command);
      if (!r) return [];
      const p = JSON.parse(r);
      const list = p ? (Array.isArray(p) ? p : [p]) : [];
      return list
        .filter(Boolean)
        .map((s: any) => ({
          id: String(s?.id ?? s?.Id ?? ''),
          name: String(s?.name ?? s?.Name ?? ''),
          createdAt: String(s?.createdAt ?? s?.CreationTime ?? ''),
        }));
    } catch (e: any) {
      this.logHyperVError('getSnapshots', credentials, serverId, e, `vmId=${vmId}`);
      throw (e instanceof Error ? e : new Error(String(e)));
    }
  }

  async createSnapshot(credentials: ServerCredentials, vmId: string, name: string, serverId?: number): Promise<SnapshotInfo | null> {
    // PowerShell 단일 인용부호(') 이스케이프: ' → ''
    const safeName = (name || '').replace(/'/g, "''");
    
    // [수정] Checkpoint-VM의 -Id 미지원 문제 해결: Get-VM으로 객체를 먼저 구한 뒤 파이프라인으로 넘김
    const command = `
$vm = Get-VM -Id '${vmId}';
if ($vm) {
  $vm | Checkpoint-VM -SnapshotName '${safeName}' -Passthru | ForEach-Object {
    [PSCustomObject]@{
      id = $_.Id.ToString()
      name = $_.Name
      createdAt = ($_.CreationTime.ToUniversalTime()).ToString("yyyy-MM-ddTHH:mm:ss.fffZ")
    }
  } | ConvertTo-Json -Compress
}
`.trim();

    try {
      const r = await this.executeCommand(credentials, command);
      if (!r) return null;
      const p = JSON.parse(r);
      if (!p) return null;
      return {
        id: String(p?.id ?? p?.Id ?? ''),
        name: String(p?.name ?? p?.Name ?? ''),
        createdAt: String(p?.createdAt ?? p?.CreationTime ?? ''),
      };
    } catch (e: any) {
      this.logHyperVError('createSnapshot', credentials, serverId, e, `vmId=${vmId}`);
      throw (e instanceof Error ? e : new Error(String(e)));
    }
  }

  async restoreSnapshot(credentials: ServerCredentials, vmId: string, snapshotId: string, serverId?: number): Promise<boolean> {
    // [수정] Restore-VMSnapshot은 -Id를 지원하지 않으므로 VM 내의 스냅샷을 찾아 처리
    const command = `
      $vm = Get-VM -Id '${vmId}';
      $snap = $vm | Get-VMSnapshot | Where-Object { $_.Id -eq '${snapshotId}' } | Select-Object -First 1;
      if ($snap) {
         Restore-VMSnapshot -VMSnapshot $snap -Confirm:$false; 
         'OK'
      } else {
         throw 'Snapshot not found'
      }
    `;
    try {
      const r = await this.executeCommand(credentials, command);
      if (!r || !r.includes('OK')) {
        throw new Error('Restore-VMSnapshot did not return OK');
      }
      return true;
    } catch (e: any) {
      this.logHyperVError('restoreSnapshot', credentials, serverId, e, `vmId=${vmId} snapshotId=${snapshotId}`);
      return false;
    }
  }
  
  async deleteSnapshot(credentials: ServerCredentials, vmId: string, snapshotId: string, serverId?: number): Promise<boolean> {
    // [수정] Remove-VMSnapshot은 -Id를 지원하지 않으므로 VM 내의 스냅샷을 찾아 처리
    const command = `
      $vm = Get-VM -Id '${vmId}';
      $snap = $vm | Get-VMSnapshot | Where-Object { $_.Id -eq '${snapshotId}' } | Select-Object -First 1;
      if ($snap) {
         Remove-VMSnapshot -VMSnapshot $snap -Confirm:$false; 
         'OK'
      } else {
         throw 'Snapshot not found'
      }
    `;
    try {
      const r = await this.executeCommand(credentials, command);
      if (!r || !r.includes('OK')) {
        throw new Error('Remove-VMSnapshot did not return OK');
      }
      return true;
    } catch (e: any) {
      this.logHyperVError('deleteSnapshot', credentials, serverId, e, `vmId=${vmId} snapshotId=${snapshotId}`);
      return false;
    }
  }

  // --- 기타 기본 VM 제어 메서드 ---
  async startVM(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<boolean> {
    try {
      await this.executeCommand(credentials, `Get-VM -Id '${vmId}' | Start-VM`);
      return true;
    } catch (e: any) {
      this.logHyperVError('startVM', credentials, serverId, e, `vmId=${vmId}`);
      return false;
    }
  }
  async stopVM(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<boolean> {
    try {
      await this.executeCommand(credentials, `Get-VM -Id '${vmId}' | Stop-VM -Force`);
      return true;
    } catch (e: any) {
      this.logHyperVError('stopVM', credentials, serverId, e, `vmId=${vmId}`);
      return false;
    }
  }
  async forceStopVM(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<boolean> {
    try {
      await this.executeCommand(credentials, `Get-VM -Id '${vmId}' | Stop-VM -TurnOff -Force`);
      return true;
    } catch (e: any) {
      this.logHyperVError('forceStopVM', credentials, serverId, e, `vmId=${vmId}`);
      return false;
    }
  }
  async restartVM(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<boolean> {
    try {
      await this.executeCommand(credentials, `Get-VM -Id '${vmId}' | Restart-VM -Force`);
      return true;
    } catch (e: any) {
      this.logHyperVError('restartVM', credentials, serverId, e, `vmId=${vmId}`);
      return false;
    }
  }
  async getVMNetworkInfo(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<{ ip: string; port: number } | null> {
    const command = `$vm = Get-VM -Id '${vmId}'; if ($vm) { $ip = ($vm | Get-VMNetworkAdapter).IPAddresses | Where-Object { $_ -notmatch ':' } | Select-Object -First 1; if ($ip) { [PSCustomObject]@{ 'ip' = $ip; 'port' = 3389 } | ConvertTo-Json -Compress } }`;
    try { const r = await this.executeCommand(credentials, command); if (r) return JSON.parse(r); return null; } catch (e: any) { this.logHyperVError('getServerResources(PowerShell)', credentials, serverId, e); return null; }
  }
  async getVMDetails(credentials: ServerCredentials, serverId?: number): Promise<any[]> {
    return this.getVMs(credentials, serverId);
  }
  async getVMState(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<string> {
    const command = `(Get-VM -Id '${vmId}').State`;
    try { return await this.executeCommand(credentials, command) || 'Unknown'; } catch { return 'Unknown'; }
  }
  async invalidateCache(serverId?: number): Promise<void> {
    if (!(await this.isServiceAvailable())) return;
    // service endpoint is /api/cache/clear (older builds used /api/cache/invalidate)
    try {
      await axios.post(`${SERVICE_URL}/api/cache/clear`, { ServerId: serverId || 0 }, { timeout: 2000 });
      return;
    } catch { /* ignore */ }
    try {
      await axios.post(`${SERVICE_URL}/api/cache/invalidate`, { ServerId: serverId || 0 }, { timeout: 2000 });
    } catch { /* ignore */ }
  }

  // ==================== GPU 파티셔닝 기능 ====================

  async getGpuList(credentials: ServerCredentials, serverId?: number): Promise<any[]> {
    const command = `Get-VMHostPartitionableGpu | Select Name, Id, ValidPartitionCounts, CurrentPartitionCount, TotalVRAM, AvailableVRAM, MinPartitionVRAM, MaxPartitionVRAM, OptimalPartitionVRAM | ConvertTo-Json -Compress`;
    try { const r = await this.executeCommand(credentials, command); if (!r) return []; const p = JSON.parse(r); return Array.isArray(p) ? p : [p]; } catch (e: any) { this.logHyperVError('getGpuList', credentials, serverId, e); return []; }
  }

  // [Fix] percentage 정확히 계산 (100% 고정 문제 해결)
  async getVmGpuStatus(credentials: ServerCredentials, vmId: string, serverId?: number): Promise<any> {
    const command = `
      $vm = Get-VM -Id '${vmId}';
      if (-not $vm) { [PSCustomObject]@{ 'hasGpu' = $false } | ConvertTo-Json -Compress; exit }
      
      $gpuAdapter = Get-VMGpuPartitionAdapter -VM $vm -ErrorAction SilentlyContinue | Select-Object -First 1;
      
      if ($gpuAdapter) {
         $hostGpu = Get-VMHostPartitionableGpu | Select-Object -First 1;
         $pct = 100;
         
         if ($hostGpu -and $hostGpu.TotalVRAM -gt 0) {
            $pct = [math]::Round(($gpuAdapter.MaxPartitionVRAM / $hostGpu.TotalVRAM) * 100);
         }
         
         if ($pct -gt 100) { $pct = 100 }
         
         [PSCustomObject]@{ 
            'hasGpu' = $true; 
            'percentage' = $pct; 
            'gpuName' = $gpuAdapter.Name 
         } | ConvertTo-Json -Compress
      } else {
         [PSCustomObject]@{ 'hasGpu' = $false } | ConvertTo-Json -Compress
      }
    `;

    try {
      // Status queries should never block the UI for minutes.
      // Use a short timeout so the frontend can fall back gracefully when the host is busy.
      const result = await this.executeCommand(credentials, command, 12000);
      const parsed = result ? JSON.parse(result) : { hasGpu: false };

      // Frontend(Admin CloudAccess) historically expects PascalCase keys.
      // Return both styles for compatibility.
      const hasGpu = Boolean(parsed.hasGpu ?? parsed.HasGpu);
      const percentage = parsed.percentage ?? parsed.Percentage;
      const gpuName = parsed.gpuName ?? parsed.GpuName;

      return {
        hasGpu,
        percentage,
        gpuName,
        HasGpu: hasGpu,
        Percentage: percentage,
        GpuName: gpuName,
      };
    } catch (e: any) {
      this.logHyperVError('getVmGpuStatus', credentials, serverId, e, `vmId=${vmId}`);
      return { hasGpu: false, HasGpu: false };
    }
  }

  // [유지] 오류 수정된 assignGpuPartition (임시 파일 실행 방식 적용됨)
  async assignGpuPartition(credentials: ServerCredentials, vmId: string, serverId: number, percentage: number | null): Promise<any> {
    if (await this.ensureServerRegistered(serverId, credentials)) {
      try {
        const response = await axios.post(`${SERVICE_URL}/api/gpu/assign`, { ServerId: serverId, VmId: vmId, Percentage: percentage }, { timeout: 600000 });
        if (response.data?.Success) { try { await this.invalidateCache(serverId); } catch {} return response.data.Data; }
      } catch (e) { }
    }

    const partitionPercent = percentage ?? 50; 
    
    const command = `
      $ErrorActionPreference = 'Stop';
      $vm = Get-VM | Where-Object { $_.Id -eq '${vmId}' };
      if (-not $vm) { throw "VM not found" }; 
      if ($vm.State -ne 'Off') { throw "VM must be turned off" };
      
      $gpu = Get-VMHostPartitionableGpu | Select-Object -First 1;
      if (-not $gpu) { throw "No partitionable GPU found on host" };
      
      $pct = ${partitionPercent} / 100;
      
      $targetVRAM = [math]::Round($gpu.TotalVRAM * $pct);
      if ($targetVRAM -lt $gpu.MinPartitionVRAM) { $targetVRAM = $gpu.MinPartitionVRAM }
      if ($targetVRAM -gt $gpu.MaxPartitionVRAM) { $targetVRAM = $gpu.MaxPartitionVRAM }

      $minEncode = $gpu.MinPartitionEncode; $maxEncode = $gpu.MaxPartitionEncode;
      $minDecode = $gpu.MinPartitionDecode; $maxDecode = $gpu.MaxPartitionDecode;
      $minCompute = $gpu.MinPartitionCompute; $maxCompute = $gpu.MaxPartitionCompute;
      
      $encodeValue = [math]::Floor($minEncode + ($maxEncode - $minEncode) * $pct);
      $decodeValue = [math]::Floor($minDecode + ($maxDecode - $minDecode) * $pct);
      $computeValue = [math]::Floor($minCompute + ($maxCompute - $minCompute) * $pct);
      
      $existingAdapter = Get-VMGpuPartitionAdapter -VM $vm -ErrorAction SilentlyContinue;
      if ($existingAdapter) { Remove-VMGpuPartitionAdapter -VM $vm -Confirm:$false };
      
      Add-VMGpuPartitionAdapter -VM $vm;
      Set-VMGpuPartitionAdapter -VM $vm -MinPartitionVRAM $gpu.MinPartitionVRAM -MaxPartitionVRAM $targetVRAM -OptimalPartitionVRAM $targetVRAM -MinPartitionEncode $minEncode -MaxPartitionEncode $encodeValue -OptimalPartitionEncode $encodeValue -MinPartitionDecode $minDecode -MaxPartitionDecode $decodeValue -OptimalPartitionDecode $decodeValue -MinPartitionCompute $minCompute -MaxPartitionCompute $computeValue -OptimalPartitionCompute $computeValue;
      
      Set-VM -VM $vm -GuestControlledCacheTypes $true -LowMemoryMappedIoSpace 3GB -HighMemoryMappedIoSpace 32GB;
      
      $vhds = Get-VMHardDiskDrive -VM $vm;
      $driverCopyResult = 'Failed: No OS partition found';
      $success = $false;

      foreach ($vhd in $vhds) {
        if ($success) { break };
        $vhdPath = $vhd.Path;
        $mountDisk = $null;
        $tempDriveLetter = $null;
        $part = $null;

        try {
          $mountResult = Mount-VHD -Path $vhdPath -Passthru -ErrorAction Stop;
          $mountDisk = $mountResult | Get-Disk;
          if ($mountDisk.IsOffline) { Set-Disk -InputObject $mountDisk -IsOffline $false -IsReadOnly $false; Start-Sleep -Seconds 1 };
          $part = $mountDisk | Get-Partition | Where-Object { $_.GptType -eq '{ebd0a0a2-b9e5-4433-87c0-68b6b72699c7}' -or $_.MbrType -eq 7 } | Sort-Object Size -Descending | Select-Object -First 1;
          
          if ($part) {
            $driveLetter = $part.DriveLetter;
            if (-not $driveLetter) {
               $letters = 90..65 | ForEach-Object { [char]$_ };
               $used = Get-PSDrive -PSProvider FileSystem | Select-Object -ExpandProperty Name;
               $free = $letters | Where-Object { $used -notcontains $_ } | Select-Object -First 1;
               if ($free) { Set-Partition -InputObject $part -NewDriveLetter $free; $driveLetter = $free; $tempDriveLetter = $free; }
            }

            if ($driveLetter) {
               $targetSystem32 = "$($driveLetter):\\Windows\\System32";
               if (Test-Path $targetSystem32) {
                  $targetHostDriverStore = Join-Path $targetSystem32 "HostDriverStore\\FileRepository";
                  $sourceSystem32 = "C:\\Windows\\System32";
                  $sourceDriverRepo = "C:\\Windows\\System32\\DriverStore\\FileRepository";
                  $copyCount = 0; $folderCount = 0;
                  
                  Get-ChildItem -Path $sourceSystem32 -Filter 'nv*.*' -File | ForEach-Object { Copy-Item -Path $_.FullName -Destination $targetSystem32 -Force; $copyCount++ };
                  if (-not (Test-Path $targetHostDriverStore)) { New-Item -Path $targetHostDriverStore -ItemType Directory -Force | Out-Null };
                  Get-ChildItem -Path $sourceDriverRepo -Directory -Filter 'nv_dispi.inf_*' | ForEach-Object { $dest = Join-Path $targetHostDriverStore $_.Name; Copy-Item -Path $_.FullName -Destination $dest -Recurse -Force; $folderCount++ };
                  
                  $driverCopyResult = "Copied $copyCount files and $folderCount folders to $($driveLetter):";
                  $success = $true;
               }
            }
          }
        } catch {
           $driverCopyResult = "Error on VHD $($vhdPath): $($_.Exception.Message)";
        } finally {
           if ($tempDriveLetter -and $part) { try { Remove-PartitionAccessPath -InputObject $part -AccessPath "$($tempDriveLetter):" -ErrorAction SilentlyContinue } catch {} };
           if ($vhdPath) { try { Dismount-VHD -Path $vhdPath -ErrorAction SilentlyContinue } catch {} };
        }
      };
      
      [PSCustomObject]@{ 
        'success' = $success; 
        'message' = if ($success) { 'GPU partition assigned' } else { $driverCopyResult }; 
        'percentage' = ${partitionPercent}; 
        'driverCopy' = $driverCopyResult 
      } | ConvertTo-Json -Compress
    `;

    try {
      const result = await this.executeCommand(credentials, command);
      if (!result) throw new Error('No result from GPU assignment script');
      const jsonMatch = result.match(/\{.*\}/s);
      if (!jsonMatch) throw new Error('Invalid response format');
      const parsed = JSON.parse(jsonMatch[0]);
      if (!parsed.success) throw new Error(`Driver copy failed: ${parsed.driverCopy}`);
      try { await this.invalidateCache(serverId); } catch {}
      return parsed;
    } catch (error: any) { throw new Error(`GPU 파티셔닝 실패: ${error.message}`); }
  }

  async updateGpuPartition(credentials: ServerCredentials, vmId: string, serverId: number, percentage: number): Promise<any> {
    return this.assignGpuPartition(credentials, vmId, serverId, percentage);
  }

  async removeGpuPartition(credentials: ServerCredentials, vmId: string, serverId: number): Promise<any> {
    // Try local Windows service first if available (best-effort)
    if (await this.ensureServerRegistered(serverId, credentials)) {
      try {
        const response = await axios.post(`${SERVICE_URL}/api/gpu/remove`, { ServerId: serverId, VmId: vmId }, { timeout: SERVICE_TIMEOUT });
        if (response.data?.Success) {
          try { await this.invalidateCache(serverId); } catch {}
          return response.data.Data;
        }
      } catch { /* ignore and fall back to PowerShell */ }
    }

    const command = `
      $ErrorActionPreference = 'Stop';
      $vm = Get-VM -Id '${vmId}';
      if (-not $vm) { throw 'VM not found' };
      if ($vm.State -ne 'Off') { throw 'VM must be turned off' };

      $before = Get-VMGpuPartitionAdapter -VM $vm -ErrorAction SilentlyContinue | Select-Object -First 1;
      if (-not $before) {
        [PSCustomObject]@{ 'success' = $true; 'removed' = $false; 'message' = 'No GPU partition adapter present' } | ConvertTo-Json -Compress
        exit
      }

      Remove-VMGpuPartitionAdapter -VM $vm -Confirm:$false -ErrorAction Stop;

      $after = Get-VMGpuPartitionAdapter -VM $vm -ErrorAction SilentlyContinue | Select-Object -First 1;
      if ($after) { throw 'Failed to remove GPU partition adapter' };

      # VM MMIO/cache settings: changing these can fail depending on other devices/settings.
      # Make it best-effort so that GPU removal is not blocked.
      $vmConfigWarning = $null;
      try {
        Set-VM -VM $vm -GuestControlledCacheTypes $false -ErrorAction Stop | Out-Null;
      } catch {
        $vmConfigWarning = $_.Exception.Message;
      }

      [PSCustomObject]@{
        'success' = $true;
        'removed' = $true;
        'message' = 'GPU partition removed';
        'warning' = $vmConfigWarning
      } | ConvertTo-Json -Compress
    `;

    try {
      const result = await this.executeCommand(credentials, command);
      if (!result) throw new Error('No result');
      const parsed = JSON.parse(result);
      try { await this.invalidateCache(serverId); } catch {}
      return parsed;
    } catch (error: any) {
      this.logHyperVError('removeGpuPartition', credentials, serverId, error, `vmId=${vmId}`);
      throw new Error(`GPU 할당 해제 실패: ${error.message}`);
    }
  }
}


const hyperVService = new HyperVService();
export default hyperVService;