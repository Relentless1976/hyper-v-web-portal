import { Request, Response, NextFunction } from 'express';
import authService, { TokenPayload } from '../services/auth.service';
import { errorResponse } from '../utils/response';

// Request에 user 정보 추가
declare global {
  namespace Express {
    interface Request {
      user?: TokenPayload;
    }
  }
}

// JWT 인증 미들웨어
export function authMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  try {
    // Authorization 헤더에서 토큰 추출
    const authHeader = req.headers.authorization;
    
    if (!authHeader) {
      errorResponse(res, '인증 토큰이 필요합니다.', 401);
      return;
    }

    // Bearer 토큰 형식 확인
    const parts = authHeader.split(' ');
    if (parts.length !== 2 || parts[0] !== 'Bearer') {
      errorResponse(res, '잘못된 토큰 형식입니다.', 401);
      return;
    }

    const token = parts[1];

    // 토큰 검증
    const payload = authService.verifyToken(token);
    if (!payload) {
      errorResponse(res, '유효하지 않거나 만료된 토큰입니다.', 401);
      return;
    }

    // Request에 사용자 정보 추가
    req.user = payload;
    next();
  } catch (error) {
    errorResponse(res, '인증 처리 중 오류가 발생했습니다.', 500);
  }
}

// Admin 전용 미들웨어
export function adminMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    errorResponse(res, '인증이 필요합니다.', 401);
    return;
  }

  if (req.user.role !== 'admin') {
    errorResponse(res, '관리자 권한이 필요합니다.', 403);
    return;
  }

  next();
}

// 인증 선택적 미들웨어 (로그인 안해도 접근 가능, 하지만 로그인시 user 정보 제공)
export function optionalAuthMiddleware(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  try {
    const authHeader = req.headers.authorization;
    
    if (authHeader) {
      const parts = authHeader.split(' ');
      if (parts.length === 2 && parts[0] === 'Bearer') {
        const payload = authService.verifyToken(parts[1]);
        if (payload) {
          req.user = payload;
        }
      }
    }
    
    next();
  } catch (error) {
    next();
  }
}

// 별칭 export (라우트에서 사용하기 편하게)
export const authenticate = authMiddleware;
export const requireAdmin = adminMiddleware;
