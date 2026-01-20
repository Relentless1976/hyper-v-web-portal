import React, { useState, useEffect, useRef } from 'react';
import { 
  Users, 
  UserPlus, 
  Trash2, 
  KeyRound, 
  Check, 
  RefreshCw,
  Monitor,
  HardDrive
} from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import Modal from '../../components/common/Modal';
import Loading from '../../components/common/Loading';
import { userApi, serverApi, vmAssignmentApi } from '../../services/api';
import { toast } from '../../store/toastStore';
import { User, Server as ServerType, VMAssignment } from '../../types';

interface VMItem {
  id: string;
  name: string;
  state: string;
}

// 사용자별 VM 할당 정보
interface UserVMInfo {
  userId: number;
  assignments: VMAssignment[];
  serverSummary: { serverName: string; count: number }[];
}

const UserManagement: React.FC = () => {
  const [users, setUsers] = useState<User[]>([]);
  const [userVMInfoMap, setUserVMInfoMap] = useState<Map<number, UserVMInfo>>(new Map());
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const fetchedRef = useRef(false);
  
  // 모달 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showResetPasswordModal, setShowResetPasswordModal] = useState(false);
  const [showVMAssignModal, setShowVMAssignModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);

  // 사용자 목록 조회
  const fetchUsers = async (showToast = false) => {
    try {
      if (showToast) setRefreshing(true);
      const response = await userApi.getAll();
      const regularUsers = response.data.filter(user => user.role === 'user');
      setUsers(regularUsers);
      
      // 각 사용자의 VM 할당 정보 조회
      const vmInfoMap = new Map<number, UserVMInfo>();
      await Promise.all(
        regularUsers.map(async (user) => {
          try {
            const assignmentsRes = await vmAssignmentApi.getUserAssignments(user.id);
            const assignments = assignmentsRes.data;
            
            // 서버별 VM 수 집계
            const serverCountMap = new Map<string, number>();
            assignments.forEach(a => {
              const serverName = a.server_name || '알 수 없음';
              serverCountMap.set(serverName, (serverCountMap.get(serverName) || 0) + 1);
            });
            
            const serverSummary = Array.from(serverCountMap.entries()).map(([serverName, count]) => ({
              serverName,
              count,
            }));
            
            vmInfoMap.set(user.id, {
              userId: user.id,
              assignments,
              serverSummary,
            });
          } catch (error) {
            // 개별 사용자 VM 조회 실패는 무시
          }
        })
      );
      setUserVMInfoMap(vmInfoMap);
      
      if (showToast) toast.success('목록을 새로고침했습니다.');
    } catch (error: any) {
      console.error('사용자 목록 조회 오류:', error);
      toast.error('사용자 목록을 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    fetchUsers();
  }, []);

  // 삭제 모달 열기
  const openDeleteModal = (user: User) => {
    setSelectedUser(user);
    setShowDeleteModal(true);
  };

  // 비밀번호 초기화 모달 열기
  const openResetPasswordModal = (user: User) => {
    setSelectedUser(user);
    setShowResetPasswordModal(true);
  };

  // VM 할당 모달 열기
  const openVMAssignModal = (user: User) => {
    setSelectedUser(user);
    setShowVMAssignModal(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loading message="사용자 목록을 불러오는 중..." />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">사용자 관리</h1>
            <p className="text-slate-500 mt-1">사용자 계정을 관리하세요</p>
          </div>
          <div className="flex gap-2">
            <Button 
              variant="secondary" 
              onClick={() => fetchUsers(true)}
              disabled={refreshing}
            >
              <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
              새로고침
            </Button>
            <Button variant="primary" onClick={() => setShowCreateModal(true)}>
              <UserPlus size={18} />
              사용자 추가
            </Button>
          </div>
        </div>
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      {/* 사용자 목록 */}
      {users.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="text-center text-slate-400">
            <Users size={48} className="mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">등록된 사용자가 없습니다</p>
            <p className="text-sm mt-1">사용자 추가 버튼을 클릭하여 사용자를 등록하세요</p>
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-600">사용자명</th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-600">역할</th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-600">할당된 VM</th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-600">생성일</th>
                <th className="px-6 py-4 text-right text-sm font-semibold text-slate-600">관리</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {users.map((user) => {
                const vmInfo = userVMInfoMap.get(user.id);
                const totalVMs = vmInfo?.assignments.length || 0;
                
                return (
                  <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                    <td className="px-6 py-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center">
                          <span className="text-white font-bold">
                            {user.username.charAt(0).toUpperCase()}
                          </span>
                        </div>
                        <span className="font-medium text-slate-800">{user.username}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4">
                      <span className="px-3 py-1 bg-blue-100 text-blue-700 text-sm font-medium rounded-full">
                        사용자
                      </span>
                    </td>
                    <td className="px-6 py-4">
                      {totalVMs === 0 ? (
                        <span className="text-slate-400 text-sm">할당 없음</span>
                      ) : (
                        <div className="flex flex-wrap gap-1">
                          {vmInfo?.serverSummary.map((s, idx) => (
                            <span 
                              key={idx} 
                              className="inline-flex items-center gap-1 px-2 py-1 bg-indigo-50 text-indigo-700 text-xs font-medium rounded-lg"
                            >
                              <Monitor size={12} />
                              {s.serverName}: {s.count}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="px-6 py-4 text-slate-500 text-sm">
                      {new Date(user.created_at).toLocaleDateString('ko-KR')}
                    </td>
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          onClick={() => openVMAssignModal(user)}
                          className="p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 rounded-lg transition-colors"
                          title="VM 할당"
                        >
                          <HardDrive size={18} />
                        </button>
                        <button
                          onClick={() => openResetPasswordModal(user)}
                          className="p-2 text-slate-400 hover:text-amber-600 hover:bg-amber-50 rounded-lg transition-colors"
                          title="비밀번호 초기화"
                        >
                          <KeyRound size={18} />
                        </button>
                        <button
                          onClick={() => openDeleteModal(user)}
                          className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                          title="삭제"
                        >
                          <Trash2 size={18} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      </div>

      {/* 사용자 생성 모달 */}
      <CreateUserModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={() => {
          setShowCreateModal(false);
          fetchUsers();
        }}
      />

      {/* 사용자 삭제 모달 */}
      <DeleteUserModal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setSelectedUser(null);
        }}
        user={selectedUser}
        onSuccess={() => {
          setShowDeleteModal(false);
          setSelectedUser(null);
          fetchUsers();
        }}
      />

      {/* 비밀번호 초기화 모달 */}
      <ResetPasswordModal
        isOpen={showResetPasswordModal}
        onClose={() => {
          setShowResetPasswordModal(false);
          setSelectedUser(null);
        }}
        user={selectedUser}
        onSuccess={() => {
          setShowResetPasswordModal(false);
          setSelectedUser(null);
        }}
      />

      {/* VM 할당 모달 */}
      <VMAssignModal
        isOpen={showVMAssignModal}
        onClose={() => {
          setShowVMAssignModal(false);
          setSelectedUser(null);
        }}
        user={selectedUser}
        onSuccess={() => {
          setShowVMAssignModal(false);
          setSelectedUser(null);
          fetchUsers(); // 목록 새로고침
        }}
      />
    </div>
  );
};

// VM 할당 선택 컴포넌트 (내부 스크롤 개선)
const VMSelector: React.FC<{
  servers: ServerType[];
  selectedVMs: Map<string, { server_id: number; vm_id: string; vm_name: string }>;
  onSelectionChange: (vms: Map<string, { server_id: number; vm_id: string; vm_name: string }>) => void;
}> = ({ servers, selectedVMs, onSelectionChange }) => {
  const [selectedServerId, setSelectedServerId] = useState<number | null>(null);
  const [serverVMs, setServerVMs] = useState<VMItem[]>([]);
  const [loadingVMs, setLoadingVMs] = useState(false);

  // 서버 선택시 VM 목록 로드
  const handleServerClick = async (serverId: number) => {
    if (selectedServerId === serverId) {
      setSelectedServerId(null);
      setServerVMs([]);
      return;
    }
    
    setSelectedServerId(serverId);
    setLoadingVMs(true);
    
    try {
      const response = await vmAssignmentApi.getServerVMs(serverId);
      setServerVMs(response.data);
    } catch (error) {
      toast.error('VM 목록을 불러오는데 실패했습니다.');
      setServerVMs([]);
    } finally {
      setLoadingVMs(false);
    }
  };

  // VM 체크박스 토글
  const handleVMToggle = (serverId: number, vm: VMItem) => {
    const key = `${serverId}-${vm.id}`;
    const newSelection = new Map(selectedVMs);
    
    if (newSelection.has(key)) {
      newSelection.delete(key);
    } else {
      newSelection.set(key, {
        server_id: serverId,
        vm_id: vm.id,
        vm_name: vm.name,
      });
    }
    
    onSelectionChange(newSelection);
  };

  if (servers.length === 0) {
    return (
      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4">
        <p className="text-sm text-slate-500 text-center">
          등록된 서버가 없습니다.<br />
          서버 관리에서 서버를 먼저 등록해주세요.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3 h-full flex flex-col">
      {/* 서버 아이콘 목록 (가로 스크롤 가능) */}
      <div className="flex flex-wrap gap-2 flex-shrink-0">
        {servers.map((server) => (
          <button
            key={server.id}
            type="button"
            onClick={() => handleServerClick(server.id)}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl border-2 transition-all ${
              selectedServerId === server.id
                ? 'border-indigo-500 bg-indigo-50 text-indigo-700'
                : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'
            }`}
          >
            <Monitor size={18} className={server.type === 'internal' ? 'text-blue-500' : 'text-purple-500'} />
            <span className="font-medium text-sm">{server.name}</span>
          </button>
        ))}
      </div>

      {/* 선택된 서버의 VM 목록 (여기가 세로 스크롤) */}
      {selectedServerId && (
        <div className="border border-slate-200 rounded-xl p-4 bg-white flex-1 overflow-hidden flex flex-col min-h-0">
          <h4 className="text-sm font-semibold text-slate-700 mb-3 flex-shrink-0">
            {servers.find(s => s.id === selectedServerId)?.name} - VM 목록
          </h4>
          
          {loadingVMs ? (
            <div className="flex justify-center py-4">
              <Loading message="VM 목록 로딩 중..." />
            </div>
          ) : serverVMs.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-4">
              VM이 없습니다.
            </p>
          ) : (
            <div className="space-y-2 overflow-y-auto pr-1 flex-1">
              {serverVMs.map((vm) => {
                const key = `${selectedServerId}-${vm.id}`;
                const isSelected = selectedVMs.has(key);
                
                return (
                  <label
                    key={vm.id}
                    className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
                      isSelected ? 'bg-indigo-50 border border-indigo-200' : 'bg-slate-50 hover:bg-slate-100'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => handleVMToggle(selectedServerId, vm)}
                      className="w-4 h-4 text-indigo-600 rounded"
                    />
                    <HardDrive size={16} className={
                      vm.state === 'Running' ? 'text-emerald-500' : 
                      vm.state === 'Off' ? 'text-slate-400' : 'text-amber-500'
                    } />
                    <span className="flex-1 text-sm font-medium text-slate-700">{vm.name}</span>
                    <span className={`text-xs px-2 py-0.5 rounded-full ${
                      vm.state === 'Running' ? 'bg-emerald-100 text-emerald-700' :
                      vm.state === 'Off' ? 'bg-slate-100 text-slate-500' :
                      'bg-amber-100 text-amber-700'
                    }`}>
                      {vm.state}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 선택된 VM 요약 (하단 고정) */}
      {selectedVMs.size > 0 && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 flex-shrink-0">
          <p className="text-sm text-emerald-700">
            <strong>{selectedVMs.size}개</strong>의 VM이 선택되었습니다.
          </p>
        </div>
      )}
    </div>
  );
};

// 사용자 생성 모달 (전체 스크롤 제거 및 내부 영역 분리)
const CreateUserModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}> = ({ isOpen, onClose, onSuccess }) => {
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(false);
  const [passwordMatch, setPasswordMatch] = useState<boolean | null>(null);
  const [servers, setServers] = useState<ServerType[]>([]);
  const [selectedVMs, setSelectedVMs] = useState<Map<string, { server_id: number; vm_id: string; vm_name: string }>>(new Map());
  const [loadingServers, setLoadingServers] = useState(false);

  // 모달 열릴 때 서버 목록 로드
  useEffect(() => {
    if (isOpen) {
      setLoadingServers(true);
      serverApi.getAll()
        .then(response => setServers(response.data))
        .catch(() => toast.error('서버 목록을 불러오는데 실패했습니다.'))
        .finally(() => setLoadingServers(false));
    } else {
      setFormData({ username: '', password: '', confirmPassword: '' });
      setPasswordMatch(null);
      setSelectedVMs(new Map());
    }
  }, [isOpen]);

  // 비밀번호 일치 검증
  useEffect(() => {
    if (formData.confirmPassword === '') {
      setPasswordMatch(null);
      return;
    }
    if (formData.password === '') {
      setPasswordMatch(null);
      return;
    }
    if (formData.password === formData.confirmPassword) {
      setPasswordMatch(true);
      return;
    }
    if (formData.password.startsWith(formData.confirmPassword)) {
      setPasswordMatch(null);
      return;
    }
    setPasswordMatch(false);
  }, [formData.confirmPassword, formData.password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.username || !formData.password || !formData.confirmPassword) {
      toast.error('모든 필드를 입력해주세요.');
      return;
    }

    if (formData.password !== formData.confirmPassword) {
      toast.error('비밀번호가 일치하지 않습니다.');
      return;
    }

    if (formData.password.length < 4) {
      toast.error('비밀번호는 최소 4자 이상이어야 합니다.');
      return;
    }

    setLoading(true);

    try {
      // 1. 사용자 생성
      const userResponse = await userApi.create({
        username: formData.username,
        password: formData.password,
        role: 'user',
      });

      // 2. VM 할당 (선택된 VM이 있을 경우)
      if (selectedVMs.size > 0) {
        const assignments = Array.from(selectedVMs.values());
        await vmAssignmentApi.updateUserAssignments(userResponse.data.id, assignments);
      }

      toast.success('사용자가 생성되었습니다.');
      onSuccess();
    } catch (error: any) {
      const message = error.response?.data?.message || '사용자 생성에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const isValid = 
    formData.username.length >= 2 &&
    formData.password.length >= 4 && 
    formData.confirmPassword && 
    formData.password === formData.confirmPassword;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="사용자 추가" size="lg">
      <form onSubmit={handleSubmit} className="flex flex-col h-[70vh]"> 
        {/* 상단 입력 영역 (스크롤 없음, 고정) */}
        <div className="space-y-4 flex-shrink-0 mb-4 pr-1">
          <Input
            label="사용자명"
            value={formData.username}
            onChange={(value) => setFormData(prev => ({ ...prev, username: value }))}
            placeholder="사용자명을 입력하세요"
          />

          <div className="grid grid-cols-2 gap-4">
            <Input
              label="비밀번호"
              type="password"
              value={formData.password}
              onChange={(value) => setFormData(prev => ({ ...prev, password: value }))}
              placeholder="비밀번호 입력"
              showPasswordToggle
            />

            <div className="space-y-2">
              <Input
                label="비밀번호 확인"
                type="password"
                value={formData.confirmPassword}
                onChange={(value) => setFormData(prev => ({ ...prev, confirmPassword: value }))}
                placeholder="비밀번호 확인"
                showPasswordToggle
                isValid={passwordMatch}
                error={passwordMatch === false ? '불일치' : undefined}
              />
              {passwordMatch === true && (
                <p className="text-xs text-emerald-500 font-medium flex items-center gap-1 mt-1">
                  <Check className="w-3 h-3" /> 일치함
                </p>
              )}
            </div>
          </div>
        </div>

        {/* VM 할당 섹션 (나머지 공간 차지, 내부 스크롤) */}
        <div className="flex-1 flex flex-col min-h-0 border-t border-slate-200 pt-4">
          <label className="block text-sm font-semibold text-slate-700 mb-3 flex-shrink-0">VM 할당</label>
          
          <div className="flex-1 min-h-0 overflow-hidden">
            {loadingServers ? (
              <div className="flex justify-center py-4">
                <Loading message="서버 목록 로딩 중..." />
              </div>
            ) : (
              <VMSelector
                servers={servers}
                selectedVMs={selectedVMs}
                onSelectionChange={setSelectedVMs}
              />
            )}
          </div>
        </div>

        {/* 버튼 - 하단 고정 */}
        <div className="flex gap-3 pt-4 mt-4 border-t border-slate-200 bg-white flex-shrink-0">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            취소
          </Button>
          <Button type="submit" variant="primary" loading={loading} disabled={!isValid} className="flex-1">
            생성
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// VM 할당 모달 (기존 사용자)
const VMAssignModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSuccess: () => void;
}> = ({ isOpen, onClose, user, onSuccess }) => {
  const [loading, setLoading] = useState(false);
  const [servers, setServers] = useState<ServerType[]>([]);
  const [selectedVMs, setSelectedVMs] = useState<Map<string, { server_id: number; vm_id: string; vm_name: string }>>(new Map());
  const [loadingData, setLoadingData] = useState(false);

  // 모달 열릴 때 데이터 로드
  useEffect(() => {
    if (isOpen && user) {
      setLoadingData(true);
      
      Promise.all([
        serverApi.getAll(),
        vmAssignmentApi.getUserAssignments(user.id)
      ])
        .then(([serversRes, assignmentsRes]) => {
          setServers(serversRes.data);
          
          // 기존 할당을 Map으로 변환
          const existingVMs = new Map<string, { server_id: number; vm_id: string; vm_name: string }>();
          assignmentsRes.data.forEach(assignment => {
            const key = `${assignment.server_id}-${assignment.vm_id}`;
            existingVMs.set(key, {
              server_id: assignment.server_id,
              vm_id: assignment.vm_id,
              vm_name: assignment.vm_name,
            });
          });
          setSelectedVMs(existingVMs);
        })
        .catch(() => toast.error('데이터를 불러오는데 실패했습니다.'))
        .finally(() => setLoadingData(false));
    } else {
      setSelectedVMs(new Map());
    }
  }, [isOpen, user]);

  const handleSubmit = async () => {
    if (!user) return;

    setLoading(true);

    try {
      const assignments = Array.from(selectedVMs.values());
      await vmAssignmentApi.updateUserAssignments(user.id, assignments);
      toast.success('VM 할당이 업데이트되었습니다.');
      onSuccess();
    } catch (error: any) {
      const message = error.response?.data?.message || 'VM 할당에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="VM 할당" size="lg">
      <div className="space-y-4">
        <p className="text-slate-600">
          <strong className="text-slate-800">{user?.username}</strong> 사용자에게 할당할 VM을 선택하세요.
        </p>

        {loadingData ? (
          <div className="flex justify-center py-8">
            <Loading message="데이터 로딩 중..." />
          </div>
        ) : (
          <VMSelector
            servers={servers}
            selectedVMs={selectedVMs}
            onSelectionChange={setSelectedVMs}
          />
        )}

        <div className="flex gap-3 pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            취소
          </Button>
          <Button 
            type="button" 
            variant="primary" 
            loading={loading} 
            onClick={handleSubmit}
            className="flex-1"
          >
            저장
          </Button>
        </div>
      </div>
    </Modal>
  );
};

// 사용자 삭제 모달
const DeleteUserModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSuccess: () => void;
}> = ({ isOpen, onClose, user, onSuccess }) => {
  const [loading, setLoading] = useState(false);

  const handleDelete = async () => {
    if (!user) return;

    setLoading(true);

    try {
      await userApi.delete(user.id);
      toast.success('사용자가 삭제되었습니다.');
      onSuccess();
    } catch (error: any) {
      const message = error.response?.data?.message || '사용자 삭제에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="사용자 삭제" size="sm">
      <div className="text-center">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Trash2 className="text-red-600" size={28} />
        </div>
        <p className="text-slate-600 mb-2">
          <strong className="text-slate-800">{user?.username}</strong> 사용자를 삭제하시겠습니까?
        </p>
        <p className="text-sm text-slate-400 mb-6">
          이 작업은 되돌릴 수 없습니다.
        </p>
        <div className="flex gap-3">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            취소
          </Button>
          <Button type="button" variant="danger" loading={loading} onClick={handleDelete} className="flex-1">
            삭제
          </Button>
        </div>
      </div>
    </Modal>
  );
};

// 비밀번호 초기화 모달
const ResetPasswordModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSuccess: () => void;
}> = ({ isOpen, onClose, user, onSuccess }) => {
  const [formData, setFormData] = useState({
    newPassword: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(false);
  const [passwordMatch, setPasswordMatch] = useState<boolean | null>(null);

  // 모달이 닫힐 때 폼 초기화
  useEffect(() => {
    if (!isOpen) {
      setFormData({ newPassword: '', confirmPassword: '' });
      setPasswordMatch(null);
    }
  }, [isOpen]);

  // 비밀번호 일치 검증
  useEffect(() => {
    if (formData.confirmPassword === '') {
      setPasswordMatch(null);
      return;
    }
    if (formData.newPassword === '') {
      setPasswordMatch(null);
      return;
    }
    if (formData.newPassword === formData.confirmPassword) {
      setPasswordMatch(true);
      return;
    }
    if (formData.newPassword.startsWith(formData.confirmPassword)) {
      setPasswordMatch(null);
      return;
    }
    setPasswordMatch(false);
  }, [formData.confirmPassword, formData.newPassword]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!user) return;

    if (!formData.newPassword || !formData.confirmPassword) {
      toast.error('모든 필드를 입력해주세요.');
      return;
    }

    if (formData.newPassword !== formData.confirmPassword) {
      toast.error('비밀번호가 일치하지 않습니다.');
      return;
    }

    if (formData.newPassword.length < 4) {
      toast.error('비밀번호는 최소 4자 이상이어야 합니다.');
      return;
    }

    setLoading(true);

    try {
      await userApi.resetPassword(user.id, { newPassword: formData.newPassword });
      toast.success('비밀번호가 초기화되었습니다.');
      onSuccess();
    } catch (error: any) {
      const message = error.response?.data?.message || '비밀번호 초기화에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const isValid = 
    formData.newPassword.length >= 4 && 
    formData.confirmPassword && 
    formData.newPassword === formData.confirmPassword;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="비밀번호 초기화">
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-slate-600 mb-4">
          <strong className="text-slate-800">{user?.username}</strong> 사용자의 비밀번호를 초기화합니다.
        </p>

        <Input
          label="새 비밀번호"
          type="password"
          value={formData.newPassword}
          onChange={(value) => setFormData(prev => ({ ...prev, newPassword: value }))}
          placeholder="새 비밀번호를 입력하세요"
          showPasswordToggle
        />

        <div className="space-y-2">
          <Input
            label="비밀번호 확인"
            type="password"
            value={formData.confirmPassword}
            onChange={(value) => setFormData(prev => ({ ...prev, confirmPassword: value }))}
            placeholder="비밀번호를 입력하세요"
            showPasswordToggle
            isValid={passwordMatch}
            error={passwordMatch === false ? '비밀번호가 맞지 않습니다.' : undefined}
          />
          {passwordMatch === true && (
            <p className="text-sm text-emerald-500 font-medium flex items-center gap-1">
              <Check className="w-4 h-4" />
              비밀번호가 일치합니다
            </p>
          )}
        </div>

        <div className="flex gap-3 pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            취소
          </Button>
          <Button type="submit" variant="primary" loading={loading} disabled={!isValid} className="flex-1">
            초기화
          </Button>
        </div>
      </form>
    </Modal>
  );
};

export default UserManagement;