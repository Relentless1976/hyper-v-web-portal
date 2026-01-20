/**
 * Snapshot Controller - PostgreSQL 전용
 */

import { Request, Response, NextFunction } from 'express';
import { successResponse } from '../utils/response';
import { AppError } from '../middleware/error.middleware';
import vmAssignmentModel from '../models/vmAssignment.model';
import serverModel from '../models/server.model';
import hyperVService from '../services/hyperv.service';

/**
 * 서버 credentials 가져오기 헬퍼 함수
 */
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

/**
 * VM의 스냅샷 목록 조회
 */
export const getSnapshots = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError(401, '인증이 필요합니다.');
    }
    
    const { assignmentId } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    
    if (!assignment) {
      throw new AppError(404, 'VM을 찾을 수 없습니다.');
    }
    
    if (assignment.user_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, '접근 권한이 없습니다.');
    }
    
    const credentials = await getServerCredentials(assignment.server_id);
    const snapshots = await hyperVService.getSnapshots(credentials, assignment.vm_id, assignment.server_id);
    
    successResponse(res, snapshots, '스냅샷 목록을 조회했습니다.');
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 목록 조회 실패: ${error.message}`));
    }
  }
};

/**
 * 스냅샷 생성
 */
export const createSnapshot = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError(401, '인증이 필요합니다.');
    }
    
    const { assignmentId } = req.params;
    const { name } = req.body;
    
    if (!name) {
      throw new AppError(400, '스냅샷 이름을 입력해주세요.');
    }
    
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    
    if (!assignment) {
      throw new AppError(404, 'VM을 찾을 수 없습니다.');
    }
    
    if (assignment.user_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, '접근 권한이 없습니다.');
    }
    
    const credentials = await getServerCredentials(assignment.server_id);
    const snapshot = await hyperVService.createSnapshot(credentials, assignment.vm_id, name, assignment.server_id);
    if (!snapshot) throw new AppError(500, '스냅샷 생성 명령 실패');
    
    successResponse(res, snapshot, '스냅샷이 생성되었습니다.', 201);
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 생성 실패: ${error.message}`));
    }
  }
};

/**
 * 스냅샷 복원
 */
export const restoreSnapshot = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError(401, '인증이 필요합니다.');
    }
    
    const { assignmentId, snapshotId } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    
    if (!assignment) {
      throw new AppError(404, 'VM을 찾을 수 없습니다.');
    }
    
    if (assignment.user_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, '접근 권한이 없습니다.');
    }
    
    const credentials = await getServerCredentials(assignment.server_id);
    const ok = await hyperVService.restoreSnapshot(credentials, assignment.vm_id, snapshotId, assignment.server_id);
    if (!ok) throw new AppError(500, '스냅샷 복원 명령 실패');
    
    successResponse(res, null, '스냅샷이 복원되었습니다.');
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 복원 실패: ${error.message}`));
    }
  }
};

/**
 * 스냅샷 삭제
 */
export const deleteSnapshot = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user) {
      throw new AppError(401, '인증이 필요합니다.');
    }
    
    const { assignmentId, snapshotId } = req.params;
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    
    if (!assignment) {
      throw new AppError(404, 'VM을 찾을 수 없습니다.');
    }
    
    if (assignment.user_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError(403, '접근 권한이 없습니다.');
    }
    
    const credentials = await getServerCredentials(assignment.server_id);
    const ok = await hyperVService.deleteSnapshot(credentials, assignment.vm_id, snapshotId, assignment.server_id);
    if (!ok) throw new AppError(500, '스냅샷 삭제 명령 실패');
    
    successResponse(res, null, '스냅샷이 삭제되었습니다.');
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 삭제 실패: ${error.message}`));
    }
  }
};

// ===== Admin 전용 API =====

/**
 * Admin: VM의 스냅샷 목록 조회
 */
export const adminGetSnapshots = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') {
      throw new AppError(403, '관리자 권한이 필요합니다.');
    }
    
    const { serverId, vmId } = req.params;
    const serverIdNum = Number(serverId);
    
    const credentials = await getServerCredentials(serverIdNum);
    const snapshots = await hyperVService.getSnapshots(credentials, vmId, serverIdNum);
    
    successResponse(res, snapshots, '스냅샷 목록을 조회했습니다.');
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 목록 조회 실패: ${error.message}`));
    }
  }
};

/**
 * Admin: 스냅샷 생성
 */
export const adminCreateSnapshot = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') {
      throw new AppError(403, '관리자 권한이 필요합니다.');
    }
    
    const { serverId, vmId } = req.params;
    const { name } = req.body;
    const serverIdNum = Number(serverId);
    
    if (!name) {
      throw new AppError(400, '스냅샷 이름을 입력해주세요.');
    }
    
    const credentials = await getServerCredentials(serverIdNum);
    const snapshot = await hyperVService.createSnapshot(credentials, vmId, name, serverIdNum);
    if (!snapshot) throw new AppError(500, '스냅샷 생성 명령 실패');
    
    successResponse(res, snapshot, '스냅샷이 생성되었습니다.', 201);
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 생성 실패: ${error.message}`));
    }
  }
};

/**
 * Admin: 스냅샷 복원
 */
export const adminRestoreSnapshot = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') {
      throw new AppError(403, '관리자 권한이 필요합니다.');
    }
    
    const { serverId, vmId, snapshotId } = req.params;
    const serverIdNum = Number(serverId);
    
    const credentials = await getServerCredentials(serverIdNum);
    const ok = await hyperVService.restoreSnapshot(credentials, vmId, snapshotId, serverIdNum);
    if (!ok) throw new AppError(500, '스냅샷 복원 명령 실패');
    
    successResponse(res, null, '스냅샷이 복원되었습니다.');
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 복원 실패: ${error.message}`));
    }
  }
};

/**
 * Admin: 스냅샷 삭제
 */
export const adminDeleteSnapshot = async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!req.user || req.user.role !== 'admin') {
      throw new AppError(403, '관리자 권한이 필요합니다.');
    }
    
    const { serverId, vmId, snapshotId } = req.params;
    const serverIdNum = Number(serverId);
    
    const credentials = await getServerCredentials(serverIdNum);
    const ok = await hyperVService.deleteSnapshot(credentials, vmId, snapshotId, serverIdNum);
    if (!ok) throw new AppError(500, '스냅샷 삭제 명령 실패');
    
    successResponse(res, null, '스냅샷이 삭제되었습니다.');
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `스냅샷 삭제 실패: ${error.message}`));
    }
  }
};
