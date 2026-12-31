using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

// No external handles or input files. A synthetic control paints normally.
// PrintWindow is called only by the production Reader.Capture implementation.
internal sealed class CaptureBench : Form {
    const int WS_EX_NOACTIVATE = 0x08000000, WS_EX_TOOLWINDOW = 0x80;
    static readonly string[][] Frames = {
        new [] { "紧急作战", "坏邻居", "人偶之家" },
        new [] { "常规作战", "安全检查", "无主的回忆" }
    };
    readonly Rectangle desktop = SystemInformation.VirtualScreen;
    readonly uint self = (uint)Process.GetCurrentProcess().Id;
    int frame;

    CaptureBench() {
        ShowInTaskbar = false;
        FormBorderStyle = FormBorderStyle.None;
        AutoScaleMode = AutoScaleMode.None;
        StartPosition = FormStartPosition.Manual;
        // Off the left edge even on multi-monitor desktops with negative origins.
        Bounds = new Rectangle(desktop.Left - 1100, desktop.Top - 700, 720, 240);
    }
    protected override bool ShowWithoutActivation { get { return true; } }
    protected override CreateParams CreateParams {
        get {
            var p = base.CreateParams;
            p.ExStyle |= WS_EX_NOACTIVATE | WS_EX_TOOLWINDOW;
            return p;
        }
    }
    protected override void OnPaint(PaintEventArgs e) {
        Graphics g = e.Graphics;
        g.Clear(Color.FromArgb(24, 29, 42));
        g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
        // Moving marker detects stale frames independently of OCR.
        g.FillRectangle(Brushes.White, 640, 20 + frame * 100, 32, 32);
        using (var font = new Font("Microsoft YaHei", 36, GraphicsUnit.Pixel)) {
            for (int i = 0; i < Frames[frame].Length; ++i)
                g.DrawString(Frames[frame][i], font, Brushes.White, 38, 14 + i * 68);
        }
    }
    void VerifyOwnWindow() {
        if (IsDisposed || !IsHandleCreated || Reader.Owner(Handle) != self ||
            desktop.IntersectsWith(Bounds))
            throw new InvalidOperationException("Off-screen test-window ownership check failed.");
    }
    void ExpectRejected(uint pid) {
        VerifyOwnWindow();
        try { using (Reader.Capture(Handle, pid)) {} }
        catch (InvalidOperationException) { return; }
        throw new InvalidOperationException("Reader accepted an invalid capture request.");
    }
    void Run() {
        var clock = Stopwatch.StartNew();
        IntPtr own = Handle; // Force creation while still hidden.
        VerifyOwnWindow();
        if (Reader.IsWindowVisible(own)) throw new InvalidOperationException("Unexpected visible state.");
        ExpectRejected(self);
        // Reader requires WS_VISIBLE. No taskbar entry, activation or on-screen pixels.
        Show();
        try {
            VerifyOwnWindow();
            ExpectRejected(self + 1);
            for (frame = 0; frame < Frames.Length; ++frame) {
                Refresh();
                VerifyOwnWindow();
                var timer = Stopwatch.StartNew();
                using (var bitmap = Reader.Capture(Handle, self)) {
                    long capture = timer.ElapsedMilliseconds;
                    if (bitmap.Width != ClientSize.Width || bitmap.Height != ClientSize.Height ||
                        bitmap.GetPixel(655, 35 + frame * 100).R < 230 ||
                        bitmap.GetPixel(655, 135 - frame * 100).R > 60)
                        throw new InvalidOperationException("Wrong size or stale synthetic frame.");
                    timer.Restart();
                    // Keep asynchronous WinRT continuations off the form thread.
                    var text = Task.Run(() => Reader.Read(bitmap)).GetAwaiter().GetResult();
                    string compact = Regex.Replace(text, @"\s", "");
                    int hits = 0;
                    foreach (string label in Frames[frame])
                        if (compact.Contains(label)) hits++;
                    Console.WriteLine("frame={0} marker=1 labels={1}/3 capture_ms={2} ocr_ms={3}",
                        frame + 1, hits, capture, timer.ElapsedMilliseconds);
                    if (hits != 3)
                        throw new InvalidOperationException("Synthetic OCR miss: " + compact);
                }
            }
        } finally { Hide(); }
        Console.WriteLine("frames=2 guards=2 elapsed_ms={0}", clock.ElapsedMilliseconds);
    }
    [STAThread] static int Main() {
        try {
            if (!Reader.HasChinese()) throw new InvalidOperationException("Missing zh-Hans-CN OCR.");
            using (var form = new CaptureBench()) form.Run();
            return 0;
        } catch (Exception ex) {
            Console.Error.WriteLine(ex.Message);
            return 1;
        }
    }
}
