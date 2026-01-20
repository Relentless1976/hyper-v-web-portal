import React from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Cloud,
  Camera,
  Users,
  Server,
  Settings,
  KeyRound,
} from 'lucide-react';
import { useAuthStore } from '../../store/authStore';

interface MenuItem {
  id: string;
  label: string;
  icon: React.ReactNode;
  path: string;
  adminOnly?: boolean;
}

const adminMenuItems: MenuItem[] = [
  { id: 'dashboard', label: '대시보드', icon: <LayoutDashboard size={20} />, path: '/admin/dashboard' },
  { id: 'cloud', label: 'Cloud 접속', icon: <Cloud size={20} />, path: '/admin/cloud' },
  { id: 'snapshot', label: '스냅샷 관리', icon: <Camera size={20} />, path: '/admin/snapshot' },
  { id: 'users', label: '사용자 관리', icon: <Users size={20} />, path: '/admin/users' },
  { id: 'servers', label: '서버 관리', icon: <Server size={20} />, path: '/admin/servers' },
  { id: 'settings', label: '시스템 설정', icon: <Settings size={20} />, path: '/admin/settings' },
];

const userMenuItems: MenuItem[] = [
  { id: 'cloud', label: 'Cloud 접속', icon: <Cloud size={20} />, path: '/user/cloud' },
  { id: 'snapshot', label: '스냅샷 관리', icon: <Camera size={20} />, path: '/user/snapshot' },
  { id: 'password', label: '비밀번호 변경', icon: <KeyRound size={20} />, path: '/user/password' },
];

const Sidebar: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useAuthStore();

  const menuItems = user?.role === 'admin' ? adminMenuItems : userMenuItems;

  const isActive = (path: string) => location.pathname === path;

  return (
    <aside className="w-64 bg-slate-900 min-h-screen flex flex-col sticky top-0 h-screen">
      {/* 로고 영역 */}
      <div className="p-6 border-b border-slate-700">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-gradient-to-br from-indigo-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
            <Server size={20} className="text-white" />
          </div>
          <div>
            <h1 className="text-white font-bold text-lg">Hyper-V Portal</h1>
            <p className="text-slate-400 text-xs">
              {user?.role === 'admin' ? '관리자' : '사용자'}
            </p>
          </div>
        </div>
      </div>

      {/* 메뉴 목록 */}
      <nav className="flex-1 p-4">
        <ul className="space-y-1">
          {menuItems.map((item) => (
            <li key={item.id}>
              <button
                onClick={() => navigate(item.path)}
                className={`
                  w-full flex items-center gap-3 px-4 py-3 rounded-xl
                  transition-all duration-200 text-left
                  ${isActive(item.path)
                    ? 'bg-gradient-to-r from-indigo-500 to-purple-600 text-white shadow-lg shadow-indigo-500/30'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                  }
                `}
              >
                {item.icon}
                <span className="font-medium">{item.label}</span>
              </button>
            </li>
          ))}
        </ul>
      </nav>

      {/* 하단 사용자 정보 */}
      <div className="p-4 border-t border-slate-700">
        <div className="flex items-center gap-3 px-4 py-2">
          <div className="w-8 h-8 bg-slate-700 rounded-full flex items-center justify-center">
            <span className="text-white text-sm font-bold">
              {user?.username?.charAt(0).toUpperCase()}
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-white text-sm font-medium truncate">{user?.username}</p>
            <p className="text-slate-400 text-xs">
              {user?.role === 'admin' ? 'Administrator' : 'User'}
            </p>
          </div>
        </div>
      </div>
    </aside>
  );
};

export default Sidebar;
