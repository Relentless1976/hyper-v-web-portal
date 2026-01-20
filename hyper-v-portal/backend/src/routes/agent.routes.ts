import { Router } from 'express';
import { getAgentVersion, downloadAgent } from '../controllers/agent.controller';

const router = Router();

// GET /api/v1/agent/version - Agent 버전 정보 (인증 불필요)
router.get('/version', getAgentVersion);

// GET /api/v1/agent/download - Agent 다운로드 (인증 불필요)
router.get('/download', downloadAgent);

export default router;
