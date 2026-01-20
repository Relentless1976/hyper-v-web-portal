using HyperVService.Services;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Configuration;
using Microsoft.Extensions.Logging.EventLog;

IHost host = Host.CreateDefaultBuilder(args)
    // [핵심] 이 줄이 있어야 윈도우 서비스로 동작하며 1053 오류가 발생하지 않습니다.
    .UseWindowsService(options =>
    {
        options.ServiceName = "Hyper-V Management Service";
    })
    .ConfigureServices((hostContext, services) =>
    {
        // 1. 캐시 서비스
        services.AddMemoryCache();

        // 2. 핵심 서비스
        services.AddSingleton<SessionManager>();
        services.AddSingleton<IHyperVManager, HyperVManager>();
        
        // 3. API 서비스 (BackgroundService)
        services.AddHostedService<HttpApiService>();

        // 4. 로깅 설정 (Windows 이벤트 로그에 기록)
        LoggerProviderOptions.RegisterProviderOptions<EventLogSettings, EventLogLoggerProvider>(services);
    })
    .ConfigureLogging((context, logging) =>
    {
        // 로깅 설정
        logging.AddConfiguration(context.Configuration.GetSection("Logging"));
        logging.AddConsole();
        logging.AddDebug();
        logging.AddEventLog(settings => 
        {
            settings.SourceName = "HyperVService";
        });
    })
    .Build();

await host.RunAsync();