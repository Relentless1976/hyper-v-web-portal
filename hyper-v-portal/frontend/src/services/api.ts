import axios, { AxiosInstance, AxiosError } from 'axios';
import { 
  ApiResponse, 
  AuthResponse, 
  SetupCheckResponse,
  LoginRequest,
  SetupRequest,
  ChangePasswordRequest,
  User,
  CreateUserRequest,
  ResetPasswordRequest,
  Server,
  CreateServerRequest,
  UpdateServerRequest,
  ServerTestResult,
  VMAssignment,
  ServerResources,
  ServerDashboard
} from '../types';

// API 기본 URL
const API_BASE_URL = '/api/v1';

// Axios 인스턴스 생성
const api: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// 요청 인터셉터 - 토큰 자동 추가
api.interceptors.request.use(
  (config) => {
    // [수정] sessionStorage 사용
    const token = sessionStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// 응답 인터셉터 - 에러 처리
api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiResponse<null>>) => {
    // 401 에러이고, 로그인/인증 관련 API가 아닌 경우에만 처리
    const isAuthApi = error.config?.url?.includes('/auth/');
    if (error.response?.status === 401 && !isAuthApi) {
      // 인증 만료 - 토큰 및 인증 상태 제거 (sessionStorage)
      sessionStorage.removeItem('token');
      sessionStorage.removeItem('auth-storage');
      
      // 현재 페이지가 로그인 페이지가 아닐 때만 리다이렉트
      if (!window.location.pathname.includes('/login')) {
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

// Auth API
export const authApi = {
  // 초기 설정 필요 여부 확인
  checkSetup: async (): Promise<ApiResponse<SetupCheckResponse>> => {
    const response = await api.get<ApiResponse<SetupCheckResponse>>('/auth/check-setup');
    return response.data;
  },

  // Admin 계정 생성 (최초 설정)
  setup: async (data: SetupRequest): Promise<ApiResponse<AuthResponse>> => {
    const response = await api.post<ApiResponse<AuthResponse>>('/auth/setup', data);
    return response.data;
  },

  // 로그인
  login: async (data: LoginRequest): Promise<ApiResponse<AuthResponse>> => {
    const response = await api.post<ApiResponse<AuthResponse>>('/auth/login', data);
    return response.data;
  },

  // 현재 사용자 정보
  getCurrentUser: async (): Promise<ApiResponse<{ user: User }>> => {
    const response = await api.get<ApiResponse<{ user: User }>>('/auth/me');
    return response.data;
  },

  // 비밀번호 변경
  changePassword: async (data: ChangePasswordRequest): Promise<ApiResponse<null>> => {
    const response = await api.post<ApiResponse<null>>('/auth/change-password', data);
    return response.data;
  },

  // 로그아웃
  logout: async (): Promise<ApiResponse<null>> => {
    const response = await api.post<ApiResponse<null>>('/auth/logout');
    return response.data;
  },
};

// User API (Admin 전용)
export const userApi = {
  // 모든 사용자 조회
  getAll: async (): Promise<ApiResponse<User[]>> => {
    const response = await api.get<ApiResponse<User[]>>('/users');
    return response.data;
  },

  // 일반 사용자만 조회
  getRegularUsers: async (): Promise<ApiResponse<User[]>> => {
    const response = await api.get<ApiResponse<User[]>>('/users/regular');
    return response.data;
  },

  // 특정 사용자 조회
  getById: async (id: number): Promise<ApiResponse<User>> => {
    const response = await api.get<ApiResponse<User>>(`/users/${id}`);
    return response.data;
  },

  // 사용자 생성
  create: async (data: CreateUserRequest): Promise<ApiResponse<User>> => {
    const response = await api.post<ApiResponse<User>>('/users', data);
    return response.data;
  },

  // 사용자 삭제
  delete: async (id: number): Promise<ApiResponse<null>> => {
    const response = await api.delete<ApiResponse<null>>(`/users/${id}`);
    return response.data;
  },

  // 비밀번호 초기화
  resetPassword: async (id: number, data: ResetPasswordRequest): Promise<ApiResponse<null>> => {
    const response = await api.post<ApiResponse<null>>(`/users/${id}/reset-password`, data);
    return response.data;
  },
};

// Server API (Admin 전용)
export const serverApi = {
  // 모든 서버 조회
  getAll: async (): Promise<ApiResponse<Server[]>> => {
    const response = await api.get<ApiResponse<Server[]>>('/servers');
    return response.data;
  },

  // 특정 서버 조회
  getById: async (id: number): Promise<ApiResponse<Server>> => {
    const response = await api.get<ApiResponse<Server>>(`/servers/${id}`);
    return response.data;
  },

  // 서버 생성
  create: async (data: CreateServerRequest): Promise<ApiResponse<Server>> => {
    const response = await api.post<ApiResponse<Server>>('/servers', data);
    return response.data;
  },

  // 서버 수정
  update: async (id: number, data: UpdateServerRequest): Promise<ApiResponse<Server>> => {
    const response = await api.put<ApiResponse<Server>>(`/servers/${id}`, data);
    return response.data;
  },

  // 서버 삭제
  delete: async (id: number): Promise<ApiResponse<null>> => {
    const response = await api.delete<ApiResponse<null>>(`/servers/${id}`);
    return response.data;
  },

  // 기본 서버 설정
  setDefault: async (id: number): Promise<ApiResponse<Server>> => {
    const response = await api.post<ApiResponse<Server>>(`/servers/${id}/set-default`);
    return response.data;
  },

  // 연결 테스트
  testConnection: async (id: number): Promise<ApiResponse<ServerTestResult>> => {
    const response = await api.post<ApiResponse<ServerTestResult>>(`/servers/${id}/test`);
    return response.data;
  },

  // 서버 리소스 사용량 조회
  getResources: async (id: number): Promise<ApiResponse<ServerResources>> => {
    const response = await api.get<ApiResponse<ServerResources>>(`/servers/${id}/resources`);
    return response.data;
  },

  // 서버 대시보드 정보 조회 (리소스 + VM)
  getDashboard: async (id: number): Promise<ApiResponse<ServerDashboard>> => {
    const response = await api.get<ApiResponse<ServerDashboard>>(`/servers/${id}/dashboard`);
    return response.data;
  },

  // 로컬(내부) 서버 IP 조회
  getLocalIP: async (): Promise<ApiResponse<{ ip: string }>> => {
    const response = await api.get<ApiResponse<{ ip: string }>>('/servers/local-ip');
    return response.data;
  },
};

// VM 할당 API (Admin 전용)
export const vmAssignmentApi = {
  // 모든 VM 할당 조회
  getAll: async (): Promise<ApiResponse<VMAssignment[]>> => {
    const response = await api.get<ApiResponse<VMAssignment[]>>('/vm-assignments');
    return response.data;
  },

  // 서버의 VM 목록 조회
  // - options.diagnostics=true: Hyper-V 연결 실패 시 개발자용 원인 로그를 함께 받을 수 있음 (Admin 화면)
  getServerVMs: async (
    serverId: number,
    options?: { diagnostics?: boolean }
  ): Promise<ApiResponse<{ id: string; name: string; state: string }[]>> => {
    const response = await api.get<ApiResponse<{ id: string; name: string; state: string }[]>>(
      `/vm-assignments/servers/${serverId}/vms`,
      options?.diagnostics ? { params: { diagnostics: 1 } } : undefined
    );
    return response.data;
  },

  // 사용자의 VM 할당 조회
  getUserAssignments: async (userId: number): Promise<ApiResponse<VMAssignment[]>> => {
    const response = await api.get<ApiResponse<VMAssignment[]>>(`/vm-assignments/users/${userId}`);
    return response.data;
  },

  // VM 할당 일괄 업데이트
  updateUserAssignments: async (
    userId: number, 
    assignments: { server_id: number; vm_id: string; vm_name: string }[]
  ): Promise<ApiResponse<VMAssignment[]>> => {
    const response = await api.put<ApiResponse<VMAssignment[]>>(`/vm-assignments/users/${userId}`, { assignments });
    return response.data;
  },

  // VM 할당 해제
  unassignVM: async (userId: number, assignmentId: number): Promise<ApiResponse<null>> => {
    const response = await api.delete<ApiResponse<null>>(`/vm-assignments/users/${userId}/${assignmentId}`);
    return response.data;
  },

  // VM 자격증명 설정
  setVmCredentials: async (assignmentId: number, credentials: { username: string; password: string; domain?: string }): Promise<ApiResponse<null>> => {
    const response = await api.put<ApiResponse<null>>(`/vm-assignments/${assignmentId}/credentials`, credentials);
    return response.data;
  },

  // VM 자격증명 조회
  getVmCredentials: async (assignmentId: number): Promise<ApiResponse<{ hasCredentials: boolean; username: string; domain: string }>> => {
    const response = await api.get<ApiResponse<{ hasCredentials: boolean; username: string; domain: string }>>(`/vm-assignments/${assignmentId}/credentials`);
    return response.data;
  },

  // VM 자격증명 삭제
  deleteVmCredentials: async (assignmentId: number): Promise<ApiResponse<null>> => {
    const response = await api.delete<ApiResponse<null>>(`/vm-assignments/${assignmentId}/credentials`);
    return response.data;
  },
};

// 사용자용 VM API
export const userVmApi = {
  // 내 VM 목록 조회
  getMyVMs: async (): Promise<ApiResponse<{
    id: number;
    vm_id: string;
    vm_name: string;
    server_id: number;
    server_name: string;
    state: string;
  }[]>> => {
    const response = await api.get<ApiResponse<any>>('/vms/my');
    return response.data;
  },

  // VM 시작
  startVM: async (assignmentId: number): Promise<ApiResponse<{ state: string }>> => {
    const response = await api.post<ApiResponse<{ state: string }>>(`/vms/${assignmentId}/start`);
    return response.data;
  },

  // VM 종료
  stopVM: async (assignmentId: number): Promise<ApiResponse<{ state: string }>> => {
    const response = await api.post<ApiResponse<{ state: string }>>(`/vms/${assignmentId}/stop`);
    return response.data;
  },

  // VM 강제 종료
  forceStopVM: async (assignmentId: number): Promise<ApiResponse<{ state: string }>> => {
    const response = await api.post<ApiResponse<{ state: string }>>(`/vms/${assignmentId}/force-stop`);
    return response.data;
  },

  // VM 재부팅
  restartVM: async (assignmentId: number): Promise<ApiResponse<{ state: string }>> => {
    const response = await api.post<ApiResponse<{ state: string }>>(`/vms/${assignmentId}/restart`);
    return response.data;
  },

  // VM 접속 정보 조회 (QUIC 터널 정보 포함)
  getConnectionInfo: async (assignmentId: number): Promise<ApiResponse<{
    vm_id: string;
    vm_name: string;
    server_id: number;
    server_name: string;
    server_type: string;
    vm_ip: string | null;
    rdp_port: number;
    quic_server_host: string;
    quic_server_port: number;
  }>> => {
    const response = await api.get<ApiResponse<any>>(`/vms/${assignmentId}/connection-info`);
    return response.data;
  },
};

// 스냅샷 API
export const snapshotApi = {
  // 스냅샷 목록 조회
  getSnapshots: async (assignmentId: number): Promise<ApiResponse<{
    id: string;
    name: string;
    createdAt: string;
    vmId: string;
    serverId: number;
  }[]>> => {
    const response = await api.get<ApiResponse<any>>(`/snapshots/${assignmentId}`);
    return response.data;
  },

  // 스냅샷 생성
  createSnapshot: async (assignmentId: number, name: string): Promise<ApiResponse<{
    id: string;
    name: string;
    createdAt: string;
  }>> => {
    const response = await api.post<ApiResponse<any>>(`/snapshots/${assignmentId}`, { name });
    return response.data;
  },

  // 스냅샷 복원
  restoreSnapshot: async (assignmentId: number, snapshotId: string): Promise<ApiResponse<{ restored: boolean }>> => {
    const response = await api.post<ApiResponse<any>>(`/snapshots/${assignmentId}/${snapshotId}/restore`);
    return response.data;
  },

  // 스냅샷 삭제
  deleteSnapshot: async (assignmentId: number, snapshotId: string): Promise<ApiResponse<{ deleted: boolean }>> => {
    const response = await api.delete<ApiResponse<any>>(`/snapshots/${assignmentId}/${snapshotId}`);
    return response.data;
  },
};

// 시스템 설정 API
export const settingsApi = {
  // 전체 설정 조회
  getAll: async () => {
    const response = await api.get('/settings');
    return response.data;
  },

  // SSL 설정
  getSsl: async () => {
    const response = await api.get('/settings/ssl');
    return response.data;
  },

  issueCertificate: async (domain: string, email: string) => {
    const response = await api.post('/settings/ssl/issue', { domain, email });
    return response.data;
  },

  generateSelfSigned: async (domain: string) => {
    const response = await api.post('/settings/ssl/self-signed', { domain });
    return response.data;
  },

  disableSsl: async () => {
    const response = await api.delete('/settings/ssl');
    return response.data;
  },

  // 포트 설정
  getPorts: async () => {
    const response = await api.get('/settings/ports');
    return response.data;
  },

  savePorts: async (settings: { portalPort?: number; httpsPort?: number; apiServerHost?: string; apiServerPort?: number }) => {
    const response = await api.put('/settings/ports', settings);
    return response.data;
  },

  // SSH 설정
  getSsh: async () => {
    const response = await api.get('/settings/ssh');
    return response.data;
  },

  saveSsh: async (settings: { host?: string; port?: number; username?: string; password?: string }) => {
    const response = await api.put('/settings/ssh', settings);
    return response.data;
  },

  // SSH 서버 관리
  getSshServerStatus: async () => {
    const response = await api.get('/settings/ssh-server/status');
    return response.data;
  },

  installSshServer: async (port: number) => {
    const response = await api.post('/settings/ssh-server/install', { port });
    return response.data;
  },

  uninstallSshServer: async () => {
    const response = await api.delete('/settings/ssh-server');
    return response.data;
  },

  changeSshServerPort: async (port: number) => {
    const response = await api.put('/settings/ssh-server/port', { port });
    return response.data;
  },

  toggleSshServer: async (action: 'start' | 'stop') => {
    const response = await api.post('/settings/ssh-server/toggle', { action });
    return response.data;
  },

  // 공인 IP 조회
  getPublicIp: async () => {
    const response = await api.get('/settings/public-ip');
    return response.data;
  },

  // 서버 재시작
  restartServer: async () => {
    const response = await api.post('/settings/restart');
    return response.data;
  },
};

// GPU 파티셔닝 API (Admin 전용)
export const gpuApi = {
  // 서버의 GPU 목록 조회
  getGpuList: async (serverId: number): Promise<ApiResponse<any[]>> => {
    const response = await api.get<ApiResponse<any[]>>(`/gpu/servers/${serverId}/gpus`);
    return response.data;
  },

  // VM GPU 상태 조회
  getVmGpuStatus: async (
    serverId: number,
    vmId: string,
    config?: { timeout?: number; signal?: AbortSignal }
  ): Promise<ApiResponse<any>> => {
    // NOTE: Without a timeout, a hung request can leave the modal in an endless loading state.
    const response = await api.get<ApiResponse<any>>(`/gpu/servers/${serverId}/vms/${vmId}/gpu`, {
      timeout: config?.timeout,
      signal: config?.signal,
    });
    return response.data;
  },

  // GPU 할당
  assignGpu: async (serverId: number, vmId: string, mode: 'auto' | 'manual', percentage?: number): Promise<ApiResponse<{
    Success: boolean;
    Message: string;
    Percentage?: number;
  }>> => {
    const response = await api.post<ApiResponse<any>>(`/gpu/servers/${serverId}/vms/${vmId}/gpu`, {
      mode,
      percentage: mode === 'manual' ? percentage : undefined,
    });
    return response.data;
  },

  // GPU 할당 수정
  updateGpuAllocation: async (serverId: number, vmId: string, percentage: number): Promise<ApiResponse<{
    Success: boolean;
    Message: string;
    Percentage?: number;
  }>> => {
    const response = await api.put<ApiResponse<any>>(`/gpu/servers/${serverId}/vms/${vmId}/gpu`, {
      percentage,
    });
    return response.data;
  },

  // GPU 할당 해제
  removeGpuAllocation: async (serverId: number, vmId: string): Promise<ApiResponse<{
    Success: boolean;
    Message: string;
  }>> => {
    const response = await api.delete<ApiResponse<any>>(`/gpu/servers/${serverId}/vms/${vmId}/gpu`);
    return response.data;
  },
};

export default api;