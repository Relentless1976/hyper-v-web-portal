import React, { useState, useRef, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, ChevronDown, LogOut, Settings } from 'lucide-react';
import { useAuthStore } from '../../store/authStore';
import { toast } from '../../store/toastStore';

const Header: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [showDropdown, setShowDropdown] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // 외부 클릭 시 드롭다운 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleLogout = () => {
    logout();
    toast.success('로그아웃 되었습니다.');
    navigate('/login');
  };

  const handlePasswordChange = () => {
    setShowDropdown(false);
    if (user?.role === 'admin') {
      navigate('/admin/password');
    } else {
      navigate('/user/password');
    }
  };

  return (
    <header className="flex-shrink-0 h-16 bg-white border-b border-slate-200 flex items-center justify-between px-6">
      {/* 좌측: 페이지 타이틀 영역 (추후 동적으로 변경 가능) */}
      <div>
        {/* 빈 공간 또는 breadcrumb */}
      </div>

      {/* 우측: 알림 & 사용자 메뉴 */}
      <div className="flex items-center gap-4">
        {/* 알림 버튼 */}
        <button className="relative p-2 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded-lg transition-colors">
          <Bell size={20} />
          {/* 알림 배지 (추후 구현) */}
          {/* <span className="absolute top-1 right-1 w-2 h-2 bg-red-500 rounded-full"></span> */}
        </button>

        {/* 사용자 드롭다운 */}
        <div className="relative" ref={dropdownRef}>
          <button
            onClick={() => setShowDropdown(!showDropdown)}
            className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <div className="w-8 h-8 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-full flex items-center justify-center">
              <span className="text-white text-sm font-bold">
                {user?.username?.charAt(0).toUpperCase()}
              </span>
            </div>
            <div className="text-left hidden sm:block">
              <p className="text-sm font-medium text-slate-700">{user?.username}</p>
              <p className="text-xs text-slate-500">
                {user?.role === 'admin' ? '관리자' : '사용자'}
              </p>
            </div>
            <ChevronDown 
              size={16} 
              className={`text-slate-400 transition-transform ${showDropdown ? 'rotate-180' : ''}`} 
            />
          </button>

          {/* 드롭다운 메뉴 */}
          {showDropdown && (
            <div className="absolute right-0 mt-2 w-48 bg-white rounded-xl shadow-lg border border-slate-200 py-2 z-50 animate-fade-in">
              <div className="px-4 py-2 border-b border-slate-100">
                <p className="text-sm font-medium text-slate-700">{user?.username}</p>
                <p className="text-xs text-slate-500">
                  {user?.role === 'admin' ? 'Administrator' : 'User'}
                </p>
              </div>
              
              <button
                onClick={handlePasswordChange}
                className="w-full flex items-center gap-3 px-4 py-2 text-sm text-slate-600 hover:bg-slate-50 transition-colors"
              >
                <Settings size={16} />
                비밀번호 변경
              </button>
              
              <div className="border-t border-slate-100 mt-1 pt-1">
                <button
                  onClick={handleLogout}
                  className="w-full flex items-center gap-3 px-4 py-2 text-sm text-red-600 hover:bg-red-50 transition-colors"
                >
                  <LogOut size={16} />
                  로그아웃
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
};

export default Header;
