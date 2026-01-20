import * as acme from 'acme-client';
import * as forge from 'node-forge';
import * as fs from 'fs';
import * as path from 'path';
import * as https from 'https';
import * as http from 'http';

export interface SSLConfig {
  domain: string;
  email: string;
  certPath: string;
  keyPath: string;
  enabled: boolean;
  autoRenew: boolean;
  lastRenewed?: string;
  expiresAt?: string;
}

export interface ChallengeToken {
  token: string;
  keyAuthorization: string;
}

class SSLService {
  private certsDir: string;
  private challengeDir: string;
  private config: SSLConfig | null = null;

  constructor() {
    // process.cwd()를 사용하여 프로젝트 루트 기준 절대 경로 사용
    this.certsDir = path.join(process.cwd(), 'certs');
    this.challengeDir = path.join(process.cwd(), 'certs', 'challenges');
    this.ensureCertsDir();
  }

  private ensureCertsDir(): void {
    if (!fs.existsSync(this.certsDir)) {
      fs.mkdirSync(this.certsDir, { recursive: true });
    }
    if (!fs.existsSync(this.challengeDir)) {
      fs.mkdirSync(this.challengeDir, { recursive: true });
    }
  }

  // SSL 설정 파일 경로
  private get configPath(): string {
    return path.join(this.certsDir, 'ssl-config.json');
  }

  // SSL 설정 로드
  loadConfig(): SSLConfig | null {
    try {
      if (fs.existsSync(this.configPath)) {
        const data = fs.readFileSync(this.configPath, 'utf-8');
        this.config = JSON.parse(data);
        return this.config;
      }
    } catch (error) {
      console.error('SSL config load error:', error);
    }
    return null;
  }

  // SSL 설정 저장
  saveConfig(config: SSLConfig): void {
    this.config = config;
    fs.writeFileSync(this.configPath, JSON.stringify(config, null, 2));
  }

  // 인증서 파일 경로
  getCertPaths(domain: string): { certPath: string; keyPath: string; chainPath: string } {
    return {
      certPath: path.join(this.certsDir, `${domain}.crt`),
      keyPath: path.join(this.certsDir, `${domain}.key`),
      chainPath: path.join(this.certsDir, `${domain}.chain.pem`),
    };
  }

  // 인증서 존재 여부 확인
  hasCertificate(domain: string): boolean {
    const paths = this.getCertPaths(domain);
    return fs.existsSync(paths.certPath) && fs.existsSync(paths.keyPath);
  }

  // 인증서 만료일 확인
  getCertificateExpiry(domain: string): Date | null {
    try {
      const paths = this.getCertPaths(domain);
      if (!fs.existsSync(paths.certPath)) return null;

      const certPem = fs.readFileSync(paths.certPath, 'utf-8');
      const cert = forge.pki.certificateFromPem(certPem);
      return cert.validity.notAfter;
    } catch (error) {
      console.error('Certificate expiry check error:', error);
      return null;
    }
  }

  // 인증서 갱신 필요 여부 (만료 30일 전)
  needsRenewal(domain: string): boolean {
    const expiry = this.getCertificateExpiry(domain);
    if (!expiry) return true;

    const thirtyDaysFromNow = new Date();
    thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
    return expiry < thirtyDaysFromNow;
  }

  // ACME 챌린지 토큰 저장 (HTTP-01) - 파일 기반
  setChallenge(token: string, keyAuthorization: string): void {
    const challengePath = path.join(this.challengeDir, token);
    fs.writeFileSync(challengePath, keyAuthorization);
    console.log(`Challenge saved to file: ${challengePath}`);
  }

  // ACME 챌린지 토큰 조회 - 파일 기반
  getChallenge(token: string): string | undefined {
    const challengePath = path.join(this.challengeDir, token);
    try {
      if (fs.existsSync(challengePath)) {
        const content = fs.readFileSync(challengePath, 'utf-8');
        console.log(`Challenge read from file: ${token}`);
        return content;
      }
    } catch (error) {
      console.error('Error reading challenge file:', error);
    }
    return undefined;
  }

