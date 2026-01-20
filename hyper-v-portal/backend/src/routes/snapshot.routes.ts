import { Router } from 'express';
import {
  getSnapshots,
  createSnapshot,
  restoreSnapshot,
  deleteSnapshot,
  adminGetSnapshots,
  adminCreateSnapshot,
  adminRestoreSnapshot,
  adminDeleteSnapshot,
} from '../controllers/snapshot.controller';
import { authenticate, adminMiddleware } from '../middleware/auth.middleware';

const router = Router();

// 모든 라우트는 인증 필요
router.use(authenticate);

// ===== 일반 사용자용 (할당 기반) =====
// GET /api/v1/snapshots/:assignmentId - VM의 스냅샷 목록 조회
router.get('/:assignmentId', getSnapshots);

// POST /api/v1/snapshots/:assignmentId - 스냅샷 생성
router.post('/:assignmentId', createSnapshot);

// POST /api/v1/snapshots/:assignmentId/:snapshotId/restore - 스냅샷 복원
router.post('/:assignmentId/:snapshotId/restore', restoreSnapshot);

// DELETE /api/v1/snapshots/:assignmentId/:snapshotId - 스냅샷 삭제
router.delete('/:assignmentId/:snapshotId', deleteSnapshot);

export default router;

// ===== Admin 전용 라우터 (서버/VM ID 직접 접근) =====
export const adminSnapshotRouter = Router();
adminSnapshotRouter.use(authenticate);
adminSnapshotRouter.use(adminMiddleware);

// GET /api/v1/admin/servers/:serverId/vms/:vmId/snapshots
adminSnapshotRouter.get('/servers/:serverId/vms/:vmId/snapshots', adminGetSnapshots);

// POST /api/v1/admin/servers/:serverId/vms/:vmId/snapshots
adminSnapshotRouter.post('/servers/:serverId/vms/:vmId/snapshots', adminCreateSnapshot);

// POST /api/v1/admin/servers/:serverId/vms/:vmId/snapshots/:snapshotId/restore
adminSnapshotRouter.post('/servers/:serverId/vms/:vmId/snapshots/:snapshotId/restore', adminRestoreSnapshot);

// DELETE /api/v1/admin/servers/:serverId/vms/:vmId/snapshots/:snapshotId
adminSnapshotRouter.delete('/servers/:serverId/vms/:vmId/snapshots/:snapshotId', adminDeleteSnapshot);
