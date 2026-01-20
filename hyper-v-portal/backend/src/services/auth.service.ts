/**
 * Auth Service - PostgreSQL 전용
 */

import jwt, { SignOptions } from 'jsonwebtoken';
import config from '../config/config';
import userModel, { UserResponse } from '../models/user.model';

export interface TokenPayload {
  id: number;
  username: string;
  role: 'admin' | 'user';
}

export interface LoginResult {
  user: UserResponse;
  token: string;
  expiresIn: string;
}

class AuthService {
  /**
   * JWT 토큰 생성
   */
  generateToken(user: UserResponse): string {
    const payload: TokenPayload = {
      id: user.id,
      username: user.username,
      role: user.role,
    };

    return jwt.sign(payload, config.jwtSecret, {
      expiresIn: config.jwtExpiresIn,
    } as SignOptions);
  }

  /**
   * JWT 토큰 검증
   */
  verifyToken(token: string): TokenPayload | null {
    try {
      return jwt.verify(token, config.jwtSecret) as TokenPayload;
    } catch (error) {
      return null;
    }
  }

  /**
   * 로그인
   */
  async login(username: string, password: string): Promise<LoginResult | null> {
    const user = await userModel.findByUsername(username);
    if (!user) {
      return null;
    }

    const isValidPassword = await userModel.verifyPassword(password, user.password);
    if (!isValidPassword) {
      return null;
    }

    const userResponse: UserResponse = {
      id: user.id,
      username: user.username,
      role: user.role,
      created_at: user.created_at,
      updated_at: user.updated_at,
    };

    const token = this.generateToken(userResponse);

    return {
      user: userResponse,
      token,
      expiresIn: config.jwtExpiresIn,
    };
  }

  /**
   * Admin 계정 생성 (최초 설정)
   */
  async setupAdmin(username: string, password: string): Promise<LoginResult | null> {
    if (await userModel.hasAdmin()) {
      throw new Error('Admin account already exists');
    }

    const user = await userModel.create({
      username,
      password,
      role: 'admin',
    });

    const token = this.generateToken(user);

    return {
      user,
      token,
      expiresIn: config.jwtExpiresIn,
    };
  }

  /**
   * 비밀번호 변경
   */
  async changePassword(
    userId: number,
    currentPassword: string,
    newPassword: string
  ): Promise<boolean> {
    const user = await userModel.findById(userId);
    if (!user) {
      throw new Error('User not found');
    }

    const fullUser = await userModel.findByUsername(user.username);
    if (!fullUser) {
      throw new Error('User not found');
    }

    const isValidPassword = await userModel.verifyPassword(
      currentPassword,
      fullUser.password
    );
    if (!isValidPassword) {
      throw new Error('Current password is incorrect');
    }

    return userModel.updatePassword(userId, newPassword);
  }

  /**
   * 비밀번호 초기화 (Admin 전용)
   */
  async resetPassword(userId: number, newPassword: string): Promise<boolean> {
    return userModel.updatePassword(userId, newPassword);
  }
}

export const authService = new AuthService();
export default authService;
