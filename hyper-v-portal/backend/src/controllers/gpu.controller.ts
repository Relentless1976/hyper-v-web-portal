import { Request, Response, NextFunction } from 'express';
import { serverModel } from '../models/server.model';
import { successResponse } from '../utils/response';
import { AppError } from '../middleware/error.middleware';
import hyperVService from '../services/hyperv.service';

const getServerCredentials = async (serverId: number) => {
  const server = await serverModel.findByIdWithPassword(serverId);
  if (!server) {
    throw new AppError(404, '서버를 찾을 수 없습니다.');
  }
  return {
    hostname: server.hostname,
    username: server.username,
    password: server.password,
    port: server.port,
    useSsl: server.use_ssl,
  };
};

export const getGpuList = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const gpuList = await hyperVService.getGpuList(credentials, Number(serverId));
    successResponse(res, gpuList, 'GPU 목록을 조회했습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, `GPU 목록 조회 실패: ${error.message}`)); }
};

export const getVmGpuStatus = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const gpuStatus = await hyperVService.getVmGpuStatus(credentials, vmId, Number(serverId));
    successResponse(res, gpuStatus, 'VM GPU 상태를 조회했습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, `VM GPU 상태 조회 실패: ${error.message}`)); }
};

export const assignGpu = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const { mode, percentage } = req.body;

    if (mode === 'manual') {
      if (typeof percentage !== 'number' || percentage < 1 || percentage > 100) {
        throw new AppError(400, 'GPU 할당 비율은 1에서 100 사이의 숫자여야 합니다.');
      }
    }

    const credentials = await getServerCredentials(Number(serverId));
    const result = await hyperVService.assignGpuPartition(
      credentials,
      vmId,
      Number(serverId),
      mode === 'auto' ? null : percentage
    );
    successResponse(res, result, 'GPU 파티셔닝이 완료되었습니다.');
  } catch (error: any) {
    // [수정] 상세한 에러 메시지 전달
    console.error('[GPU Controller] Assign Error:', error);
    next(new AppError(500, `${error.message}`));
  }
};

export const updateGpuAllocation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const { percentage } = req.body;
    if (typeof percentage !== 'number' || percentage < 1 || percentage > 100) throw new AppError(400, 'GPU 할당 비율은 1에서 100 사이의 숫자여야 합니다.');
    
    const credentials = await getServerCredentials(Number(serverId));
    const result = await hyperVService.updateGpuPartition(credentials, vmId, Number(serverId), percentage);
    successResponse(res, result, 'GPU 할당이 수정되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, `GPU 할당 수정 실패: ${error.message}`)); }
};

export const removeGpuAllocation = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') throw new AppError(403, '관리자 권한이 필요합니다.');
    const { serverId, vmId } = req.params;
    const credentials = await getServerCredentials(Number(serverId));
    const result = await hyperVService.removeGpuPartition(credentials, vmId, Number(serverId));
    successResponse(res, result, 'GPU 할당이 해제되었습니다.');
  } catch (error: any) { next(error instanceof AppError ? error : new AppError(500, `GPU 할당 해제 실패: ${error.message}`)); }
};