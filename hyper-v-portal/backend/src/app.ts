/**
 * Hyper-V Portal Backend - PostgreSQL 전용
 */

import express, { Application } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import path from 'path';
import fs from 'fs';
import https from 'https';
import http from 'http';

// 설정 및 초기화
import config from './config/config';
import { initializeDatabase } from './config/database';
import swaggerDocument from './config/swagger';

// 라우트
import authRoutes from './routes/auth.routes';
import userRoutes from './routes/user.routes';
import serverRoutes from './routes/server.routes';
import vmAssignmentRoutes from './routes/vmAssignment.routes';
import vmRoutes, { adminVmRouter } from './routes/vm.routes';
import snapshotRoutes, { adminSnapshotRouter } from './routes/snapshot.routes';
import settingsRoutes from './routes/settings.routes';
import agentRoutes from './routes/agent.routes';
import gpuRoutes from './routes/gpu.routes';

// 서비스
import sslService from './services/ssl.service';
import settingsModel from './models/settings.model';

// 미들웨어
import { notFoundHandler, errorHandler } from './middleware/error.middleware';

// Express 앱 생성
const app: Application = express();

// Process-level error logging (always on)
process.on("unhandledRejection", (reason: any) => {
  console.error("[Process] Unhandled Rejection:", reason);
});
process.on("uncaughtException", (err: any) => {
  console.error("[Process] Uncaught Exception:", err);
});

// 기본 미들웨어
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: false,
}));

