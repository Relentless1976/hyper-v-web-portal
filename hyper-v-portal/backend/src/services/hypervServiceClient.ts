/**
 * Hyper-V Management Service 클라이언트
 * C# Windows Service와 통신하여 Hyper-V 관리
 */

import axios, { AxiosInstance } from 'axios';

interface ServerConfig {
  id: number;
  name: string;
  type: 'internal' | 'external';
  hostname: string;
  port: number;
  username: string;
  password: string;
  useSsl: boolean;
}

interface VmInfo {
  Id: string;
  Name: string;
  State: string;
  CPUUsage: number;
  MemoryAssigned: number;
  MemoryDemand: number;
  Uptime: string;
  Status: string;
  Generation: number;
}

interface VmNetworkInfo {
  ip: string;
  port: number;
}

interface SnapshotInfo {
  Id: string;
  Name: string;
  CreatedAt: string;
  ParentSnapshotId?: string;
  ParentSnapshotName?: string;
}

interface ServerResources {
  cpuUsage: number;
  cpuCores: number;
  cpuThreads: number;
  memoryTotal: number;
  memoryUsed: number;
  memoryUsage: number;
  uptime: string;
  disks: Array<{
    letter: string;
    total: number;
    used: number;
    usage: number;
  }>;
}

interface ConnectionTestResult {
  Success: boolean;
  Message: string;
  Hostname?: string;
  VmCount?: number;
}

interface ApiResponse<T> {
  Success: boolean;
  Data?: T;
  Message: string;
}

class HyperVServiceClient {
  private client: AxiosInstance;
  private baseUrl: string;
  private registeredServers: Set<number> = new Set();

  constructor(port: number = 5100) {
    this.baseUrl = `http://localhost:${port}`;
    this.client = axios.create({
      baseURL: this.baseUrl,
      timeout: 30000,
      headers: {
        'Content-Type': 'application/json',
      },
    });
  }

  /**
   * 서비스 상태 확인
   */
  async checkHealth(): Promise<boolean> {
    try {
      const response = await this.client.get('/health');
      return response.data?.status === 'ok';
    } catch {
      return false;
    }
  }

