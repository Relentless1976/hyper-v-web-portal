import dotenv from 'dotenv';

// .env 파일 로드
dotenv.config();

export const config = {
  // 서버 설정
  port: parseInt(process.env.PORT || '3000', 10),
  httpsPort: parseInt(process.env.HTTPS_PORT || '3443', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
  
  // JWT 설정
  jwtSecret: process.env.JWT_SECRET || 'default-secret-change-in-production',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  
  // 데이터베이스
  dbPath: process.env.DB_PATH || './data/database.sqlite',
  
  // CORS
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:3000',
  
  // API 버전
  apiVersion: 'v1',
};

export default config;