  // ACME 챌린지 토큰 삭제 - 파일 기반
  clearChallenge(token: string): void {
    const challengePath = path.join(this.challengeDir, token);
    try {
      if (fs.existsSync(challengePath)) {
        fs.unlinkSync(challengePath);
        console.log(`Challenge file deleted: ${token}`);
      }
    } catch (error) {
      console.error('Error deleting challenge file:', error);
    }
  }

  // Let's Encrypt 인증서 발급
  async issueCertificate(domain: string, email: string): Promise<{ success: boolean; message: string }> {
    try {
      console.log(`Starting certificate issuance for ${domain}...`);

      // ACME 클라이언트 생성
      const client = new acme.Client({
        directoryUrl: acme.directory.letsencrypt.production,
        accountKey: await acme.forge.createPrivateKey(),
      });

      // 계정 생성/로그인
      await client.createAccount({
        termsOfServiceAgreed: true,
        contact: [`mailto:${email}`],
      });

      // 인증서 주문 생성
      const order = await client.createOrder({
        identifiers: [{ type: 'dns', value: domain }],
      });

      // 인증 획득
      const authorizations = await client.getAuthorizations(order);
      
      for (const auth of authorizations) {
        const challenge = auth.challenges.find(c => c.type === 'http-01');
        if (!challenge) {
          throw new Error('HTTP-01 challenge not found');
        }

        const keyAuthorization = await client.getChallengeKeyAuthorization(challenge);
        
        // 챌린지 토큰 저장 (HTTP 서버에서 응답하기 위해)
        this.setChallenge(challenge.token, keyAuthorization);
        console.log(`Challenge token set: ${challenge.token}`);

        // 챌린지 완료 요청 (verifyChallenge 생략 - Let's Encrypt가 직접 검증)
        await client.completeChallenge(challenge);

        // 챌린지 완료 대기
        await client.waitForValidStatus(challenge);
        console.log('Challenge validated successfully');

        // 토큰 정리
        this.clearChallenge(challenge.token);
      }

      // CSR 생성
      const [key, csr] = await acme.forge.createCsr({
        commonName: domain,
      });

      // 인증서 발급 완료
      await client.finalizeOrder(order, csr);
      const cert = await client.getCertificate(order);

      // 인증서 저장
      const paths = this.getCertPaths(domain);
      fs.writeFileSync(paths.keyPath, key.toString());
      fs.writeFileSync(paths.certPath, cert);

      // 설정 업데이트
      const expiry = this.getCertificateExpiry(domain);
      this.saveConfig({
        domain,
        email,
        certPath: paths.certPath,
        keyPath: paths.keyPath,
        enabled: true,
        autoRenew: true,
        lastRenewed: new Date().toISOString(),
        expiresAt: expiry?.toISOString(),
      });

      console.log(`Certificate issued successfully for ${domain}`);
      return { success: true, message: '인증서가 성공적으로 발급되었습니다.' };

    } catch (error: any) {
      console.error('Certificate issuance error:', error);
      
      // 더 자세한 오류 메시지
      let errorMessage = error.message || '알 수 없는 오류';
      if (errorMessage.includes('Authorization not found')) {
        errorMessage = '도메인 인증 실패. 80 포트가 외부에서 접근 가능한지, 도메인이 이 서버의 IP를 가리키는지 확인해주세요.';
      } else if (errorMessage.includes('Invalid response')) {
        errorMessage = 'Let\'s Encrypt 서버 응답 오류. 잠시 후 다시 시도해주세요.';
      } else if (errorMessage.includes('ENOTFOUND')) {
        errorMessage = '도메인을 찾을 수 없습니다. 도메인 이름을 확인해주세요.';
      }
      
      return { 
        success: false, 
        message: `인증서 발급 실패: ${errorMessage}` 
      };
    }
  }

