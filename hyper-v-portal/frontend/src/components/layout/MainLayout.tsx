import React from 'react';
import { Outlet } from 'react-router-dom';
import Sidebar from './Sidebar';
import Header from './Header';

const MainLayout: React.FC = () => {
  return (
    <div className="flex h-screen bg-slate-50">
      {/* 사이드바 */}
      <Sidebar />

      {/* 메인 컨텐츠 영역 */}
      <div className="flex-1 flex flex-col h-screen overflow-hidden">
        {/* 헤더 - 고정 */}
        <Header />

        {/* 페이지 컨텐츠 - 스크롤 영역 */}
        <main className="flex-1 p-6 overflow-hidden">
          <div className="h-full">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
};

export default MainLayout;
