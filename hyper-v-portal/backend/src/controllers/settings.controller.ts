/**
 * Settings Controller - PostgreSQL 전용
 * SSH 설정 완전 제거 - QUIC 프록시 설정으로 대체
 */

import { Request, Response, NextFunction } from 'express';
import settingsModel from '../models/settings.model';
import sslService from '../services/ssl.service';
import { successResponse } from '../utils/response';
import { AppError } from '../middleware/error.middleware';
import * as fs from 'fs';
import * as path from 'path';

/**
 * .env 파일 업데이트 헬퍼
 */
function updateEnvFile(key: string, value: string): void {
  const envPath = path.join(__dirname, '..', '..', '.env');
  
  let envContent = '';
  if (fs.existsSync(envPath)) {
    envContent = fs.readFileSync(envPath, 'utf-8');
  }
  
  const lines = envContent.split('\n');
  let found = false;
  
  const newLines = lines.map(line => {
    if (line.startsWith(`${key}=`)) {
      found = true;
      return `${key}=${value}`;
    }
    return line;
  });
  
  if (!found) {
    newLines.push(`${key}=${value}`);
  }
  
  fs.writeFileSync(envPath, newLines.join('\n'));
}

/**
 * 모든 설정 조회
 */
export const getAll = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const settings = await settingsModel.getAll();
    const sslStatus = sslService.getStatus();
    
    successResponse(res, {
      settings,
      ssl: sslStatus,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * SSL 설정 조회
 */
export const getSslSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const sslStatus = sslService.getStatus();
    const domain = await settingsModel.getSslDomain();
    const email = await settingsModel.getSslEmail();
    const httpsPort = await settingsModel.getHttpsPort();
    
    successResponse(res, {
      ...sslStatus,
      domain,
      email,
      httpsPort,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * SSL 인증서 발급 (Let's Encrypt)
 */
export const issueCertificate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { domain, email } = req.body;
    
    if (!domain) {
      throw new AppError('도메인을 입력해주세요.', 400);
    }
    
    if (!email) {
      throw new AppError('이메일을 입력해주세요.', 400);
    }

    const domainRegex = /^[a-zA-Z0-9][a-zA-Z0-9-]{0,61}[a-zA-Z0-9](?:\.[a-zA-Z]{2,})+$/;
    if (!domainRegex.test(domain)) {
      throw new AppError('유효한 도메인을 입력해주세요.', 400);
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new AppError('유효한 이메일을 입력해주세요.', 400);
    }

    await settingsModel.setSslDomain(domain);
    await settingsModel.setSslEmail(email);

    const result = await sslService.issueCertificate(domain, email);
    
    if (result.success) {
      await settingsModel.setSslEnabled(true);
      successResponse(res, { 
        message: result.message,
        needsRestart: true,
      }, '인증서가 발급되었습니다. 서버를 재시작해주세요.');
    } else {
      throw new AppError(result.message, 500);
    }
  } catch (error) {
    next(error);
  }
};

/**
 * 자체 서명 인증서 생성
 */
export const generateSelfSigned = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { domain } = req.body;
    
    if (!domain) {
      throw new AppError('도메인을 입력해주세요.', 400);
    }

    await settingsModel.setSslDomain(domain);
    
    const result = sslService.generateSelfSignedCert(domain);
    
    if (result.success) {
      await settingsModel.setSslEnabled(true);
      successResponse(res, {
        message: result.message,
        needsRestart: true,
      }, '자체 서명 인증서가 생성되었습니다.');
    } else {
      throw new AppError(result.message, 500);
    }
  } catch (error) {
    next(error);
  }
};

/**
 * SSL 비활성화
 */
export const disableSsl = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const domain = await settingsModel.getSslDomain();
    
    if (domain) {
      sslService.deleteCertificate(domain);
    }
    
    await settingsModel.setSslEnabled(false);
    await settingsModel.delete('ssl_domain');
    await settingsModel.delete('ssl_email');
    
    successResponse(res, {
      needsRestart: true,
    }, 'SSL이 비활성화되었습니다. 서버를 재시작해주세요.');
  } catch (error) {
    next(error);
  }
};

