import { Response } from 'express';

// 성공 응답
export function successResponse<T>(
  res: Response,
  data: T,
  message: string = 'Success',
  statusCode: number = 200
): Response {
  try {
    delete (res.locals as any).__errorLog;
  } catch { /* ignore */ }
  return res.status(statusCode).json({
    success: true,
    message,
    data,
    timestamp: new Date().toISOString(),
  });
}

// 에러 응답
export function errorResponse(
  res: Response,
  message: string,
  statusCode: number = 400,
  errors?: any
): Response {
  try {
    // attach error metadata for centralized logging middleware
    (res.locals as any).__errorLog = { message, statusCode, errors };
  } catch { /* ignore */ }
  return res.status(statusCode).json({
    success: false,
    message,
    errors,
    timestamp: new Date().toISOString(),
  });
}

// 페이지네이션 응답
export function paginatedResponse<T>(
  res: Response,
  data: T[],
  page: number,
  limit: number,
  total: number,
  message: string = 'Success'
): Response {
  return res.status(200).json({
    success: true,
    message,
    data,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
    timestamp: new Date().toISOString(),
  });
}
