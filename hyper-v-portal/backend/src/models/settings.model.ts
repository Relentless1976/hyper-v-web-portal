/**
 * Settings Model - PostgreSQL 전용
 * SSH 설정 완전 제거 - QUIC 프록시 설정으로 대체
 */

import { query, run } from '../config/database';
import * as crypto from 'crypto';

export interface SystemSettings {
  id: number;
  key: string;
  value: string;
  updated_at: string;
}

// 암호화 키 (실제 운영에서는 환경변수로 관리)
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'hyper-v-portal-secret-key-32ch';
const IV_LENGTH = 16;

class SettingsModel {
  /**
   * 암호화
   */
  private encrypt(text: string): string {
    const key = crypto.scryptSync(ENCRYPTION_KEY, 'salt', 32);
    const iv = crypto.randomBytes(IV_LENGTH);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    let encrypted = cipher.update(text, 'utf8', 'hex');
    encrypted += cipher.final('hex');
    return iv.toString('hex') + ':' + encrypted;
  }

  /**
   * 복호화
   */
  private decrypt(text: string): string {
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
      return text; // 복호화 실패시 원본 반환
    }
  }

  /**
   * 설정 값 가져오기
   */
  async get(key: string, defaultValue: string = ''): Promise<string> {
    const rows = await query(`SELECT value FROM system_settings WHERE key = $1`, [key]);
    
    if (rows.length === 0) {
      return defaultValue;
    }
    
    return rows[0].value as string;
  }

  /**
   * 암호화된 설정 값 가져오기
   */
  async getEncrypted(key: string, defaultValue: string = ''): Promise<string> {
    const value = await this.get(key, '');
    if (!value) return defaultValue;
    return this.decrypt(value);
  }

  /**
   * 설정 값 저장
   */
  async set(key: string, value: string): Promise<void> {
    const existing = await this.get(key, '');
    
    if (existing !== '') {
      await run(
        `UPDATE system_settings SET value = $1, updated_at = CURRENT_TIMESTAMP WHERE key = $2`,
        [value, key]
      );
    } else {
      await run(
        `INSERT INTO system_settings (key, value) VALUES ($1, $2)`,
        [key, value]
      );
    }
  }

  /**
   * 암호화하여 저장
   */
  async setEncrypted(key: string, value: string): Promise<void> {
    await this.set(key, this.encrypt(value));
  }

  /**
   * 설정 삭제
   */
  async delete(key: string): Promise<void> {
    await run(`DELETE FROM system_settings WHERE key = $1`, [key]);
  }

  /**
   * 모든 설정 가져오기 (민감 정보 제외)
   */
  async getAll(): Promise<{ [key: string]: string }> {
    const rows = await query(`SELECT key, value FROM system_settings`);
    
    const settings: { [key: string]: string } = {};
    const sensitiveKeys = ['encryption_key'];
    
    rows.forEach((row: any) => {
      const key = row.key as string;
      if (!sensitiveKeys.includes(key)) {
        settings[key] = row.value as string;
      } else {
        settings[key] = '********'; // 민감 정보는 마스킹
      }
    });
    
    return settings;
  }

  // ===== 포털 설정 =====
  
  async getPortalPort(): Promise<number> {
    return parseInt(await this.get('portal_port', '3000'), 10);
  }
  
  async setPortalPort(port: number): Promise<void> {
    await this.set('portal_port', port.toString());
  }

  async getHttpsPort(): Promise<number> {
    return parseInt(await this.get('https_port', '443'), 10);
  }
  
  async setHttpsPort(port: number): Promise<void> {
    await this.set('https_port', port.toString());
  }

  // ===== SSL 설정 =====
  
  async getSslDomain(): Promise<string> {
    return await this.get('ssl_domain', '');
  }
  
  async setSslDomain(domain: string): Promise<void> {
    await this.set('ssl_domain', domain);
  }

  async getSslEmail(): Promise<string> {
    return await this.get('ssl_email', '');
  }
  
  async setSslEmail(email: string): Promise<void> {
    await this.set('ssl_email', email);
  }

  async isSslEnabled(): Promise<boolean> {
    return (await this.get('ssl_enabled', 'false')) === 'true';
  }
  
  async setSslEnabled(enabled: boolean): Promise<void> {
    await this.set('ssl_enabled', enabled.toString());
  }

  // ===== QUIC 프록시 설정 =====
  
  async getQuicServerHost(): Promise<string> {
    return await this.get('quic_server_host', '');
  }
  
  async setQuicServerHost(host: string): Promise<void> {
    await this.set('quic_server_host', host);
  }

  async getQuicServerPort(): Promise<number> {
    return parseInt(await this.get('quic_server_port', '4433'), 10);
  }
  
  async setQuicServerPort(port: number): Promise<void> {
    await this.set('quic_server_port', port.toString());
  }

  // ===== API 서버 설정 (외부 접속용) =====
  
  async getApiServerHost(): Promise<string> {
    return await this.get('api_server_host', '');
  }
  
  async setApiServerHost(host: string): Promise<void> {
    await this.set('api_server_host', host);
  }

  async getApiServerPort(): Promise<number> {
    return parseInt(await this.get('api_server_port', '3000'), 10);
  }
  
  async setApiServerPort(port: number): Promise<void> {
    await this.set('api_server_port', port.toString());
  }
}

export const settingsModel = new SettingsModel();
export default settingsModel;