/**
 * 포트 설정 조회
 */
export const getPortSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const portalPort = await settingsModel.getPortalPort();
    const httpsPort = await settingsModel.getHttpsPort();
    const apiServerHost = await settingsModel.getApiServerHost();
    const apiServerPort = await settingsModel.getApiServerPort();
    
    successResponse(res, {
      portalPort,
      httpsPort,
      apiServerHost,
      apiServerPort,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * 포트 설정 저장
 */
export const savePortSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { portalPort, httpsPort, apiServerHost, apiServerPort } = req.body;
    
    const validatePort = (port: number): boolean => {
      return Number.isInteger(port) && port >= 1 && port <= 65535;
    };
    
    if (portalPort !== undefined) {
      if (!validatePort(portalPort)) {
        throw new AppError('포털 포트는 1-65535 범위의 정수여야 합니다.', 400);
      }
      await settingsModel.setPortalPort(portalPort);
      updateEnvFile('PORT', portalPort.toString());
    }
    
    if (httpsPort !== undefined) {
      if (!validatePort(httpsPort)) {
        throw new AppError('HTTPS 포트는 1-65535 범위의 정수여야 합니다.', 400);
      }
      await settingsModel.setHttpsPort(httpsPort);
      updateEnvFile('HTTPS_PORT', httpsPort.toString());
    }
    
    if (apiServerHost !== undefined) {
      await settingsModel.setApiServerHost(apiServerHost);
    }
    
    if (apiServerPort !== undefined) {
      if (!validatePort(apiServerPort)) {
        throw new AppError('API 서버 포트는 1-65535 범위의 정수여야 합니다.', 400);
      }
      await settingsModel.setApiServerPort(apiServerPort);
    }
    
    successResponse(res, {
      needsRestart: portalPort !== undefined || httpsPort !== undefined,
    }, '포트 설정이 저장되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * QUIC 프록시 설정 조회
 */
export const getQuicSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const host = await settingsModel.getQuicServerHost();
    const port = await settingsModel.getQuicServerPort();
    
    successResponse(res, {
      host,
      port,
    });
  } catch (error) {
    next(error);
  }
};

/**
 * QUIC 프록시 설정 저장
 */
export const saveQuicSettings = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const { host, port } = req.body;
    
    if (host !== undefined) {
      await settingsModel.setQuicServerHost(host);
    }
    
    if (port !== undefined) {
      const portNum = parseInt(port, 10);
      if (!Number.isInteger(portNum) || portNum < 1 || portNum > 65535) {
        throw new AppError('QUIC 포트는 1-65535 범위의 정수여야 합니다.', 400);
      }
      await settingsModel.setQuicServerPort(portNum);
    }
    
    successResponse(res, null, 'QUIC 프록시 설정이 저장되었습니다.');
  } catch (error) {
    next(error);
  }
};

/**
 * 공인 IP 조회
 */
export const getPublicIp = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const services = [
      'https://api.ipify.org?format=json',
      'https://ipinfo.io/json',
      'https://api.myip.com',
    ];
    
    let publicIp = '';
    
    for (const service of services) {
      try {
        const response = await fetch(service);
        const data = await response.json() as { ip?: string; ip_addr?: string };
        publicIp = data.ip || data.ip_addr || '';
        if (publicIp) break;
      } catch {
        continue;
      }
    }
    
    if (!publicIp) {
      throw new AppError('공인 IP를 조회할 수 없습니다.', 500);
    }
    
    successResponse(res, { ip: publicIp });
  } catch (error) {
    next(error);
  }
};

/**
 * 서버 재시작
 */
export const restartServer = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    successResponse(res, null, '서버가 3초 후 재시작됩니다.');
    
    setTimeout(() => {
      console.log('Server restarting...');
      process.exit(0);
    }, 3000);
  } catch (error) {
    next(error);
  }
};

// 하위 호환성을 위한 객체 export
export const settingsController = {
  getAll,
  getSslSettings,
  issueCertificate,
  generateSelfSigned,
  disableSsl,
  getPortSettings,
  savePortSettings,
  getQuicSettings,
  saveQuicSettings,
  getPublicIp,
  restartServer,
};

export default settingsController;