  /**
   * 서버 등록 (연결 풀 생성)
   */
  async registerServer(serverId: number, config: ServerConfig): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/servers/register', {
        ServerId: serverId,
        Config: {
          Id: config.id,
          Name: config.name,
          Type: config.type,
          Hostname: config.hostname,
          Port: config.port,
          Username: config.username,
          Password: config.password,
          UseSsl: config.useSsl,
        },
      });
      
      if (response.data.Success) {
        this.registeredServers.add(serverId);
      }
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to register server ${serverId}:`, error);
      return false;
    }
  }

  /**
   * 서버 등록 해제
   */
  async unregisterServer(serverId: number): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/servers/unregister', {
        ServerId: serverId,
      });
      
      if (response.data.Success) {
        this.registeredServers.delete(serverId);
      }
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to unregister server ${serverId}:`, error);
      return false;
    }
  }

  /**
   * 서버가 등록되어 있는지 확인하고, 필요하면 등록
   */
  private async ensureServerRegistered(serverId: number, getConfig: () => ServerConfig): Promise<boolean> {
    if (this.registeredServers.has(serverId)) {
      return true;
    }
    
    const config = getConfig();
    return await this.registerServer(serverId, config);
  }

  /**
   * 연결 테스트
   */
  async testConnection(serverId: number): Promise<ConnectionTestResult> {
    try {
      const response = await this.client.post<ApiResponse<ConnectionTestResult>>('/api/servers/test', {
        ServerId: serverId,
      });
      return response.data.Data || { Success: false, Message: response.data.Message };
    } catch (error: any) {
      return { Success: false, Message: error.message };
    }
  }

  /**
   * 서버 리소스 조회
   */
  async getServerResources(serverId: number): Promise<ServerResources | null> {
    try {
      const response = await this.client.post<ApiResponse<ServerResources>>('/api/servers/resources', {
        ServerId: serverId,
      });
      return response.data.Success ? response.data.Data || null : null;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to get resources for server ${serverId}:`, error);
      return null;
    }
  }

  /**
   * VM 목록 조회
   */
  async getVMs(serverId: number): Promise<VmInfo[]> {
    try {
      const response = await this.client.post<ApiResponse<VmInfo[]>>('/api/vms/list', {
        ServerId: serverId,
      });
      return response.data.Success ? response.data.Data || [] : [];
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to get VMs for server ${serverId}:`, error);
      return [];
    }
  }

  /**
   * 단일 VM 조회
   */
  async getVM(serverId: number, vmId: string): Promise<VmInfo | null> {
    try {
      const response = await this.client.post<ApiResponse<VmInfo>>('/api/vms/get', {
        ServerId: serverId,
        VmId: vmId,
      });
      return response.data.Success ? response.data.Data || null : null;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to get VM ${vmId}:`, error);
      return null;
    }
  }

  /**
   * VM 시작
   */
  async startVM(serverId: number, vmId: string): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/vms/start', {
        ServerId: serverId,
        VmId: vmId,
      });
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to start VM ${vmId}:`, error);
      return false;
    }
  }

  /**
   * VM 정지
   */
  async stopVM(serverId: number, vmId: string): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/vms/stop', {
        ServerId: serverId,
        VmId: vmId,
      });
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to stop VM ${vmId}:`, error);
      return false;
    }
  }

  /**
   * VM 강제 종료
   */
  async forceStopVM(serverId: number, vmId: string): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/vms/force-stop', {
        ServerId: serverId,
        VmId: vmId,
      });
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to force stop VM ${vmId}:`, error);
      return false;
    }
  }

  /**
   * VM 재시작
   */
  async restartVM(serverId: number, vmId: string): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/vms/restart', {
        ServerId: serverId,
        VmId: vmId,
      });
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to restart VM ${vmId}:`, error);
      return false;
    }
  }

  /**
   * VM 네트워크 정보 조회
   */
  async getVMNetworkInfo(serverId: number, vmId: string): Promise<VmNetworkInfo | null> {
    try {
      const response = await this.client.post<ApiResponse<VmNetworkInfo>>('/api/vms/network', {
        ServerId: serverId,
        VmId: vmId,
      });
      return response.data.Success ? response.data.Data || null : null;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to get VM network info ${vmId}:`, error);
      return null;
    }
  }

  /**
   * 스냅샷 목록 조회
   */
  async getSnapshots(serverId: number, vmId: string): Promise<SnapshotInfo[]> {
    try {
      const response = await this.client.post<ApiResponse<SnapshotInfo[]>>('/api/snapshots/list', {
        ServerId: serverId,
        VmId: vmId,
      });
      return response.data.Success ? response.data.Data || [] : [];
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to get snapshots for VM ${vmId}:`, error);
      return [];
    }
  }

  /**
   * 스냅샷 생성
   */
  async createSnapshot(serverId: number, vmId: string, name: string): Promise<SnapshotInfo | null> {
    try {
      const response = await this.client.post<ApiResponse<SnapshotInfo>>('/api/snapshots/create', {
        ServerId: serverId,
        VmId: vmId,
        Name: name,
      });
      return response.data.Success ? response.data.Data || null : null;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to create snapshot for VM ${vmId}:`, error);
      return null;
    }
  }

  /**
   * 스냅샷 복원
   */
  async restoreSnapshot(serverId: number, vmId: string, snapshotId: string): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/snapshots/restore', {
        ServerId: serverId,
        VmId: vmId,
        SnapshotId: snapshotId,
      });
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to restore snapshot ${snapshotId}:`, error);
      return false;
    }
  }

  /**
   * 스냅샷 삭제
   */
  async deleteSnapshot(serverId: number, vmId: string, snapshotId: string): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/snapshots/delete', {
        ServerId: serverId,
        VmId: vmId,
        SnapshotId: snapshotId,
      });
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to delete snapshot ${snapshotId}:`, error);
      return false;
    }
  }

  /**
   * 캐시 무효화
   */
  async invalidateCache(serverId?: number): Promise<boolean> {
    try {
      const response = await this.client.post<ApiResponse<any>>('/api/cache/invalidate', {
        ServerId: serverId || 0,
      });
      return response.data.Success;
    } catch (error) {
      console.error(`[HyperVServiceClient] Failed to invalidate cache:`, error);
      return false;
    }
  }

  /**
   * 등록된 서버 ID 목록
   */
  getRegisteredServerIds(): number[] {
    return Array.from(this.registeredServers);
  }
}

// 싱글톤 인스턴스
const hyperVServiceClient = new HyperVServiceClient();

export default hyperVServiceClient;
export { HyperVServiceClient, ServerConfig, VmInfo, VmNetworkInfo, SnapshotInfo, ServerResources, ConnectionTestResult };
