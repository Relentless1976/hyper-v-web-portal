// 사용자 타입
export interface User {
  id: number;
  username: string;
  role: 'admin' | 'user';
  created_at: string;
  updated_at: string;
}

// API 응답 타입
export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  timestamp: string;
}

// 인증 응답 타입
export interface AuthResponse {
  user: User;
  token: string;
  expiresIn: string;
}

// 설정 확인 응답 타입
export interface SetupCheckResponse {
  setupRequired: boolean;
  message: string;
}

// 로그인 요청 타입
export interface LoginRequest {
  username: string;
  password: string;
}

// Admin 설정 요청 타입
export interface SetupRequest {
  username: string;
  password: string;
  confirmPassword: string;
}

// 비밀번호 변경 요청 타입
export interface ChangePasswordRequest {
  currentPassword: string;
  newPassword: string;
  confirmNewPassword: string;
}

// 사용자 생성 요청 타입
export interface CreateUserRequest {
  username: string;
  password: string;
  role?: 'admin' | 'user';
}

// 비밀번호 초기화 요청 타입
export interface ResetPasswordRequest {
  newPassword: string;
}

// 토스트 타입
export type ToastType = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration?: number;
}

// 서버 타입
export interface Server {
  id: number;
  name: string;
  type: 'internal' | 'external';
  hostname: string;
  port: number;
  username: string;
  use_ssl: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

// 서버 생성 요청 타입
export interface CreateServerRequest {
  name: string;
  type: 'internal' | 'external';
  hostname: string;
  port?: number;
  username: string;
  password: string;
  use_ssl?: boolean;
  is_default?: boolean;
}

// 서버 수정 요청 타입
export interface UpdateServerRequest {
  name?: string;
  type?: 'internal' | 'external';
  hostname?: string;
  port?: number;
  username?: string;
  password?: string;
  use_ssl?: boolean;
  is_default?: boolean;
}

// 서버 연결 테스트 결과 타입
export interface ServerTestResult {
  success: boolean;
  message: string;
  serverName: string;
  hostname: string;
  port: number;
  testedAt: string;
}

// VM 타입
export interface VM {
  id: string;
  name: string;
  state: 'Running' | 'Off' | 'Saved' | 'Paused';
  cpuCount: number;
  memoryGB: number;
  diskGB: number;
  serverId: number;
}

// VM 할당 타입
export interface VMAssignment {
  id: number;
  user_id: number;
  server_id: number;
  vm_id: string;
  vm_name: string;
  server_name?: string;
  created_at: string;
}

// 사용자 + VM 할당 정보
export interface UserWithAssignments extends User {
  assignments?: VMAssignment[];
}

// [추가됨] 디스크 정보 타입
export interface DiskInfo {
  letter: string;
  total: number;
  used: number;
  usage: number;
}

// [추가됨] VM 디스크 정보 타입
export interface VMDiskInfo {
  size: number;
}

// [추가됨] 서버 리소스 타입
export interface ServerResources {
  cpuUsage: number;
  cpuCores: number;
  cpuThreads: number;
  memoryTotal: number;
  memoryUsed: number;
  memoryUsage: number;
  disks: DiskInfo[];
  uptime: string;
}

// [추가됨] 서버 대시보드 타입
export interface ServerDashboard {
  server: {
    id: number;
    name: string;
    type: string;
    hostname: string;
    is_default: boolean;
  };
  resources: ServerResources;
  vms: {
    id: string;
    name: string;
    state: string;
    cpuUsage: number;
    cpuCount: number;
    memoryAssigned: number;
    memoryUsage: number;
    disks: VMDiskInfo[];
    uptime: string;
  }[];
  status: 'online' | 'offline';
  error?: string;
}