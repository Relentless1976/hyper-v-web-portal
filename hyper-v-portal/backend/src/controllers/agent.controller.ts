import { Request, Response, NextFunction } from 'express';
import { successResponse } from '../utils/response';
import path from 'path';
import fs from 'fs';

// Agent 최신 버전 정보
const AGENT_VERSION = '1.2.0';
const AGENT_RELEASE_NOTES = `
v1.2.0 변경사항:
- 자동 업데이트 기능 추가
- 내부망/외부망 자동 감지
- SSH 터널링 안정성 개선
- 버그 수정
`;

// Agent 버전 정보 조회
export const getAgentVersion = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const baseUrl = `${req.protocol}://${req.get('host')}`;
    
    successResponse(res, {
      version: AGENT_VERSION,
      downloadUrl: `${baseUrl}/api/v1/agent/download`,
      releaseNotes: AGENT_RELEASE_NOTES.trim(),
    }, 'Agent 버전 정보를 조회했습니다.');
  } catch (error) {
    next(error);
  }
};

// Agent 다운로드
export const downloadAgent = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const downloadsDir = path.join(__dirname, '../../downloads');
    const agentPath = path.join(downloadsDir, 'HyperVAgent.exe');
    
    // 파일 존재 확인
    if (!fs.existsSync(agentPath)) {
      res.status(404).json({
        success: false,
        message: 'Agent 파일을 찾을 수 없습니다. 관리자에게 문의하세요.',
      });
      return;
    }
    
    // 파일 다운로드
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename=HyperVAgent_v${AGENT_VERSION}.exe`);
    
    const fileStream = fs.createReadStream(agentPath);
    fileStream.pipe(res);
  } catch (error) {
    next(error);
  }
};
