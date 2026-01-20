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
  AlertCircle
} from 'lucide-react';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Input from '../../components/common/Input';
import Loading from '../../components/common/Loading';
import { userVmApi, snapshotApi } from '../../services/api';
import { toast } from '../../store/toastStore';

interface VM {
  id: number;
  vm_id: string;
  vm_name: string;
  server_id: number;
  server_name: string;
  state: string;
}

interface Snapshot {
  id: string;
  name: string;
  createdAt: string;
  vmId: string;
  serverId: number;
}

const SnapshotManagement: React.FC = () => {
  const [vms, setVms] = useState<VM[]>([]);
  const [selectedVM, setSelectedVM] = useState<VM | null>(null);
  const [snapshots, setSnapshots] = useState<Snapshot[]>([]);
  const [loading, setLoading] = useState(true);
  const [snapshotsLoading, setSnapshotsLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  
  // 모달 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showRestoreModal, setShowRestoreModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [newSnapshotName, setNewSnapshotName] = useState('');
  const [targetSnapshot, setTargetSnapshot] = useState<Snapshot | null>(null);
  
  const fetchedRef = useRef(false);

  // 스냅샷 생성 모달 열기
  const openCreateModal = () => {
    if (selectedVM) {
      setNewSnapshotName('');  // 비워두고 사용자가 입력하도록
      setShowCreateModal(true);
    }
  };

  // VM 목록 조회
  const fetchVMs = async () => {
    try {
      const response = await userVmApi.getMyVMs();
      setVms(response.data);
      if (response.data.length > 0 && !selectedVM) {
        setSelectedVM(response.data[0]);
      }
    } catch (error) {
      toast.error('VM 목록을 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
    }
  };

  // 스냅샷 목록 조회
  const fetchSnapshots = async (vm: VM) => {
    try {
      setSnapshotsLoading(true);
      const response = await snapshotApi.getSnapshots(vm.id);
      setSnapshots(response.data);
    } catch (error) {
      toast.error('스냅샷 목록을 불러오는데 실패했습니다.');
    } finally {
      setSnapshotsLoading(false);
    }
  };

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    fetchVMs();
  }, []);

  useEffect(() => {
    if (selectedVM) {
      fetchSnapshots(selectedVM);
    }
  }, [selectedVM]);

  // 새로고침
  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchVMs();
    if (selectedVM) {
      await fetchSnapshots(selectedVM);
    }
    setRefreshing(false);
    toast.success('목록을 새로고침했습니다.');
  };

  // 스냅샷 생성 (Hyper-V 기본 검사점 형식: 이름 - (날짜 요일 - 시간))
  const handleCreateSnapshot = async () => {
    // Enter 연타/중복 요청 방지
    if (actionLoading === 'create') return;
    if (!selectedVM || !newSnapshotName.trim()) return;
    
    // Hyper-V 기본 검사점 형식으로 이름 생성
    // 예: Domain - (2025-11-10 월 - 오전 9:30:17)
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
      await snapshotApi.createSnapshot(selectedVM.id, snapshotFullName);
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
      await snapshotApi.restoreSnapshot(selectedVM.id, targetSnapshot.id);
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
      await snapshotApi.deleteSnapshot(selectedVM.id, targetSnapshot.id);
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
        <Loading message="VM 목록을 불러오는 중..." />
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
            <p className="text-slate-500 mt-1">가상 머신의 스냅샷을 관리하세요</p>
          </div>
          <Button variant="secondary" onClick={handleRefresh} disabled={refreshing}>
            <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
            새로고침
          </Button>
        </div>
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      {vms.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="text-center text-slate-400">
            <Camera size={48} className="mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">할당된 VM이 없습니다</p>
            <p className="text-sm mt-1">관리자에게 VM 할당을 요청하세요</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* VM 목록 (왼쪽 사이드바) - Admin과 동일한 레이아웃 */}
          <div className="lg:col-span-1">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
              <div className="p-4 border-b border-slate-100">
                <h2 className="font-semibold text-slate-800">VM 목록</h2>
              </div>
              <div className="divide-y divide-slate-100 max-h-[calc(100vh-300px)] overflow-y-auto">
                {vms.map((vm) => (
                  <button
                    key={vm.id}
                    onClick={() => setSelectedVM(vm)}
                    className={`w-full p-4 text-left hover:bg-slate-50 transition-all ${
                      selectedVM?.id === vm.id
                        ? 'bg-indigo-50 border-l-4 border-l-indigo-500 shadow-sm ring-1 ring-indigo-200'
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
                        <p className="font-medium text-slate-800 truncate">{vm.vm_name}</p>
                        <p className="text-xs text-slate-400 flex items-center gap-1">
                          <Server size={10} />
                          {vm.server_name}
                        </p>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* 스냅샷 목록 (오른쪽 메인) */}
          <div className="lg:col-span-2">
            {selectedVM ? (
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200">
                {/* 헤더 */}
                <div className="p-6 border-b border-slate-200">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="text-lg font-semibold text-slate-800">{selectedVM.vm_name}</h2>
                      <p className="text-sm text-slate-500">스냅샷 {snapshots.length}개</p>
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
                      <p className="text-lg font-medium">스냅샷이 없습니다</p>
                      <p className="text-sm mt-1">위의 버튼을 클릭하여 스냅샷을 생성하세요</p>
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
                          <div className="flex items-center gap-4">
                            <div className="w-10 h-10 rounded-lg bg-amber-100 flex items-center justify-center">
                              <Camera className="w-5 h-5 text-amber-600" />
                            </div>
                            <div>
                              <p className="font-medium text-slate-800">{snapshot.name}</p>
                              <p className="text-sm text-slate-400 flex items-center gap-1">
                                <Clock size={12} />
                                {formatDate(snapshot.createdAt)}
                              </p>
                            </div>
                          </div>
                          <div className="flex gap-2">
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
    </div>
  );
};

export default SnapshotManagement;
