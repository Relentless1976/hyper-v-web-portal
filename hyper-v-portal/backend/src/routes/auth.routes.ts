import { Router } from 'express';
import authController from '../controllers/auth.controller';
import { authMiddleware } from '../middleware/auth.middleware';

const router = Router();

/**
 * @route   GET /api/v1/auth/check-setup
 * @desc    초기 설정 필요 여부 확인
 * @access  Public
 */
router.get('/check-setup', authController.checkSetupRequired);

/**
 * @route   POST /api/v1/auth/setup
 * @desc    Admin 계정 생성 (최초 설정)
 * @access  Public (Admin이 없을 때만)
 */
router.post('/setup', authController.setupAdmin);

/**
 * @route   POST /api/v1/auth/login
 * @desc    로그인
 * @access  Public
 */
router.post('/login', authController.login);

/**
 * @route   GET /api/v1/auth/me
 * @desc    현재 로그인된 사용자 정보 조회
 * @access  Private
 */
router.get('/me', authMiddleware, authController.getCurrentUser);

/**
 * @route   POST /api/v1/auth/change-password
 * @desc    비밀번호 변경
 * @access  Private
 */
router.post('/change-password', authMiddleware, authController.changePassword);

/**
 * @route   POST /api/v1/auth/logout
 * @desc    로그아웃
 * @access  Private
 */
router.post('/logout', authMiddleware, authController.logout);

export default router;
