import { Router } from 'express';
import {
  getUserAssignments,
  assignVM,
  updateUserAssignments,
  unassignVM,
  getServerVMs,
  getAllAssignments,
  setVmCredentials,
  getVmCredentials,
  deleteVmCredentials,
} from '../controllers/vmAssignment.controller';
import { authenticate, requireAdmin } from '../middleware/auth.middleware';

const router = Router();

// 모든 라우트는 인증 + Admin 권한 필요
router.use(authenticate);
router.use(requireAdmin);

// GET /api/v1/vm-assignments - 모든 VM 할당 조회
router.get('/', getAllAssignments);

// GET /api/v1/vm-assignments/servers/:serverId/vms - 서버의 VM 목록 조회
router.get('/servers/:serverId/vms', getServerVMs);

// GET /api/v1/vm-assignments/users/:userId - 사용자의 VM 할당 조회
router.get('/users/:userId', getUserAssignments);

// POST /api/v1/vm-assignments/users/:userId - VM 할당 (단일)
router.post('/users/:userId', assignVM);

// PUT /api/v1/vm-assignments/users/:userId - VM 할당 일괄 업데이트
router.put('/users/:userId', updateUserAssignments);

// DELETE /api/v1/vm-assignments/users/:userId/:assignmentId - VM 할당 해제
router.delete('/users/:userId/:assignmentId', unassignVM);

// VM 자격증명 관리
// GET /api/v1/vm-assignments/:assignmentId/credentials - VM 자격증명 조회
router.get('/:assignmentId/credentials', getVmCredentials);

// PUT /api/v1/vm-assignments/:assignmentId/credentials - VM 자격증명 설정
router.put('/:assignmentId/credentials', setVmCredentials);

// DELETE /api/v1/vm-assignments/:assignmentId/credentials - VM 자격증명 삭제
router.delete('/:assignmentId/credentials', deleteVmCredentials);

export default router;