// CORS 설정
app.use(cors({
  origin: true, // 모든 origin 허용 (PostgreSQL 비동기 호출 문제 회피)
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// 4xx/5xx 응답 중앙 로깅 (Production 포함)
// - 백엔드 콘솔에서 에러 상황을 놓치지 않기 위해, status>=400인 응답을 일관적으로 기록합니다.
// - /api 요청을 우선 대상으로 하여 정적 파일(프론트엔드 라우팅) 404 등으로 콘솔이 도배되는 것을 방지합니다.
app.use((req, res, next) => {
  const start = Date.now();
  res.on("finish", () => {
    const status = res.statusCode;
    if (status < 400) return;

    const apiPrefix = `/api/${config.apiVersion}`;
    const url = req.originalUrl || req.url || '';
    const isApiLike = url.startsWith(apiPrefix) || url.startsWith('/health') || url.startsWith('/swagger');
    if (!isApiLike) return;

    const ms = Date.now() - start;

    // errorResponse()에서 저장한 오류 메타데이터를 출력
    let meta: any = undefined;
    try { meta = (res.locals as any).__errorLog; } catch { meta = undefined; }

    const base = `[${new Date().toISOString()}] ${status} ${req.method} ${url} (${ms}ms)`;

    const redact = (v: any) => {
      try {
        const s = typeof v === 'string' ? v : JSON.stringify(v);
        // 간단한 비밀번호 마스킹 (필요 시 추가 패턴 확장)
        return s.replace(/"password"\s*:\s*"[^"]*"/gi, '"password":"***"');
      } catch {
        return String(v);
      }
    };

    if (meta && (meta.message || meta.errors)) {
      const msg = meta.message ? String(meta.message) : '';
      const details = meta.errors ? redact(meta.errors) : '';
      const line = msg ? `${base} - ${msg}` : base;
      if (status >= 500) {
        console.log('[ERROR] ' + line);
        if (details) console.log('[ERROR_DETAILS] ' + details);
      } else {
        console.log('[WARN] ' + line);
        if (details) console.log('[WARN_DETAILS] ' + details);
      }
      return;
    }

    // meta가 없으면 경로/상태코드만 출력
    if (status >= 500) console.log('[ERROR] ' + base);
    else console.log('[WARN] ' + base);
  });
  next();
});

// 요청 로깅 (개발 환경)
if (config.nodeEnv === 'development') {
  app.use((req, res, next) => {
    console.log(`[${new Date().toISOString()}] ${req.method} ${req.path}`);
    next();
  });
}

// ACME HTTP-01 챌린지 응답 (Let's Encrypt 인증용)
app.get('/.well-known/acme-challenge/:token', (req, res) => {
  const token = req.params.token;
  const challengePath = path.join(process.cwd(), 'certs', 'challenges', token);
  
  console.log(`ACME challenge request for token: ${token}`);
  
  try {
    if (fs.existsSync(challengePath)) {
      const keyAuthorization = fs.readFileSync(challengePath, 'utf-8');
      res.type('text/plain').send(keyAuthorization);
    } else {
      res.status(404).send('Challenge not found');
    }
  } catch (error) {
    console.error('Error reading challenge file:', error);
    res.status(500).send('Error reading challenge');
  }
});

// Swagger UI
app.use('/swagger', swaggerUi.serve, swaggerUi.setup(swaggerDocument, {
  customCss: '.swagger-ui .topbar { display: none }',
  customSiteTitle: 'Hyper-V Portal API Docs',
}));

// Agent 다운로드 경로
const downloadsPath = path.join(__dirname, '..', 'downloads');
if (!fs.existsSync(downloadsPath)) {
  fs.mkdirSync(downloadsPath, { recursive: true });
}
app.use('/downloads', express.static(downloadsPath));

// API 라우트
const apiPrefix = `/api/${config.apiVersion}`;

app.use(`${apiPrefix}/auth`, authRoutes);
app.use(`${apiPrefix}/users`, userRoutes);
app.use(`${apiPrefix}/servers`, serverRoutes);
app.use(`${apiPrefix}/vm-assignments`, vmAssignmentRoutes);
app.use(`${apiPrefix}/vms`, vmRoutes);
app.use(`${apiPrefix}/snapshots`, snapshotRoutes);
app.use(`${apiPrefix}/admin`, adminSnapshotRouter);
app.use(`${apiPrefix}/admin`, adminVmRouter);
app.use(`${apiPrefix}/settings`, settingsRoutes);
app.use(`${apiPrefix}/agent`, agentRoutes);
app.use(`${apiPrefix}/gpu`, gpuRoutes);

// Internal API (QUIC 프록시 서버용 - 인증 없음, localhost만 허용)
import { internalGetVMNetwork } from './controllers/vm.controller';
app.get(`${apiPrefix}/internal/servers/:serverId/vms/:vmId/network`, (req, res, next) => {
  // localhost 또는 내부 네트워크에서만 허용
  const clientIp = req.ip || req.socket.remoteAddress || '';
  const isInternal = clientIp === '127.0.0.1' || clientIp === '::1' || clientIp === '::ffff:127.0.0.1' || clientIp.startsWith('192.168.') || clientIp.startsWith('10.') || clientIp.startsWith('172.');
  
  if (!isInternal) {
    return res.status(403).json({ success: false, message: 'Internal API access denied' });
  }
  next();
}, internalGetVMNetwork);

// 헬스 체크
app.get('/health', async (req, res) => {
  const sslEnabled = await settingsModel.isSslEnabled();
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    ssl: sslEnabled,
  });
});

// API 루트
app.get(apiPrefix, async (req, res) => {
  const sslEnabled = await settingsModel.isSslEnabled();
  const httpsPort = await settingsModel.getHttpsPort();
  const protocol = sslEnabled ? 'https' : 'http';
  const port = sslEnabled ? httpsPort : config.port;
  
  res.json({
    message: 'Hyper-V Portal API',
    version: config.apiVersion,
    docs: `${protocol}://localhost:${port}/swagger`,
  });
});

// Frontend 정적 파일 서빙 (Production)
const frontendDistPath = path.join(__dirname, '..', '..', 'frontend', 'dist');
const frontendPublicPath = path.join(__dirname, '..', 'public');

// 먼저 public 폴더 체크 (빌드된 frontend를 여기에 복사)
if (fs.existsSync(frontendPublicPath)) {
  app.use(express.static(frontendPublicPath));
  
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/swagger') || 
        req.path.startsWith('/health') || req.path.startsWith('/downloads') ||
        req.path.startsWith('/.well-known')) {
      return next();
    }
    res.sendFile(path.join(frontendPublicPath, 'index.html'));
  });
} else if (fs.existsSync(frontendDistPath)) {
  app.use(express.static(frontendDistPath));
  
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/swagger') || 
        req.path.startsWith('/health') || req.path.startsWith('/downloads') ||
        req.path.startsWith('/.well-known')) {
      return next();
    }
    res.sendFile(path.join(frontendDistPath, 'index.html'));
  });
}

