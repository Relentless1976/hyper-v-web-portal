/**
 * Server Controller - PostgreSQL 전용
 */

import { Request, Response, NextFunction } from 'express';
import { serverModel } from '../models/server.model';
import { vmAssignmentModel } from '../models/vmAssignment.model';
import { successResponse } from '../utils/response';
import { AppError } from '../middleware/error.middleware';
import hyperVService from '../services/hyperv.service';
import os from 'os';

/**
 * 로컬 서버의 IP 주소 가져오기
 */
export const getLocalServerIP = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const interfaces = os.networkInterfaces();
    const ipAddresses: string[] = [];
    
    for (const name of Object.keys(interfaces)) {
      const iface = interfaces[name];
      if (!iface) continue;
      
      for (const info of iface) {
        if (info.family === 'IPv4' && !info.internal) {
          ipAddresses.push(info.address);
        }
      }
    }
    
    const sortedIPs = ipAddresses.sort((a, b) => {
      const isPrivateA = a.startsWith('10.') || a.startsWith('192.168.') || /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(a);
      const isPrivateB = b.startsWith('10.') || b.startsWith('192.168.') || /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(b);
      if (isPrivateA && !isPrivateB) return -1;
      if (!isPrivateA && isPrivateB) return 1;
      return 0;
    });
    
    successResponse(res, {
      ip: sortedIPs[0] || null,
      allIPs: sortedIPs,
    }, '로컬 IP를 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 모든 서버 조회
 */
export const getAllServers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const servers = await serverModel.findAll();
    successResponse(res, servers, '서버 목록을 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 특정 서버 조회
 */
export const getServerById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const server = await serverModel.findById(Number(id));
    
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    successResponse(res, server, '서버 정보를 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 서버 생성
 */
export const createServer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { name, type, hostname, port, username, password, use_ssl, is_default } = req.body;
    
    if (!name || !type || !hostname || !username || !password) {
      throw new AppError(400, '필수 필드를 모두 입력해주세요.');
    }
    
    if (!['internal', 'external'].includes(type)) {
      throw new AppError(400, '서버 타입은 internal 또는 external이어야 합니다.');
    }
    
    const existingServer = await serverModel.findByName(name);
    if (existingServer) {
      throw new AppError(409, '이미 존재하는 서버 이름입니다.');
    }
    
    const newServer = await serverModel.create({
      name,
      type,
      hostname,
      port,
      username,
      password,
      use_ssl,
      is_default,
    });
    
    successResponse(res, newServer, '서버가 등록되었습니다.', 201);
  } catch (error) {
    next(error);
  }
};

/**
 * 서버 수정
 */
export const updateServer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const serverId = Number(id);
    
    const server = await serverModel.findById(serverId);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    const { name, type, hostname, port, username, password, use_ssl, is_default } = req.body;
    
    if (name && name !== server.name) {
      const existingServer = await serverModel.findByName(name);
      if (existingServer) {
        throw new AppError(409, '이미 존재하는 서버 이름입니다.');
      }
    }
    
    const updatedServer = await serverModel.update(serverId, {
      name,
      type,
      hostname,
      port,
      username,
      password,
      use_ssl,
      is_default,
    });
    
    successResponse(res, updatedServer, '서버 정보가 수정되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 서버 삭제
 */
export const deleteServer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const serverId = Number(id);
    
    const server = await serverModel.findById(serverId);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    await vmAssignmentModel.deleteByServerId(serverId);
    await serverModel.delete(serverId);
    
    successResponse(res, null, '서버가 삭제되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 기본 서버 설정
 */
export const setDefaultServer = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const serverId = Number(id);
    
    const server = await serverModel.findById(serverId);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    const updatedServer = await serverModel.update(serverId, { is_default: true });
    
    successResponse(res, updatedServer, '기본 서버로 설정되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 서버 연결 테스트 (실제 WinRM 연결)
 */
export const testServerConnection = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const serverId = Number(id);
    
    const server = await serverModel.findByIdWithPassword(serverId);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    // [수정] 로그 포맷 개선: 서버 이름과 ID를 포함하여 명확한 연결 시도 로그 출력
    console.log(`[ConnectionTest] Server: ${server.name} (ID: ${server.id}) - Testing connection to: ${server.hostname} with user: ${server.username}`);
    
    const credentials = {
      hostname: server.hostname,
      username: server.username,
      password: server.password,
      port: server.port,
      useSsl: server.use_ssl,
    };
    
    const isConnected = await hyperVService.testConnection(credentials, serverId);
    
    const testResult = {
      success: isConnected,
      message: isConnected ? '연결 테스트 성공' : '연결 테스트 실패',
      serverName: server.name,
      hostname: server.hostname,
      port: server.port,
      testedAt: new Date().toISOString(),
    };
    
    if (!isConnected) {
      throw new AppError(503, '서버에 연결할 수 없습니다. 호스트명, 사용자명, 비밀번호를 확인하세요.');
    }
    
    successResponse(res, testResult, '서버 연결 테스트가 완료되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 서버의 VM 목록 조회 (실제 Hyper-V 연결)
 */
export const getServerVMs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const serverId = Number(id);
    
    const server = await serverModel.findByIdWithPassword(serverId);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    const credentials = {
      hostname: server.hostname,
      username: server.username,
      password: server.password,
      port: server.port,
      useSsl: server.use_ssl,
    };
    
    const vms = await hyperVService.getVMs(credentials, serverId);
    
    successResponse(res, vms, 'VM 목록을 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 서버 리소스 사용량 조회 (대시보드용)
 */
export const getServerResources = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const serverId = Number(id);
    
    const server = await serverModel.findByIdWithPassword(serverId);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    const credentials = {
      hostname: server.hostname,
      username: server.username,
      password: server.password,
      port: server.port,
      useSsl: server.use_ssl,
    };
    
    const resources = await hyperVService.getServerResources(credentials, serverId);
    
    if (!resources) {
      throw new AppError(503, '서버 리소스 정보를 조회할 수 없습니다.');
    }
    
    successResponse(res, resources, '서버 리소스 정보를 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 서버 대시보드 정보 조회 (리소스 + VM 상세)
 */
export const getServerDashboard = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const serverId = Number(id);
    
    const server = await serverModel.findByIdWithPassword(serverId);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    const credentials = {
      hostname: server.hostname,
      username: server.username,
      password: server.password,
      port: server.port,
      useSsl: server.use_ssl,
    };
    
    const [resources, vms] = await Promise.all([
      hyperVService.getServerResources(credentials, serverId),
      hyperVService.getVMDetails(credentials, serverId),
    ]);
    
    const dashboard = {
      server: {
        id: server.id,
        name: server.name,
        type: server.type,
        hostname: server.hostname,
        is_default: server.is_default,
      },
      resources: resources || {
        cpuUsage: 0,
        cpuCores: 0,
        cpuThreads: 0,
        memoryTotal: 0,
        memoryUsed: 0,
        memoryUsage: 0,
        disks: [],
        uptime: '-',
      },
      vms: vms || [],
      status: resources ? 'online' : 'offline',
    };
    
    successResponse(res, dashboard, '서버 대시보드 정보를 조회했습니다.');
  } catch (error: any) {
    const { id } = req.params;
    const server = await serverModel.findById(Number(id));
    
    if (server) {
      const dashboard = {
        server: {
          id: server.id,
          name: server.name,
          type: server.type,
          hostname: server.hostname,
          is_default: server.is_default,
        },
        resources: {
          cpuUsage: 0,
          cpuCores: 0,
          cpuThreads: 0,
          memoryTotal: 0,
          memoryUsed: 0,
          memoryUsage: 0,
          disks: [],
          uptime: '-',
        },
        vms: [],
        status: 'offline',
        error: error.message,
      };
      
      successResponse(res, dashboard, '서버에 연결할 수 없습니다.');
    } else {
      next(error);
    }
  }
};