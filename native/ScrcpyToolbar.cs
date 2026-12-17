using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;
using System.Windows.Forms;

namespace ScrcpyToolbar
{
    static class Native
    {
        public const uint EVENT_SYSTEM_FOREGROUND = 0x0003;
        public const uint EVENT_SYSTEM_MINIMIZESTART = 0x0016;
        public const uint EVENT_SYSTEM_MINIMIZEEND = 0x0017;
        public const uint EVENT_OBJECT_LOCATIONCHANGE = 0x800B;
        public const uint WINEVENT_OUTOFCONTEXT = 0x0000;
        public const int DWMWA_EXTENDED_FRAME_BOUNDS = 9;
        public const int GWLP_HWNDPARENT = -8;
        public const uint SWP_NOSIZE = 0x0001;
        public const uint SWP_NOMOVE = 0x0002;
        public const uint SWP_NOACTIVATE = 0x0010;
        public static readonly IntPtr HWND_TOP = IntPtr.Zero;
        public static readonly IntPtr DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2 = new IntPtr(-4);

        public delegate void WinEventDelegate(
            IntPtr hWinEventHook, uint eventType, IntPtr hwnd,
            int idObject, int idChild, uint dwEventThread, uint dwmsEventTime);

        [DllImport("user32.dll")]
        public static extern IntPtr SetWinEventHook(
            uint eventMin, uint eventMax, IntPtr hmodWinEventProc,
            WinEventDelegate lpfnWinEventProc, uint idProcess, uint idThread, uint dwFlags);

        [DllImport("user32.dll")]
        public static extern bool UnhookWinEvent(IntPtr hWinEventHook);

        [DllImport("user32.dll")]
        public static extern bool GetWindowRect(IntPtr hWnd, out RECT lpRect);

        [DllImport("dwmapi.dll")]
        public static extern int DwmGetWindowAttribute(
            IntPtr hwnd, int dwAttribute, out RECT pvAttribute, int cbAttribute);

        [DllImport("user32.dll")]
        public static extern bool IsIconic(IntPtr hWnd);

        [DllImport("user32.dll")]
        public static extern bool SetWindowPos(
            IntPtr hWnd, IntPtr hWndInsertAfter, int X, int Y, int cx, int cy, uint uFlags);

        [DllImport("user32.dll")]
        public static extern bool SetProcessDpiAwarenessContext(IntPtr value);

        [DllImport("user32.dll")]
        public static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("gdi32.dll")]
        public static extern IntPtr CreateRoundRectRgn(
            int nLeftRect, int nTopRect, int nRightRect, int nBottomRect,
            int nWidthEllipse, int nHeightEllipse);

        [DllImport("user32.dll", EntryPoint = "SetWindowLongPtr")]
        private static extern IntPtr SetWindowLongPtr64(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        [DllImport("user32.dll", EntryPoint = "SetWindowLong")]
        private static extern IntPtr SetWindowLong32(IntPtr hWnd, int nIndex, IntPtr dwNewLong);

        public static void SetOwner(IntPtr hwnd, IntPtr ownerHwnd)
        {
            if (IntPtr.Size == 8)
                SetWindowLongPtr64(hwnd, GWLP_HWNDPARENT, ownerHwnd);
            else
                SetWindowLong32(hwnd, GWLP_HWNDPARENT, ownerHwnd);
        }

        [StructLayout(LayoutKind.Sequential)]
        public struct RECT { public int Left, Top, Right, Bottom; }

        public static bool GetVisibleRect(IntPtr hwnd, out RECT rect)
        {
            if (DwmGetWindowAttribute(hwnd, DWMWA_EXTENDED_FRAME_BOUNDS, out rect, Marshal.SizeOf(typeof(RECT))) == 0)
            {
                return true;
            }
            return GetWindowRect(hwnd, out rect);
        }
    }

    public class IconButton : Control
    {
        private readonly Action<Graphics, Rectangle, Color> _drawIcon;
        private bool _hovered;
        private bool _pressed;

