using System;
using System.Runtime.InteropServices;
using System.Text;

namespace HyperVAgent.Services
{
    public class CredentialManager
    {
        #region Win32 API

        [DllImport("advapi32.dll", EntryPoint = "CredWriteW", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CredWrite([In] ref CREDENTIAL userCredential, [In] uint flags);

        [DllImport("advapi32.dll", EntryPoint = "CredDeleteW", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CredDelete([In] string target, [In] int type, [In] int flags);

        [DllImport("advapi32.dll", EntryPoint = "CredReadW", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern bool CredRead([In] string target, [In] int type, [In] int flags, out IntPtr credential);

        [DllImport("advapi32.dll", SetLastError = true)]
        private static extern bool CredFree([In] IntPtr buffer);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct CREDENTIAL
        {
            public uint Flags;
            public uint Type;
            public string TargetName;
            public string Comment;
            public System.Runtime.InteropServices.ComTypes.FILETIME LastWritten;
            public uint CredentialBlobSize;
            public IntPtr CredentialBlob;
            public uint Persist;
            public uint AttributeCount;
            public IntPtr Attributes;
            public string TargetAlias;
            public string UserName;
        }

        private const uint CRED_TYPE_GENERIC = 1;
        private const uint CRED_TYPE_DOMAIN_PASSWORD = 2;
        private const uint CRED_PERSIST_LOCAL_MACHINE = 2;
        private const uint CRED_PERSIST_ENTERPRISE = 3;

        #endregion

        /// <summary>
        /// 자격 증명 저장
        /// </summary>
        public bool SaveCredential(string target, string username, string password)
        {
            try
            {
                var passwordBytes = Encoding.Unicode.GetBytes(password);
                var passwordPtr = Marshal.AllocHGlobal(passwordBytes.Length);
                Marshal.Copy(passwordBytes, 0, passwordPtr, passwordBytes.Length);

                try
                {
                    var credential = new CREDENTIAL
                    {
                        Flags = 0,
                        Type = CRED_TYPE_DOMAIN_PASSWORD,
                        TargetName = target,
                        Comment = "HyperV Portal Agent",
                        CredentialBlobSize = (uint)passwordBytes.Length,
                        CredentialBlob = passwordPtr,
                        Persist = CRED_PERSIST_LOCAL_MACHINE,
                        UserName = username
                    };

                    var result = CredWrite(ref credential, 0);
                    
                    if (result)
                    {
                        Logger.Info($"자격 증명 저장됨: {target}");
                    }
                    else
                    {
                        var error = Marshal.GetLastWin32Error();
                        Logger.Error($"자격 증명 저장 실패: {target}, 오류 코드: {error}");
                    }

                    return result;
                }
                finally
                {
                    Marshal.FreeHGlobal(passwordPtr);
                }
            }
            catch (Exception ex)
            {
                Logger.Error("자격 증명 저장 예외", ex);
                return false;
            }
        }

        /// <summary>
        /// 자격 증명 삭제
        /// </summary>
        public bool DeleteCredential(string target)
        {
            try
            {
                var result = CredDelete(target, (int)CRED_TYPE_DOMAIN_PASSWORD, 0);
                
                if (result)
                {
                    Logger.Info($"자격 증명 삭제됨: {target}");
                }
                else
                {
                    // Generic 타입으로도 시도
                    result = CredDelete(target, (int)CRED_TYPE_GENERIC, 0);
                    if (!result)
                    {
                        var error = Marshal.GetLastWin32Error();
                        Logger.Warning($"자격 증명 삭제 실패: {target}, 오류 코드: {error}");
                    }
                }

                return result;
            }
            catch (Exception ex)
            {
                Logger.Error("자격 증명 삭제 예외", ex);
                return false;
            }
        }

        /// <summary>
        /// 자격 증명 존재 여부 확인
        /// </summary>
        public bool CredentialExists(string target)
        {
            try
            {
                if (CredRead(target, (int)CRED_TYPE_DOMAIN_PASSWORD, 0, out var credPtr))
                {
                    CredFree(credPtr);
                    return true;
                }

                if (CredRead(target, (int)CRED_TYPE_GENERIC, 0, out credPtr))
                {
                    CredFree(credPtr);
                    return true;
                }

                return false;
            }
            catch
            {
                return false;
            }
        }

        /// <summary>
        /// cmdkey를 사용한 자격 증명 저장 (대체 방법)
        /// </summary>
        public bool SaveCredentialWithCmdKey(string target, string username, string password)
        {
            try
            {
                var startInfo = new System.Diagnostics.ProcessStartInfo
                {
                    FileName = "cmdkey.exe",
                    Arguments = $"/generic:{target} /user:{username} /pass:{password}",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };

                using var process = System.Diagnostics.Process.Start(startInfo);
                process?.WaitForExit(5000);

                var success = process?.ExitCode == 0;
                if (success)
                {
                    Logger.Info($"cmdkey로 자격 증명 저장됨: {target}");
                }
                else
                {
                    Logger.Warning($"cmdkey 자격 증명 저장 실패: {target}");
                }

                return success;
            }
            catch (Exception ex)
            {
                Logger.Error("cmdkey 자격 증명 저장 예외", ex);
                return false;
            }
        }

        /// <summary>
        /// cmdkey를 사용한 자격 증명 삭제 (대체 방법)
        /// </summary>
        public bool DeleteCredentialWithCmdKey(string target)
        {
            try
            {
                var startInfo = new System.Diagnostics.ProcessStartInfo
                {
                    FileName = "cmdkey.exe",
                    Arguments = $"/delete:{target}",
                    UseShellExecute = false,
                    CreateNoWindow = true,
                    RedirectStandardOutput = true,
                    RedirectStandardError = true
                };

                using var process = System.Diagnostics.Process.Start(startInfo);
                process?.WaitForExit(5000);

                return process?.ExitCode == 0;
            }
            catch (Exception ex)
            {
                Logger.Error("cmdkey 자격 증명 삭제 예외", ex);
                return false;
            }
        }
    }
}
