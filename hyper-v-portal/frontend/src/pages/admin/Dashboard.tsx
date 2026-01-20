import React, { useState, useEffect, useRef, useCallback } from 'react';
import { 
  Server, Activity, Wifi, WifiOff, 
  RefreshCw, Settings, GripVertical, Monitor, ChevronDown, ChevronUp,
  Clock, AlertCircle
} from 'lucide-react';
import Button from '../../components/common/Button';
import Modal from '../../components/common/Modal';
import Loading from '../../components/common/Loading';
import { serverApi } from '../../services/api'; 
import { ServerDashboard } from '../../types'; 
import { toast } from '../../store/toastStore';

interface DashboardData {
  serverId: number;
  dashboard: ServerDashboard;
  order: number;
}

// 용량 포맷팅 (바이트를 GB/TB로 자동 변환)
const formatBytes = (bytes: number): string => {
  if (!bytes || bytes === 0) return '0GB';
  
  const gb = bytes / (1024 * 1024 * 1024);
  
  if (gb >= 1024) {
    return `${(gb / 1024).toFixed(1)} TB`;
  }
  if (gb >= 1) {
    return `${gb.toFixed(0)} GB`;
  }
  
  const mb = bytes / (1024 * 1024);
  return `${mb.toFixed(0)} MB`;
};

// 원형 그래프 컴포넌트 (subLabel을 ReactNode로 변경하여 멀티라인 지원)
const CircleGauge: React.FC<{
  percentage: number;
  label: string;
  subLabel: React.ReactNode;
  colorClass: string;
  size?: 'normal' | 'disk';
}> = ({ percentage, label, subLabel, colorClass, size = 'normal' }) => {
  const safePercentage = isNaN(percentage) ? 0 : percentage;
  
  const radius = size === 'normal' ? 34 : 27;
  const circumference = 2 * Math.PI * radius;
  const strokeDasharray = `${(safePercentage / 100) * circumference} ${circumference}`;
  const svgSize = size === 'normal' ? 80 : 64;
  const center = svgSize / 2;
  const strokeWidth = size === 'normal' ? 8 : 6;

  const getColorClass = () => {
    if (safePercentage >= 90) return 'text-red-500';
    if (safePercentage >= 70) return 'text-amber-500';
    return colorClass;
  };

  return (
    <div className="text-center flex-shrink-0 flex flex-col items-center">
      <div className="relative inline-flex items-center justify-center mb-1">
        <svg className="transform -rotate-90" style={{ width: svgSize, height: svgSize }}>
          <circle cx={center} cy={center} r={radius} stroke="currentColor" strokeWidth={strokeWidth} fill="none" className="text-slate-100" />
          <circle
            cx={center} cy={center} r={radius} stroke="currentColor" strokeWidth={strokeWidth} fill="none"
            strokeDasharray={strokeDasharray}
            className={getColorClass()}
          />
        </svg>
        <span className={`absolute ${size === 'normal' ? 'text-lg' : 'text-sm'} font-bold text-slate-800`}>{safePercentage}%</span>
      </div>
      <p className={`${size === 'normal' ? 'text-xs' : 'text-[11px]'} text-slate-500 font-semibold mb-1`}>{label}</p>
      
      {/* 상세 정보(Total/Used/Free 등) 표시 영역 */}
      <div className={`${size === 'normal' ? 'text-xs' : 'text-[10px]'} font-medium text-slate-600 leading-tight`}>
        {subLabel}
      </div>
    </div>
  );
};

// 디스크 색상 배열
const diskColors = ['text-violet-500', 'text-cyan-500', 'text-teal-500', 'text-pink-500', 'text-orange-500'];

