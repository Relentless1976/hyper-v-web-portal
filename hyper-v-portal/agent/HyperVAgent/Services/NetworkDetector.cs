using System;
using System.Net;
using System.Net.NetworkInformation;
using System.Net.Sockets;
using System.Threading.Tasks;

namespace HyperVAgent.Services
{
    public static class NetworkDetector
    {
        /// <summary>
        /// 지정된 호스트:포트에 직접 연결 가능한지 확인
        /// </summary>
        /// <param name="host">대상 호스트</param>
        /// <param name="port">대상 포트</param>
        /// <param name="timeoutMs">타임아웃 (밀리초)</param>
        /// <returns>연결 가능 여부</returns>
        public static async Task<bool> CanConnectDirectlyAsync(string host, int port, int timeoutMs = 2000)
        {
            try
            {
                using var client = new TcpClient();
                var connectTask = client.ConnectAsync(host, port);
                var timeoutTask = Task.Delay(timeoutMs);

                var completedTask = await Task.WhenAny(connectTask, timeoutTask);

                if (completedTask == timeoutTask)
                {
                    Logger.Info($"직접 연결 타임아웃: {host}:{port}");
                    return false;
                }

                if (client.Connected)
                {
                    Logger.Info($"직접 연결 가능: {host}:{port}");
                    return true;
                }

                return false;
            }
            catch (Exception ex)
            {
                Logger.Info($"직접 연결 불가: {host}:{port} - {ex.Message}");
                return false;
            }
        }

        /// <summary>
        /// 호스트에 ping 가능한지 확인
        /// </summary>
        public static async Task<bool> CanPingAsync(string host, int timeoutMs = 2000)
        {
            try
            {
                using var ping = new Ping();
                var reply = await ping.SendPingAsync(host, timeoutMs);
                var result = reply.Status == IPStatus.Success;
                Logger.Info($"Ping {host}: {(result ? "성공" : "실패")}");
                return result;
            }
            catch (Exception ex)
            {
                Logger.Info($"Ping 실패: {host} - {ex.Message}");
                return false;
            }
        }

        /// <summary>
        /// IP 주소가 사설 IP인지 확인
        /// </summary>
        public static bool IsPrivateIP(string ipAddress)
        {
            try
            {
                var ip = IPAddress.Parse(ipAddress);
                var bytes = ip.GetAddressBytes();

                // 10.x.x.x
                if (bytes[0] == 10) return true;

                // 172.16.x.x - 172.31.x.x
                if (bytes[0] == 172 && bytes[1] >= 16 && bytes[1] <= 31) return true;

                // 192.168.x.x
                if (bytes[0] == 192 && bytes[1] == 168) return true;

                // 127.x.x.x (loopback)
                if (bytes[0] == 127) return true;

                return false;
            }
            catch
            {
                return false;
            }
        }

        /// <summary>
        /// 두 IP가 같은 서브넷에 있는지 확인 (간단한 확인)
        /// </summary>
        public static bool IsSameSubnet(string ip1, string ip2, int prefixLength = 24)
        {
            try
            {
                var addr1 = IPAddress.Parse(ip1);
                var addr2 = IPAddress.Parse(ip2);

                var bytes1 = addr1.GetAddressBytes();
                var bytes2 = addr2.GetAddressBytes();

                // 간단히 첫 3옥텟 비교 (Class C 서브넷 가정)
                if (prefixLength >= 24)
                {
                    return bytes1[0] == bytes2[0] &&
                           bytes1[1] == bytes2[1] &&
                           bytes1[2] == bytes2[2];
                }

                return false;
            }
            catch
            {
                return false;
            }
        }

        /// <summary>
        /// 현재 컴퓨터의 로컬 IP 주소들 가져오기
        /// </summary>
        public static string[] GetLocalIPAddresses()
        {
            try
            {
                var hostName = Dns.GetHostName();
                var hostEntry = Dns.GetHostEntry(hostName);
                
                var ips = new System.Collections.Generic.List<string>();
                foreach (var ip in hostEntry.AddressList)
                {
                    if (ip.AddressFamily == AddressFamily.InterNetwork)
                    {
                        ips.Add(ip.ToString());
                    }
                }
                return ips.ToArray();
            }
            catch
            {
                return Array.Empty<string>();
            }
        }

        /// <summary>
        /// VM에 직접 연결할지 SSH 터널을 사용할지 결정
        /// </summary>
        /// <param name="vmHost">VM 호스트 주소</param>
        /// <param name="vmPort">VM 포트 (RDP: 3389)</param>
        /// <returns>true면 직접 연결, false면 SSH 터널 필요</returns>
        public static async Task<bool> ShouldConnectDirectlyAsync(string vmHost, int vmPort = 3389)
        {
            // 1. 먼저 직접 TCP 연결 시도
            var canConnect = await CanConnectDirectlyAsync(vmHost, vmPort, 2000);
            
            if (canConnect)
            {
                Logger.Info($"내부망 감지: {vmHost}:{vmPort} 직접 연결 가능");
                return true;
            }

            // 2. Ping 시도 (포트가 방화벽으로 막혀있어도 ping은 될 수 있음)
            var canPing = await CanPingAsync(vmHost, 1500);
            
            if (canPing)
            {
                // Ping은 되지만 포트 연결은 안됨 - 방화벽 문제일 수 있음
                // 안전하게 SSH 터널 사용
                Logger.Info($"Ping은 가능하지만 포트 연결 불가: {vmHost}:{vmPort}");
                return false;
            }

            Logger.Info($"외부망 감지: {vmHost} 직접 접근 불가, SSH 터널 필요");
            return false;
        }
    }
}
