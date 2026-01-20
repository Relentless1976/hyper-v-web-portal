import { Request, Response, NextFunction } from 'express';
import { AppError } from '../middleware/error.middleware';
import { successResponse } from '../utils/response';
import { vmAssignmentModel } from '../models/vmAssignment.model';
import { serverModel } from '../models/server.model';
import hyperVService, { ServerCredentials } from '../services/hyperv.service';

// 헬퍼: 서버 크리덴셜 가져오기
const getServerCredentials = async (serverId: number): Promise<ServerCredentials> => {
  const server = await serverModel.findByIdWithPassword(serverId);
  if (!server) throw new AppError(404, '서버를 찾을 수 없습니다.');
  return {
    hostname: server.hostname,
    username: server.username,
    password: server.password,
    port: server.port,
    useSsl: server.use_ssl
  };
};

// ==========================================
// [User Portal] 사용자용 (Assignment ID 기반)
// ==========================================

export const getMyVMs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const userId = req.user?.id;
    if (!userId) throw new AppError(401, '인증 정보가 없습니다.');

    const assignments = await vmAssignmentModel.findByUserId(userId);
    if (!assignments || assignments.length === 0) {
      return successResponse(res, [], '할당된 VM이 없습니다.');
    }

    const serverMap = new Map<number, any[]>();
    assignments.forEach(a => {
      if (!serverMap.has(a.server_id)) serverMap.set(a.server_id, []);
      serverMap.get(a.server_id)!.push(a);
    });

    const resultList = [];

    for (const [serverId, serverAssignments] of serverMap.entries()) {
      try {
        const credentials = await getServerCredentials(serverId);
        const realTimeVMs = await hyperVService.getVMs(credentials, serverId);
        
        for (const assignment of serverAssignments) {
          const vmInfo = realTimeVMs.find(v => v.id === assignment.vm_id);
          resultList.push({
            id: assignment.id,
            vm_id: assignment.vm_id,
            vm_name: assignment.vm_name,
            server_id: assignment.server_id,
            server_name: assignment.server_name,
            state: vmInfo ? vmInfo.state : 'Unknown',
            hasGpu: vmInfo ? vmInfo.hasGpu : false
          });
        }
      } catch (error) {
        console.error(`서버(${serverId}) 연결 실패:`, error);
        for (const assignment of serverAssignments) {
          resultList.push({
            ...assignment,
            state: 'Unknown (Connection Error)',
            hasGpu: false
          });
        }
      }
    }

    successResponse(res, resultList, '내 VM 목록을 조회했습니다.');
  } catch (error: any) {
    next(error instanceof AppError ? error : new AppError(500, `VM 목록 조회 실패: ${error.message}`));
  }
};