const Dashboard: React.FC = () => {
  const [servers, setServers] = useState<DashboardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showOrderModal, setShowOrderModal] = useState(false);
  const [serverOrder, setServerOrder] = useState<number[]>([]);
  const [draggedIndex, setDraggedIndex] = useState<number | null>(null);
  const pollingRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef(false);

  const fetchData = useCallback(async (showToast = false, isPolling = false) => {
    try {
      if (showToast) setRefreshing(true);
      
      const serversResponse = await serverApi.getAll();
      const serverList = Array.isArray(serversResponse.data) ? serversResponse.data : [];
      
      const savedOrder = localStorage.getItem('dashboard_server_order');
      let orderMap: { [key: number]: number } = {};
      
      if (savedOrder) {
        try {
          const parsedOrder = JSON.parse(savedOrder);
          if (Array.isArray(parsedOrder)) {
            parsedOrder.forEach((id: number, idx: number) => {
              orderMap[id] = idx;
            });
          }
        } catch {}
      }
      
      const dashboardPromises = serverList.map(async (server) => {
        try {
          const dashboardResponse = await serverApi.getDashboard(server.id);
          const dashboardData = dashboardResponse.data || {
            server: server,
            resources: null,
            vms: [],
            status: 'offline'
          };

          return {
            serverId: server.id,
            dashboard: dashboardData,
            order: orderMap[server.id] ?? (server.is_default ? -1 : server.id),
          };
        } catch (error) {
          return {
            serverId: server.id,
            dashboard: {
              server: {
                id: server.id,
                name: server.name,
                type: server.type,
                hostname: server.hostname,
                is_default: server.is_default,
              },
              resources: {
                cpuUsage: 0,
                cpuCores: 0,
                cpuThreads: 0,
                memoryTotal: 0,
                memoryUsed: 0,
                memoryUsage: 0,
                disks: [],
                uptime: '-',
              },
              vms: [],
              status: 'offline' as const,
            },
            order: orderMap[server.id] ?? server.id,
          };
        }
      });
      
      const dashboards = await Promise.all(dashboardPromises);
      dashboards.sort((a, b) => a.order - b.order);
      
      setServers(dashboards);
      setServerOrder(dashboards.map(d => d.serverId));
      
      if (showToast) toast.success('대시보드를 새로고침했습니다.');
    } catch (error: any) {
      if (!isPolling) toast.error('데이터를 불러오는데 실패했습니다.');
    } finally {
      if (!isPolling) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  // 초기 데이터 로드
  useEffect(() => {
    if (isMountedRef.current) return;
    isMountedRef.current = true;
    
    fetchData();
    
    pollingRef.current = setInterval(() => {
      fetchData(false, true);
    }, 10000);

    return () => {
      if (pollingRef.current) {
        clearInterval(pollingRef.current);
        pollingRef.current = null;
      }
    };
  }, [fetchData]);

  const handleSaveOrder = () => {
    localStorage.setItem('dashboard_server_order', JSON.stringify(serverOrder));
    setShowOrderModal(false);
    toast.success('서버 순서가 저장되었습니다.');
    fetchData();
  };

  const handleDragStart = (index: number) => setDraggedIndex(index);

  const handleDragOver = (e: React.DragEvent, index: number) => {
    e.preventDefault();
    if (draggedIndex === null || draggedIndex === index) return;
    
    const newOrder = [...serverOrder];
    const draggedItem = newOrder[draggedIndex];
    newOrder.splice(draggedIndex, 1);
    newOrder.splice(index, 0, draggedItem);
    setServerOrder(newOrder);
    setDraggedIndex(index);
  };

  const handleDragEnd = () => setDraggedIndex(null);

  const moveServer = (index: number, direction: 'up' | 'down') => {
    const newOrder = [...serverOrder];
    const newIndex = direction === 'up' ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= newOrder.length) return;
    
    [newOrder[index], newOrder[newIndex]] = [newOrder[newIndex], newOrder[index]];
    setServerOrder(newOrder);
  };

  const getGridClass = () => {
    const count = servers.length;
    if (count === 1) return 'grid-cols-1';
    if (count === 2) return 'grid-cols-1 lg:grid-cols-2';
    if (count === 3) return 'grid-cols-1 lg:grid-cols-2 xl:grid-cols-3';
    return 'grid-cols-1 lg:grid-cols-2';
  };

  const totalStats = {
    servers: servers.length,
    online: servers.filter(s => s.dashboard?.status === 'online').length,
    vms: servers.reduce((sum, s) => sum + (Array.isArray(s.dashboard?.vms) ? s.dashboard.vms.length : 0), 0),
    running: servers.reduce((sum, s) => sum + (Array.isArray(s.dashboard?.vms) ? s.dashboard.vms.filter(v => v.state === 'Running').length : 0), 0),
    stopped: servers.reduce((sum, s) => sum + (Array.isArray(s.dashboard?.vms) ? s.dashboard.vms.filter(v => v.state === 'Off').length : 0), 0),
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loading message="대시보드 데이터를 불러오는 중..." />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full">
      {/* 고정 헤더 영역 */}
      <div className="sticky top-0 z-10 bg-slate-50 pb-4 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-slate-800">대시보드</h1>
            <p className="text-slate-500 mt-1">Hyper-V 서버 현황을 확인하세요</p>
          </div>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" onClick={() => setShowOrderModal(true)}>
              <Settings size={16} />
              순서 설정
            </Button>
            <Button variant="secondary" onClick={() => fetchData(true)} disabled={refreshing}>
              <RefreshCw size={18} className={refreshing ? 'animate-spin' : ''} />
              새로고침
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-indigo-100 rounded-lg flex items-center justify-center">
                <Server size={20} className="text-indigo-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-800">{totalStats.servers}</p>
                <p className="text-xs text-slate-500">전체 서버</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-emerald-100 rounded-lg flex items-center justify-center">
                <Wifi size={20} className="text-emerald-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-emerald-600">{totalStats.online}</p>
                <p className="text-xs text-slate-500">온라인</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-violet-100 rounded-lg flex items-center justify-center">
                <Monitor size={20} className="text-violet-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-800">{totalStats.vms}</p>
                <p className="text-xs text-slate-500">전체 VM</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-emerald-100 rounded-lg flex items-center justify-center">
                <Activity size={20} className="text-emerald-600" />
              </div>
              <div>
                <p className="text-2xl font-bold text-emerald-600">{totalStats.running}</p>
                <p className="text-xs text-slate-500">실행 중</p>
              </div>
            </div>
          </div>
          <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-slate-100 rounded-lg flex items-center justify-center">
                <WifiOff size={20} className="text-slate-500" />
              </div>
              <div>
                <p className="text-2xl font-bold text-slate-500">{totalStats.stopped}</p>
                <p className="text-xs text-slate-500">정지됨</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 스크롤 가능한 컨텐츠 영역 */}
      <div className="flex-1 overflow-y-auto">
      {servers.length === 0 ? (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-8">
          <div className="text-center text-slate-400">
            <Server size={48} className="mx-auto mb-4 opacity-50" />
            <p className="text-lg font-medium">등록된 서버가 없습니다</p>
            <p className="text-sm mt-1">서버 관리 메뉴에서 Hyper-V 서버를 등록해주세요</p>
          </div>
        </div>
      ) : (
        <div className={`grid ${getGridClass()} gap-6`}>
          {servers.map((data) => (
            <ServerCard key={data.serverId} data={data} isFullWidth={servers.length === 1} />
          ))}
        </div>
      )}
      </div>

      <Modal isOpen={showOrderModal} onClose={() => setShowOrderModal(false)} title="서버 순서 설정">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">드래그하거나 화살표를 사용하여 대시보드에 표시될 서버 순서를 변경하세요.</p>
          <div className="space-y-2">
            {serverOrder.map((serverId, index) => {
              const serverData = servers.find(s => s.serverId === serverId);
              if (!serverData) return null;
              const { dashboard } = serverData;
              const serverName = dashboard?.server?.name || 'Unknown Server';
              const serverType = dashboard?.server?.type === 'internal' ? '내부' : '외부';
              const serverHost = dashboard?.server?.hostname || 'Unknown Host';

              return (
                <div
                  key={serverId}
                  draggable
                  onDragStart={() => handleDragStart(index)}
                  onDragOver={(e) => handleDragOver(e, index)}
                  onDragEnd={handleDragEnd}
                  className={`flex items-center gap-3 p-3 bg-slate-50 rounded-lg border border-slate-200 cursor-move hover:bg-slate-100 transition-colors ${draggedIndex === index ? 'opacity-50' : ''}`}
                >
                  <GripVertical size={18} className="text-slate-400" />
                  <div className="flex-1">
                    <span className="font-medium text-slate-700">{serverName}</span>
                    <span className="ml-2 text-xs text-slate-400">
                      {serverType} · {serverHost}
                    </span>
                  </div>
                  <div className="flex gap-1">
                    <button
                      onClick={() => moveServer(index, 'up')}
                      disabled={index === 0}
                      className="p-1 hover:bg-slate-200 rounded disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ChevronUp size={18} />
                    </button>
                    <button
                      onClick={() => moveServer(index, 'down')}
                      disabled={index === serverOrder.length - 1}
                      className="p-1 hover:bg-slate-200 rounded disabled:opacity-30 disabled:cursor-not-allowed"
                    >
                      <ChevronDown size={18} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex justify-end gap-2 pt-4">
            <Button variant="secondary" onClick={() => setShowOrderModal(false)}>취소</Button>
            <Button variant="primary" onClick={handleSaveOrder}>저장</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

const ServerCard: React.FC<{ data: DashboardData; isFullWidth: boolean }> = ({ data }) => {
  const { dashboard } = data;
  
  const server = dashboard?.server || { 
    id: 0, name: 'Unknown', type: 'internal', hostname: 'Unknown', is_default: false,
    port: 0, username: '', use_ssl: false, created_at: '', updated_at: ''
  };
  
  const resources = dashboard?.resources || {
    cpuUsage: 0, cpuCores: 0, cpuThreads: 0, memoryTotal: 0, memoryUsed: 0, memoryUsage: 0, disks: [], uptime: '-'
  };

  const vms = Array.isArray(dashboard?.vms) ? dashboard.vms : [];
  const disks = Array.isArray(resources?.disks) ? resources.disks : [];
  const status = dashboard?.status || 'offline';
  
  const runningVMs = vms.filter(v => v.state === 'Running');
  const stoppedVMs = vms.filter(v => v.state === 'Off');
  const hasManyDisks = disks.length > 3;

  const getStatusColor = () => {
    switch (status) {
      case 'online': return 'bg-emerald-500';
      case 'offline': return 'bg-red-500';
      default: return 'bg-slate-400';
    }
  };

  const getStatusText = () => {
    switch (status) {
      case 'online': return '온라인';
      case 'offline': return '오프라인';
      default: return '알 수 없음';
    }
  };

  // 3줄 통계(Total/Used/Free)를 렌더링하는 헬퍼 함수
  const renderStats = (total: number, used: number, free: number) => (
    <div className="flex flex-col items-center">
      <div className="flex justify-between w-full gap-2">
        <span className="text-slate-400">Total :</span>
        <span className="text-slate-600">{formatBytes(total)}</span>
      </div>
      <div className="flex justify-between w-full gap-2">
        <span className="text-slate-400">Used :</span>
        <span className="text-slate-600">{formatBytes(used)}</span>
      </div>
      <div className="flex justify-between w-full gap-2">
        <span className="text-slate-400">Free :</span>
        <span className="text-slate-600">{formatBytes(free)}</span>
      </div>
    </div>
  );

  return (
    <div className={`bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden`}>
      <div className={`${status === 'online' ? 'bg-gradient-to-r from-slate-800 to-slate-700' : 'bg-gradient-to-r from-red-800 to-red-700'} text-white p-4`}>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`w-3 h-3 rounded-full ${getStatusColor()} ${status === 'online' ? 'animate-pulse' : ''}`} />
            <div>
              <h3 className="font-semibold text-lg">{server.name}</h3>
              <p className="text-slate-300 text-sm">{server.hostname}</p>
            </div>
          </div>
          <div className="text-right flex items-center gap-2">
            <span className={`px-2 py-1 text-xs font-medium rounded ${server.type === 'internal' ? 'bg-indigo-500/30 text-indigo-200' : 'bg-violet-500/30 text-violet-200'}`}>
              {server.type === 'internal' ? '내부' : '외부'}
            </span>
            <span className={`px-2 py-1 text-xs font-medium rounded ${status === 'online' ? 'bg-emerald-500/30 text-emerald-200' : 'bg-red-500/30 text-red-200'}`}>
              {getStatusText()}
            </span>
          </div>
        </div>
      </div>

      {status === 'offline' ? (
        <div className="p-8 text-center">
          <AlertCircle size={48} className="mx-auto mb-4 text-red-300" />
          <p className="text-slate-600 font-medium">서버에 연결할 수 없습니다</p>
          <p className="text-sm text-slate-400 mt-1">서버 상태를 확인해주세요</p>
        </div>
      ) : (
        <>
          <div className="p-4 border-b border-slate-100">
            {!hasManyDisks ? (
              <div className="flex flex-wrap gap-4 justify-start">
                <CircleGauge
                  percentage={resources.cpuUsage}
                  label="CPU"
                  // [수정] 16C / 32T 형식 적용
                  subLabel={`${resources.cpuCores}C / ${resources.cpuThreads}T`}
                  colorClass="text-indigo-500"
                />
                
                <CircleGauge
                  percentage={resources.memoryUsage}
                  label="메모리"
                  subLabel={renderStats(
                    resources.memoryTotal,
                    resources.memoryUsed,
                    resources.memoryTotal - resources.memoryUsed
                  )}
                  colorClass="text-emerald-500"
                />
                
                {disks.map((disk, idx) => {
                  const usedBytes = Math.floor(disk.total * (disk.usage / 100));
                  const freeBytes = disk.total - usedBytes;
                  
                  return (
                    <CircleGauge
                      key={disk.letter}
                      percentage={disk.usage}
                      label={`${disk.letter}:`}
                      subLabel={renderStats(disk.total, usedBytes, freeBytes)}
                      colorClass={diskColors[idx % diskColors.length]}
                    />
                  );
                })}
              </div>
            ) : (
              <>
                <div className="flex gap-4 mb-4">
                  <CircleGauge
                    percentage={resources.cpuUsage}
                    label="CPU"
                    // [수정] 16C / 32T 형식 적용
                    subLabel={`${resources.cpuCores}C / ${resources.cpuThreads}T`}
                    colorClass="text-indigo-500"
                  />
                  <CircleGauge
                    percentage={resources.memoryUsage}
                    label="메모리"
                    subLabel={renderStats(
                      resources.memoryTotal,
                      resources.memoryUsed,
                      resources.memoryTotal - resources.memoryUsed
                    )}
                    colorClass="text-emerald-500"
                  />
                </div>
                <div className="flex flex-wrap gap-4 pt-3 border-t border-slate-100">
                  {disks.map((disk, idx) => {
                    const usedBytes = Math.floor(disk.total * (disk.usage / 100));
                    const freeBytes = disk.total - usedBytes;

                    return (
                      <CircleGauge
                        key={disk.letter}
                        percentage={disk.usage}
                        label={`${disk.letter}:`}
                        subLabel={renderStats(disk.total, usedBytes, freeBytes)}
                        colorClass={diskColors[idx % diskColors.length]}
                        size="disk"
                      />
                    );
                  })}
                </div>
              </>
            )}
          </div>

          <div className="p-4 border-b border-slate-100 bg-slate-50">
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div className="flex items-center gap-2">
                <Clock size={16} className="text-slate-400" />
                <span className="text-slate-600">가동시간:</span>
                <span className="font-medium text-slate-800">{resources.uptime}</span>
              </div>
              <div className="flex items-center gap-2">
                <Activity size={16} className="text-slate-400" />
                <span className="text-slate-600">VM:</span>
                <span className="font-medium text-emerald-600">{runningVMs.length} 실행</span>
                <span className="text-slate-400">/</span>
                <span className="font-medium text-slate-500">{stoppedVMs.length} 정지</span>
              </div>
            </div>
          </div>

          <div className="p-4">
            <h4 className="text-sm font-medium text-slate-700 mb-3">가상 머신 ({vms.length})</h4>
            {vms.length === 0 ? (
              <p className="text-sm text-slate-400 text-center py-4">VM이 없습니다</p>
            ) : (
              <div className="space-y-2 max-h-60 overflow-y-auto">
                {vms.map((vm) => (
                  <VMListItem key={vm.id} vm={vm} />
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};

const VMListItem: React.FC<{ vm: ServerDashboard['vms'][0] }> = ({ vm }) => {
  const isRunning = vm.state === 'Running';
  
  const vmDisks = Array.isArray(vm.disks) ? vm.disks : [];
  
  const diskStr = vmDisks.map((d, i) => {
    const letter = String.fromCharCode(67 + i); 
    return `${letter}: ${formatBytes(d.size)}`;
  }).join(', ');

  const formatMemory = (mem: number): string => {
    if (!mem) return '0GB';
    if (mem > 1024 * 1024 * 1024) {
      return formatBytes(mem);
    }
    return `${mem}GB`;
  };

  return (
    <div className={`py-2 px-3 rounded-lg ${isRunning ? 'bg-emerald-50 border border-emerald-100' : 'bg-slate-50'}`}>
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2 min-w-0">
          <div className={`w-2 h-2 rounded-full flex-shrink-0 ${isRunning ? 'bg-emerald-500' : 'bg-slate-300'}`} />
          <span className={`text-sm font-medium truncate ${isRunning ? 'text-slate-700' : 'text-slate-500'}`}>{vm.name}</span>
        </div>
        <span className={`text-xs px-2 py-0.5 rounded flex-shrink-0 whitespace-nowrap ${isRunning ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-500'}`}>
          {isRunning ? '실행 중' : '정지'}
        </span>
      </div>
      {isRunning && (
        <div className="text-xs text-slate-500 ml-4 whitespace-nowrap overflow-hidden text-ellipsis">
          <span>CPU <span className="text-indigo-600 font-medium">{vm.cpuUsage}%</span> ({vm.cpuCount}core)</span>
          <span> / </span>
          <span>메모리 <span className="text-emerald-600 font-medium">{vm.memoryUsage}%</span> ({formatMemory(vm.memoryAssigned)})</span>
          {diskStr && (
            <>
              <span> / </span>
              <span className="text-violet-600">{diskStr}</span>
            </>
          )}
        </div>
      )}
    </div>
  );
};

export default Dashboard;