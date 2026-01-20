/**
 * VM Assignment Model - PostgreSQL 전용
 */

import { query, run } from '../config/database';
import crypto from 'crypto';

export interface VMAssignment {
  id: number;
  user_id: number;
  server_id: number;
  vm_id: string;
  vm_name: string;
  created_at: string;
}

export interface CreateVMAssignmentInput {
  user_id: number;
  server_id: number;
  vm_id: string;
  vm_name: string;
}

export interface VMAssignmentWithServer extends VMAssignment {
  server_name: string;
}

export interface VMCredentials {
  username: string;
  password: string;
  domain?: string;
}

// 암호화 키 (환경변수 또는 고정값)
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'hyper-v-portal-secret-key-32ch';
const IV_LENGTH = 16;

// 암호화 함수
function encrypt(text: string): string {
  const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
  let encrypted = cipher.update(text, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return iv.toString('hex') + ':' + encrypted;
}

// 복호화 함수
function decrypt(text: string): string {
  try {
    const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
    const parts = text.split(':');
    const iv = Buffer.from(parts.shift()!, 'hex');
    const encryptedText = parts.join(':');
    const decipher = crypto.createDecipheriv('aes-256-cbc', key, iv);
    let decrypted = decipher.update(encryptedText, 'hex', 'utf8');
    decrypted += decipher.final('utf8');
    return decrypted;
  } catch {
    return '';
  }
}

class VMAssignmentModel {
  /**
   * 사용자의 VM 할당 조회
   */
  async findByUserId(userId: number): Promise<VMAssignmentWithServer[]> {
    const rows = await query(
      `SELECT a.id, a.user_id, a.server_id, a.vm_id, a.vm_name, a.created_at, s.name as server_name
       FROM user_vm_assignments a
       LEFT JOIN servers s ON a.server_id = s.id
       WHERE a.user_id = $1
       ORDER BY a.created_at DESC`,
      [userId]
    );
    
    return rows as VMAssignmentWithServer[];
  }

  /**
   * 서버의 VM 할당 조회
   */
  async findByServerId(serverId: number): Promise<VMAssignment[]> {
    const rows = await query(
      `SELECT id, user_id, server_id, vm_id, vm_name, created_at
       FROM user_vm_assignments
       WHERE server_id = $1
       ORDER BY created_at DESC`,
      [serverId]
    );
    
    return rows as VMAssignment[];
  }

  /**
   * VM 할당 생성
   */
  async create(input: CreateVMAssignmentInput): Promise<VMAssignment> {
    const { user_id, server_id, vm_id, vm_name } = input;
    
    const result = await run(
      `INSERT INTO user_vm_assignments (user_id, server_id, vm_id, vm_name) VALUES ($1, $2, $3, $4)`,
      [user_id, server_id, vm_id, vm_name]
    );
    
    const assignment = await this.findById(result.lastID);
    return assignment as VMAssignment;
  }

  /**
   * ID로 할당 조회
   */
  async findById(id: number): Promise<VMAssignment | null> {
    const rows = await query(
      `SELECT id, user_id, server_id, vm_id, vm_name, created_at
       FROM user_vm_assignments WHERE id = $1`,
      [id]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as VMAssignment;
  }

  /**
   * 중복 확인 (같은 사용자에게 같은 VM 할당 여부)
   */
  async exists(userId: number, serverId: number, vmId: string): Promise<boolean> {
    const rows = await query(
      `SELECT COUNT(*) as count FROM user_vm_assignments 
       WHERE user_id = $1 AND server_id = $2 AND vm_id = $3`,
      [userId, serverId, vmId]
    );
    
    return parseInt(rows[0]?.count || '0') > 0;
  }

  /**
   * VM 할당 삭제
   */
  async delete(id: number): Promise<boolean> {
    await run('DELETE FROM user_vm_assignments WHERE id = $1', [id]);
    return true;
  }

  /**
   * 사용자의 모든 VM 할당 삭제
   */
  async deleteByUserId(userId: number): Promise<boolean> {
    await run('DELETE FROM user_vm_assignments WHERE user_id = $1', [userId]);
    return true;
  }

  /**
   * 서버의 모든 VM 할당 삭제
   */
  async deleteByServerId(serverId: number): Promise<boolean> {
    await run('DELETE FROM user_vm_assignments WHERE server_id = $1', [serverId]);
    return true;
  }

  /**
   * 사용자의 특정 서버 VM 할당 삭제
   */
  async deleteByUserAndServer(userId: number, serverId: number): Promise<boolean> {
    await run('DELETE FROM user_vm_assignments WHERE user_id = $1 AND server_id = $2', [userId, serverId]);
    return true;
  }

  /**
   * 사용자의 VM 할당 일괄 업데이트
   */
  async updateUserAssignments(userId: number, assignments: { server_id: number; vm_id: string; vm_name: string }[]): Promise<VMAssignmentWithServer[]> {
    // 기존 할당 삭제
    await run('DELETE FROM user_vm_assignments WHERE user_id = $1', [userId]);
    
    // 새 할당 추가
    for (const assignment of assignments) {
      await run(
        `INSERT INTO user_vm_assignments (user_id, server_id, vm_id, vm_name) VALUES ($1, $2, $3, $4)`,
        [userId, assignment.server_id, assignment.vm_id, assignment.vm_name]
      );
    }
    
    return await this.findByUserId(userId);
  }

  /**
   * 모든 VM 할당 조회 (Admin용)
   */
  async findAll(): Promise<(VMAssignmentWithServer & { username: string })[]> {
    const rows = await query(
      `SELECT a.id, a.user_id, a.server_id, a.vm_id, a.vm_name, a.created_at, 
              s.name as server_name, u.username
       FROM user_vm_assignments a
       LEFT JOIN servers s ON a.server_id = s.id
       LEFT JOIN users u ON a.user_id = u.id
       ORDER BY a.created_at DESC`
    );
    
    return rows as (VMAssignmentWithServer & { username: string })[];
  }

  /**
   * 사용자의 VM 할당 수 조회
   */
  async countByUserId(userId: number): Promise<number> {
    const rows = await query(
      `SELECT COUNT(*) as count FROM user_vm_assignments WHERE user_id = $1`,
      [userId]
    );
    
    return parseInt(rows[0]?.count || '0');
  }

  /**
   * VM 자격증명 저장/업데이트
   */
  async setVmCredentials(assignmentId: number, credentials: VMCredentials): Promise<boolean> {
    const encryptedPassword = encrypt(credentials.password);
    const domain = credentials.domain || '';
    
    // 기존 자격증명 확인
    const existing = await query(
      `SELECT id FROM vm_credentials WHERE assignment_id = $1`,
      [assignmentId]
    );
    
    if (existing.length > 0) {
      // 업데이트
      await run(
        `UPDATE vm_credentials SET username = $1, password_encrypted = $2, domain = $3, updated_at = CURRENT_TIMESTAMP WHERE assignment_id = $4`,
        [credentials.username, encryptedPassword, domain, assignmentId]
      );
    } else {
      // 새로 생성
      await run(
        `INSERT INTO vm_credentials (assignment_id, username, password_encrypted, domain) VALUES ($1, $2, $3, $4)`,
        [assignmentId, credentials.username, encryptedPassword, domain]
      );
    }
    
    return true;
  }

  /**
   * VM 자격증명 조회
   */
  async getVmCredentials(assignmentId: number): Promise<VMCredentials | null> {
    const rows = await query(
      `SELECT username, password_encrypted, domain FROM vm_credentials WHERE assignment_id = $1`,
      [assignmentId]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    const row = rows[0];
    return {
      username: row.username,
      password: decrypt(row.password_encrypted),
      domain: row.domain || '',
    };
  }

  /**
   * VM 자격증명 삭제
   */
  async deleteVmCredentials(assignmentId: number): Promise<boolean> {
    await run('DELETE FROM vm_credentials WHERE assignment_id = $1', [assignmentId]);
    return true;
  }

  /**
   * VM 자격증명 존재 여부 확인
   */
  async hasVmCredentials(assignmentId: number): Promise<boolean> {
    const rows = await query(
      `SELECT COUNT(*) as count FROM vm_credentials WHERE assignment_id = $1`,
      [assignmentId]
    );
    
    return parseInt(rows[0]?.count || '0') > 0;
  }
}

export const vmAssignmentModel = new VMAssignmentModel();
export default vmAssignmentModel;