// 404 핸들러
app.use(notFoundHandler);

// 에러 핸들러
app.use(errorHandler);

// 서버 시작
const startServer = async () => {
  try {
    // 데이터베이스 초기화
    await initializeDatabase();
    console.log('✅ Database initialized successfully (PostgreSQL)');
    
    const sslConfig = sslService.loadConfig();
    const sslEnabled = sslConfig?.enabled && sslConfig?.domain;
    
    // HTTP 서버 (항상 시작)
    const httpServer = http.createServer(app);
    
    if (sslEnabled && sslConfig) {
      const httpsOptions = sslService.getHttpsOptions(sslConfig.domain);
      
      if (httpsOptions) {
        const httpsPort = (await settingsModel.getHttpsPort()) || config.httpsPort;
        const httpsServer = https.createServer(httpsOptions, app);
        
        httpsServer.listen(httpsPort, () => {
          console.log('');
          console.log('╔════════════════════════════════════════════════════════════╗');
          console.log('║                                                            ║');
          console.log('║   🖥️  Hyper-V Portal Backend Server                        ║');
          console.log('║                                                            ║');
          console.log('╠════════════════════════════════════════════════════════════╣');
          console.log(`║   🔒 HTTPS:   https://${sslConfig.domain}:${httpsPort}`.padEnd(61) + '║');
          console.log(`║   📚 Swagger: https://${sslConfig.domain}:${httpsPort}/swagger`.padEnd(61) + '║');
          console.log(`║   🔧 Mode:    ${config.nodeEnv}`.padEnd(61) + '║');
          console.log('║   ✅ SSL:     Enabled'.padEnd(61) + '║');
          console.log('║   🗄️  DB:      PostgreSQL'.padEnd(61) + '║');
          console.log('║                                                            ║');
          console.log('╚════════════════════════════════════════════════════════════╝');
          console.log('');
        });
        
        // HTTP → HTTPS 리다이렉트 (80 포트)
        const redirectApp = express();
        redirectApp.get('*', (req, res) => {
          res.redirect(`https://${sslConfig.domain}:${httpsPort}${req.url}`);
        });
        
        http.createServer(redirectApp).listen(80, () => {
          console.log('🔀 HTTP redirect server running on port 80');
        }).on('error', (err: any) => {
          if (err.code === 'EACCES') {
            console.log('⚠️  Port 80 requires elevated privileges, skipping HTTP redirect');
          }
        });
      }
    }
    
    // HTTP 서버 시작 (SSL 비활성화 또는 인증서 없는 경우)
    httpServer.listen(config.port, () => {
      console.log('');
      console.log('╔════════════════════════════════════════════════════════════╗');
      console.log('║                                                            ║');
      console.log('║   🖥️  Hyper-V Portal Backend Server                        ║');
      console.log('║                                                            ║');
      console.log('╠════════════════════════════════════════════════════════════╣');
      console.log(`║   🌐 HTTP:    http://localhost:${config.port}`.padEnd(61) + '║');
      console.log(`║   📚 Swagger: http://localhost:${config.port}/swagger`.padEnd(61) + '║');
      console.log(`║   🔧 Mode:    ${config.nodeEnv}`.padEnd(61) + '║');
      console.log(`║   🔒 SSL:     ${sslEnabled ? 'Enabled' : 'Disabled'}`.padEnd(61) + '║');
      console.log('║   🗄️  DB:      PostgreSQL'.padEnd(61) + '║');
      console.log('║                                                            ║');
      console.log('╚════════════════════════════════════════════════════════════╝');
      console.log('');
    });

  } catch (error) {
    console.error('❌ Failed to start server:', error);
    process.exit(1);
  }
};

// 서버 시작
startServer();

export default app;