export const startVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(id));
    if (!assignment) throw new AppError(404, 'VM 할당 정보를 찾을 수 없습니다.');
    if (req.user?.role !== 'admin' && assignment.user_id !== req.user?.id) throw new AppError(403, '권한이 없습니다.');

    const credentials = await getServerCredentials(assignment.server_id);
    const success = await hyperVService.startVM(credentials, assignment.vm_id, assignment.server_id);
    if (!success) throw new AppError(500, 'VM 시작 명령 실패');
    
    successResponse(res, { state: 'Running' }, 'VM이 시작되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const stopVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(id));
    if (!assignment) throw new AppError(404, 'VM 할당 정보를 찾을 수 없습니다.');
    if (req.user?.role !== 'admin' && assignment.user_id !== req.user?.id) throw new AppError(403, '권한이 없습니다.');

    const credentials = await getServerCredentials(assignment.server_id);
    const success = await hyperVService.stopVM(credentials, assignment.vm_id, assignment.server_id);
    if (!success) throw new AppError(500, 'VM 종료 명령 실패');
    
    successResponse(res, { state: 'Off' }, 'VM이 종료되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const forceStopVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(id));
    if (!assignment) throw new AppError(404, 'VM 할당 정보를 찾을 수 없습니다.');
    if (req.user?.role !== 'admin' && assignment.user_id !== req.user?.id) throw new AppError(403, '권한이 없습니다.');

    const credentials = await getServerCredentials(assignment.server_id);
    const success = await hyperVService.forceStopVM(credentials, assignment.vm_id, assignment.server_id);
    if (!success) throw new AppError(500, 'VM 강제 종료 명령 실패');
    
    successResponse(res, { state: 'Off' }, 'VM이 강제 종료되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const restartVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(id));
    if (!assignment) throw new AppError(404, 'VM 할당 정보를 찾을 수 없습니다.');
    if (req.user?.role !== 'admin' && assignment.user_id !== req.user?.id) throw new AppError(403, '권한이 없습니다.');

    const credentials = await getServerCredentials(assignment.server_id);
    const success = await hyperVService.restartVM(credentials, assignment.vm_id, assignment.server_id);
    if (!success) throw new AppError(500, 'VM 재부팅 명령 실패');
    
    successResponse(res, { state: 'Running' }, 'VM이 재부팅되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const getConnectionInfo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(id));
    if (!assignment) throw new AppError(404, 'VM 할당 정보를 찾을 수 없습니다.');
    if (req.user?.role !== 'admin' && assignment.user_id !== req.user?.id) throw new AppError(403, '권한이 없습니다.');

    const credentials = await getServerCredentials(assignment.server_id);
    const networkInfo = await hyperVService.getVMNetworkInfo(credentials, assignment.vm_id, assignment.server_id);
    const server = await serverModel.findById(assignment.server_id);
    
    successResponse(res, {
      vm_id: assignment.vm_id,
      vm_name: assignment.vm_name,
      server_id: assignment.server_id,
      server_name: server?.name || 'Unknown Server',
      server_type: server?.type,
      vm_ip: networkInfo?.ip || null,
      rdp_port: networkInfo?.port || 3389,
      quic_server_host: server?.type === 'external' ? (process.env.API_SERVER_HOST || req.get('host')?.split(':')[0]) : null,
      quic_server_port: server?.type === 'external' ? (parseInt(process.env.QUIC_SERVER_PORT || '4433')) : null
    }, '접속 정보를 조회했습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

// ==========================================
// [Admin Portal] 관리자용 (ServerID + VMID 기반)
// ==========================================

export const adminStartVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.user?.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const success = await hyperVService.startVM(credentials, vmId, Number(serverId));
    if (!success) throw new AppError(500, 'VM 시작 명령 실패');
    successResponse(res, { state: 'Running' }, 'VM이 시작되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const adminStopVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.user?.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const success = await hyperVService.stopVM(credentials, vmId, Number(serverId));
    if (!success) throw new AppError(500, 'VM 종료 명령 실패');
    successResponse(res, { state: 'Off' }, 'VM이 종료되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const adminForceStopVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.user?.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const success = await hyperVService.forceStopVM(credentials, vmId, Number(serverId));
    if (!success) throw new AppError(500, 'VM 강제 종료 명령 실패');
    successResponse(res, { state: 'Off' }, 'VM이 강제 종료되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const adminRestartVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.user?.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const success = await hyperVService.restartVM(credentials, vmId, Number(serverId));
    if (!success) throw new AppError(500, 'VM 재부팅 명령 실패');
    successResponse(res, { state: 'Running' }, 'VM이 재부팅되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

export const adminGetVMConnectionInfo = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (req.user?.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const networkInfo = await hyperVService.getVMNetworkInfo(credentials, vmId, Number(serverId));
    const server = await serverModel.findById(Number(serverId));
    
    successResponse(res, {
      vm_id: vmId,
      server_id: Number(serverId),
      vm_ip: networkInfo?.ip || null,
      rdp_port: networkInfo?.port || 3389,
      quic_server_host: server?.type === 'external' ? (process.env.API_SERVER_HOST || req.get('host')?.split(':')[0]) : null,
      quic_server_port: server?.type === 'external' ? (parseInt(process.env.QUIC_SERVER_PORT || '4433')) : null
    }, '접속 정보를 조회했습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, error.message)); }
};

// [System] 내부용 (QUIC Proxy 등에서 사용)
export const internalGetVMNetwork = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serverId, vmId } = req.body;
    if (!serverId || !vmId) throw new AppError(400, 'ServerId and VmId are required');
    const credentials = await getServerCredentials(Number(serverId));
    const networkInfo = await hyperVService.getVMNetworkInfo(credentials, vmId, Number(serverId));
    successResponse(res, networkInfo, 'Internal VM network info retrieved');
  } catch (error: any) { next(new AppError(500, error.message)); }
};