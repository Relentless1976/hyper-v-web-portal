import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Server, Check } from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import { authApi } from '../../services/api';
import { useAuthStore } from '../../store/authStore';
import { toast } from '../../store/toastStore';

interface AdminSetupProps {
  onSetupComplete?: () => void;
}

const AdminSetup: React.FC<AdminSetupProps> = ({ onSetupComplete }) => {
  const navigate = useNavigate();
  const { setAuth } = useAuthStore();
  
  const [formData, setFormData] = useState({
    username: '',
    password: '',
    confirmPassword: '',
  });
  const [loading, setLoading] = useState(false);
  // null: 기본(보라색), true: 일치(초록색), false: 불일치(빨간색)
  const [passwordMatch, setPasswordMatch] = useState<boolean | null>(null);

  // 비밀번호 일치 여부 실시간 검증
  useEffect(() => {
    // 2회차 비밀번호가 비어있으면 기본 상태
    if (formData.confirmPassword === '') {
      setPasswordMatch(null);
      return;
    }

    // 1회차 비밀번호가 비어있으면 기본 상태
    if (formData.password === '') {
      setPasswordMatch(null);
      return;
    }

    // 완전히 일치하면 초록색
    if (formData.password === formData.confirmPassword) {
      setPasswordMatch(true);
      return;
    }

    // 1회차 비밀번호가 2회차로 시작하면 (진행 중) 보라색 유지
    if (formData.password.startsWith(formData.confirmPassword)) {
      setPasswordMatch(null);
      return;
    }

    // 그 외는 불일치 (빨간색)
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
      const response = await authApi.setup(formData);
      
      if (response.success) {
        // setupRequired 상태 업데이트
        onSetupComplete?.();
        
        setAuth(response.data.user, response.data.token);
        toast.success('Admin 계정이 성공적으로 생성되었습니다!');
        
        setTimeout(() => {
          navigate('/admin/dashboard');
        }, 300);
      }
    } catch (error: any) {
      const message = error.response?.data?.message || 'Admin 계정 생성에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const isValid = 
    formData.username.length >= 1 &&
    formData.password.length >= 4 && 
    formData.confirmPassword && 
    formData.password === formData.confirmPassword;

  return (
    <div className="min-h-screen gradient-bg flex items-center justify-center p-4">
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -right-40 w-80 h-80 bg-purple-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-pulse"></div>
        <div className="absolute -bottom-40 -left-40 w-80 h-80 bg-indigo-500 rounded-full mix-blend-multiply filter blur-3xl opacity-20 animate-pulse" style={{ animationDelay: '1s' }}></div>
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-96 h-96 bg-blue-500 rounded-full mix-blend-multiply filter blur-3xl opacity-10"></div>
      </div>

      <div className="relative w-full max-w-md animate-bounce-in">
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center w-20 h-20 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl shadow-2xl shadow-indigo-500/50 mb-4">
            <Server className="w-10 h-10 text-white" />
          </div>
          <h1 className="text-3xl font-bold text-white mb-2">Hyper-V Portal</h1>
          <p className="text-indigo-200">관리자 계정을 생성해주세요</p>
        </div>

        <div className="glass rounded-3xl p-8 shadow-2xl">
          <h2 className="text-xl font-bold text-white mb-6 text-center">Admin 계정 생성</h2>
          
          <form onSubmit={handleSubmit} className="space-y-5">
            <Input
              label="사용자명"
              value={formData.username}
              onChange={(value) => setFormData(prev => ({ ...prev, username: value }))}
              placeholder="사용자명을 입력하세요"
              dark
            />

            <Input
              label="비밀번호"
              type="password"
              value={formData.password}
              onChange={(value) => setFormData(prev => ({ ...prev, password: value }))}
              placeholder="비밀번호를 입력하세요"
              showPasswordToggle
              dark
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
                dark
              />
              {passwordMatch === true && (
                <p className="text-sm text-emerald-400 font-medium flex items-center gap-1">
                  <Check className="w-4 h-4" />
                  비밀번호가 일치합니다
                </p>
              )}
            </div>

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              disabled={!isValid}
              className="w-full mt-6"
            >
              계정 생성
            </Button>
          </form>
        </div>
      </div>
    </div>
  );
};

export default AdminSetup;
