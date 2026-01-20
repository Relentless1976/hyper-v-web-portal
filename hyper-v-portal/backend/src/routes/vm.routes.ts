import { Router } from 'express';
import { 
  getMyVMs, 
  startVM, 
  stopVM, 
  forceStopVM, 
  restartVM, 
  getConnectionInfo,
  // Admin controllers
  adminStartVM,
  adminStopVM,
  adminForceStopVM,
  adminRestartVM,
  adminGetVMConnectionInfo
} from '../controllers/vm.controller';
import { authenticate } from '../middleware/auth.middleware';

const router = Router();

// 모든 VM 라우트는 인증 필요
router.use(authenticate);

// ===========================
// User Routes (/api/vms)
// ===========================
router.get('/my', getMyVMs);
router.post('/:id/start', startVM);
router.post('/:id/stop', stopVM);
router.post('/:id/force-stop', forceStopVM);
router.post('/:id/restart', restartVM);
router.get('/:id/connection-info', getConnectionInfo);

// ===========================
// Admin Routes (/api/admin)
// ===========================
export const adminVmRouter = Router({ mergeParams: true });
adminVmRouter.use(authenticate);

adminVmRouter.post('/servers/:serverId/vms/:vmId/start', adminStartVM);
adminVmRouter.post('/servers/:serverId/vms/:vmId/stop', adminStopVM);
adminVmRouter.post('/servers/:serverId/vms/:vmId/force-stop', adminForceStopVM);
adminVmRouter.post('/servers/:serverId/vms/:vmId/restart', adminRestartVM);
adminVmRouter.get('/servers/:serverId/vms/:vmId/connection-info', adminGetVMConnectionInfo);

export default router;