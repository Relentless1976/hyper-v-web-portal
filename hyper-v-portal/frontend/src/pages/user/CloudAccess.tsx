import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Cloud, Play, Square, Monitor, RefreshCw, Server, Wifi, WifiOff, Power, RotateCcw, AlertCircle, Download, Cpu } from 'lucide-react';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Loading from '../../components/common/Loading';
import { userVmApi } from '../../services/api';
import { toast } from '../../store/toastStore';
import agentService from '../../services/agentService';

interface VM { 
  id: number; 
  vm_id: string; 
  vm_name: string; 
  server_id: number; 
  server_name: string; 
  state: string;
  hasGpu?: boolean; 
}

const CloudAccess: React.FC = () => {
  const [vms, setVms] = useState<VM[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState<number | null>(null);
  const [agentInstalled, setAgentInstalled] = useState<boolean>(false);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const fetchedRef = useRef(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const handleStatusChange = (installed: boolean) => { setAgentInstalled(installed); };
    agentService.onStatusChange(handleStatusChange);
    agentService.startPolling(3000);
    return () => { agentService.offStatusChange(handleStatusChange); agentService.stopPolling(); };
  }, []);

  const fetchVMs = useCallback(async (showToast = false, silent = false) => {
    try {
      if (showToast) setRefreshing(true);
      const response = await userVmApi.getMyVMs();
      setVms(response.data);
      if (showToast) toast.success('목록을 새로고침했습니다.');
    } catch { 
      if (!silent) toast.error('VM 목록을 불러오는데 실패했습니다.'); 
    }
    finally { setLoading(false); setRefreshing(false); }
  }, []);

  useEffect(() => { 
    if (fetchedRef.current) return; 
    fetchedRef.current = true; 
    fetchVMs(); 
  }, [fetchVMs]);

  useEffect(() => {
    pollingRef.current = setInterval(() => {
      fetchVMs(false, true);
    }, 3000);
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, [fetchVMs]);

  const handleStart = async (vm: VM) => {
    const toastId = toast.loading(`${vm.vm_name} 시작 중...`);
    setActionLoading(vm.id);
    try { await userVmApi.startVM(vm.id); toast.dismiss(toastId); toast.success(`${vm.vm_name}이(가) 시작되었습니다.`); setVms(prev => prev.map(v => v.id === vm.id ? { ...v, state: 'Running' } : v)); }
    catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 시작에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleStop = async (vm: VM) => {
    const toastId = toast.loading(`${vm.vm_name} 종료 중...`);
    setActionLoading(vm.id);
    try { await userVmApi.stopVM(vm.id); toast.dismiss(toastId); toast.success(`${vm.vm_name}이(가) 종료되었습니다.`); setVms(prev => prev.map(v => v.id === vm.id ? { ...v, state: 'Off' } : v)); }
    catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 종료에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleForceStop = async (vm: VM) => {
    const toastId = toast.loading(`${vm.vm_name} 강제 종료 중...`);
    setActionLoading(vm.id);
    try { await userVmApi.forceStopVM(vm.id); toast.dismiss(toastId); toast.success(`${vm.vm_name}이(가) 강제 종료되었습니다.`); setVms(prev => prev.map(v => v.id === vm.id ? { ...v, state: 'Off' } : v)); }
    catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 강제 종료에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleRestart = async (vm: VM) => {
    const toastId = toast.loading(`${vm.vm_name} 재부팅 중...`);
    setActionLoading(vm.id);
    try { await userVmApi.restartVM(vm.id); toast.dismiss(toastId); toast.success(`${vm.vm_name}이(가) 재부팅되었습니다.`); setVms(prev => prev.map(v => v.id === vm.id ? { ...v, state: 'Running' } : v)); }
    catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 재부팅에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleConnect = async (vm: VM) => {
    if (vm.state !== 'Running') { toast.error('VM이 실행 중이 아닙니다.'); return; }
    if (!agentInstalled) { setShowAgentModal(true); return; }
    setActionLoading(vm.id);
    const toastId = toast.loading('접속 준비 중...');
    try {
      const response = await userVmApi.getConnectionInfo(vm.id);
      toast.dismiss(toastId);
      const { vm_ip, rdp_port, quic_server_host, quic_server_port } = response.data;
      if (!vm_ip) { toast.error('VM의 IP를 가져올 수 없습니다. VM이 부팅 중이거나 네트워크 설정을 확인해주세요.'); return; }
      
      const token = sessionStorage.getItem('token') || '';
      
      const result = await agentService.connectRdpWithTunnel({
        host: vm_ip,
        port: rdp_port || 3389,
        vmName: vm.vm_name,
        quicTunnel: quic_server_host ? {
          quicHost: quic_server_host,
          quicPort: quic_server_port || 4433,
          token: token,
        } : undefined,
      });
      if (result.success) toast.success('원격 데스크톱 연결이 시작되었습니다.'); else toast.error(result.message);
    } catch { toast.dismiss(toastId); toast.error('접속 정보를 가져오는데 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleDownloadAgent = () => {
    const link = document.createElement('a');
    link.href = '/downloads/Cloud_Connector_Setup.exe';
    link.download = 'Cloud_Connector_Setup.exe';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const getStateStyle = (state: string) => { switch (state) { case 'Running': return 'bg-emerald-100 text-emerald-700'; case 'Off': return 'bg-slate-100 text-slate-500'; case 'Saved': return 'bg-amber-100 text-amber-700'; default: return 'bg-slate-100 text-slate-500'; } };
  const getStateText = (state: string) => { switch (state) { case 'Running': return '실행 중'; case 'Off': return '종료됨'; case 'Saved': return '저장됨'; default: return state; } };

  if (loading) return <div className="flex items-center justify-center h-64"><Loading message="VM 목록을 불러오는 중..." /></div>;

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4 space-y-4">
        <div className="flex items-center justify-between">
          <div><h1 className="text-2xl font-bold text-slate-800">Cloud 접속</h1><p className="text-slate-500 mt-1">내 가상 머신에 접속하세요</p></div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm ${agentInstalled ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
              <div className={`w-2 h-2 rounded-full ${agentInstalled ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {agentInstalled ? 'Agent 연결됨' : 'Agent 미설치'}
            </div>
            <Button variant="secondary" onClick={() => fetchVMs(true)} disabled={refreshing}><RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />새로고침</Button>
          </div>
        </div>

        {!agentInstalled && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 flex items-center justify-between">
            <div className="flex items-start gap-3">
              <AlertCircle className="text-amber-500 flex-shrink-0 mt-0.5" size={20} />
              <div><p className="text-sm font-medium text-amber-800">Agent가 설치되지 않았습니다</p><p className="text-sm text-amber-600 mt-1">Agent를 다운로드하고 실행하면 클릭 한 번으로 VM에 바로 접속할 수 있습니다.</p></div>
            </div>
            <Button variant="primary" size="sm" onClick={handleDownloadAgent}><Download size={16} />Agent 다운로드</Button>
          </div>
        )}
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      {vms.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8"><div className="text-center text-slate-400"><Cloud size={48} className="mx-auto mb-4 opacity-50" /><p className="text-lg font-medium">할당된 VM이 없습니다</p><p className="text-sm mt-1">관리자에게 VM 할당을 요청하세요</p></div></div>
      ) : (
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {vms.map((vm) => (
            <div key={vm.id} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${vm.state === 'Running' ? 'bg-gradient-to-br from-emerald-500 to-teal-600' : 'bg-gradient-to-br from-slate-400 to-slate-500'}`}><Monitor className="w-6 h-6 text-white" /></div>
                  <div className="min-w-0"><h3 className="font-semibold text-slate-800 truncate">{vm.vm_name}</h3><div className="flex items-center gap-1 text-xs text-slate-400"><Server size={12} className="flex-shrink-0" /><span className="truncate">{vm.server_name}</span></div></div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={`px-2 py-1 text-xs font-medium rounded-full flex items-center gap-1 whitespace-nowrap flex-shrink-0 ${getStateStyle(vm.state)}`}>{vm.state === 'Running' ? <Wifi size={12} /> : <WifiOff size={12} />}{getStateText(vm.state)}</span>
                  {vm.hasGpu && <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-purple-100 text-purple-700 flex items-center gap-1"><Cpu size={10} />GPU</span>}
                </div>
              </div>
              <div className="space-y-2">
                {vm.state === 'Running' ? (
                  <>
                    <Button variant="primary" size="sm" onClick={() => handleConnect(vm)} disabled={actionLoading === vm.id} className="w-full"><Monitor size={14} />접속</Button>
                    <div className="grid grid-cols-3 gap-2">
                      <Button variant="secondary" size="sm" onClick={() => handleStop(vm)} disabled={actionLoading === vm.id}><Square size={14} />종료</Button>
                      <Button variant="danger" size="sm" onClick={() => handleForceStop(vm)} disabled={actionLoading === vm.id}><Power size={14} />강제종료</Button>
                      <Button variant="secondary" size="sm" onClick={() => handleRestart(vm)} disabled={actionLoading === vm.id}><RotateCcw size={14} />재부팅</Button>
                    </div>
                  </>
                ) : <Button variant="success" size="sm" onClick={() => handleStart(vm)} disabled={actionLoading === vm.id} className="w-full"><Play size={14} />시작</Button>}
              </div>
            </div>
          ))}
        </div>
      )}
      </div>

      <Modal isOpen={showAgentModal} onClose={() => setShowAgentModal(false)} title="Agent 설치 필요">
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-4 bg-amber-50 rounded-xl">
            <AlertCircle className="text-amber-500 flex-shrink-0 mt-0.5" size={24} />
            <div><p className="font-medium text-amber-800">Agent를 다운로드 후 실행해 주시기 바랍니다.</p><p className="text-sm text-amber-600 mt-1">Agent를 실행하면 자동으로 연결되어 VM에 바로 접속할 수 있습니다.</p></div>
          </div>
          <div className="flex justify-center pt-2"><Button variant="primary" onClick={() => { handleDownloadAgent(); setShowAgentModal(false); }}><Download size={16} />Agent 다운로드</Button></div>
        </div>
      </Modal>
    </div>
  );
};

export default CloudAccess;