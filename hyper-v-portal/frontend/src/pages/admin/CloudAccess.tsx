import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Cloud, Server, Play, Square, Monitor, RefreshCw, Wifi, WifiOff, Power, RotateCcw, User, AlertCircle, Download, Cpu } from 'lucide-react';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Loading from '../../components/common/Loading';
import { serverApi, vmAssignmentApi, gpuApi } from '../../services/api';
import { toast } from '../../store/toastStore';
import { Server as ServerType } from '../../types';
import api from '../../services/api';
import agentService from '../../services/agentService';

interface VMItem { 
  vmId: string; 
  vmName: string; 
  serverId: number; 
  serverName: string; 
  serverHostname: string; 
  state: string; 
  assignedUsers: string[];
  hasGpu?: boolean;
  // Optional hint for opening the GPU modal without waiting for status fetch
  gpuPercentage?: number;
}

// [수정] GPU 상태 인터페이스 정의
interface GpuStatus {
  HasGpu: boolean;
  Percentage?: number;
  MinPartitionVRAM?: number;
  MaxPartitionVRAM?: number;
  OptimalPartitionVRAM?: number;
}

const AdminCloudAccess: React.FC = () => {
  const [servers, setServers] = useState<ServerType[]>([]);
  const [allVMs, setAllVMs] = useState<VMItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedServer, setSelectedServer] = useState<number | null>(null);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [agentInstalled, setAgentInstalled] = useState<boolean>(false);
  const [showAgentModal, setShowAgentModal] = useState(false);
  const [showGpuModal, setShowGpuModal] = useState(false);
  const [selectedVmForGpu, setSelectedVmForGpu] = useState<VMItem | null>(null);
  const fetchedRef = useRef(false);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Prevent overlapping heavy refresh calls (can starve other requests and cause "endless loading")
  const fetchInFlightRef = useRef(false);
  // Used to debounce refresh after GPU operations
  const showGpuModalRef = useRef(false);
  const refreshTimerRef = useRef<number | null>(null);
  // Remember last known GPU percentage per VM so the modal can open immediately
  const lastGpuPctRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    showGpuModalRef.current = showGpuModal;
  }, [showGpuModal]);

  useEffect(() => {
    const handleStatusChange = (installed: boolean) => setAgentInstalled(installed);
    agentService.onStatusChange(handleStatusChange);
    agentService.startPolling(3000);
    return () => { agentService.offStatusChange(handleStatusChange); agentService.stopPolling(); };
  }, []);

  const fetchData = useCallback(async (showToast = false, silent = false) => {
    // If a previous fetch is still running, skip starting another one.
    // This avoids piling up requests (especially with polling) and prevents UI from getting stuck.
    if (fetchInFlightRef.current) return;
    fetchInFlightRef.current = true;
    try {
      if (showToast) setRefreshing(true);
      const serversResponse = await serverApi.getAll();
      if (!silent) setServers(serversResponse.data);
      
      let assignmentMap = new Map<string, string[]>();
      try {
        const assignmentsResponse = await vmAssignmentApi.getAll();
        assignmentsResponse.data.forEach((a: any) => { 
          const key = `${a.server_id}-${a.vm_id}`;
          const username = (a.username || '').trim();
          if (username) {
            const existing = assignmentMap.get(key) || [];
            existing.push(username);
            assignmentMap.set(key, existing);
          }
        });
      } catch (e) { }
      
      const vmList: VMItem[] = [];
      for (const server of serversResponse.data) {
        try {
          const vmsResponse = await vmAssignmentApi.getServerVMs(server.id);
          for (const vm of vmsResponse.data) {
            const key = `${server.id}-${vm.id}`;
            const users = assignmentMap.get(key) || [];
            const hasGpu = Boolean((vm as any).hasGpu ?? (vm as any).HasGpu ?? false);

            // Best-effort: some endpoints may expose a percentage field; keep it to allow instant modal open.
            const gpuPercentageRaw = (vm as any).gpuPercentage ?? (vm as any).gpu_percentage ?? (vm as any).percentage ?? (vm as any).Percentage;
            if (typeof gpuPercentageRaw === 'number' && !Number.isNaN(gpuPercentageRaw)) {
              lastGpuPctRef.current.set(key, gpuPercentageRaw);
            }
            const hintPct = lastGpuPctRef.current.get(key);

            vmList.push({
              vmId: vm.id,
              vmName: vm.name,
              serverId: server.id,
              serverName: server.name,
              serverHostname: server.hostname,
              state: vm.state,
              assignedUsers: users,
              hasGpu,
              gpuPercentage: hintPct,
            });
          }
        } catch { }
      }
      setAllVMs(vmList);
      if (showToast) toast.success('목록을 새로고침했습니다.');
    } catch { if (!silent) toast.error('데이터를 불러오는데 실패했습니다.'); }
    finally { setLoading(false); setRefreshing(false); fetchInFlightRef.current = false; }
  }, []);

  useEffect(() => { if (fetchedRef.current) return; fetchedRef.current = true; fetchData(); }, [fetchData]);
  // Polling can be heavy (it traverses all servers/VMs). Pause it while GPU modal is open
  // so the modal's GPU status query isn't blocked/starved.
  useEffect(() => {
    if (showGpuModal) {
      if (pollingRef.current) clearInterval(pollingRef.current);
      pollingRef.current = null;
      return;
    }

    pollingRef.current = setInterval(() => fetchData(false, true), 3000);
    return () => { if (pollingRef.current) clearInterval(pollingRef.current); };
  }, [fetchData, showGpuModal]);

  const filteredVMs = selectedServer ? allVMs.filter(vm => vm.serverId === selectedServer) : allVMs;

  const handleStart = async (vm: VMItem) => {
    const toastId = toast.loading(`${vm.vmName} 시작 중...`);
    setActionLoading(vm.vmId);
    try {
      await api.post(`/admin/servers/${vm.serverId}/vms/${vm.vmId}/start`);
      toast.dismiss(toastId); toast.success(`${vm.vmName}이(가) 시작되었습니다.`);
      setAllVMs(prev => prev.map(v => v.vmId === vm.vmId && v.serverId === vm.serverId ? { ...v, state: 'Running' } : v));
    } catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 시작에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleStop = async (vm: VMItem) => {
    const toastId = toast.loading(`${vm.vmName} 종료 중...`);
    setActionLoading(vm.vmId);
    try {
      await api.post(`/admin/servers/${vm.serverId}/vms/${vm.vmId}/stop`);
      toast.dismiss(toastId); toast.success(`${vm.vmName}이(가) 종료되었습니다.`);
      setAllVMs(prev => prev.map(v => v.vmId === vm.vmId && v.serverId === vm.serverId ? { ...v, state: 'Off' } : v));
    } catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 종료에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleForceStop = async (vm: VMItem) => {
    const toastId = toast.loading(`${vm.vmName} 강제 종료 중...`);
    setActionLoading(vm.vmId);
    try {
      await api.post(`/admin/servers/${vm.serverId}/vms/${vm.vmId}/force-stop`);
      toast.dismiss(toastId); toast.success(`${vm.vmName}이(가) 강제 종료되었습니다.`);
      setAllVMs(prev => prev.map(v => v.vmId === vm.vmId && v.serverId === vm.serverId ? { ...v, state: 'Off' } : v));
    } catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 강제 종료에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleRestart = async (vm: VMItem) => {
    const toastId = toast.loading(`${vm.vmName} 재부팅 중...`);
    setActionLoading(vm.vmId);
    try {
      await api.post(`/admin/servers/${vm.serverId}/vms/${vm.vmId}/restart`);
      toast.dismiss(toastId); toast.success(`${vm.vmName}이(가) 재부팅되었습니다.`);
      setAllVMs(prev => prev.map(v => v.vmId === vm.vmId && v.serverId === vm.serverId ? { ...v, state: 'Running' } : v));
    } catch (error: any) { toast.dismiss(toastId); toast.error(error.response?.data?.message || 'VM 재부팅에 실패했습니다.'); }
    finally { setActionLoading(null); }
  };

  const handleConnect = async (vm: VMItem) => {
    if (vm.state !== 'Running') { toast.error('VM이 실행 중이 아닙니다.'); return; }
    if (!agentInstalled) { setShowAgentModal(true); return; }
    setActionLoading(vm.vmId);
    const toastId = toast.loading('접속 준비 중...');
    try {
      const response = await api.get(`/admin/servers/${vm.serverId}/vms/${vm.vmId}/connection-info`);
      toast.dismiss(toastId);
      const { vm_ip, rdp_port, quic_server_host, quic_server_port } = response.data.data;
      if (!vm_ip) { toast.error('VM의 IP를 가져올 수 없습니다.'); return; }
      
      const token = sessionStorage.getItem('token') || '';
      
      const result = await agentService.connectRdpWithTunnel({
        host: vm_ip,
        port: rdp_port || 3389,
        vmName: vm.vmName,
        quicTunnel: quic_server_host ? { quicHost: quic_server_host, quicPort: quic_server_port || 4433, token } : undefined,
      });
      if (result.success) toast.success('원격 데스크톱 연결이 시작되었습니다.');
      else toast.error(result.message);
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

  const handleOpenGpuModal = (vm: VMItem) => {
    const key = `${vm.serverId}-${vm.vmId}`;
    const hintPct = lastGpuPctRef.current.get(key);
    setSelectedVmForGpu(hintPct != null ? { ...vm, gpuPercentage: hintPct } : vm);
    setShowGpuModal(true);
  };
  const handleGpuSuccess = (update?: { serverId: number; vmId: string; hasGpu: boolean; percentage?: number }) => {
    setShowGpuModal(false);
    setSelectedVmForGpu(null);

    // Optimistic UI update (so the user can reopen immediately without waiting for full refresh)
    if (update) {
      const key = `${update.serverId}-${update.vmId}`;
      if (update.hasGpu) {
        if (typeof update.percentage === 'number' && !Number.isNaN(update.percentage)) {
          lastGpuPctRef.current.set(key, update.percentage);
        }
      } else {
        lastGpuPctRef.current.delete(key);
      }

      setAllVMs(prev => prev.map(v =>
        (v.serverId === update.serverId && v.vmId === update.vmId)
          ? {
              ...v,
              hasGpu: update.hasGpu,
              gpuPercentage: update.hasGpu
                ? (typeof update.percentage === 'number' ? update.percentage : v.gpuPercentage)
                : undefined,
            }
          : v
      ));
    }

    // Debounce a full refresh: if the user immediately reopens the GPU modal, skip refresh for now.
    if (refreshTimerRef.current) window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => {
      if (!showGpuModalRef.current) fetchData(true);
    }, 800);
  };

  const getStateStyle = (state: string) => {
    switch (state) {
      case 'Running': return 'bg-emerald-100 text-emerald-700';
      case 'Off': return 'bg-slate-100 text-slate-500';
      case 'Saved': return 'bg-amber-100 text-amber-700';
      default: return 'bg-slate-100 text-slate-500';
    }
  };
  const getStateText = (state: string) => { switch (state) { case 'Running': return '실행 중'; case 'Off': return '종료됨'; case 'Saved': return '저장됨'; default: return state; } };

  if (loading) return <div className="flex items-center justify-center h-64"><Loading message="VM 목록을 불러오는 중..." /></div>;

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4 space-y-4">
        <div className="flex items-center justify-between">
          <div><h1 className="text-2xl font-bold text-slate-800">Cloud 접속</h1><p className="text-slate-500 mt-1">모든 가상 머신을 관리하세요</p></div>
          <div className="flex items-center gap-3">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm ${agentInstalled ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'}`}>
              <div className={`w-2 h-2 rounded-full ${agentInstalled ? 'bg-emerald-500' : 'bg-amber-500'}`} />
              {agentInstalled ? 'Agent 연결됨' : 'Agent 미설치'}
            </div>
            <Button variant="secondary" onClick={() => fetchData(true)} disabled={refreshing}><RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />새로고침</Button>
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

        {servers.length > 0 && (
          <div className="flex flex-wrap gap-2">
            <button onClick={() => setSelectedServer(null)} className={`px-4 py-2 rounded-xl text-sm font-medium transition-all ${selectedServer === null ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}>전체 ({allVMs.length})</button>
            {servers.map(server => (
              <button key={server.id} onClick={() => setSelectedServer(server.id)} className={`px-4 py-2 rounded-xl text-sm font-medium transition-all flex items-center gap-2 ${selectedServer === server.id ? 'bg-indigo-500 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}><Server size={14} />{server.name} ({allVMs.filter(vm => vm.serverId === server.id).length})</button>
            ))}
          </div>
        )}
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      {allVMs.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8"><div className="text-center text-slate-400"><Cloud size={48} className="mx-auto mb-4 opacity-50" /><p className="text-lg font-medium">VM이 없습니다</p></div></div>
      ) : (
        <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>
          {filteredVMs.map((vm) => (
            <div key={`${vm.serverId}-${vm.vmId}`} className="bg-white rounded-2xl shadow-sm border border-slate-200 p-5 hover:shadow-md transition-shadow">
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center flex-shrink-0 ${vm.state === 'Running' ? 'bg-gradient-to-br from-emerald-500 to-teal-600' : 'bg-gradient-to-br from-slate-400 to-slate-500'}`}><Monitor className="w-6 h-6 text-white" /></div>
                  <div className="min-w-0">
                    <h3 className="font-semibold text-slate-800 truncate">{vm.vmName}</h3>
                    <div className="flex items-center gap-1 text-xs text-slate-400"><Server size={12} className="flex-shrink-0" /><span className="truncate">{vm.serverName}</span></div>
                    {vm.assignedUsers.length > 0 ? <div className="flex items-center gap-1 text-xs text-indigo-500"><User size={12} className="flex-shrink-0" /><span className="truncate">{vm.assignedUsers.filter(u => u && u.trim()).join(', ')}</span></div> : <div className="text-xs text-slate-400">미할당</div>}
                  </div>
                </div>
                <div className="flex flex-col items-end gap-1">
                  <span className={`px-2 py-1 text-xs font-medium rounded-full flex items-center gap-1 whitespace-nowrap flex-shrink-0 ${getStateStyle(vm.state)}`}>{vm.state === 'Running' ? <Wifi size={12} /> : <WifiOff size={12} />}{getStateText(vm.state)}</span>
                  {vm.hasGpu && <span className="px-2 py-0.5 text-xs font-medium rounded-full bg-purple-100 text-purple-700 flex items-center gap-1"><Cpu size={10} />GPU</span>}
                </div>
              </div>
              <div className="space-y-2">
                {vm.state === 'Running' ? (
                  <>
                    <Button variant="primary" size="sm" onClick={() => handleConnect(vm)} disabled={actionLoading === vm.vmId} className="w-full"><Monitor size={14} />접속</Button>
                    <div className="grid grid-cols-3 gap-2">
                      <Button variant="secondary" size="sm" onClick={() => handleStop(vm)} disabled={actionLoading === vm.vmId}><Square size={14} />종료</Button>
                      <Button variant="danger" size="sm" onClick={() => handleForceStop(vm)} disabled={actionLoading === vm.vmId}><Power size={14} />강제종료</Button>
                      <Button variant="secondary" size="sm" onClick={() => handleRestart(vm)} disabled={actionLoading === vm.vmId}><RotateCcw size={14} />재부팅</Button>
                    </div>
                  </>
                ) : (
                  <>
                    <Button variant="success" size="sm" onClick={() => handleStart(vm)} disabled={actionLoading === vm.vmId} className="w-full"><Play size={14} />시작</Button>
                    <Button variant="secondary" size="sm" onClick={() => handleOpenGpuModal(vm)} disabled={actionLoading === vm.vmId} className="w-full"><Cpu size={14} />{vm.hasGpu ? 'GPU 할당 수정' : 'GPU 할당'}</Button>
                  </>
                )}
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
            <div>
              <p className="font-medium text-amber-800">Agent를 다운로드 후 실행해 주시기 바랍니다.</p>
              <p className="text-sm text-amber-600 mt-1">Agent를 실행하면 자동으로 연결되어 VM에 바로 접속할 수 있습니다.</p>
            </div>
          </div>
          <div className="flex justify-center pt-2">
            <Button variant="primary" onClick={() => { handleDownloadAgent(); setShowAgentModal(false); }}><Download size={16} />Agent 다운로드</Button>
          </div>
        </div>
      </Modal>

      <GpuAssignmentModal isOpen={showGpuModal} onClose={() => { setShowGpuModal(false); setSelectedVmForGpu(null); }} vm={selectedVmForGpu} onSuccess={handleGpuSuccess} />
    </div>
  );
};

const GpuAssignmentModal: React.FC<{ isOpen: boolean; onClose: () => void; vm: VMItem | null; onSuccess: (update?: { serverId: number; vmId: string; hasGpu: boolean; percentage?: number }) => void; }> = ({ isOpen, onClose, vm, onSuccess }) => {
  const [percentage, setPercentage] = useState(100);
  const [loading, setLoading] = useState(false);
  const [gpuStatus, setGpuStatus] = useState<GpuStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(false);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  useEffect(() => {
    if (!isOpen || !vm) return;

    // 1. 상태 초기화
    setLoading(false);
    setIsProcessing(false);
    setProgress(0);
    setProgressMessage('');
    
    // 캐시된 퍼센트 정보 활용 (없으면 기본값 50%)
    const initialPct = (typeof vm.gpuPercentage === 'number' && !Number.isNaN(vm.gpuPercentage) && vm.gpuPercentage > 0)
      ? vm.gpuPercentage
      : 50; 
    setPercentage(initialPct);

    // [핵심 수정] Optimistic UI (낙관적 업데이트)
    // 백엔드의 확인 응답을 기다리지 않고, 부모가 알고 있는 최신 정보(vm.hasGpu)를 신뢰하여 즉시 UI 렌더링
    if (vm.hasGpu) {
      setGpuStatus({ HasGpu: true, Percentage: initialPct });
      setLoadingStatus(false); 
    } else {
      setGpuStatus({ HasGpu: false });
      setLoadingStatus(false);
    }

    // 2. 백그라운드 상태 동기화
    const controller = new AbortController();
    
    const fetchBackground = async () => {
      try {
        const res = await gpuApi.getVmGpuStatus(vm.serverId, vm.vmId, { 
          timeout: 5000, // 짧은 타임아웃
          signal: controller.signal 
        });
        
        const status = res.data as GpuStatus;
        // 실제 데이터가 성공적으로 왔을 때만 업데이트
        setGpuStatus(prev => ({ ...prev, ...status }));
        
        if (status?.HasGpu && typeof status.Percentage === 'number') {
          setPercentage(status.Percentage);
        }
      } catch (error) {
        // 실패하더라도 이미 UI는 표시되고 있으므로 조용히 무시 (Console Warn 정도만)
        console.warn("Background GPU status fetch failed or timed out:", error);
      }
    };

    fetchBackground();

    return () => {
      controller.abort();
    };
  }, [isOpen, vm?.serverId, vm?.vmId, vm?.hasGpu, vm?.gpuPercentage]); 

  const simulateProgress = () => {
    const steps = [
      { progress: 10, message: 'GPU 파티셔닝 준비 중...' },
      { progress: 20, message: '기존 GPU 어댑터 확인 중...' },
      { progress: 30, message: 'GPU-P 어댑터 추가 중...' },
      { progress: 45, message: '파티션 비율 설정 중...' },
      { progress: 55, message: 'VM 디스크 마운트 중...' },
      { progress: 70, message: '드라이버를 VM에 복사 중...' },
      { progress: 85, message: '드라이버 복사 완료, 정리 중...' },
      { progress: 95, message: 'VM 디스크 언마운트 중...' },
      { progress: 100, message: '완료!' },
    ];
    let currentStep = 0;
    const interval = setInterval(() => {
      if (currentStep < steps.length) {
        setProgress(steps[currentStep].progress);
        setProgressMessage(steps[currentStep].message);
        currentStep++;
      } else clearInterval(interval);
    }, 800);
    return interval;
  };

  const handleAssign = async () => {
    if (!vm) return;
    setLoading(true);
    setIsProcessing(true);
    setProgress(0);
    const progressInterval = simulateProgress();
    
    try {
      if (gpuStatus?.HasGpu) {
        await gpuApi.updateGpuAllocation(vm.serverId, vm.vmId, percentage);
        toast.success('GPU 할당이 수정되었습니다.');
      } else {
        await gpuApi.assignGpu(vm.serverId, vm.vmId, 'manual', percentage);
        toast.success('GPU 파티셔닝이 완료되었습니다.');
      }
      setTimeout(() => {
        clearInterval(progressInterval);
        setProgress(100);
        setProgressMessage('완료!');
        setTimeout(() => onSuccess({ serverId: vm.serverId, vmId: vm.vmId, hasGpu: true, percentage }), 500);
      }, 1000);
    } catch (error: any) {
      clearInterval(progressInterval);
      setIsProcessing(false);
      toast.error(error.response?.data?.message || 'GPU 할당에 실패했습니다.');
      setLoading(false);
    }
  };

  const handleRemove = async () => {
    if (!vm) return;
    setLoading(true);
    try {
      await gpuApi.removeGpuAllocation(vm.serverId, vm.vmId);
      toast.success('GPU 할당이 해제되었습니다.');
      onSuccess({ serverId: vm.serverId, vmId: vm.vmId, hasGpu: false });
    } catch (error: any) {
      toast.error(error.response?.data?.message || 'GPU 할당 해제에 실패했습니다.');
    } finally { setLoading(false); }
  };

  const handleClose = () => {
    if (!isProcessing) onClose();
  };

  if (!vm) return null;

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title={gpuStatus?.HasGpu ? 'GPU 할당 수정' : 'GPU 할당'} size="md">
      <div className="space-y-6">
        {loadingStatus ? (
          <div className="flex justify-center py-8"><Loading message="GPU 상태 확인 중..." /></div>
        ) : isProcessing ? (
          <div className="space-y-4">
            <div className="text-center">
              <Cpu size={48} className="mx-auto mb-4 text-purple-500" />
              <p className="text-lg font-medium text-slate-800">{vm.vmName}</p>
              <p className="text-sm text-slate-500">GPU 파티셔닝 진행 중...</p>
            </div>
            <div className="space-y-2">
              <div className="h-3 bg-slate-200 rounded-full overflow-hidden">
                <div className="h-full bg-gradient-to-r from-purple-500 to-indigo-500 transition-all duration-500 ease-out" style={{ width: `${progress}%` }} />
              </div>
              <div className="flex justify-between items-center text-sm">
                <span className="text-slate-600">{progressMessage}</span>
                <span className="font-medium text-purple-600">{progress}%</span>
              </div>
            </div>
            <p className="text-xs text-center text-slate-400">드라이버 복사가 포함되어 있어 시간이 소요될 수 있습니다.</p>
          </div>
        ) : (
          <>
            <div className="bg-slate-50 rounded-xl p-4">
              <p className="text-sm text-slate-600"><strong className="text-slate-800">{vm.vmName}</strong> VM에 GPU를 할당합니다.</p>
              <p className="text-xs text-slate-500 mt-1">VM이 종료된 상태에서만 GPU 할당/수정이 가능합니다.</p>
            </div>

            <div className="space-y-4">
              <div className="p-4 bg-purple-50 rounded-xl">
                <label className="block text-sm font-medium text-purple-800 mb-2">할당 비율 (%)</label>
                <div className="flex items-center gap-3">
                  <input type="range" min="10" max="100" step="5" value={percentage} onChange={(e) => setPercentage(Number(e.target.value))} className="flex-1 h-2 bg-purple-200 rounded-lg appearance-none cursor-pointer" />
                  <input 
                    type="text" 
                    value={percentage} 
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '' || /^\d+$/.test(val)) {
                        const num = val === '' ? 0 : parseInt(val, 10);
                        setPercentage(num);
                      }
                    }}
                    onBlur={(e) => {
                      const num = parseInt(e.target.value, 10) || 10;
                      setPercentage(Math.min(100, Math.max(10, num)));
                    }}
                    className="w-20 px-3 py-2 border rounded-lg text-center font-medium" 
                  />
                  <span className="text-purple-700 font-medium">%</span>
                </div>
                <p className="text-xs text-purple-600 mt-2">* 여러 VM에서 GPU를 공유할 경우 각 VM의 할당량 합이 100%를 초과하지 않도록 설정하세요.</p>
              </div>
            </div>

            <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
              <div className="flex items-start gap-2">
                <AlertCircle size={16} className="text-amber-500 flex-shrink-0 mt-0.5" />
                <div className="text-xs text-amber-700">
                  <p className="font-medium">GPU 파티셔닝 진행 시:</p>
                  <ul className="list-disc list-inside mt-1 space-y-0.5">
                    <li>VM의 첫 번째 VHDX 드라이브를 마운트합니다</li>
                    <li>호스트의 GPU 드라이버를 VM에 복사합니다</li>
                    <li>완료 후 드라이브를 자동으로 언마운트합니다</li>
                  </ul>
                </div>
              </div>
            </div>

            <div className="flex gap-3 pt-2">
              {gpuStatus?.HasGpu && <Button type="button" variant="danger" onClick={handleRemove} loading={loading} className="flex-1">할당 해제</Button>}
              <Button type="button" variant="secondary" onClick={onClose} disabled={loading} className={gpuStatus?.HasGpu ? '' : 'flex-1'}>취소</Button>
              <Button type="button" variant="primary" onClick={handleAssign} loading={loading} className="flex-1">{gpuStatus?.HasGpu ? '수정' : '할당'}</Button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

export default AdminCloudAccess;