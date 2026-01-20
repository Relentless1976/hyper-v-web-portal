/**
 * User Controller - PostgreSQL 전용
 */

import { Request, Response, NextFunction } from 'express';
import { userModel } from '../models/user.model';
import { successResponse } from '../utils/response';
import { AppError } from '../middleware/error.middleware';

/**
 * 모든 사용자 조회 (Admin 전용)
 */
export const getAllUsers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await userModel.findAll();
    
    successResponse(res, users, '사용자 목록을 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 일반 사용자만 조회 (Admin 전용)
 */
export const getRegularUsers = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const users = await userModel.findUsers();
    
    successResponse(res, users, '일반 사용자 목록을 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 특정 사용자 조회
 */
export const getUserById = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const user = await userModel.findById(Number(id));
    
    if (!user) {
      throw new AppError(404, '사용자를 찾을 수 없습니다.');
    }
    
    successResponse(res, user, '사용자 정보를 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 사용자 생성 (Admin 전용)
 */
export const createUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, password, role = 'user' } = req.body;
    
    // 유효성 검사
    if (!username || !password) {
      throw new AppError(400, '사용자명과 비밀번호를 입력해주세요.');
    }
    
    if (username.length < 2) {
      throw new AppError(400, '사용자명은 최소 2자 이상이어야 합니다.');
    }
    
    if (password.length < 4) {
      throw new AppError(400, '비밀번호는 최소 4자 이상이어야 합니다.');
    }
    
    // 중복 체크
    const existingUser = await userModel.findByUsername(username);
    if (existingUser) {
      throw new AppError(409, '이미 존재하는 사용자명입니다.');
    }
    
    // 사용자 생성
    const newUser = await userModel.create({ username, password, role });
    
    successResponse(res, newUser, '사용자가 생성되었습니다.', 201);
  } catch (error) {
    next(error);
  }
};

/**
 * 사용자 삭제 (Admin 전용)
 */
export const deleteUser = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const userId = Number(id);
    
    // 사용자 존재 확인
    const user = await userModel.findById(userId);
    if (!user) {
      throw new AppError(404, '사용자를 찾을 수 없습니다.');
    }
    
    // 자기 자신 삭제 방지
    if ((req as any).user?.id === userId) {
      throw new AppError(400, '자기 자신은 삭제할 수 없습니다.');
    }
    
    // 삭제
    await userModel.delete(userId);
    
    successResponse(res, null, '사용자가 삭제되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 사용자 비밀번호 초기화 (Admin 전용)
 */
export const resetUserPassword = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { id } = req.params;
    const { newPassword } = req.body;
    const userId = Number(id);
    
    if (!newPassword) {
      throw new AppError(400, '새 비밀번호를 입력해주세요.');
    }
    
    if (newPassword.length < 4) {
      throw new AppError(400, '비밀번호는 최소 4자 이상이어야 합니다.');
    }
    
    // 사용자 존재 확인
    const user = await userModel.findById(userId);
    if (!user) {
      throw new AppError(404, '사용자를 찾을 수 없습니다.');
    }
    
    // 비밀번호 변경
    await userModel.updatePassword(userId, newPassword);
    
    successResponse(res, null, '비밀번호가 초기화되었습니다.');
  } catch (error) {
    next(error);
  }
};
