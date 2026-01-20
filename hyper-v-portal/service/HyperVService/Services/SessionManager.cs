using Microsoft.Extensions.Caching.Memory;
using HyperVService.Models;

namespace HyperVService.Services
{
    public class Session
    {
        public ServerConfig Config { get; set; } = new();
        public DateTime LastUsed { get; set; }
    }

    public class SessionManager
    {
        private readonly IMemoryCache _cache;
        private readonly Dictionary<int, Session> _sessions = new();

        public SessionManager(IMemoryCache cache)
        {
            _cache = cache;
        }

        public void AddSession(int serverId, ServerConfig config)
        {
            _sessions[serverId] = new Session
            {
                Config = config,
                LastUsed = DateTime.Now
            };
        }

        public Session? GetSession(int serverId)
        {
            if (_sessions.TryGetValue(serverId, out var session))
            {
                session.LastUsed = DateTime.Now;
                return session;
            }
            return null;
        }

        public void RemoveSession(int serverId)
        {
            _sessions.Remove(serverId);
            InvalidateCache(serverId); // 세션 삭제 시 캐시도 삭제
        }

        // [API 호환성 메서드] HttpApiService에서 호출하는 메서드 이름 매핑
        public void RegisterServer(int serverId, ServerConfig config)
        {
            AddSession(serverId, config);
        }

        public void RemoveServer(int serverId)
        {
            RemoveSession(serverId);
        }

        // 캐시 초기화 (단일 서버)
        public void InvalidateCache(int serverId)
        {
            _cache.Remove(CacheKey(serverId, "resources"));
            _cache.Remove(CacheKey(serverId, "vmlist"));
        }

        // [API 호환성 메서드]
        public void InvalidateServerCache(int serverId)
        {
            InvalidateCache(serverId);
        }

        // 전체 캐시 초기화 (필요 시 구현, 현재는 비워둠)
        public void InvalidateAllCache()
        {
            // 메모리 캐시 특성상 전체 삭제 API가 없으므로 개별 삭제하거나 무시
        }

        // 캐시 조회 제네릭 메서드
        public T? GetFromCache<T>(string key)
        {
            _cache.TryGetValue(key, out T? value);
            return value;
        }

        // 캐시 저장 제네릭 메서드
        public void SetCache<T>(string key, T value, TimeSpan duration)
        {
            _cache.Set(key, value, duration);
        }

        // 캐시 키 생성 헬퍼
        public static string CacheKey(int serverId, string type) => $"server_{serverId}_{type}";
    }
}
