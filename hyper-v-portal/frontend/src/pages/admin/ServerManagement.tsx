import React, { useState, useEffect, useRef } from 'react';
import { 
  Server, 
  Plus, 
  Trash2, 
  Edit2, 
  Star, 
  StarOff, 
  RefreshCw,
  Wifi,
  Monitor
} from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import Modal from '../../components/common/Modal';
import Loading from '../../components/common/Loading';
import { serverApi } from '../../services/api';
import { toast } from '../../store/toastStore';
import { Server as ServerType, CreateServerRequest } from '../../types';

const ServerManagement: React.FC = () => {
  const [servers, setServers] = useState<ServerType[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const fetchedRef = useRef(false);
  
  // 모달 상태
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedServer, setSelectedServer] = useState<ServerType | null>(null);
  const [testingServerId, setTestingServerId] = useState<number | null>(null);

  // 서버 목록 조회
  const fetchServers = async (showToast = false) => {
    try {
      if (showToast) setRefreshing(true);
      const response = await serverApi.getAll();
      setServers(response.data);
      if (showToast) toast.success('목록을 새로고침했습니다.');
    } catch (error: any) {
      console.error('서버 목록 조회 오류:', error);
      toast.error('서버 목록을 불러오는데 실패했습니다.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    if (fetchedRef.current) return;
    fetchedRef.current = true;
    fetchServers();
  }, []);

  // 편집 모달 열기
  const openEditModal = (server: ServerType) => {
    setSelectedServer(server);
    setShowEditModal(true);
  };

  // 삭제 모달 열기
  const openDeleteModal = (server: ServerType) => {
    setSelectedServer(server);
    setShowDeleteModal(true);
  };

  // 기본 서버 설정
  const handleSetDefault = async (server: ServerType) => {
    try {
      await serverApi.setDefault(server.id);
      toast.success(`${server.name}이(가) 기본 서버로 설정되었습니다.`);
      fetchServers();
    } catch (error: any) {
      toast.error('기본 서버 설정에 실패했습니다.');
    }
  };

  // 연결 테스트
  const handleTestConnection = async (server: ServerType) => {
    setTestingServerId(server.id);
    try {
      const response = await serverApi.testConnection(server.id);
      if (response.data.success) {
        toast.success(`${server.name} 연결 테스트 성공!`);
      } else {
        toast.error(`${server.name} 연결 테스트 실패`);
      }
    } catch (error: any) {
      toast.error('연결 테스트에 실패했습니다.');
    } finally {
      setTestingServerId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loading message="서버 목록을 불러오는 중..." />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">서버 관리</h1>
            <p className="text-slate-500 mt-1">Hyper-V 서버를 관리하세요</p>
          </div>
          <div className="flex gap-2">
            <Button 
              variant="secondary" 
              onClick={() => fetchServers(true)}
              disabled={refreshing}
            >
              <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
              새로고침
            </Button>
            <Button variant="primary" onClick={() => setShowCreateModal(true)}>
              <Plus size={18} />
              서버 추가
            </Button>
          </div>
        </div>
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      {/* 서버 목록 */}
      {servers.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="text-center text-slate-400">
            <Server size={48} className="mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">등록된 서버가 없습니다</p>
            <p className="text-sm mt-1">서버 추가 버튼을 클릭하여 Hyper-V 서버를 등록하세요</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {servers.map((server) => (
            <div 
              key={server.id}
              className={`bg-white rounded-2xl shadow-sm border-2 p-6 transition-all ${
                server.is_default 
                  ? 'border-indigo-300 ring-2 ring-indigo-100' 
                  : 'border-slate-200 hover:border-slate-300'
              }`}
            >
              <div className="flex items-start justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${
                    server.type === 'internal' 
                      ? 'bg-blue-100 text-blue-600' 
                      : 'bg-purple-100 text-purple-600'
                  }`}>
                    <Monitor size={24} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="font-bold text-slate-800">{server.name}</h3>
                      {server.is_default && (
                        <span className="px-2 py-0.5 bg-indigo-100 text-indigo-700 text-xs font-medium rounded-full">
                          기본
                        </span>
                      )}
                    </div>
                    <p className="text-sm text-slate-500">
                      {server.type === 'internal' ? '내부 서버' : '외부 서버'}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleSetDefault(server)}
                    className={`p-2 rounded-lg transition-colors ${
                      server.is_default 
                        ? 'text-amber-500 bg-amber-50' 
                        : 'text-slate-400 hover:text-amber-500 hover:bg-amber-50'
                    }`}
                    title={server.is_default ? '기본 서버' : '기본 서버로 설정'}
                  >
                    {server.is_default ? <Star size={18} /> : <StarOff size={18} />}
                  </button>
                  <button
                    onClick={() => openEditModal(server)}
                    className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                    title="수정"
                  >
                    <Edit2 size={18} />
                  </button>
                  <button
                    onClick={() => openDeleteModal(server)}
                    className="p-2 text-slate-400 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
                    title="삭제"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              </div>

              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-500">호스트</span>
                  <span className="font-medium text-slate-700">{server.hostname}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">포트</span>
                  <span className="font-medium text-slate-700">{server.port}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">사용자</span>
                  <span className="font-medium text-slate-700">{server.username}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">SSL</span>
                  <span className={`font-medium ${server.use_ssl ? 'text-emerald-600' : 'text-slate-400'}`}>
                    {server.use_ssl ? '사용' : '미사용'}
                  </span>
                </div>
              </div>

              <div className="mt-4 pt-4 border-t border-slate-100">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleTestConnection(server)}
                  loading={testingServerId === server.id}
                  className="w-full"
                >
                  {testingServerId === server.id ? (
                    '테스트 중...'
                  ) : (
                    <>
                      <Wifi size={16} />
                      연결 테스트
                    </>
                  )}
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
      </div>

      {/* 서버 생성 모달 */}
      <CreateServerModal
        isOpen={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        onSuccess={() => {
          setShowCreateModal(false);
          fetchServers();
        }}
      />

      {/* 서버 수정 모달 */}
      <EditServerModal
        isOpen={showEditModal}
        onClose={() => {
          setShowEditModal(false);
          setSelectedServer(null);
        }}
        server={selectedServer}
        onSuccess={() => {
          setShowEditModal(false);
          setSelectedServer(null);
          fetchServers();
        }}
      />

      {/* 서버 삭제 모달 */}
      <DeleteServerModal
        isOpen={showDeleteModal}
        onClose={() => {
          setShowDeleteModal(false);
          setSelectedServer(null);
        }}
        server={selectedServer}
        onSuccess={() => {
          setShowDeleteModal(false);
          setSelectedServer(null);
          fetchServers();
        }}
      />
    </div>
  );
};

// 서버 생성 모달
const CreateServerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}> = ({ isOpen, onClose, onSuccess }) => {
  const [formData, setFormData] = useState<CreateServerRequest>({
    name: '',
    type: 'internal',
    hostname: '',
    port: 5985,
    username: '',
    password: '',
    use_ssl: false,
    is_default: false,
  });
  const [loading, setLoading] = useState(false);
  const [loadingLocalIP, setLoadingLocalIP] = useState(false);

  // 로컬 IP 자동 로드
  const loadLocalIP = async () => {
    setLoadingLocalIP(true);
    try {
      const response = await serverApi.getLocalIP();
      setFormData(prev => ({ ...prev, hostname: response.data.ip }));
    } catch (error) {
      console.error('로컬 IP 조회 실패:', error);
      setFormData(prev => ({ ...prev, hostname: 'localhost' }));
    } finally {
      setLoadingLocalIP(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      // 모달 열릴 때 로컬 IP 로드
      loadLocalIP();
    }
    if (!isOpen) {
      setFormData({
        name: '',
        type: 'internal',
        hostname: '',
        port: 5985,
        username: '',
        password: '',
        use_ssl: false,
        is_default: false,
      });
    }
  }, [isOpen]);

  // 타입 변경시 기본값 자동 설정
  useEffect(() => {
    if (formData.type === 'internal') {
      loadLocalIP();
      setFormData(prev => ({ 
        ...prev, 
        port: 5985, 
        use_ssl: false 
      }));
    } else {
      setFormData(prev => ({ 
        ...prev, 
        hostname: '',
        port: 5986, 
        use_ssl: true 
      }));
    }
  }, [formData.type]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.name) {
      toast.error('서버 이름을 입력해주세요.');
      return;
    }

    if (formData.type === 'external') {
      if (!formData.hostname || !formData.username || !formData.password) {
        toast.error('모든 필수 필드를 입력해주세요.');
        return;
      }
    }

    setLoading(true);

    try {
      await serverApi.create(formData);
      toast.success('서버가 등록되었습니다.');
      onSuccess();
    } catch (error: any) {
      const message = error.response?.data?.message || '서버 등록에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const isValid = formData.name && formData.hostname && formData.username && formData.password;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="서버 추가" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="서버 이름"
          value={formData.name}
          onChange={(value) => setFormData(prev => ({ ...prev, name: value }))}
          placeholder="예: Main-HyperV"
        />

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">서버 타입</label>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="type"
                value="internal"
                checked={formData.type === 'internal'}
                onChange={() => setFormData(prev => ({ ...prev, type: 'internal' }))}
                className="w-4 h-4 text-indigo-600"
              />
              <span className="text-sm text-slate-700">내부 서버 (로컬)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="type"
                value="external"
                checked={formData.type === 'external'}
                onChange={() => setFormData(prev => ({ ...prev, type: 'external' }))}
                className="w-4 h-4 text-indigo-600"
              />
              <span className="text-sm text-slate-700">외부 서버 (WinRM)</span>
            </label>
          </div>
        </div>

        {/* 내부 서버: 로컬 계정 정보 입력 */}
        {formData.type === 'internal' && (
          <>
            <div className="bg-blue-50 border border-blue-200 rounded-xl p-4">
              <p className="text-sm text-blue-700">
                내부 서버는 현재 PC의 Hyper-V를 사용합니다.<br />
                관리자 권한이 있는 Windows 계정 정보를 입력해주세요.
              </p>
              <div className="mt-2 flex items-center gap-2">
                <span className="text-sm font-medium text-blue-800">서버 IP:</span>
                {loadingLocalIP ? (
                  <span className="text-sm text-blue-600">IP 조회 중...</span>
                ) : (
                  <span className="text-sm font-mono bg-blue-100 px-2 py-0.5 rounded">{formData.hostname || 'N/A'}</span>
                )}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Input
                label="Windows 사용자명"
                value={formData.username}
                onChange={(value) => setFormData(prev => ({ ...prev, username: value }))}
                placeholder="예: Administrator"
              />
              <Input
                label="Windows 비밀번호"
                type="password"
                value={formData.password}
                onChange={(value) => setFormData(prev => ({ ...prev, password: value }))}
                placeholder="비밀번호"
                showPasswordToggle
              />
            </div>
          </>
        )}

        {/* 외부 서버: 전체 폼 표시 */}
        {formData.type === 'external' && (
          <>
            <div className="grid grid-cols-3 gap-4">
              <div className="col-span-2">
                <Input
                  label="호스트명 / IP"
                  value={formData.hostname}
                  onChange={(value) => setFormData(prev => ({ ...prev, hostname: value }))}
                  placeholder="예: 192.168.1.100"
                />
              </div>
              <div>
                <Input
                  label="포트"
                  type="number"
                  value={String(formData.port)}
                  onChange={(value) => setFormData(prev => ({ ...prev, port: Number(value) }))}
                  placeholder="5986"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <Input
                label="사용자명"
                value={formData.username}
                onChange={(value) => setFormData(prev => ({ ...prev, username: value }))}
                placeholder="예: Administrator"
              />
              <Input
                label="비밀번호"
                type="password"
                value={formData.password}
                onChange={(value) => setFormData(prev => ({ ...prev, password: value }))}
                placeholder="비밀번호"
                showPasswordToggle
              />
            </div>

            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={formData.use_ssl}
                onChange={(e) => setFormData(prev => ({ ...prev, use_ssl: e.target.checked }))}
                className="w-4 h-4 text-indigo-600 rounded"
              />
              <span className="text-sm text-slate-700">SSL 사용</span>
            </div>
          </>
        )}

        <div className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={formData.is_default}
            onChange={(e) => setFormData(prev => ({ ...prev, is_default: e.target.checked }))}
            className="w-4 h-4 text-indigo-600 rounded"
          />
          <span className="text-sm text-slate-700">기본 서버로 설정</span>
        </div>

        <div className="flex gap-3 pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            취소
          </Button>
          <Button type="submit" variant="primary" loading={loading} disabled={!isValid} className="flex-1">
            등록
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// 서버 수정 모달
const EditServerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  server: ServerType | null;
  onSuccess: () => void;
}> = ({ isOpen, onClose, server, onSuccess }) => {
  const [formData, setFormData] = useState({
    name: '',
    type: 'internal' as 'internal' | 'external',
    hostname: '',
    port: 5985,
    username: '',
    password: '',
    use_ssl: false,
    is_default: false,
  });
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (server) {
      setFormData({
        name: server.name,
        type: server.type,
        hostname: server.hostname,
        port: server.port,
        username: server.username,
        password: '', // 비밀번호는 보안상 표시하지 않음
        use_ssl: server.use_ssl,
        is_default: server.is_default,
      });
    }
  }, [server]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!server) return;

    if (!formData.name || !formData.hostname || !formData.username) {
      toast.error('모든 필수 필드를 입력해주세요.');
      return;
    }

    setLoading(true);

    try {
      // 비밀번호가 비어있으면 전송하지 않음
      const updateData = {
        ...formData,
        password: formData.password || undefined,
      };
      
      await serverApi.update(server.id, updateData);
      toast.success('서버 정보가 수정되었습니다.');
      onSuccess();
    } catch (error: any) {
      const message = error.response?.data?.message || '서버 수정에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const isValid = formData.name && formData.hostname && formData.username;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="서버 수정" size="lg">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Input
          label="서버 이름"
          value={formData.name}
          onChange={(value) => setFormData(prev => ({ ...prev, name: value }))}
          placeholder="예: Main-HyperV"
        />

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-2">서버 타입</label>
          <div className="flex gap-4">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="edit-type"
                value="internal"
                checked={formData.type === 'internal'}
                onChange={() => setFormData(prev => ({ ...prev, type: 'internal' }))}
                className="w-4 h-4 text-indigo-600"
              />
              <span className="text-sm text-slate-700">내부 서버 (WinRM HTTP)</span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="radio"
                name="edit-type"
                value="external"
                checked={formData.type === 'external'}
                onChange={() => setFormData(prev => ({ ...prev, type: 'external' }))}
                className="w-4 h-4 text-indigo-600"
              />
              <span className="text-sm text-slate-700">외부 서버 (WinRM HTTPS)</span>
            </label>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div className="col-span-2">
            <Input
              label="호스트명 / IP"
              value={formData.hostname}
              onChange={(value) => setFormData(prev => ({ ...prev, hostname: value }))}
              placeholder="예: 192.168.1.100"
            />
          </div>
          <div>
            <Input
              label="포트"
              type="number"
              value={String(formData.port)}
              onChange={(value) => setFormData(prev => ({ ...prev, port: Number(value) }))}
              placeholder="5985"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <Input
            label="사용자명"
            value={formData.username}
            onChange={(value) => setFormData(prev => ({ ...prev, username: value }))}
            placeholder="예: Administrator"
          />
          <Input
            label="비밀번호 (변경시에만 입력)"
            type="password"
            value={formData.password}
            onChange={(value) => setFormData(prev => ({ ...prev, password: value }))}
            placeholder="변경하려면 입력하세요"
            showPasswordToggle
          />
        </div>

        <div className="flex items-center gap-6">
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.use_ssl}
              onChange={(e) => setFormData(prev => ({ ...prev, use_ssl: e.target.checked }))}
              className="w-4 h-4 text-indigo-600 rounded"
            />
            <span className="text-sm text-slate-700">SSL 사용</span>
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={formData.is_default}
              onChange={(e) => setFormData(prev => ({ ...prev, is_default: e.target.checked }))}
              className="w-4 h-4 text-indigo-600 rounded"
            />
            <span className="text-sm text-slate-700">기본 서버로 설정</span>
          </label>
        </div>

        <div className="flex gap-3 pt-4">
          <Button type="button" variant="secondary" onClick={onClose} className="flex-1">
            취소
          </Button>
          <Button type="submit" variant="primary" loading={loading} disabled={!isValid} className="flex-1">
            저장
          </Button>
        </div>
      </form>
    </Modal>
  );
};

// 서버 삭제 모달
const DeleteServerModal: React.FC<{
  isOpen: boolean;
  onClose: () => void;
  server: ServerType | null;
  onSuccess: () => void;
}> = ({ isOpen, onClose, server, onSuccess }) => {
  const [loading, setLoading] = useState(false);

  const handleDelete = async () => {
    if (!server) return;

    setLoading(true);

    try {
      await serverApi.delete(server.id);
      toast.success('서버가 삭제되었습니다.');
      onSuccess();
    } catch (error: any) {
      const message = error.response?.data?.message || '서버 삭제에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="서버 삭제" size="sm">
      <div className="text-center">
        <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
          <Trash2 className="text-red-600" size={28} />
        </div>
        <p className="text-slate-600 mb-2">
          <strong className="text-slate-800">{server?.name}</strong> 서버를 삭제하시겠습니까?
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

export default ServerManagement;
