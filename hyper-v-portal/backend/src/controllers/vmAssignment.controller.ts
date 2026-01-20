/**
 * VM Assignment Controller - PostgreSQL 전용
 */

import { Request, Response, NextFunction } from 'express';
import { vmAssignmentModel } from '../models/vmAssignment.model';
import { userModel } from '../models/user.model';
import { serverModel } from '../models/server.model';
import { successResponse, errorResponse } from '../utils/response';
import { AppError } from '../middleware/error.middleware';
import hyperVService from '../services/hyperv.service';

/**
 * 사용자의 VM 할당 조회
 */
export const getUserAssignments = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    
    const user = await userModel.findById(Number(userId));
    if (!user) {
      throw new AppError(404, '사용자를 찾을 수 없습니다.');
    }
    
    const assignments = await vmAssignmentModel.findByUserId(Number(userId));
    successResponse(res, assignments, 'VM 할당 목록을 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * VM 할당 (단일)
 */
export const assignVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const { server_id, vm_id, vm_name } = req.body;
    
    if (!server_id || !vm_id || !vm_name) {
      throw new AppError(400, '서버 ID, VM ID, VM 이름을 모두 입력해주세요.');
    }
    
    const user = await userModel.findById(Number(userId));
    if (!user) {
      throw new AppError(404, '사용자를 찾을 수 없습니다.');
    }
    
    const server = await serverModel.findById(server_id);
    if (!server) {
      throw new AppError(404, '서버를 찾을 수 없습니다.');
    }
    
    if (await vmAssignmentModel.exists(Number(userId), server_id, vm_id)) {
      throw new AppError(409, '이미 할당된 VM입니다.');
    }
    
    const assignment = await vmAssignmentModel.create({
      user_id: Number(userId),
      server_id,
      vm_id,
      vm_name,
    });
    
    successResponse(res, assignment, 'VM이 할당되었습니다.', 201);
  } catch (error) {
    next(error);
  }
};

/**
 * VM 할당 일괄 업데이트
 */
export const updateUserAssignments = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId } = req.params;
    const { assignments } = req.body;
    
    if (!Array.isArray(assignments)) {
      throw new AppError(400, '할당 목록이 필요합니다.');
    }
    
    const user = await userModel.findById(Number(userId));
    if (!user) {
      throw new AppError(404, '사용자를 찾을 수 없습니다.');
    }
    
    for (const assignment of assignments) {
      const server = await serverModel.findById(assignment.server_id);
      if (!server) {
        throw new AppError(404, `서버를 찾을 수 없습니다: ${assignment.server_id}`);
      }
    }
    
    const updatedAssignments = await vmAssignmentModel.updateUserAssignments(Number(userId), assignments);
    
    successResponse(res, updatedAssignments, 'VM 할당이 업데이트되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * VM 할당 해제 (단일)
 */
export const unassignVM = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { userId, assignmentId } = req.params;
    
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    if (!assignment) {
      throw new AppError(404, 'VM 할당을 찾을 수 없습니다.');
    }
    
    if (assignment.user_id !== Number(userId)) {
      throw new AppError(403, '해당 사용자의 VM 할당이 아닙니다.');
    }
    
    await vmAssignmentModel.delete(Number(assignmentId));
    
    successResponse(res, null, 'VM 할당이 해제되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 서버의 VM 목록 조회 (실제 Hyper-V 연결)
 */
export const getServerVMs = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { serverId } = req.params;
    const serverIdNum = Number(serverId);
    
    const server = await serverModel.findByIdWithPassword(serverIdNum);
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

    // diagnostics=1 옵션이 있으면, 실패 시 원인 로그를 함께 반환 (Admin/Dev 용)
    const diagnostics = String((req.query as any)?.diagnostics || '').toLowerCase();
    const wantDiagnostics = diagnostics === '1' || diagnostics === 'true' || diagnostics === 'yes';

    if (wantDiagnostics) {
      try {
        const vms = await hyperVService.getVMsStrict(credentials, serverIdNum);
        successResponse(res, vms, 'VM 목록을 조회했습니다.');
      } catch (e: any) {
        console.log(`[${new Date().toISOString()}] [Hyper-V] Connection failed while listing VMs (serverId=${serverIdNum}, name=${server.name}, host=${server.hostname}${server.port ? `:${server.port}` : ''}, ssl=${server.use_ssl})`);
        console.log(e?.message || String(e));
        return errorResponse(
          res,
          `Hyper-V 연결 실패: ${server.name}`,
          503,
          {
            serverId: serverIdNum,
            serverName: server.name,
            hostname: server.hostname,
            port: server.port,
            useSsl: server.use_ssl,
            details: e?.message || String(e),
          }
        );
      }
      return;
    }

    const vms = await hyperVService.getVMs(credentials, serverIdNum);
    successResponse(res, vms, 'VM 목록을 조회했습니다.');
  } catch (error: any) {
    if (error instanceof AppError) {
      next(error);
    } else {
      next(new AppError(500, `VM 목록 조회 실패: ${error.message}`));
    }
  }
};

/**
 * 모든 VM 할당 조회 (Admin용)
 */
export const getAllAssignments = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const assignments = await vmAssignmentModel.findAll();
    successResponse(res, assignments, '모든 VM 할당 목록을 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * VM 자격증명 설정 (Admin용)
 */
export const setVmCredentials = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { assignmentId } = req.params;
    const { username, password, domain } = req.body;
    
    if (!username || !password) {
      throw new AppError(400, '사용자명과 비밀번호를 입력해주세요.');
    }
    
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    if (!assignment) {
      throw new AppError(404, 'VM 할당을 찾을 수 없습니다.');
    }
    
    await vmAssignmentModel.setVmCredentials(Number(assignmentId), {
      username,
      password,
      domain: domain || '',
    });
    
    successResponse(res, null, 'VM 자격증명이 저장되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * VM 자격증명 조회 (Admin용)
 */
export const getVmCredentials = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { assignmentId } = req.params;
    
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    if (!assignment) {
      throw new AppError(404, 'VM 할당을 찾을 수 없습니다.');
    }
    
    const credentials = await vmAssignmentModel.getVmCredentials(Number(assignmentId));
    const hasCredentials = await vmAssignmentModel.hasVmCredentials(Number(assignmentId));
    
    successResponse(res, {
      hasCredentials,
      username: credentials?.username || '',
      domain: credentials?.domain || '',
    }, 'VM 자격증명 정보를 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * VM 자격증명 삭제 (Admin용)
 */
export const deleteVmCredentials = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { assignmentId } = req.params;
    
    const assignment = await vmAssignmentModel.findById(Number(assignmentId));
    if (!assignment) {
      throw new AppError(404, 'VM 할당을 찾을 수 없습니다.');
    }
    
    await vmAssignmentModel.deleteVmCredentials(Number(assignmentId));
    
    successResponse(res, null, 'VM 자격증명이 삭제되었습니다.');
  } catch (error) {
    next(error);
  }
};
