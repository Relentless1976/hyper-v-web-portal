/**
 * Settings Routes - SSH 제거, QUIC 추가
 */

import { Router } from 'express';
import {
  getAll,
  getSslSettings,
  issueCertificate,
  generateSelfSigned,
  disableSsl,
  getPortSettings,
  savePortSettings,
  getQuicSettings,
  saveQuicSettings,
  getPublicIp,
  restartServer,
} from '../controllers/settings.controller';
import { authenticate, requireAdmin } from '../middleware/auth.middleware';

const router = Router();

// 모든 설정 라우트는 인증 + 관리자 권한 필요
router.use(authenticate, requireAdmin);

// 전체 설정 조회
router.get('/', getAll);

// SSL 설정
router.get('/ssl', getSslSettings);
router.post('/ssl/issue', issueCertificate);
router.post('/ssl/self-signed', generateSelfSigned);
router.delete('/ssl', disableSsl);

// 포트 설정
router.get('/ports', getPortSettings);
router.put('/ports', savePortSettings);

// QUIC 프록시 설정
router.get('/quic', getQuicSettings);
router.put('/quic', saveQuicSettings);

// 공인 IP 조회
router.get('/public-ip', getPublicIp);

// 서버 재시작
router.post('/restart', restartServer);

export default router;
