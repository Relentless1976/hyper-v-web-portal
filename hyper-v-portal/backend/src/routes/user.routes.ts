import { Router } from 'express';
import {
  getAllUsers,
  getRegularUsers,
  getUserById,
  createUser,
  deleteUser,
  resetUserPassword,
} from '../controllers/user.controller';
import { authenticate, requireAdmin } from '../middleware/auth.middleware';

const router = Router();

// 모든 라우트는 인증 + Admin 권한 필요
router.use(authenticate);
router.use(requireAdmin);

// GET /api/v1/users - 모든 사용자 조회
router.get('/', getAllUsers);

// GET /api/v1/users/regular - 일반 사용자만 조회
router.get('/regular', getRegularUsers);

// GET /api/v1/users/:id - 특정 사용자 조회
router.get('/:id', getUserById);

// POST /api/v1/users - 사용자 생성
router.post('/', createUser);

// DELETE /api/v1/users/:id - 사용자 삭제
router.delete('/:id', deleteUser);

// POST /api/v1/users/:id/reset-password - 비밀번호 초기화
router.post('/:id/reset-password', resetUserPassword);

export default router;
