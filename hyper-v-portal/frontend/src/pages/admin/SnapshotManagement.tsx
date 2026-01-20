import React, { useState, useEffect, useRef } from 'react';
import { 
  Camera, 
  Plus, 
  Trash2, 
  RotateCcw, 
  RefreshCw,
  Monitor,
  Server,
  Clock,
  AlertCircle,
  Users
} from 'lucide-react';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import Loading from '../../components/common/Loading';
import { serverApi, vmAssignmentApi } from '../../services/api';
import { toast } from '../../store/toastStore';
import { Server as ServerType } from '../../types';
import api from '../../services/api';

interface VMItem {
  vmId: string;
  vmName: string;
  serverId: number;
  serverName: string;
  state: string;
  assignedUsers: string[];  // 할당된 사용자들 (없으면 빈 배열)
}

interface Snapshot {
  id: string;
  name: string;
  createdAt: string;
  vmId: string;
  serverId: number;
}

const AdminSnapshotManagement: React.FC = () => {
  const [servers, setServers] = useState<ServerType[]>([]);
  const [allVMs, setAllVMs] = useState<VMItem[]>([]);
  const [selectedVM, setSelectedVM] = useState<VMItem | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [snapshotsLoading, setSnapshotsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [selectedServer, setSelectedServer] = useState<number | null>(null);

  // 개발자용: Hyper-V 연결 실패 원인 로그(서버별)
  const [serverErrors, setServerErrors] = useState<Record<number, { message: string; details?: string }>>({});
  const [diagnosticsTargetServer, setDiagnosticsTargetServer] = useState<{ id: number; name: string } | null>(null);
  const [selectionFlashKey, setSelectionFlashKey] = useState<string | null>(null);
  
  // 모달 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [newSnapshotName, setNewSnapshotName] = useState('');
  const [targetSnapshot, setTargetSnapshot] = useState<Snapshot | null>(null);
  
  const fetchedRef = useRef(false);
  const prevSelectedServerRef = useRef<number | null>(null);

  // 스냅샷 생성 모달 열기
  const openCreateModal = () => {
    if (selectedVM) {
      setNewSnapshotName('');
      setShowCreateModal(true);
    }
  };

  // 서버 및 모든 VM 목록 조회
  const fetchData = async () => {
    try {
      const serversResponse = await serverApi.getAll();
      setServers(serversResponse.data);
      
      // 할당 정보 조회 (사용자명 매핑용)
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
      } catch (e) {
        // 할당 정보 조회 실패해도 계속 진행
      }
      
      // 모든 서버의 VM 목록 조회
      const vmList: VMItem[] = [];
      const nextServerErrors: Record<number, { message: string; details?: string }> = {};
      for (const server of serversResponse.data) {
        try {
          // diagnostics=1: Hyper-V 연결 실패 시 원인 로그를 응답에 포함 (Admin/Dev)
          const vmsResponse = await vmAssignmentApi.getServerVMs(server.id, { diagnostics: true });
          vmsResponse.data.forEach((vm: any) => {
            const assignKey = `${server.id}-${vm.id}`;
            vmList.push({
              vmId: vm.id,
              vmName: vm.name,
              serverId: server.id,
              serverName: server.name,
              state: vm.state,
              assignedUsers: assignmentMap.get(assignKey) || [],
            });
          });
        } catch (error: any) {
          // 서버 연결 실패 시 건너뛰되, 관리자 화면에서 원인 로그를 확인할 수 있도록 저장
          console.error(`Failed to get VMs from server ${server.name}:`, error);
          const message = error?.response?.data?.message || `Hyper-V 연결 실패: ${server.name}`;
          const details =
            error?.response?.data?.errors?.details ||
            error?.response?.data?.errors?.error ||
            error?.message ||
            String(error);
          nextServerErrors[server.id] = { message, details };
        }
      }

      setServerErrors(nextServerErrors);
      
      setAllVMs(vmList);
      if (vmList.length > 0 && !selectedVM) {
        setSelectedVM(vmList[0]);
      }
    } catch (error) {
      toast.error('데이터를 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 스냅샷 목록 조회 (Admin용 - 직접 서버에서 조회)
  const fetchSnapshots = async (vm: VMItem) => {
    try {
      setSnapshotsLoading(true);
      // Admin 전용 스냅샷 API 호출
      const response = await api.get(`/admin/servers/${vm.serverId}/vms/${vm.vmId}/snapshots`);
      setSnapshots(response.data.data || []);
    } catch (error) {
      toast.error('스냅샷 목록을 불러오는데 실패했습니다.');
      setSnapshots([]);
    } finally {
      setSnapshotsLoading(false);
    }
  };

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    fetchData();
  }, []);

  useEffect(() => {
    if (selectedVM) {
      fetchSnapshots(selectedVM);
    }
  }, [selectedVM]);

  // 필터링된 VM 목록
  const filteredVMs = selectedServer
    ? allVMs.filter(vm => vm.serverId === selectedServer)
    : allVMs;

  // [Fix] 서버 탭(필터) 전환 시: VM 리스트 최상단 항목을 항상 선택
  useEffect(() => {
    const list = selectedServer
      ? allVMs.filter(vm => vm.serverId === selectedServer)
      : allVMs;

    if (list.length === 0) {
      if (selectedVM !== null) setSelectedVM(null);
      prevSelectedServerRef.current = selectedServer;
      return;
    }

    const serverChanged = prevSelectedServerRef.current !== selectedServer;
    if (serverChanged) {
      const first = list[0];
      setSelectedVM(first);
      const key = `${first.serverId}-${first.vmId}`;
      setSelectionFlashKey(key);
      window.setTimeout(() => {
        setSelectionFlashKey((prev) => (prev === key ? null : prev));
      }, 800);
    } else {
      // 데이터 새로고침/서버 상태 변동으로 선택 VM이 목록에서 사라진 경우 대비
      const selectedInList = !!selectedVM && list.some(vm => vm.vmId === selectedVM.vmId && vm.serverId === selectedVM.serverId);
      if (!selectedInList) {
        const first = list[0];
        setSelectedVM(first);
        const key = `${first.serverId}-${first.vmId}`;
        setSelectionFlashKey(key);
        window.setTimeout(() => {
          setSelectionFlashKey((prev) => (prev === key ? null : prev));
        }, 800);
      }
    }

    prevSelectedServerRef.current = selectedServer;
  }, [selectedServer, allVMs]);

  // 새로고침
  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchData();
    if (selectedVM) {
      await fetchSnapshots(selectedVM);
    }
    setRefreshing(false);
    toast.success('목록을 새로고침했습니다.');
  };

  // 스냅샷 생성 (Hyper-V 기본 검사점 형식)
  const handleCreateSnapshot = async () => {
    // Enter 연타/중복 요청 방지
    if (actionLoading === 'create') return;
    if (!selectedVM || !newSnapshotName.trim()) return;
    
    const now = new Date();
    const dateStr = now.toLocaleDateString('ko-KR', { 
      year: 'numeric', 
      month: '2-digit', 
      day: '2-digit' 
    }).replace(/\. /g, '-').replace('.', '');
    const weekday = now.toLocaleDateString('ko-KR', { weekday: 'short' });
    const timeStr = now.toLocaleTimeString('ko-KR', { 
      hour: '2-digit', 
      minute: '2-digit', 
      second: '2-digit',
      hour12: true 
    });
    
    const snapshotFullName = `${newSnapshotName.trim()} - (${dateStr} ${weekday} - ${timeStr})`;
    
    const toastId = toast.loading('스냅샷 생성 중...');
    setActionLoading('create');
    
    try {
      await api.post(`/admin/servers/${selectedVM.serverId}/vms/${selectedVM.vmId}/snapshots`, {
        name: snapshotFullName
      });
      toast.dismiss(toastId);
      toast.success('스냅샷이 생성되었습니다.');
      setShowCreateModal(false);
      setNewSnapshotName('');
      fetchSnapshots(selectedVM);
    } catch (error: any) {
      toast.dismiss(toastId);
      toast.error(error.response?.data?.message || '스냅샷 생성에 실패했습니다.');
    } finally {
      setActionLoading(null);
    }
  };

  // 스냅샷 복원
  const handleRestoreSnapshot = async () => {
    if (!selectedVM || !targetSnapshot) return;
    
    const toastId = toast.loading('스냅샷 복원 중...');
    setActionLoading(targetSnapshot.id);
    
    try {
      await api.post(`/admin/servers/${selectedVM.serverId}/vms/${selectedVM.vmId}/snapshots/${targetSnapshot.id}/restore`);
      toast.dismiss(toastId);
      toast.success(`스냅샷 "${targetSnapshot.name}"으로 복원되었습니다.`);
      setShowRestoreModal(false);
      setTargetSnapshot(null);
    } catch (error: any) {
      toast.dismiss(toastId);
      toast.error(error.response?.data?.message || '스냅샷 복원에 실패했습니다.');
    } finally {
      setActionLoading(null);
    }
  };

  // 스냅샷 삭제
  const handleDeleteSnapshot = async () => {
    if (!selectedVM || !targetSnapshot) return;
    
    const toastId = toast.loading('스냅샷 삭제 중...');
    setActionLoading(targetSnapshot.id);
    
    try {
      await api.delete(`/admin/servers/${selectedVM.serverId}/vms/${selectedVM.vmId}/snapshots/${targetSnapshot.id}`);
      toast.dismiss(toastId);
      toast.success(`스냅샷 "${targetSnapshot.name}"이(가) 삭제되었습니다.`);
      setShowDeleteModal(false);
      setTargetSnapshot(null);
      fetchSnapshots(selectedVM);
    } catch (error: any) {
      toast.dismiss(toastId);
      toast.error(error.response?.data?.message || '스냅샷 삭제에 실패했습니다.');
    } finally {
      setActionLoading(null);
    }
  };

  // 날짜 포맷
  const formatDate = (dateString: string) => {
    const date = new Date(dateString);
    if (!dateString || Number.isNaN(date.getTime())) return '—';
    // YYYY-MM-DD HH:mm (KST)
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Asia/Seoul',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);
  };

  // 스냅샷: 생성순(오래된 -> 최신) 정렬, 그리고 최신 스냅샷만 시각적 강조
  const sortedSnapshots = React.useMemo(() => {
    return [...snapshots].sort((a, b) => {
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });
  }, [snapshots]);

  const latestSnapshotId = React.useMemo(() => {
    if (snapshots.length === 0) return null;
    return snapshots.reduce((latest, s) => {
      return new Date(s.createdAt).getTime() > new Date(latest.createdAt).getTime() ? s : latest;
    }, snapshots[0]).id;
  }, [snapshots]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loading message="데이터를 불러오는 중..." />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">스냅샷 관리</h1>
            <p className="text-slate-500 mt-1">모든 가상 머신의 스냅샷을 관리하세요</p>
          </div>
          <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
            새로고침
          </Button>
        </div>
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      {allVMs.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="text-center text-slate-400">
            <Camera size={48} className="mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">VM이 없습니다</p>
            <p className="text-sm mt-1">서버 관리에서 Hyper-V 서버를 등록하면 VM 목록이 표시됩니다</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* 왼쪽: VM 목록 */}
          <div className="lg:col-span-1 space-y-4">
            {/* 서버 필터 */}
            {servers.length > 1 && (
              <div className="flex flex-wrap gap-2">
                <button
                  onClick={() => setSelectedServer(null)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                    selectedServer === null 
                      ? 'bg-indigo-500 text-white' 
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  전체 ({allVMs.length})
                </button>
                {servers.map(server => (
                  <button
                    key={server.id}
                    onClick={() => setSelectedServer(server.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all ${
                      selectedServer === server.id 
                        ? 'bg-indigo-500 text-white' 
                        : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                    }`}
                  >
                    <span className="inline-flex items-center">
                      {server.name} ({allVMs.filter(vm => vm.serverId === server.id).length})
                      {serverErrors[server.id] && (
                        <span
                          role="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setDiagnosticsTargetServer({ id: server.id, name: server.name });
                          }}
                          title={serverErrors[server.id].message}
                          className={`ml-1 inline-flex items-center ${
                            selectedServer === server.id ? 'text-white/90' : 'text-rose-500'
                          }`}
                        >
                          <AlertCircle size={14} />
                        </span>
                      )}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* VM 목록 */}
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="font-semibold text-slate-800">VM 목록</h2>
              </div>
              <div className="divide-y divide-slate-100 max-h-[calc(100vh-300px)] overflow-y-auto">
                {filteredVMs.map((vm) => (
                  <button
                    key={`${vm.serverId}-${vm.vmId}`}
                    onClick={() => setSelectedVM(vm)}
                    className={`w-full p-4 text-left hover:bg-slate-50 transition-all ${
                      selectedVM?.vmId === vm.vmId && selectedVM?.serverId === vm.serverId
                        ? 'bg-indigo-50 border-l-4 border-l-indigo-500 shadow-sm ring-1 ring-indigo-200'
                        : ''
                    } ${
                      selectionFlashKey === `${vm.serverId}-${vm.vmId}`
                        ? 'ring-2 ring-indigo-400 animate-pulse'
                        : ''
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                        vm.state === 'Running' 
                          ? 'bg-gradient-to-br from-emerald-500 to-teal-600' 
                          : 'bg-gradient-to-br from-slate-400 to-slate-500'
                      }`}>
                        <Monitor className="w-5 h-5 text-white" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-slate-800 truncate">{vm.vmName}</p>
                        <div className="flex items-center gap-2 text-xs text-slate-500">
                          <span className="flex items-center gap-1">
                            <Server size={10} />
                            {vm.serverName}
                          </span>
                          {vm.assignedUsers.length > 0 ? (
                            <span className="flex items-center gap-1 text-indigo-500">
                              <Users size={10} />
                              {vm.assignedUsers.filter(u => u && u.trim()).join(', ')}
                            </span>
                          ) : (
                            <span className="text-slate-400">미할당</span>
                          )}
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 오른쪽: 스냅샷 관리 */}
          <div className="lg:col-span-2">
            {selectedVM ? (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
                {/* VM 헤더 */}
                <div className="p-6 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-800">{selectedVM.vmName}</h2>
                      <p className="text-sm text-slate-500">
                        {selectedVM.serverName}
                        {selectedVM.assignedUsers.filter(u => u && u.trim()).length > 0 && ` • 사용자: ${selectedVM.assignedUsers.filter(u => u && u.trim()).join(', ')}`}
                        {selectedVM.assignedUsers.filter(u => u && u.trim()).length === 0 && ' • 미할당'}
                        {` • 스냅샷 ${snapshots.length}개`}
                      </p>
                    </div>
                    <Button
                      variant="primary"
                      onClick={openCreateModal}
                    >
                      <Plus size={18} />
                      스냅샷 생성
                    </Button>
                  </div>
                </div>

                {/* 스냅샷 목록 */}
                <div className="p-6">
                  {snapshotsLoading ? (
                    <div className="flex items-center justify-center py-12">
                      <Loading message="스냅샷 목록을 불러오는 중..." />
                    </div>
                  ) : snapshots.length === 0 ? (
                    <div className="text-center py-12 text-slate-400">
                      <Camera size={48} className="mx-auto mb-4 opacity-50" />
                      <p className="font-medium">스냅샷이 없습니다</p>
                      <p className="text-sm mt-1">새 스냅샷을 생성해보세요</p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {sortedSnapshots.map((snapshot) => (
                        <div
                          key={snapshot.id}
                          className={`flex items-center justify-between p-4 bg-slate-50 rounded-xl hover:bg-slate-100 transition-all ${
                            snapshot.id === latestSnapshotId ? 'ring-2 ring-indigo-200 shadow-sm' : ''
                          }`}
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-amber-400 to-orange-500 flex items-center justify-center">
                              <Camera className="w-5 h-5 text-white" />
                            </div>
                            <div>
                              <p className="font-medium text-slate-800">{snapshot.name}</p>
                              <p className="text-xs text-slate-500 flex items-center gap-1">
                                <Clock size={12} />
                                {formatDate(snapshot.createdAt)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => {
                                setTargetSnapshot(snapshot);
                                setShowRestoreModal(true);
                              }}
                              disabled={actionLoading === snapshot.id}
                            >
                              <RotateCcw size={14} />
                              복원
                            </Button>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => {
                                setTargetSnapshot(snapshot);
                                setShowDeleteModal(true);
                              }}
                              disabled={actionLoading === snapshot.id}
                            >
                              <Trash2 size={14} />
                              삭제
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
                <div className="text-center text-slate-400">
                  <Monitor size={48} className="mx-auto mb-4 opacity-50" />
                  <p className="text-lg font-medium">VM을 선택하세요</p>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
      </div>

      {/* 스냅샷 생성 모달 */}
      <Modal
        isOpen={showCreateModal}
        onClose={() => {
          setShowCreateModal(false);
          setNewSnapshotName('');
        }}
        title="스냅샷 생성"
      >
        <div className="space-y-4">
          <Input
            label="스냅샷 이름"
            value={newSnapshotName}
            onChange={(value) => setNewSnapshotName(value)}
            placeholder="예: Domain, Windows설치완료, 백신설치"
            onKeyDown={(e) => {
              // 입력 중(IME) Enter는 조합 확정일 수 있으니 제외
              // @ts-ignore - 일부 브라우저에서 nativeEvent 타입이 좁게 잡힘
              const isComposing = (e as any).nativeEvent?.isComposing;
              if (e.key === 'Enter' && !isComposing) {
                e.preventDefault();
                handleCreateSnapshot();
              }
            }}
          />
          <p className="text-xs text-slate-500">
            저장 형식: <span className="font-mono text-indigo-600">{newSnapshotName || '이름'} - (날짜 요일 - 시간)</span>
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowCreateModal(false)}>
              취소
            </Button>
            <Button
              variant="primary"
              onClick={handleCreateSnapshot}
              disabled={!newSnapshotName.trim() || actionLoading === 'create'}
            >
              생성
            </Button>
          </div>
        </div>
      </Modal>

      {/* 스냅샷 복원 모달 */}
      <Modal
        isOpen={showRestoreModal}
        onClose={() => {
          setShowRestoreModal(false);
          setTargetSnapshot(null);
        }}
        title="스냅샷 복원"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-4 bg-amber-50 rounded-xl">
            <AlertCircle className="w-5 h-5 text-amber-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-amber-800">
                <strong>"{targetSnapshot?.name}"</strong> 스냅샷으로 복원하시겠습니까?
              </p>
              <p className="text-sm text-amber-600 mt-1">
                현재 VM 상태는 복원 후 손실됩니다.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowRestoreModal(false)}>
              취소
            </Button>
            <Button
              variant="primary"
              onClick={handleRestoreSnapshot}
              disabled={actionLoading === targetSnapshot?.id}
            >
              복원
            </Button>
          </div>
        </div>
      </Modal>

      {/* 스냅샷 삭제 모달 */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setTargetSnapshot(null);
        }}
        title="스냅샷 삭제"
      >
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-4 bg-red-50 rounded-xl">
            <AlertCircle className="w-5 h-5 text-red-500 flex-shrink-0 mt-0.5" />
            <div>
              <p className="text-sm text-red-800">
                <strong>"{targetSnapshot?.name}"</strong> 스냅샷을 삭제하시겠습니까?
              </p>
              <p className="text-sm text-red-600 mt-1">
                이 작업은 되돌릴 수 없습니다.
              </p>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" onClick={() => setShowDeleteModal(false)}>
              취소
            </Button>
            <Button
              variant="danger"
              onClick={handleDeleteSnapshot}
              disabled={actionLoading === targetSnapshot?.id}
            >
              삭제
            </Button>
          </div>
        </div>
      </Modal>

      {/* 서버 연결 실패 원인 로그(개발자용) */}
      <Modal
        isOpen={!!diagnosticsTargetServer}
        onClose={() => setDiagnosticsTargetServer(null)}
        title="Hyper-V 연결 실패 로그"
      >
        <div className="space-y-3">
          <div className="p-4 bg-slate-50 rounded-xl">
            <p className="text-sm text-slate-700">
              서버: <strong>{diagnosticsTargetServer?.name}</strong>
            </p>
            <p className="text-xs text-slate-500 mt-1">
              아래 로그는 개발/진단 용도로만 사용하세요.
            </p>
          </div>

          <div className="space-y-2">
            <p className="text-sm font-medium text-slate-700">
              {diagnosticsTargetServer ? serverErrors[diagnosticsTargetServer.id]?.message : ''}
            </p>
            <pre className="max-h-64 overflow-auto text-xs leading-relaxed bg-slate-900 text-slate-100 rounded-xl p-4 whitespace-pre-wrap">
{diagnosticsTargetServer ? (serverErrors[diagnosticsTargetServer.id]?.details || '') : ''}
            </pre>
          </div>

          <div className="flex justify-end gap-2">
            <Button
              variant="secondary"
              size="sm"
              onClick={async () => {
                const text = diagnosticsTargetServer
                  ? `${serverErrors[diagnosticsTargetServer.id]?.message || ''}\n\n${serverErrors[diagnosticsTargetServer.id]?.details || ''}`
                  : '';
                try {
                  await navigator.clipboard.writeText(text);
                  toast.success('로그가 클립보드에 복사되었습니다.');
                } catch {
                  toast.error('복사에 실패했습니다.');
                }
              }}
              disabled={!diagnosticsTargetServer || !serverErrors[diagnosticsTargetServer.id]}
            >
              복사
            </Button>
            <Button variant="primary" size="sm" onClick={() => setDiagnosticsTargetServer(null)}>
              닫기
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default AdminSnapshotManagement;
