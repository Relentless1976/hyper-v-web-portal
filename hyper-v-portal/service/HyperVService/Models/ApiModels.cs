using System.Collections.Generic;

namespace HyperVService.Models
{
    // 공통 API 응답
    public class ApiResponse<T>
    {
        public bool Success { get; set; }
        public string Message { get; set; } = "";
        public T? Data { get; set; }

        public static ApiResponse<T> Ok(T data, string message = "Success")
        {
            return new ApiResponse<T> { Success = true, Message = message, Data = data };
        }

        // [이름 변경] Fail -> Error
        public static ApiResponse<T> Error(string message)
        {
            return new ApiResponse<T> { Success = false, Message = message };
        }
    }

    public class ApiResponse
    {
        public bool Success { get; set; }
        public string Message { get; set; } = "";

        public static ApiResponse Ok(string message = "Success")
        {
            return new ApiResponse { Success = true, Message = message };
        }

        // [이름 변경] Fail -> Error
        public static ApiResponse Error(string message)
        {
            return new ApiResponse { Success = false, Message = message };
        }
    }

    // 서버 등록 요청
    public class RegisterServerRequest
    {
        public int ServerId { get; set; }
        public ServerConfig Config { get; set; } = new();
    }

    // VM 작업 요청
    public class VmActionRequest
    {
        public int ServerId { get; set; }
        public string VmId { get; set; } = "";
    }

    // 스냅샷 생성 요청
    public class CreateSnapshotRequest
    {
        public int ServerId { get; set; }
        public string VmId { get; set; } = "";
        public string Name { get; set; } = "";
    }

    // 스냅샷 작업 요청
    public class SnapshotActionRequest
    {
        public int ServerId { get; set; }
        public string VmId { get; set; } = "";
        public string SnapshotId { get; set; } = "";
    }

    // 연결 테스트 결과
    public class ConnectionTestResult
    {
        public bool Connected { get; set; }
        public string Message { get; set; } = "";
    }
    
    // VM 네트워크 정보
    public class VmNetworkInfo
    {
        public string Ip { get; set; } = "";
        public int Port { get; set; }
    }
}