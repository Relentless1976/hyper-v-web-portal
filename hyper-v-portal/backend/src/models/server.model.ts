/**
 * Server Model - PostgreSQL 전용
 */

import { query, run } from '../config/database';

export interface Server {
  id: number;
  name: string;
  type: 'internal' | 'external';
  hostname: string;
  port: number;
  username: string;
  password: string;
  use_ssl: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

export interface CreateServerInput {
  name: string;
  type: 'internal' | 'external';
  hostname: string;
  port?: number;
  username: string;
  password: string;
  use_ssl?: boolean;
  is_default?: boolean;
}

export interface UpdateServerInput {
  name?: string;
  type?: 'internal' | 'external';
  hostname?: string;
  port?: number;
  username?: string;
  password?: string;
  use_ssl?: boolean;
  is_default?: boolean;
}

export interface ServerResponse {
  id: number;
  name: string;
  type: 'internal' | 'external';
  hostname: string;
  port: number;
  username: string;
  use_ssl: boolean;
  is_default: boolean;
  created_at: string;
  updated_at: string;
}

class ServerModel {
  /**
   * 서버 생성
   */
  async create(input: CreateServerInput): Promise<ServerResponse> {
    const { 
      name, 
      type, 
      hostname, 
      port = type === 'internal' ? 5985 : 5986, 
      username, 
      password, 
      use_ssl = type === 'external',
      is_default = false 
    } = input;
    
    // 기본 서버로 설정시 다른 서버의 기본값 해제
    if (is_default) {
      await run('UPDATE servers SET is_default = false');
    }
    
    const result = await run(
      `INSERT INTO servers (name, type, hostname, port, username, password, use_ssl, is_default) 
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [name, type, hostname, port, username, password, use_ssl, is_default]
    );
    
    const server = await this.findById(result.lastID);
    return server as ServerResponse;
  }

  /**
   * ID로 서버 찾기 (비밀번호 제외)
   */
  async findById(id: number): Promise<ServerResponse | null> {
    const rows = await query(
      `SELECT id, name, type, hostname, port, username, use_ssl, is_default, created_at, updated_at 
       FROM servers WHERE id = $1`,
      [id]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as ServerResponse;
  }

  /**
   * ID로 서버 찾기 (비밀번호 포함 - 내부용)
   */
  async findByIdWithPassword(id: number): Promise<Server | null> {
    const rows = await query(
      `SELECT id, name, type, hostname, port, username, password, use_ssl, is_default, created_at, updated_at 
       FROM servers WHERE id = $1`,
      [id]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as Server;
  }

  /**
   * 이름으로 서버 찾기
   */
  async findByName(name: string): Promise<ServerResponse | null> {
    const rows = await query(
      `SELECT id, name, type, hostname, port, username, use_ssl, is_default, created_at, updated_at 
       FROM servers WHERE name = $1`,
      [name]
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as ServerResponse;
  }

  /**
   * 모든 서버 조회
   */
  async findAll(): Promise<ServerResponse[]> {
    const rows = await query(
      `SELECT id, name, type, hostname, port, username, use_ssl, is_default, created_at, updated_at 
       FROM servers ORDER BY is_default DESC, created_at DESC`
    );
    
    return rows as ServerResponse[];
  }

  /**
   * 기본 서버 가져오기
   */
  async getDefault(): Promise<ServerResponse | null> {
    const rows = await query(
      `SELECT id, name, type, hostname, port, username, use_ssl, is_default, created_at, updated_at 
       FROM servers WHERE is_default = true LIMIT 1`
    );
    
    if (rows.length === 0) {
      return null;
    }
    
    return rows[0] as ServerResponse;
  }

  /**
   * 서버 수정
   */
  async update(id: number, input: UpdateServerInput): Promise<ServerResponse | null> {
    const server = await this.findById(id);
    
    if (!server) {
      return null;
    }
    
    const updates: string[] = [];
    const values: any[] = [];
    let paramIndex = 1;
    
    if (input.name !== undefined) {
      updates.push(`name = $${paramIndex++}`);
      values.push(input.name);
    }
    if (input.type !== undefined) {
      updates.push(`type = $${paramIndex++}`);
      values.push(input.type);
    }
    if (input.hostname !== undefined) {
      updates.push(`hostname = $${paramIndex++}`);
      values.push(input.hostname);
    }
    if (input.port !== undefined) {
      updates.push(`port = $${paramIndex++}`);
      values.push(input.port);
    }
    if (input.username !== undefined) {
      updates.push(`username = $${paramIndex++}`);
      values.push(input.username);
    }
    if (input.password !== undefined) {
      updates.push(`password = $${paramIndex++}`);
      values.push(input.password);
    }
    if (input.use_ssl !== undefined) {
      updates.push(`use_ssl = $${paramIndex++}`);
      values.push(input.use_ssl);
    }
    if (input.is_default !== undefined) {
      if (input.is_default) {
        // 기본 서버로 설정시 다른 서버의 기본값 해제
        await run('UPDATE servers SET is_default = false');
      }
      updates.push(`is_default = $${paramIndex++}`);
      values.push(input.is_default);
    }
    
    if (updates.length === 0) {
      return server;
    }
    
    updates.push('updated_at = CURRENT_TIMESTAMP');
    values.push(id);
    
    await run(
      `UPDATE servers SET ${updates.join(', ')} WHERE id = $${paramIndex}`,
      values
    );
    
    return await this.findById(id);
  }

  /**
   * 서버 삭제
   */
  async delete(id: number): Promise<boolean> {
    await run('DELETE FROM servers WHERE id = $1', [id]);
    return true;
  }

  /**
   * 서버 수 조회
   */
  async count(): Promise<number> {
    const rows = await query('SELECT COUNT(*) as count FROM servers');
    return parseInt(rows[0]?.count || '0');
  }
}

export const serverModel = new ServerModel();
export default serverModel;
