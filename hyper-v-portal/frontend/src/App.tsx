import React, { useEffect, useState, useCallback, useRef } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';

// 공통 컴포넌트
import Toast from './components/common/Toast';
import Loading from './components/common/Loading';
import MainLayout from './components/layout/MainLayout';

// 인증 페이지
import AdminSetup from './pages/auth/AdminSetup';
import Login from './pages/auth/Login';

// Admin 페이지
import Dashboard from './pages/admin/Dashboard';
import AdminCloudAccess from './pages/admin/CloudAccess';
import AdminSnapshotManagement from './pages/admin/SnapshotManagement';
import UserManagement from './pages/admin/UserManagement';
import ServerManagement from './pages/admin/ServerManagement';
import SystemSettings from './pages/admin/SystemSettings';

// User 페이지
import UserCloudAccess from './pages/user/CloudAccess';
import UserSnapshotManagement from './pages/user/SnapshotManagement';
import ChangePassword from './pages/user/ChangePassword';

// 서비스 및 상태
import { authApi } from './services/api';
import { useAuthStore } from './store/authStore';

// 인증 필요 라우트 래퍼
const ProtectedRoute: React.FC<{ 
  children: React.ReactNode; 
  allowedRoles?: ('admin' | 'user')[];
}> = ({ children, allowedRoles }) => {
  const { isAuthenticated, user } = useAuthStore();

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (allowedRoles && user && !allowedRoles.includes(user.role)) {
    // 권한이 없으면 자신의 기본 페이지로 리다이렉트
    return <Navigate to={user?.role === 'admin' ? '/admin/dashboard' : '/user/cloud'} replace />;
  }

  return <>{children}</>;
};

const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [setupRequired, setSetupRequired] = useState(false);
  const { isAuthenticated, user } = useAuthStore();
  const checkedRef = useRef(false);

  const checkSetup = useCallback(async () => {
    try {
      const response = await authApi.checkSetup();
      setSetupRequired(response.data.setupRequired);
    } catch (error) {
      console.error('Setup check failed:', error);
      // 서버 연결 실패시 토스트 표시하지 않음 (무한 루프 방지)
    } finally {
      setLoading(false);
    }
  }, []);

  // 초기 로딩시에만 setup 체크 (한 번만)
  useEffect(() => {
    if (checkedRef.current) return;
    checkedRef.current = true;
    checkSetup();
  }, [checkSetup]);

  if (loading) {
    return (
      <div className="min-h-screen gradient-bg flex items-center justify-center">
        <Loading message="시스템을 초기화하고 있습니다..." />
      </div>
    );
  }

  return (
    <BrowserRouter>
      <Toast />
      <Routes>
        {/* ===== 공개 라우트 ===== */}
        
        {/* 초기 설정 (Admin 계정 생성) */}
        <Route 
          path="/setup" 
          element={
            setupRequired ? (
              <AdminSetup onSetupComplete={() => setSetupRequired(false)} />
            ) : (
              <Navigate to="/login" replace />
            )
          } 
        />

        {/* 로그인 */}
        <Route 
          path="/login" 
          element={
            setupRequired ? (
              <Navigate to="/setup" replace />
            ) : isAuthenticated ? (
              <Navigate to={user?.role === 'admin' ? '/admin/dashboard' : '/user/cloud'} replace />
            ) : (
              <Login />
            )
          } 
        />

        {/* ===== Admin 라우트 ===== */}
        <Route 
          path="/admin" 
          element={
            <ProtectedRoute allowedRoles={['admin']}>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/admin/dashboard" replace />} />
          <Route path="dashboard" element={<Dashboard />} />
          <Route path="cloud" element={<AdminCloudAccess />} />
          <Route path="snapshot" element={<AdminSnapshotManagement />} />
          <Route path="users" element={<UserManagement />} />
          <Route path="servers" element={<ServerManagement />} />
          <Route path="settings" element={<SystemSettings />} />
          <Route path="password" element={<ChangePassword />} />
        </Route>

        {/* ===== User 라우트 ===== */}
        <Route 
          path="/user" 
          element={
            <ProtectedRoute allowedRoles={['user']}>
              <MainLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Navigate to="/user/cloud" replace />} />
          <Route path="cloud" element={<UserCloudAccess />} />
          <Route path="snapshot" element={<UserSnapshotManagement />} />
          <Route path="password" element={<ChangePassword />} />
        </Route>

        {/* ===== 기본 리다이렉트 ===== */}
        <Route 
          path="/" 
          element={
            setupRequired ? (
              <Navigate to="/setup" replace />
            ) : isAuthenticated ? (
              <Navigate to={user?.role === 'admin' ? '/admin/dashboard' : '/user/cloud'} replace />
            ) : (
              <Navigate to="/login" replace />
            )
          } 
        />

        {/* 404 - 알 수 없는 경로 */}
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
};

export default App;
