import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { KeyRound, Check, X } from 'lucide-react';
import Button from '../../components/common/Button';
import Input from '../../components/common/Input';
import { authApi } from '../../services/api';
import { toast } from '../../store/toastStore';
import { useAuthStore } from '../../store/authStore';

const ChangePassword: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const [formData, setFormData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmNewPassword: '',
  });
  const [loading, setLoading] = useState(false);
  const [passwordMatch, setPasswordMatch] = useState<boolean | null>(null);

  // 새 비밀번호 일치 여부 실시간 검증
  useEffect(() => {
    if (formData.confirmNewPassword === '') {
      setPasswordMatch(null);
      return;
    }

    if (formData.newPassword === '') {
      setPasswordMatch(null);
      return;
    }

    if (formData.newPassword === formData.confirmNewPassword) {
      setPasswordMatch(true);
      return;
    }

    if (formData.newPassword.startsWith(formData.confirmNewPassword)) {
      setPasswordMatch(null);
      return;
    }

    setPasswordMatch(false);
  }, [formData.confirmNewPassword, formData.newPassword]);

  const handleClose = () => {
    // 역할에 따라 적절한 페이지로 이동
    if (user?.role === 'admin') {
      navigate('/admin/dashboard');
    } else {
      navigate('/user/cloud');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (!formData.currentPassword || !formData.newPassword || !formData.confirmNewPassword) {
      toast.error('모든 필드를 입력해주세요.');
      return;
    }

    if (formData.newPassword !== formData.confirmNewPassword) {
      toast.error('새 비밀번호가 일치하지 않습니다.');
      return;
    }

    if (formData.newPassword.length < 4) {
      toast.error('비밀번호는 최소 4자 이상이어야 합니다.');
      return;
    }

    setLoading(true);

    try {
      const response = await authApi.changePassword(formData);
      
      if (response.success) {
        toast.success('비밀번호가 성공적으로 변경되었습니다.');
        setFormData({
          currentPassword: '',
          newPassword: '',
          confirmNewPassword: '',
        });
        setPasswordMatch(null);
        
        // 비밀번호 변경 후 대시보드로 이동
        if (user?.role === 'admin') {
          navigate('/admin/dashboard');
        } else {
          navigate('/user/cloud');
        }
      }
    } catch (error: any) {
      const message = error.response?.data?.message || '비밀번호 변경에 실패했습니다.';
      toast.error(message);
    } finally {
      setLoading(false);
    }
  };

  const isValid = 
    formData.currentPassword.length >= 1 &&
    formData.newPassword.length >= 4 && 
    formData.confirmNewPassword && 
    formData.newPassword === formData.confirmNewPassword;

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">비밀번호 변경</h1>
          <p className="text-slate-500 mt-1">새로운 비밀번호를 설정하세요</p>
        </div>
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      <div className="max-w-md mx-auto">
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8 relative">
          {/* 닫기 버튼 */}
          <button
            onClick={handleClose}
            className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
            title="닫기"
          >
            <X size={20} />
          </button>

          {/* 헤더 */}
          <div className="text-center mb-8">
            <div className="w-16 h-16 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-2xl flex items-center justify-center mx-auto mb-4">
              <KeyRound className="text-white" size={28} />
            </div>
            <h2 className="text-xl font-bold text-slate-800">비밀번호 변경</h2>
          </div>

          {/* 폼 */}
          <form onSubmit={handleSubmit} className="space-y-5">
            <Input
              label="현재 비밀번호"
              type="password"
              value={formData.currentPassword}
              onChange={(value) => setFormData(prev => ({ ...prev, currentPassword: value }))}
              placeholder="현재 비밀번호를 입력하세요"
              showPasswordToggle
            />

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
                label="새 비밀번호 확인"
                type="password"
                value={formData.confirmNewPassword}
                onChange={(value) => setFormData(prev => ({ ...prev, confirmNewPassword: value }))}
                placeholder="새 비밀번호를 입력하세요"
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

            <Button
              type="submit"
              variant="primary"
              size="lg"
              loading={loading}
              disabled={!isValid}
              className="w-full mt-6"
            >
              비밀번호 변경
            </Button>
          </form>
        </div>
      </div>
      </div>
    </div>
  );
};

export default ChangePassword;
