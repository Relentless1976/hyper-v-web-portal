import React, { useState, useEffect, useRef } from 'react';
import { 
  Shield, Globe, Lock, RefreshCw, 
  CheckCircle, XCircle, AlertCircle, ExternalLink, Save, RotateCcw,
  Wifi
} from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import Modal from '../../components/common/Modal';
import Loading from '../../components/common/Loading';
import api from '../../services/api';
import { toast } from '../../store/toastStore';

interface SslStatus {
  enabled: boolean;
  domain: string | null;
  email?: string;
  httpsPort?: number;
  expiresAt: string | null;
  daysUntilExpiry: number | null;
  autoRenew: boolean;
}

interface PortSettings {
  portalPort: number;
  httpsPort: number;
  apiServerHost: string;
  apiServerPort: number;
}

interface QuicSettings {
  host: string;
  port: number;
}

const SystemSettings: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sslStatus, setSslStatus] = useState<SslStatus | null>(null);
  const [portSettings, setPortSettings] = useState<PortSettings>({
    portalPort: 3000,
    httpsPort: 443,
    apiServerHost: '',
    apiServerPort: 3000,
  });
  const [quicSettings, setQuicSettings] = useState<QuicSettings>({
    host: '',
    port: 4433,
  });
  const [sslDomain, setSslDomain] = useState('');
  const [sslEmail, setSslEmail] = useState('');
  const [issuingCert, setIssuingCert] = useState(false);
  const [showRestartModal, setShowRestartModal] = useState(false);
  const [pendingRestart, setPendingRestart] = useState(false);
  
  const fetchedRef = useRef(false);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      
      // SSL 설정 가져오기
      try {
        const sslResponse = await api.get('/settings/ssl');
        setSslStatus(sslResponse.data.data);
        if (sslResponse.data.data.domain) setSslDomain(sslResponse.data.data.domain);
        if (sslResponse.data.data.email) setSslEmail(sslResponse.data.data.email);
      } catch {
        // SSL 설정 실패 시 기본값
        setSslStatus({
          enabled: false,
          domain: null,
          expiresAt: null,
          daysUntilExpiry: null,
          autoRenew: false,
        });
      }
      
      // 포트 설정 가져오기
      try {
        const portResponse = await api.get('/settings/ports');
        setPortSettings(portResponse.data.data);
      } catch {
        // 포트 설정 실패 시 기본값 유지
      }
      
      // QUIC 설정 가져오기
      try {
        const quicResponse = await api.get('/settings/quic');
        setQuicSettings(quicResponse.data.data);
      } catch {
        // QUIC 설정 실패 시 기본값 유지
      }
      
    } catch {
      // 전체 실패 시에만 토스트 표시하지 않음 (개별 try-catch에서 처리)
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    fetchSettings();
  }, []);

  const handleIssueCertificate = async () => {
    if (!sslDomain) { toast.error('도메인을 입력해주세요.'); return; }
    if (!sslEmail) { toast.error('이메일을 입력해주세요.'); return; }

    setIssuingCert(true);
    const toastId = toast.loading('인증서 발급 중... (1-2분 소요)');
    
    try {
      const response = await api.post('/settings/ssl/issue', { domain: sslDomain, email: sslEmail });
      toast.dismiss(toastId);
      toast.success(response.data.message);
      if (response.data.data?.needsRestart) {
        setPendingRestart(true);
        setShowRestartModal(true);
      }
      fetchSettings();
    } catch (error: any) {
      toast.dismiss(toastId);
      toast.error(error.response?.data?.message || '인증서 발급에 실패했습니다.');
    } finally {
      setIssuingCert(false);
    }
  };

  const handleGenerateSelfSigned = async () => {
    if (!sslDomain) { toast.error('도메인을 입력해주세요.'); return; }
    setIssuingCert(true);
    try {
      const response = await api.post('/settings/ssl/self-signed', { domain: sslDomain });
      toast.success(response.data.message);
      if (response.data.data?.needsRestart) {
        setPendingRestart(true);
        setShowRestartModal(true);
      }
      fetchSettings();
    } catch (error: any) {
      toast.error(error.response?.data?.message || '인증서 생성에 실패했습니다.');
    } finally {
      setIssuingCert(false);
    }
  };

  const handleDisableSsl = async () => {
    if (!confirm('SSL을 비활성화하시겠습니까?')) return;
    try {
      const response = await api.delete('/settings/ssl');
      toast.success(response.data.message);
      if (response.data.data?.needsRestart) {
        setPendingRestart(true);
        setShowRestartModal(true);
      }
      fetchSettings();
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'SSL 비활성화에 실패했습니다.');
    }
  };

  const handleSavePortSettings = async () => {
    setSaving(true);
    try {
      const response = await api.put('/settings/ports', portSettings);
      toast.success(response.data.message);
      if (response.data.data?.needsRestart) {
        setPendingRestart(true);
        setShowRestartModal(true);
      }
    } catch (error: any) {
      toast.error(error.response?.data?.message || '포트 설정 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveQuicSettings = async () => {
    setSaving(true);
    try {
      const response = await api.put('/settings/quic', quicSettings);
      toast.success(response.data.message);
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'QUIC 설정 저장에 실패했습니다.');
    } finally {
      setSaving(false);
    }
  };

  const handleGetPublicIp = async () => {
    try {
      const response = await api.get('/settings/public-ip');
      const ip = response.data.data.ip;
      setPortSettings(prev => ({ ...prev, apiServerHost: ip }));
      setQuicSettings(prev => ({ ...prev, host: ip }));
      toast.success(`공인 IP: ${ip}`);
    } catch {
      toast.error('공인 IP 조회에 실패했습니다.');
    }
  };

  const handleRestartServer = async () => {
    try {
      await api.post('/settings/restart');
      toast.success('서버가 재시작됩니다. 페이지가 새로고침됩니다.');
      setTimeout(() => {
        const newUrl = sslStatus?.enabled 
          ? `https://${sslDomain}:${portSettings.httpsPort}`
          : `http://${window.location.hostname}:${portSettings.portalPort}`;
        window.location.href = newUrl;
      }, 5000);
    } catch {
      toast.error('서버 재시작에 실패했습니다.');
    }
    setShowRestartModal(false);
  };

  if (loading) {
    return <div className="flex items-center justify-center h-64"><Loading message="설정을 불러오는 중..." /></div>;
  }

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">시스템 설정</h1>
          <p className="text-slate-500 mt-1">SSL 인증서, 포트, QUIC 프록시 설정을 관리합니다</p>
        </div>
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto space-y-6">
      {pendingRestart && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <AlertCircle className="text-amber-500" size={20} />
            <div>
              <p className="font-medium text-amber-800">서버 재시작이 필요합니다</p>
              <p className="text-sm text-amber-600">변경된 설정을 적용하려면 서버를 재시작해주세요.</p>
            </div>
          </div>
          <Button variant="primary" onClick={() => setShowRestartModal(true)}>
            <RotateCcw size={16} />재시작
          </Button>
        </div>
      )}

      {/* SSL 인증서 설정 */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-r from-emerald-600 to-teal-600 px-6 py-4">
          <div className="flex items-center gap-3">
            <Shield className="text-white" size={24} />
            <div>
              <h2 className="text-lg font-semibold text-white">SSL 인증서</h2>
              <p className="text-emerald-100 text-sm">HTTPS 보안 연결을 위한 인증서 관리</p>
            </div>
          </div>
        </div>
        
        <div className="p-6 space-y-6">
          {/* SSL 상태 */}
          <div className={`flex items-center gap-4 p-4 rounded-xl ${sslStatus?.enabled ? 'bg-emerald-50 border border-emerald-200' : 'bg-slate-50 border border-slate-200'}`}>
            {sslStatus?.enabled ? (
              <>
                <CheckCircle className="text-emerald-500" size={32} />
                <div>
                  <p className="font-semibold text-emerald-700">SSL 활성화됨</p>
                  <p className="text-sm text-emerald-600">도메인: {sslStatus.domain}</p>
                  {sslStatus.expiresAt && (
                    <p className="text-sm text-emerald-600">
                      만료: {new Date(sslStatus.expiresAt).toLocaleDateString('ko-KR')}
                      {sslStatus.daysUntilExpiry !== null && ` (${sslStatus.daysUntilExpiry}일 후)`}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <>
                <XCircle className="text-slate-400" size={32} />
                <div>
                  <p className="font-semibold text-slate-600">SSL 비활성화</p>
                  <p className="text-sm text-slate-500">인증서를 발급하여 HTTPS를 활성화하세요</p>
                </div>
              </>
            )}
          </div>

          {/* 인증서 발급 폼 */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input 
              label="도메인" 
              value={sslDomain} 
              onChange={setSslDomain} 
              placeholder="example.duckdns.org" 
            />
            <Input 
              label="이메일 (Let's Encrypt용)" 
              type="email" 
              value={sslEmail} 
              onChange={setSslEmail} 
              placeholder="admin@example.com" 
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <Button 
              variant="primary" 
              onClick={handleIssueCertificate} 
              disabled={issuingCert || !sslDomain || !sslEmail}
            >
              {issuingCert ? <RefreshCw className="animate-spin" size={16} /> : <Lock size={16} />}
              Let's Encrypt 발급
            </Button>
            <Button 
              variant="secondary" 
              onClick={handleGenerateSelfSigned} 
              disabled={issuingCert || !sslDomain}
            >
              자체 서명 인증서
            </Button>
            {sslStatus?.enabled && (
              <Button variant="danger" onClick={handleDisableSsl}>
                SSL 비활성화
              </Button>
            )}
          </div>

          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 text-sm">
            <p className="font-medium text-blue-700 mb-1">💡 Let's Encrypt 발급 조건</p>
            <ul className="list-disc list-inside text-blue-600 space-y-1">
              <li>도메인이 이 서버의 공인 IP를 가리켜야 합니다</li>
              <li>포트 80과 443이 외부에서 접근 가능해야 합니다</li>
              <li>DuckDNS 등 무료 DDNS 서비스를 사용할 수 있습니다</li>
            </ul>
          </div>
        </div>
      </div>

      {/* 포트 및 API 서버 설정 */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-r from-blue-600 to-indigo-600 px-6 py-4">
          <div className="flex items-center gap-3">
            <Globe className="text-white" size={24} />
            <div>
              <h2 className="text-lg font-semibold text-white">포트 및 API 설정</h2>
              <p className="text-blue-100 text-sm">Agent가 접속할 API 서버 주소와 포트 설정</p>
            </div>
          </div>
        </div>
        
        <div className="p-6 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Input 
                label="API 서버 호스트 (공인 IP 또는 도메인)" 
                value={portSettings.apiServerHost} 
                onChange={(value) => setPortSettings(prev => ({ ...prev, apiServerHost: value }))} 
                placeholder="IP주소 또는 도메인" 
              />
              <Button variant="secondary" size="sm" onClick={handleGetPublicIp} className="mt-2">
                <ExternalLink size={14} />공인 IP 자동 입력
              </Button>
            </div>
            <div>
              <Input 
                label="API 서버 포트" 
                type="number" 
                value={portSettings.apiServerPort} 
                onChange={(value) => setPortSettings(prev => ({ ...prev, apiServerPort: parseInt(value) || 3000 }))} 
              />
              <p className="text-xs text-slate-500 mt-1">외부에서 접속할 포트 (포트포워딩 설정 필요)</p>
            </div>
          </div>

          <div className="border-t border-slate-200 pt-6">
            <h3 className="font-medium text-slate-800 mb-4">서버 포트 설정</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Input 
                  label="HTTP 포트" 
                  type="number" 
                  value={portSettings.portalPort} 
                  onChange={(value) => setPortSettings(prev => ({ ...prev, portalPort: parseInt(value) || 3000 }))} 
                />
                <p className="text-xs text-slate-500 mt-1">HTTP 서버 포트 (기본: 3000)</p>
              </div>
              <div>
                <Input 
                  label="HTTPS 포트" 
                  type="number" 
                  value={portSettings.httpsPort} 
                  onChange={(value) => setPortSettings(prev => ({ ...prev, httpsPort: parseInt(value) || 443 }))} 
                />
                <p className="text-xs text-slate-500 mt-1">HTTPS 서버 포트 (기본: 443)</p>
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button variant="primary" onClick={handleSavePortSettings} disabled={saving}>
              <Save size={16} />포트 설정 저장
            </Button>
          </div>
        </div>
      </div>

      {/* QUIC 프록시 설정 */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="bg-gradient-to-r from-purple-600 to-violet-600 px-6 py-4">
          <div className="flex items-center gap-3">
            <Wifi className="text-white" size={24} />
            <div>
              <h2 className="text-lg font-semibold text-white">QUIC 프록시 설정</h2>
              <p className="text-purple-100 text-sm">외부망에서 VM에 접속할 때 사용할 QUIC 프록시 서버 설정</p>
            </div>
          </div>
        </div>
        
        <div className="p-6 space-y-6">
          <div className="bg-purple-50 border border-purple-200 rounded-lg p-4 text-sm">
            <p className="font-medium text-purple-700 mb-1">🚀 QUIC 프록시 안내</p>
            <p className="text-purple-600">
              외부망에서 VM에 접속할 때 Agent가 QUIC 터널을 생성하여 안전하게 RDP 연결을 합니다.
              QUIC는 UDP 기반의 빠르고 안전한 프로토콜입니다.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <Input 
                label="QUIC 서버 호스트 (공인 IP 또는 도메인)" 
                value={quicSettings.host} 
                onChange={(value) => setQuicSettings(prev => ({ ...prev, host: value }))} 
                placeholder="도메인 또는 IP" 
              />
              <Button variant="secondary" size="sm" onClick={handleGetPublicIp} className="mt-2">
                <ExternalLink size={14} />공인 IP 자동 입력
              </Button>
            </div>
            <div>
              <Input 
                label="QUIC 서버 포트" 
                type="number" 
                value={quicSettings.port} 
                onChange={(value) => setQuicSettings(prev => ({ ...prev, port: parseInt(value) || 4433 }))} 
              />
              <p className="text-xs text-slate-500 mt-1">QUIC 서버 UDP 포트 (기본: 4433)</p>
            </div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm">
            <p className="font-medium text-amber-700 mb-1">⚠️ 방화벽 설정</p>
            <p className="text-amber-600">
              QUIC 프록시를 사용하려면 UDP 포트 {quicSettings.port || 4433}을 방화벽에서 열어야 합니다.
              공유기에서도 해당 포트를 포트포워딩해주세요.
            </p>
          </div>

          <div className="flex justify-end">
            <Button variant="primary" onClick={handleSaveQuicSettings} disabled={saving}>
              <Save size={16} />QUIC 설정 저장
            </Button>
          </div>
        </div>
      </div>
      </div>

      {/* 재시작 모달 */}
      <Modal isOpen={showRestartModal} onClose={() => setShowRestartModal(false)} title="서버 재시작">
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-4 bg-amber-50 rounded-xl">
            <AlertCircle className="text-amber-500 flex-shrink-0 mt-0.5" size={24} />
            <div>
              <p className="font-medium text-amber-800">서버를 재시작하시겠습니까?</p>
              <p className="text-sm text-amber-600 mt-1">변경된 설정을 적용하기 위해 서버가 재시작됩니다. 잠시 후 새로운 주소로 자동 이동합니다.</p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowRestartModal(false)}>나중에</Button>
            <Button variant="primary" onClick={handleRestartServer}><RotateCcw size={16} />지금 재시작</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default SystemSettings;
