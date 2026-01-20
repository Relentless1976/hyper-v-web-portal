// Agent 연동 서비스
const AGENT_PORT = 23847;
const AGENT_BASE_URL = `http://localhost:${AGENT_PORT}`;

export interface AgentStatus {
  status: string;
  version: string;
  timestamp: string;
  activeTunnels?: number;
}

export interface RdpConnectParams {
  host: string;
  port: number;
  username?: string;
  password?: string;
  domain?: string;
  /** RDP 창 제목(=VM 이름)으로 사용 */
  vmName?: string;
}

export interface SshTunnelParams {
  sshHost: string;
  sshPort: number;
  sshUsername: string;
  sshPassword: string;
}

export interface QuicTunnelParams {
  quicHost: string;
  quicPort: number;
  token?: string;
}

export interface RdpWithTunnelParams {
  host: string;
  port: number;
  username?: string;
  password?: string;
  domain?: string;
  /** RDP 창 제목(=VM 이름)으로 사용 */
  vmName?: string;
  sshTunnel?: SshTunnelParams;
  quicTunnel?: QuicTunnelParams;
}

export interface AgentResponse {
  success: boolean;
  message: string;
  data?: any;
  tunnelPort?: number;
}

export interface TunnelInfo {
  localPort: number;
  remoteHost: string;
  remotePort: number;
  sshHost: string;
  sshPort: number;
  createdAt: string;
}

class AgentService {
  private baseUrl: string;
  private statusCallbacks: ((installed: boolean) => void)[] = [];
  private pollingInterval: number | null = null;

  constructor() {
    this.baseUrl = AGENT_BASE_URL;
  }

  /**
   * Agent 상태 확인
   */
  async checkStatus(): Promise<AgentStatus | null> {
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 2000);
      
      const response = await fetch(`${this.baseUrl}/api/status`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json();
        return data.data;
      }
      return null;
    } catch {
      return null;
    }
  }

  /**
   * Agent 설치 여부 확인
   */
  async isAgentInstalled(): Promise<boolean> {
    const status = await this.checkStatus();
    return status !== null;
  }

  /**
   * Agent 상태 변경 콜백 등록
   */
  onStatusChange(callback: (installed: boolean) => void) {
    this.statusCallbacks.push(callback);
  }

  /**
   * Agent 상태 변경 콜백 제거
   */
  offStatusChange(callback: (installed: boolean) => void) {
    this.statusCallbacks = this.statusCallbacks.filter(cb => cb !== callback);
  }

  /**
   * Agent 상태 폴링 시작
   */
  startPolling(intervalMs: number = 3000) {
    if (this.pollingInterval) return;
    
    let lastStatus: boolean | null = null;
    
    const poll = async () => {
      const installed = await this.isAgentInstalled();
      if (lastStatus !== installed) {
        lastStatus = installed;
        this.statusCallbacks.forEach(cb => cb(installed));
      }
    };

    poll(); // 즉시 실행
    this.pollingInterval = window.setInterval(poll, intervalMs);
  }

  /**
   * Agent 상태 폴링 중지
   */
  stopPolling() {
    if (this.pollingInterval) {
      clearInterval(this.pollingInterval);
      this.pollingInterval = null;
    }
  }

  /**
   * RDP 연결 (원격 데스크톱) - 직접 연결
   */
  async connectRdp(params: RdpConnectParams): Promise<AgentResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/connect/rdp`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: params.host,
          port: params.port,
          username: params.username,
          password: params.password,
          domain: params.domain,
          vmName: params.vmName,
        }),
      });

      return await response.json();
    } catch (error) {
      return {
        success: false,
        message: 'Agent에 연결할 수 없습니다. Agent가 실행 중인지 확인해주세요.',
      };
    }
  }

  /**
   * RDP 연결 (SSH/QUIC 터널 포함) - 통합 API
   * 터널 정보가 있으면 터널을 생성 후 연결, 없으면 직접 연결
   */
  async connectRdpWithTunnel(params: RdpWithTunnelParams): Promise<AgentResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/connect/rdp-with-tunnel`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: params.host,
          port: params.port,
          username: params.username,
          password: params.password,
          domain: params.domain,
          vmName: params.vmName,
          // SSH 터널 (하위 호환성)
          sshTunnel: params.sshTunnel ? {
            sshHost: params.sshTunnel.sshHost,
            sshPort: params.sshTunnel.sshPort,
            sshUsername: params.sshTunnel.sshUsername,
            sshPassword: params.sshTunnel.sshPassword,
          } : null,
          // QUIC 터널 (새로운 방식)
          quicTunnel: params.quicTunnel ? {
            quicHost: params.quicTunnel.quicHost,
            quicPort: params.quicTunnel.quicPort,
            token: params.quicTunnel.token,
          } : null,
        }),
      });

      return await response.json();
    } catch (error) {
      return {
        success: false,
        message: 'Agent에 연결할 수 없습니다. Agent가 실행 중인지 확인해주세요.',
      };
    }
  }

  /**
   * SSH 터널 생성
   */
  async createTunnel(
    sshHost: string,
    sshPort: number,
    sshUsername: string,
    sshPassword: string,
    remoteHost: string,
    remotePort: number
  ): Promise<AgentResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tunnel/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sshHost,
          sshPort,
          sshUsername,
          sshPassword,
          remoteHost,
          remotePort,
        }),
      });

      return await response.json();
    } catch (error) {
      return {
        success: false,
        message: 'Agent에 연결할 수 없습니다.',
      };
    }
  }

  /**
   * 활성 터널 목록 조회
   */
  async listTunnels(): Promise<TunnelInfo[]> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tunnel/list`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      });

      const data = await response.json();
      return data.success ? data.data : [];
    } catch {
      return [];
    }
  }

  /**
   * 특정 터널 종료
   */
  async closeTunnel(localPort: number): Promise<AgentResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tunnel/close`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ localPort }),
      });

      return await response.json();
    } catch (error) {
      return {
        success: false,
        message: 'Agent에 연결할 수 없습니다.',
      };
    }
  }

  /**
   * 모든 터널 종료
   */
  async closeAllTunnels(): Promise<AgentResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/tunnel/close-all`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
      });

      return await response.json();
    } catch (error) {
      return {
        success: false,
        message: 'Agent에 연결할 수 없습니다.',
      };
    }
  }

  /**
   * 자격 증명 저장
   */
  async saveCredential(target: string, username: string, password: string): Promise<AgentResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/credential/save`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target, username, password }),
      });

      return await response.json();
    } catch (error) {
      return {
        success: false,
        message: 'Agent에 연결할 수 없습니다.',
      };
    }
  }

  /**
   * 자격 증명 삭제
   */
  async deleteCredential(target: string): Promise<AgentResponse> {
    try {
      const response = await fetch(`${this.baseUrl}/api/credential/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target }),
      });

      return await response.json();
    } catch (error) {
      return {
        success: false,
        message: 'Agent에 연결할 수 없습니다.',
      };
    }
  }
}

export const agentService = new AgentService();
export default agentService;
