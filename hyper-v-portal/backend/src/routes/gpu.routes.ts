/**
 * GPU Routes - GPU 파티셔닝 관리
 */

import { Router } from 'express';
import { authenticate, requireAdmin } from '../middleware/auth.middleware';
import * as gpuController from '../controllers/gpu.controller';

const router = Router();

// 모든 GPU 라우트는 관리자 인증 필요
router.use(authenticate);
router.use(requireAdmin);

// GPU 목록 조회
router.get('/servers/:serverId/gpus', gpuController.getGpuList);

// VM GPU 상태 조회
router.get('/servers/:serverId/vms/:vmId/gpu', gpuController.getVmGpuStatus);

// GPU 할당
router.post('/servers/:serverId/vms/:vmId/gpu', gpuController.assignGpu);

// GPU 할당 수정
router.put('/servers/:serverId/vms/:vmId/gpu', gpuController.updateGpuAllocation);

// GPU 할당 해제
router.delete('/servers/:serverId/vms/:vmId/gpu', gpuController.removeGpuAllocation);

export default router;
