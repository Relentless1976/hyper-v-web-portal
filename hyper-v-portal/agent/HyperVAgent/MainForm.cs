using System;
using System.Drawing;
using System.Windows.Forms;
using System.Threading.Tasks;
using Microsoft.Win32;
using HyperVAgent.Services;

namespace HyperVAgent
{
    public partial class MainForm : Form
    {
        private NotifyIcon _trayIcon = null!;
        private ContextMenuStrip _trayMenu = null!;
        private LocalHttpServer _httpServer = null!;
        private AutoUpdateService? _updateService;
        private readonly AppSettings _settings;
        private ToolStripMenuItem _statusMenuItem = null!;
        private ToolStripMenuItem _versionMenuItem = null!;
        private ToolStripMenuItem _autoStartMenuItem = null!;
        private ToolStripMenuItem _checkUpdateMenuItem = null!;

        public MainForm()
        {
            _settings = AppSettings.Load();
            InitializeComponent();
            InitializeTrayIcon();
            StartServices();
        }

        private void InitializeComponent()
        {
            this.SuspendLayout();
            this.AutoScaleDimensions = new SizeF(7F, 15F);
            this.AutoScaleMode = AutoScaleMode.Font;
            this.ClientSize = new Size(400, 200);
            this.FormBorderStyle = FormBorderStyle.FixedSingle;
            this.MaximizeBox = false;
            this.Name = "MainForm";
            this.StartPosition = FormStartPosition.CenterScreen;
            this.Text = "Hyper-V Portal Agent";
            this.ShowInTaskbar = false;
            this.WindowState = FormWindowState.Minimized;
            this.ResumeLayout(false);
        }

        private void InitializeTrayIcon()
        {
            _trayMenu = new ContextMenuStrip();
            
            _statusMenuItem = new ToolStripMenuItem("상태: 시작 중...");
            _statusMenuItem.Enabled = false;
            _trayMenu.Items.Add(_statusMenuItem);
            
            _versionMenuItem = new ToolStripMenuItem($"버전: {AutoUpdateService.CurrentVersion}");
            _versionMenuItem.Enabled = false;
            _trayMenu.Items.Add(_versionMenuItem);
            
            _trayMenu.Items.Add(new ToolStripSeparator());
            
            _checkUpdateMenuItem = new ToolStripMenuItem("업데이트 확인", null, OnCheckUpdate);
            _trayMenu.Items.Add(_checkUpdateMenuItem);
            
            _autoStartMenuItem = new ToolStripMenuItem("Windows 시작 시 자동 실행");
            _autoStartMenuItem.CheckOnClick = true;
            _autoStartMenuItem.Checked = IsAutoStartEnabled();
            _autoStartMenuItem.Click += OnAutoStartToggle;
            _trayMenu.Items.Add(_autoStartMenuItem);
            
            _trayMenu.Items.Add(new ToolStripSeparator());
            
            var exitItem = new ToolStripMenuItem("종료", null, OnExit);
            _trayMenu.Items.Add(exitItem);

            _trayIcon = new NotifyIcon
            {
                Icon = CreateDefaultIcon(),
                Text = $"Hyper-V Portal Agent v{AutoUpdateService.CurrentVersion}",
                ContextMenuStrip = _trayMenu,
                Visible = true
            };
        }

        private Icon CreateDefaultIcon()
        {
            var bitmap = new Bitmap(32, 32);
            using (var g = Graphics.FromImage(bitmap))
            {
                g.Clear(Color.Transparent);
                using (var brush = new SolidBrush(Color.FromArgb(99, 102, 241)))
                {
                    g.FillEllipse(brush, 2, 2, 28, 28);
                }
                using (var pen = new Pen(Color.White, 2))
                {
                    g.DrawLine(pen, 8, 12, 16, 22);
                    g.DrawLine(pen, 16, 22, 24, 8);
                }
            }
            return Icon.FromHandle(bitmap.GetHicon());
        }

        private async void StartServices()
        {
            try
            {
                // HTTP 서버 시작
                _httpServer = new LocalHttpServer(_settings.Agent.Port);
                await _httpServer.StartAsync();
                
                UpdateStatus("실행 중");
                ShowBalloonTip("Hyper-V Agent", "VM 접속 준비 완료");
                
                // 자동 업데이트 서비스 시작
                _updateService = new AutoUpdateService(
                    _settings.ApiServer.BaseUrl,
                    _settings.Agent.AutoUpdate,
                    _settings.Agent.UpdateCheckInterval
                );
                _updateService.UpdateAvailable += OnUpdateAvailable;
                _updateService.StartPeriodicCheck();
                
                // 첫 실행 시 자동 시작 활성화
                if (!IsAutoStartEnabled() && _settings.Agent.AutoStart)
                {
                    SetAutoStart(true);
                    _autoStartMenuItem.Checked = true;
                }
            }
            catch (Exception ex)
            {
                UpdateStatus($"오류: {ex.Message}");
                ShowBalloonTip("오류", ex.Message, ToolTipIcon.Error);
            }
        }

