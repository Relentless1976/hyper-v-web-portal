import { Request, Response, NextFunction } from 'express';
import { errorResponse } from '../utils/response';

// 커스텀 에러 클래스
export class AppError extends Error {
  statusCode: number;
  
  constructor(messageOrStatusCode: string | number, statusCodeOrMessage?: number | string) {
    // 두 가지 호출 방식 지원: (message, statusCode) 또는 (statusCode, message)
    if (typeof messageOrStatusCode === 'number') {
      // (statusCode, message) 형식
      super(statusCodeOrMessage as string);
      this.statusCode = messageOrStatusCode;
    } else {
      // (message, statusCode) 형식
      super(messageOrStatusCode);
      this.statusCode = (statusCodeOrMessage as number) || 400;
    }
    this.name = 'AppError';
  }
}

// 404 Not Found 핸들러
export function notFoundHandler(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  errorResponse(res, `요청한 리소스를 찾을 수 없습니다: ${req.originalUrl}`, 404);
}

// 글로벌 에러 핸들러
export function errorHandler(
  err: Error | AppError,
  req: Request,
  res: Response,
  next: NextFunction
): void {
  console.error('Error:', err);

  // AppError인 경우
  if (err instanceof AppError) {
    errorResponse(res, err.message, err.statusCode);
    return;
  }

  const errorMessage = err?.message || '알 수 없는 오류가 발생했습니다.';

  // SQLite 에러 처리
  if (errorMessage.includes('UNIQUE constraint failed')) {
    errorResponse(res, '이미 존재하는 데이터입니다.', 409);
    return;
  }

  if (errorMessage.includes('SQLITE_CONSTRAINT')) {
    errorResponse(res, '데이터 제약 조건 위반입니다.', 400);
    return;
  }

  if (errorMessage.includes('unknown type')) {
    errorResponse(res, '잘못된 요청 파라미터입니다.', 400);
    return;
  }

  // 기본 서버 에러
  errorResponse(
    res,
    process.env.NODE_ENV === 'development' 
      ? errorMessage 
      : '서버 오류가 발생했습니다.',
    500
  );
}
