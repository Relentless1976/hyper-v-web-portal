import { Router } from 'express';
import {
  getAllServers,
  getServerById,
  createServer,
  updateServer,
  deleteServer,
  setDefaultServer,
  testServerConnection,
  getServerVMs,
  getServerResources,
  getServerDashboard,
  getLocalServerIP,
} from '../controllers/server.controller';
import { authenticate, requireAdmin } from '../middleware/auth.middleware';

const router = Router();

// 모든 라우트는 인증 + Admin 권한 필요
router.use(authenticate);
router.use(requireAdmin);

// GET /api/v1/servers - 모든 서버 조회
router.get('/', getAllServers);

// GET /api/v1/servers/local-ip - 로컬(내부) 서버 IP 조회
router.get('/local-ip', getLocalServerIP);

// GET /api/v1/servers/:id - 특정 서버 조회
router.get('/:id', getServerById);

// GET /api/v1/servers/:id/vms - 서버의 VM 목록 조회 (실제 Hyper-V)
router.get('/:id/vms', getServerVMs);

// GET /api/v1/servers/:id/resources - 서버 리소스 사용량 조회
router.get('/:id/resources', getServerResources);

// GET /api/v1/servers/:id/dashboard - 서버 대시보드 정보 (리소스 + VM)
router.get('/:id/dashboard', getServerDashboard);

// POST /api/v1/servers - 서버 생성
router.post('/', createServer);

// PUT /api/v1/servers/:id - 서버 수정
router.put('/:id', updateServer);

// DELETE /api/v1/servers/:id - 서버 삭제
router.delete('/:id', deleteServer);

// POST /api/v1/servers/:id/set-default - 기본 서버 설정
router.post('/:id/set-default', setDefaultServer);

// POST /api/v1/servers/:id/test - 연결 테스트
router.post('/:id/test', testServerConnection);

export default router;