  // 자체 서명 인증서 생성 (테스트용)
  generateSelfSignedCert(domain: string): { success: boolean; message: string } {
    try {
      const keys = forge.pki.rsa.generateKeyPair(2048);
      const cert = forge.pki.createCertificate();

      cert.publicKey = keys.publicKey;
      cert.serialNumber = '01';
      cert.validity.notBefore = new Date();
      cert.validity.notAfter = new Date();
      cert.validity.notAfter.setFullYear(cert.validity.notBefore.getFullYear() + 1);

      const attrs = [
        { name: 'commonName', value: domain },
        { name: 'organizationName', value: 'Hyper-V Portal' },
      ];

      cert.setSubject(attrs);
      cert.setIssuer(attrs);

      cert.setExtensions([
        { name: 'basicConstraints', cA: false },
        { name: 'keyUsage', keyCertSign: false, digitalSignature: true, keyEncipherment: true },
        { name: 'subjectAltName', altNames: [{ type: 2, value: domain }] },
      ]);

      cert.sign(keys.privateKey, forge.md.sha256.create());

      const paths = this.getCertPaths(domain);
      fs.writeFileSync(paths.certPath, forge.pki.certificateToPem(cert));
      fs.writeFileSync(paths.keyPath, forge.pki.privateKeyToPem(keys.privateKey));

      this.saveConfig({
        domain,
        email: '',
        certPath: paths.certPath,
        keyPath: paths.keyPath,
        enabled: true,
        autoRenew: false,
        lastRenewed: new Date().toISOString(),
        expiresAt: cert.validity.notAfter.toISOString(),
      });

      return { success: true, message: '자체 서명 인증서가 생성되었습니다. (브라우저 경고가 표시될 수 있습니다)' };
    } catch (error: any) {
      return { success: false, message: `인증서 생성 실패: ${error.message}` };
    }
  }

  // HTTPS 서버 옵션 가져오기
  getHttpsOptions(domain: string): https.ServerOptions | null {
    const paths = this.getCertPaths(domain);
    
    if (!fs.existsSync(paths.certPath) || !fs.existsSync(paths.keyPath)) {
      return null;
    }

    return {
      cert: fs.readFileSync(paths.certPath),
      key: fs.readFileSync(paths.keyPath),
    };
  }

  // SSL 상태 정보
  getStatus(): {
    enabled: boolean;
    domain: string | null;
    expiresAt: string | null;
    daysUntilExpiry: number | null;
    autoRenew: boolean;
  } {
    const config = this.loadConfig();
    
    if (!config || !config.enabled) {
      return {
        enabled: false,
        domain: null,
        expiresAt: null,
        daysUntilExpiry: null,
        autoRenew: false,
      };
    }

    let daysUntilExpiry: number | null = null;
    if (config.expiresAt) {
      const expiry = new Date(config.expiresAt);
      const now = new Date();
      daysUntilExpiry = Math.ceil((expiry.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    }

    return {
      enabled: true,
      domain: config.domain,
      expiresAt: config.expiresAt || null,
      daysUntilExpiry,
      autoRenew: config.autoRenew,
    };
  }

  // 인증서 삭제
  deleteCertificate(domain: string): boolean {
    try {
      const paths = this.getCertPaths(domain);
      
      if (fs.existsSync(paths.certPath)) fs.unlinkSync(paths.certPath);
      if (fs.existsSync(paths.keyPath)) fs.unlinkSync(paths.keyPath);
      if (fs.existsSync(paths.chainPath)) fs.unlinkSync(paths.chainPath);
      if (fs.existsSync(this.configPath)) fs.unlinkSync(this.configPath);
      
      this.config = null;
      return true;
    } catch (error) {
      console.error('Certificate delete error:', error);
      return false;
    }
  }
}

export const sslService = new SSLService();
export default sslService;