        private void OnUpdateAvailable(object? sender, UpdateAvailableEventArgs e)
        {
            if (InvokeRequired)
            {
                Invoke(new Action(() => OnUpdateAvailable(sender, e)));
                return;
            }

            ShowBalloonTip("업데이트 알림", 
                $"새 버전 {e.NewVersion}이 있습니다.\n메뉴에서 '업데이트 확인'을 클릭하세요.");
            
            _checkUpdateMenuItem.Text = $"업데이트 확인 (새 버전: {e.NewVersion})";
            _checkUpdateMenuItem.ForeColor = Color.Red;
        }

        private async void OnCheckUpdate(object? sender, EventArgs e)
        {
            if (_updateService == null) return;

            _checkUpdateMenuItem.Enabled = false;
            _checkUpdateMenuItem.Text = "확인 중...";

            try
            {
                var result = await _updateService.CheckForUpdatesAsync();

                if (result.HasUpdate)
                {
                    var dialogResult = MessageBox.Show(
                        $"새 버전 {result.NewVersion}이 있습니다.\n\n{result.ReleaseNotes}\n\n지금 업데이트하시겠습니까?",
                        "업데이트 확인",
                        MessageBoxButtons.YesNo,
                        MessageBoxIcon.Information
                    );

                    if (dialogResult == DialogResult.Yes && !string.IsNullOrEmpty(result.DownloadUrl))
                    {
                        ShowBalloonTip("업데이트", "업데이트를 다운로드 중입니다...");
                        var success = await _updateService.DownloadAndInstallUpdateAsync(result.DownloadUrl);
                        
                        if (success)
                        {
                            Application.Exit();
                        }
                        else
                        {
                            MessageBox.Show("업데이트 설치에 실패했습니다.", "오류",
                                MessageBoxButtons.OK, MessageBoxIcon.Error);
                        }
                    }
                }
                else
                {
                    MessageBox.Show("현재 최신 버전입니다.", "업데이트 확인",
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show($"업데이트 확인 실패: {ex.Message}", "오류",
                    MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                _checkUpdateMenuItem.Enabled = true;
                _checkUpdateMenuItem.Text = "업데이트 확인";
                _checkUpdateMenuItem.ForeColor = SystemColors.ControlText;
            }
        }

        private void UpdateStatus(string status)
        {
            if (_statusMenuItem != null)
            {
                if (InvokeRequired)
                {
                    Invoke(new Action(() => _statusMenuItem.Text = $"상태: {status}"));
                }
                else
                {
                    _statusMenuItem.Text = $"상태: {status}";
                }
            }
        }

        private void ShowBalloonTip(string title, string text, ToolTipIcon icon = ToolTipIcon.Info)
        {
            _trayIcon?.ShowBalloonTip(3000, title, text, icon);
        }

        private bool IsAutoStartEnabled()
        {
            try
            {
                using var key = Registry.CurrentUser.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Run", false);
                return key?.GetValue("HyperVAgent") != null;
            }
            catch
            {
                return false;
            }
        }

        private void SetAutoStart(bool enable)
        {
            try
            {
                using var key = Registry.CurrentUser.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\Run", true);
                if (key != null)
                {
                    if (enable)
                    {
                        key.SetValue("HyperVAgent", Application.ExecutablePath);
                    }
                    else
                    {
                        key.DeleteValue("HyperVAgent", false);
                    }
                }
                _settings.Agent.AutoStart = enable;
                _settings.Save();
            }
            catch (Exception ex)
            {
                MessageBox.Show($"자동 시작 설정 실패: {ex.Message}", "오류",
                    MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
        }

        private void OnAutoStartToggle(object? sender, EventArgs e)
        {
            SetAutoStart(_autoStartMenuItem.Checked);
        }

        private void OnExit(object? sender, EventArgs e)
        {
            var result = MessageBox.Show("Hyper-V Agent를 종료하시겠습니까?", "종료 확인",
                MessageBoxButtons.YesNo, MessageBoxIcon.Question);
            
            if (result == DialogResult.Yes)
            {
                _updateService?.Stop();
                _httpServer?.Stop();
                _trayIcon.Visible = false;
                Application.Exit();
            }
        }

        protected override void OnFormClosing(FormClosingEventArgs e)
        {
            if (e.CloseReason == CloseReason.UserClosing)
            {
                e.Cancel = true;
                this.Hide();
            }
            base.OnFormClosing(e);
        }

        protected override void OnLoad(EventArgs e)
        {
            base.OnLoad(e);
            this.Hide();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _updateService?.Stop();
                _trayIcon?.Dispose();
                _trayMenu?.Dispose();
                _httpServer?.Stop();
            }
            base.Dispose(disposing);
        }
    }
}
