/**
 * User Model - PostgreSQL 전용
 */

import { query, run } from '../config/database';
import bcrypt from 'bcryptjs';

export interface User {
  id: number;
  username: string;
  password: string;
  role: 'admin' | 'user';
  created_at: string;
  updated_at: string;
}

export interface CreateUserInput {
  username: string;
  password: string;
  role?: 'admin' | 'user';
}

export interface UserResponse {
  id: number;
  username: string;
  role: 'admin' | 'user';
  created_at: string;
  updated_at: string;
}

class UserModel {
  /**
   * 사용자 생성
   */
  async create(input: CreateUserInput): Promise<UserResponse> {
    const { username, password, role = 'user' } = input;
    
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(password, saltRounds);
    
    const result = await run(
      `INSERT INTO users (username, password, role) VALUES ($1, $2, $3)`,
      [username, hashedPassword, role]
    );
    
    const user = await this.findById(result.lastID);
    return user as UserResponse;
  }

  /**
   * ID로 사용자 찾기
   */
  async findById(id: number): Promise<UserResponse | null> {
    const rows = await query(
      `SELECT id, username, role, created_at, updated_at FROM users WHERE id = $1`,
      [id]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as UserResponse;
  }

  /**
   * 사용자명으로 찾기 (로그인용 - 비밀번호 포함)
   */
  async findByUsername(username: string): Promise<User | null> {
    const rows = await query(
      `SELECT id, username, password, role, created_at, updated_at FROM users WHERE username = $1`,
      [username]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as User;
  }

  /**
   * 사용자명으로 찾기 (비밀번호 제외)
   */
  async findByUsernamePublic(username: string): Promise<UserResponse | null> {
    const rows = await query(
      `SELECT id, username, role, created_at, updated_at FROM users WHERE username = $1`,
      [username]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as UserResponse;
  }

  /**
   * 모든 사용자 조회
   */
  async findAll(): Promise<UserResponse[]> {
    const rows = await query(
      `SELECT id, username, role, created_at, updated_at FROM users ORDER BY created_at DESC`
    );
    
    return rows as UserResponse[];
  }

  /**
   * Admin 사용자만 조회
   */
  async findAdmins(): Promise<UserResponse[]> {
    const rows = await query(
      `SELECT id, username, role, created_at, updated_at FROM users WHERE role = 'admin'`
    );
    
    return rows as UserResponse[];
  }

  /**
   * 일반 사용자만 조회
   */
  async findUsers(): Promise<UserResponse[]> {
    const rows = await query(
      `SELECT id, username, role, created_at, updated_at FROM users WHERE role = 'user'`
    );
    
    return rows as UserResponse[];
  }

  /**
   * 비밀번호 변경
   */
  async updatePassword(id: number, newPassword: string): Promise<boolean> {
    const saltRounds = 10;
    const hashedPassword = await bcrypt.hash(newPassword, saltRounds);
    
    await run(
      `UPDATE users SET password = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2`,
      [hashedPassword, id]
    );
    
    return true;
  }

  /**
   * 사용자 삭제
   */
  async delete(id: number): Promise<boolean> {
    await run('DELETE FROM users WHERE id = $1', [id]);
    return true;
  }

  /**
   * 비밀번호 검증
   */
  async verifyPassword(plainPassword: string, hashedPassword: string): Promise<boolean> {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  /**
   * Admin 계정 존재 여부
   */
  async hasAdmin(): Promise<boolean> {
    const rows = await query("SELECT COUNT(*) as count FROM users WHERE role = 'admin'");
    return parseInt(rows[0]?.count || '0') > 0;
  }

  /**
   * 사용자 수 조회
   */
  async count(): Promise<number> {
    const rows = await query('SELECT COUNT(*) as count FROM users');
    return parseInt(rows[0]?.count || '0');
  }
}

export const userModel = new UserModel();
export default userModel;