        public IconButton(string tooltip, Action<Graphics, Rectangle, Color> drawIcon, ToolTip tip)
        {
            _drawIcon = drawIcon;
            SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.UserPaint | ControlStyles.OptimizedDoubleBuffer, true);
            Size = new Size(28, 28);
            BackColor = Color.FromArgb(45, 45, 48);
            Cursor = Cursors.Hand;
            AccessibleName = tooltip;
            TabStop = true;
            tip.SetToolTip(this, tooltip);

            MouseEnter += (s, e) => { _hovered = true; Invalidate(); };
            MouseLeave += (s, e) => { _hovered = false; _pressed = false; Invalidate(); };
            MouseDown += (s, e) => { _pressed = true; Invalidate(); };
            MouseUp += (s, e) => { _pressed = false; Invalidate(); };
            GotFocus += (s, e) => Invalidate();
            LostFocus += (s, e) => Invalidate();
        }

        protected override void OnKeyDown(KeyEventArgs e)
        {
            base.OnKeyDown(e);
            if (e.KeyCode == Keys.Enter || e.KeyCode == Keys.Space)
            {
                OnClick(EventArgs.Empty);
                e.Handled = true;
            }
        }

        protected override void OnPaint(PaintEventArgs e)
        {
            e.Graphics.SmoothingMode = SmoothingMode.AntiAlias;
            Color bg = _pressed
                ? Color.FromArgb(0, 98, 163)
                : (_hovered ? Color.FromArgb(62, 62, 66) : Color.FromArgb(45, 45, 48));
            using (var b = new SolidBrush(bg))
            {
                e.Graphics.FillRectangle(b, ClientRectangle);
            }
            if (Focused)
            {
                using (var focusPen = new Pen(Color.FromArgb(0, 122, 204), 1f))
                {
                    e.Graphics.DrawRectangle(focusPen, 0, 0, Width - 1, Height - 1);
                }
            }
            var iconRect = new Rectangle((Width - 16) / 2, (Height - 16) / 2, 16, 16);
            _drawIcon(e.Graphics, iconRect, Color.FromArgb(230, 230, 230));
        }
    }

    public class ToolbarForm : Form
    {
        private readonly Process _scrcpyProc;
        private readonly string _position;
        private IntPtr _targetHwnd;
        private IntPtr _hook;
        private IntPtr _fgHook;
        private Native.WinEventDelegate _hookDelegate;
        private Native.WinEventDelegate _fgDelegate;
        private readonly ToolTip _tip = new ToolTip();
        private readonly Panel _statusBar;

        protected override bool ShowWithoutActivation { get { return true; } }

        public ToolbarForm(Process scrcpyProc, string position)
        {
            _scrcpyProc = scrcpyProc;
            _position = (position ?? "right").ToLowerInvariant();

            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            MinimumSize = new Size(1, 1);
            ClientSize = new Size(34, 98);
            ShowInTaskbar = false;
            StartPosition = FormStartPosition.Manual;
            BackColor = Color.FromArgb(30, 30, 32);
            Region = Region.FromHrgn(Native.CreateRoundRectRgn(0, 0, 34, 98, 8, 8));

            var btnShot = new IconButton("Take Screenshot", DrawCamera, _tip) { Location = new Point(3, 3) };
            btnShot.Click += (s, e) => SendCommand("capture");

            var btnFolder = new IconButton("Open Screenshots Folder", DrawFolder, _tip) { Location = new Point(3, 33) };
            btnFolder.Click += (s, e) => SendCommand("openFolder");

            var btnCopy = new IconButton("Copy Latest Screenshot", DrawClipboard, _tip) { Location = new Point(3, 63) };
            btnCopy.Click += (s, e) => SendCommand("copyLatest");

            _statusBar = new Panel
            {
                Location = new Point(5, 93),
                Size = new Size(24, 2),
                BackColor = Color.FromArgb(30, 30, 32),
            };

            Controls.Add(btnShot);
            Controls.Add(btnFolder);
            Controls.Add(btnCopy);
            Controls.Add(_statusBar);

            _scrcpyProc.EnableRaisingEvents = true;
            _scrcpyProc.Exited += (s, e) => SafeClose();

            Load += (s, e) =>
            {
                AttachToWindow();
                StartStdinListener();
            };
            FormClosed += (s, e) =>
            {
                if (_hook != IntPtr.Zero) Native.UnhookWinEvent(_hook);
                if (_fgHook != IntPtr.Zero) Native.UnhookWinEvent(_fgHook);
            };
        }

        private static void DrawCamera(Graphics g, Rectangle r, Color c)
        {
            using (var pen = new Pen(c, 1.4f))
            {
                g.DrawRectangle(pen, r.X + 1, r.Y + 4, 14, 10);
                g.DrawLine(pen, r.X + 5, r.Y + 4, r.X + 6, r.Y + 2);
                g.DrawLine(pen, r.X + 6, r.Y + 2, r.X + 10, r.Y + 2);
                g.DrawLine(pen, r.X + 10, r.Y + 2, r.X + 11, r.Y + 4);
                g.DrawEllipse(pen, r.X + 5, r.Y + 6, 6, 6);
            }
        }

        private static void DrawFolder(Graphics g, Rectangle r, Color c)
        {
            using (var pen = new Pen(c, 1.4f))
            {
                var pts = new[]
                {
                    new Point(r.X + 1, r.Y + 3),
                    new Point(r.X + 6, r.Y + 3),
                    new Point(r.X + 8, r.Y + 5),
                    new Point(r.X + 15, r.Y + 5),
                    new Point(r.X + 15, r.Y + 13),
                    new Point(r.X + 1, r.Y + 13),
                };
                g.DrawPolygon(pen, pts);
            }
        }

        private static void DrawClipboard(Graphics g, Rectangle r, Color c)
        {
            using (var pen = new Pen(c, 1.4f))
            {
                g.DrawRectangle(pen, r.X + 3, r.Y + 3, 10, 12);
                g.DrawRectangle(pen, r.X + 6, r.Y + 1, 4, 3);
                g.DrawLine(pen, r.X + 5, r.Y + 8, r.X + 11, r.Y + 8);
                g.DrawLine(pen, r.X + 5, r.Y + 11, r.X + 11, r.Y + 11);
            }
        }

        private void SendCommand(string action)
        {
            Console.Out.WriteLine("{\"action\":\"" + action + "\"}");
            Console.Out.Flush();
        }

        private void StartStdinListener()
        {
            var t = new Thread(() =>
            {
                try
                {
                    string line;
                    while ((line = Console.In.ReadLine()) != null)
                    {
                        if (line.Contains("\"copyFile\":\""))
                        {
                            int start = line.IndexOf("\"copyFile\":\"", StringComparison.Ordinal) + 12;
                            int end = line.IndexOf("\"", start, StringComparison.Ordinal);
                            if (end > start)
                            {
                                string path = line.Substring(start, end - start).Replace("\\\\", "\\");
                                BeginInvoke((Action)(() => CopyImageToClipboard(path)));
                            }
                        }
                        else if (line.Contains("\"ok\":true"))
                        {
                            BeginInvoke((Action)(() => FlashStatus(Color.FromArgb(56, 138, 52))));
                        }
                        else if (line.Contains("\"ok\":false"))
                        {
                            BeginInvoke((Action)(() => FlashStatus(Color.FromArgb(241, 76, 76))));
                        }
                    }
                }
                catch { }
                SafeClose();
            });
            t.IsBackground = true;
            t.Start();
        }

        private void CopyImageToClipboard(string filePath)
        {
            if (!File.Exists(filePath)) return;
            for (int i = 0; i < 3; i++)
            {
                try
                {
                    using (var fs = new FileStream(filePath, FileMode.Open, FileAccess.Read))
                    using (var img = Image.FromStream(fs))
                    {
                        Clipboard.SetImage(new Bitmap(img));
                    }
                    FlashStatus(Color.FromArgb(56, 138, 52));
                    return;
                }
                catch
                {
                    Thread.Sleep(50);
                }
            }
            FlashStatus(Color.FromArgb(241, 76, 76));
        }

        private void FlashStatus(Color c)
        {
            _statusBar.BackColor = c;
            var t = new System.Windows.Forms.Timer { Interval = 1200 };
            t.Tick += (s, e) =>
            {
                t.Stop();
                t.Dispose();
                if (!IsDisposed) _statusBar.BackColor = Color.FromArgb(30, 30, 32);
            };
            t.Start();
        }

        private void SafeClose()
        {
            if (IsDisposed) return;
            try { BeginInvoke((Action)Close); } catch { }
        }

        private void AttachToWindow()
        {
            for (int i = 0; i < 20 && _targetHwnd == IntPtr.Zero; i++)
            {
                _scrcpyProc.Refresh();
                _targetHwnd = _scrcpyProc.MainWindowHandle;
                if (_targetHwnd == IntPtr.Zero) Thread.Sleep(100);
            }
            if (_targetHwnd != IntPtr.Zero)
            {
                Native.SetOwner(Handle, _targetHwnd);
                SyncPosition();
            }

            _hookDelegate = new Native.WinEventDelegate((hHook, evt, hwnd, idObj, idChild, tid, time) =>
            {
                if (idObj != 0) return;
                if (_targetHwnd == IntPtr.Zero) _targetHwnd = _scrcpyProc.MainWindowHandle;
                if (hwnd == _targetHwnd) SyncPosition();
            });

            _hook = Native.SetWinEventHook(
                Native.EVENT_SYSTEM_MINIMIZESTART,
                Native.EVENT_OBJECT_LOCATIONCHANGE,
                IntPtr.Zero,
                _hookDelegate,
                (uint)_scrcpyProc.Id,
                0,
                Native.WINEVENT_OUTOFCONTEXT);

            _fgDelegate = new Native.WinEventDelegate((hHook, evt, hwnd, idObj, idChild, tid, time) =>
            {
                if (hwnd == _targetHwnd && _targetHwnd != IntPtr.Zero && !IsDisposed && Visible)
                {
                    Native.SetWindowPos(Handle, Native.HWND_TOP, 0, 0, 0, 0,
                        Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
                }
            });

            _fgHook = Native.SetWinEventHook(
                Native.EVENT_SYSTEM_FOREGROUND,
                Native.EVENT_SYSTEM_FOREGROUND,
                IntPtr.Zero,
                _fgDelegate,
                0,
                0,
                Native.WINEVENT_OUTOFCONTEXT);
        }

        private void SyncPosition()
        {
            if (_targetHwnd == IntPtr.Zero || IsDisposed) return;
            if (Native.IsIconic(_targetHwnd))
            {
                if (Visible) Hide();
                return;
            }
            if (!Visible)
            {
                Show();
                Native.SetWindowPos(Handle, Native.HWND_TOP, 0, 0, 0, 0,
                    Native.SWP_NOMOVE | Native.SWP_NOSIZE | Native.SWP_NOACTIVATE);
            }
            Native.RECT r;
            if (Native.GetVisibleRect(_targetHwnd, out r))
            {
                uint dpi = 96;
                try { dpi = Native.GetDpiForWindow(_targetHwnd); } catch { }
                int gap = Math.Max(2, (int)Math.Round(2.0 * dpi / 96.0));
                var screen = Screen.FromHandle(_targetHwnd).WorkingArea;
                int x = _position == "left" ? r.Left - Width - gap : r.Right + gap;
                if (x + Width > screen.Right) x = r.Left - Width - gap;
                if (x < screen.Left) x = r.Right + gap;
                int y = Math.Max(screen.Top, Math.Min(r.Top, screen.Bottom - Height));
                Location = new Point(x, y);
            }
        }
    }

    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            try { Native.SetProcessDpiAwarenessContext(Native.DPI_AWARENESS_CONTEXT_PER_MONITOR_AWARE_V2); } catch { }
            if (args.Length < 1) return;
            int pid;
            if (!int.TryParse(args[0], out pid)) return;
            Process proc;
            try
            {
                proc = Process.GetProcessById(pid);
                if (!proc.ProcessName.ToLowerInvariant().Contains("scrcpy")) return;
            }
            catch { return; }

            string pos = args.Length >= 2 ? args[1] : "right";
            Application.EnableVisualStyles();
            Application.Run(new ToolbarForm(proc, pos));
        }
    }
}
