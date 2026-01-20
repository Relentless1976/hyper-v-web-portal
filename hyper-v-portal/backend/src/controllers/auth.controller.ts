/**
 * Auth Controller - PostgreSQL 전용
 */

import { Request, Response, NextFunction } from 'express';
import authService from '../services/auth.service';
import userModel from '../models/user.model';
import { successResponse } from '../utils/response';
import { AppError } from '../middleware/error.middleware';

class AuthController {
  /**
   * 초기 설정 필요 여부 확인
   */
  async checkSetupRequired(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const hasAdmin = await userModel.hasAdmin();
      
      successResponse(res, {
        setupRequired: !hasAdmin,
        message: hasAdmin 
          ? '시스템이 이미 설정되어 있습니다.' 
          : 'Admin 계정 생성이 필요합니다.'
      });
    } catch (error) {
      next(error);
    }
  }

  /**
   * Admin 계정 생성 (최초 설정)
   */
  async setupAdmin(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { username, password, confirmPassword } = req.body;

      // 유효성 검사
      if (!username || !password || !confirmPassword) {
        throw new AppError('모든 필드를 입력해주세요.', 400);
      }

      if (password !== confirmPassword) {
        throw new AppError('비밀번호가 일치하지 않습니다.', 400);
      }

      if (password.length < 4) {
        throw new AppError('비밀번호는 최소 4자 이상이어야 합니다.', 400);
      }

      // 이미 Admin이 있는지 확인
      if (await userModel.hasAdmin()) {
        throw new AppError('Admin 계정이 이미 존재합니다.', 409);
      }

      // Admin 계정 생성
      const result = await authService.setupAdmin(username, password);

      if (!result) {
        throw new AppError('Admin 계정 생성에 실패했습니다.', 500);
      }

      successResponse(res, {
        user: result.user,
        token: result.token,
        expiresIn: result.expiresIn,
      }, 'Admin 계정이 성공적으로 생성되었습니다.', 201);
    } catch (error) {
      next(error);
    }
  }

  /**
   * 로그인
   */
  async login(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { username, password } = req.body;

      // 유효성 검사
      if (!username || !password) {
        throw new AppError('사용자명과 비밀번호를 입력해주세요.', 400);
      }

      // 로그인 시도
      const result = await authService.login(username, password);

      if (!result) {
        throw new AppError('사용자명 또는 비밀번호가 올바르지 않습니다.', 401);
      }

      successResponse(res, {
        user: result.user,
        token: result.token,
        expiresIn: result.expiresIn,
      }, '로그인 성공');
    } catch (error) {
      next(error);
    }
  }

  /**
   * 현재 사용자 정보 조회
   */
  async getCurrentUser(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new AppError('인증이 필요합니다.', 401);
      }

      const user = await userModel.findById(req.user.id);
      
      if (!user) {
        throw new AppError('사용자를 찾을 수 없습니다.', 404);
      }

      successResponse(res, { user });
    } catch (error) {
      next(error);
    }
  }

  /**
   * 비밀번호 변경
   */
  async changePassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        throw new AppError('인증이 필요합니다.', 401);
      }

      const { currentPassword, newPassword, confirmNewPassword } = req.body;

      // 유효성 검사
      if (!currentPassword || !newPassword || !confirmNewPassword) {
        throw new AppError('모든 필드를 입력해주세요.', 400);
      }

      if (newPassword !== confirmNewPassword) {
        throw new AppError('새 비밀번호가 일치하지 않습니다.', 400);
      }

      if (newPassword.length < 4) {
        throw new AppError('비밀번호는 최소 4자 이상이어야 합니다.', 400);
      }

      // 비밀번호 변경
      const success = await authService.changePassword(
        req.user.id,
        currentPassword,
        newPassword
      );

      if (!success) {
        throw new AppError('비밀번호 변경에 실패했습니다.', 500);
      }

      successResponse(res, null, '비밀번호가 성공적으로 변경되었습니다.');
    } catch (error) {
      if (error instanceof Error && error.message === 'Current password is incorrect') {
        next(new AppError('현재 비밀번호가 올바르지 않습니다.', 400));
        return;
      }
      next(error);
    }
  }

  /**
   * 로그아웃 (클라이언트에서 토큰 삭제)
   */
  async logout(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      successResponse(res, null, '로그아웃 되었습니다.');
    } catch (error) {
      next(error);
    }
  }
}

export const authController = new AuthController();
export default authController;
