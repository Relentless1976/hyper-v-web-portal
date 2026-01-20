import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Server, AlertCircle } from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import { authApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { toast } from '../../store/toastStore';

const Login: React.FC = () => {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showErrorModal, setShowErrorModal] = useState(false);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);

  // 모달이 열리면 확인 버튼에 포커스
  useEffect(() => {
    if (showErrorModal && confirmButtonRef.current) {
      confirmButtonRef.current.focus();
    }
  }, [showErrorModal]);

  // 모달 열린 상태에서 엔터키 처리
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (showErrorModal && e.key === 'Enter') {
        e.preventDefault();
        setShowErrorModal(false);
      }
    };

    if (showErrorModal) {
      window.addEventListener('keydown', handleKeyDown);
    }

    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [showErrorModal]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!username || !password) {
      setShowErrorModal(true);
      return;
    }

    setLoading(true);

    try {
      const response = await authApi.login({ username, password });
      
      if (response.success) {
        setAuth(response.data.user, response.data.token);
        toast.success('로그인 성공!');
        
        // 역할에 따라 라우팅
        const destination = response.data.user.role === 'admin' 
          ? '/admin/dashboard' 
          : '/user/cloud';
        
        navigate(destination);
      }
    } catch (error: any) {
      // 로그인 실패시 모달 표시, 비밀번호 초기화
      setPassword('');
      setShowErrorModal(true);
    } finally {
      setLoading(false);
    }
  };

  const handleCloseErrorModal = () => {
    setShowErrorModal(false);
  };

  return (
    <div className="min-h-screen gradient-bg flex items-center justify-center p-4">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-purple-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-pulse"></div>
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-indigo-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-pulse" style={{ animationDelay: '1s' }}></div>
      </div>

      <div className="relative w-full max-w-md animate-bounce-in">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl shadow-2xl shadow-indigo-500/50 mb-4">
            <Server className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white mb-2">Hyper-V Portal</h1>
          <p className="text-indigo-200">로그인하여 시작하세요</p>
        </div>

        <div className="glass rounded-3xl p-8 shadow-2xl">
          <form onSubmit={handleSubmit} className="space-y-5">
            <Input
              label="사용자명"
              value={username}
              onChange={setUsername}
              placeholder="사용자명을 입력하세요"
              dark
              autoFocus // [추가] 페이지 로드 시 자동 포커스
            />

            <Input
              label="비밀번호"
              type="password"
              value={password}
              onChange={setPassword}
              placeholder="비밀번호를 입력하세요"
              showPasswordToggle
              dark
            />

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              disabled={!username || !password}
              className="w-full mt-6"
            >
              로그인
            </Button>
          </form>
        </div>
      </div>

      {/* 로그인 실패 모달 */}
      {showErrorModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          {/* 배경 오버레이 */}
          <div 
            className="absolute inset-0 bg-black/50 backdrop-blur-sm"
            onClick={handleCloseErrorModal}
          />
          
          {/* 모달 */}
          <div className="relative bg-white rounded-2xl shadow-2xl p-8 max-w-sm w-full animate-bounce-in">
            <div className="text-center">
              {/* 아이콘 */}
              <div className="w-16 h-16 bg-red-100 rounded-full flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-8 h-8 text-red-500" />
              </div>
              
              {/* 메시지 */}
              <h3 className="text-xl font-bold text-slate-800 mb-2">
                로그인에 실패하였습니다.
              </h3>
              <p className="text-slate-500 mb-6">
                ID, 비밀번호 확인 후 다시 로그인 해주세요.
              </p>
              
              {/* 확인 버튼 */}
              <Button
                ref={confirmButtonRef}
                type="button"
                variant="primary"
                size="lg"
                onClick={handleCloseErrorModal}
                className="w-full"
              >
                확인
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Login;