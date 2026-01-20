using System;
using System.Collections.Concurrent;
using System.Management.Automation;
using System.Management.Automation.Runspaces;
using System.Security;

namespace HyperVService.Services
{
    public class PowerShellPool
    {
        private static PowerShellPool? _instance;
        public static PowerShellPool Instance => _instance ??= new PowerShellPool();

        private readonly ConcurrentDictionary<string, RunspacePool> _pools = new();

        private PowerShellPool() { }

        public RunspacePool GetOrCreatePool(string? hostname, string? username, string? password, int port = 5985)
        {
            string key = string.IsNullOrEmpty(hostname) || hostname == "127.0.0.1" || hostname.ToLower() == "localhost" 
                ? "localhost" 
                : $"{hostname}:{port}";

            return _pools.GetOrAdd(key, _ =>
            {
                RunspacePool pool;
                try
                {
                    if (key == "localhost")
                    {
                        var iss = InitialSessionState.CreateDefault();
                        iss.ImportPSModule(new[] { "Hyper-V" });
                        pool = RunspaceFactory.CreateRunspacePool(1, 10, iss, null);
                    }
                    else
                    {
                        var useSsl = port == 5986;
                        var connectionInfo = CreateConnectionInfo(hostname!, username!, password!, useSsl, port);
                        pool = RunspaceFactory.CreateRunspacePool(1, 10, connectionInfo);
                    }

                    pool.Open();
                    Console.WriteLine($"[Pool] Created new RunspacePool for {key}");
                    return pool;
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[Pool Error] Failed to create pool for {key}: {ex.Message}");
                    throw;
                }
            });
        }

        private WSManConnectionInfo CreateConnectionInfo(string hostname, string username, string password, bool useSsl, int port)
        {
            var securePassword = new SecureString();
            foreach (char c in password) { securePassword.AppendChar(c); }
            securePassword.MakeReadOnly();

            var credential = new PSCredential(username, securePassword);
            var scheme = useSsl ? "https" : "http";
            var uri = new Uri($"{scheme}://{hostname}:{port}/wsman");

            var connectionInfo = new WSManConnectionInfo(uri, "http://schemas.microsoft.com/powershell/Microsoft.PowerShell", credential)
            {
                AuthenticationMechanism = AuthenticationMechanism.Negotiate,
                SkipCACheck = true,
                SkipCNCheck = true,
                SkipRevocationCheck = true,
                OperationTimeout = 60 * 1000,
                OpenTimeout = 15 * 1000,
                IdleTimeout = 10 * 60 * 1000,
                // MaxEnvelopeSizeKB 제거됨 (오류 원인)
            };

            return connectionInfo;
        }

        public void DisposeAll()
        {
            foreach (var pool in _pools.Values)
            {
                try { pool.Close(); pool.Dispose(); } catch { }
            }
            _pools.Clear();
        }
    }
}