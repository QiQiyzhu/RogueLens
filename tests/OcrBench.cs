// Built with desktop/Reader.cs.  Only a synthetic in-memory Bitmap is passed
// to Read.  No screen, window, clipboard, image file, or network inputs.
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Text;
using System.IO;
using System.Text;
using System.Web.Script.Serialization;

internal static class OcrBench {
    sealed class Style {
        public readonly int Title, Body;
        public readonly Color Background, Foreground;
        public Style(int title, int body, int bg, int fg) {
            Title = title; Body = body;
            Background = Color.FromArgb(255, Color.FromArgb(bg));
            Foreground = Color.FromArgb(255, Color.FromArgb(fg));
        }
    }
    static readonly Style[] Styles = {
        new Style(34, 26, 0x162b39, 0xf7fbfc),
        new Style(25, 20, 0xf3f2ed, 0x232c34),
        new Style(17, 14, 0x272d39, 0xc9d1dc)
    };

    static Bitmap Panel(Style s, string[] lines) {
        const string face = "Microsoft YaHei";
        int gap = s.Body + 13, left = 22, top = 13;
        var b = new Bitmap(2 * left + 21 * s.Body, 2 * top + s.Title + 17 + gap * (lines.Length - 1));
        using (Graphics g = Graphics.FromImage(b))
        using (Brush ink = new SolidBrush(s.Foreground))
        using (Font title = new Font(face, s.Title, FontStyle.Bold, GraphicsUnit.Pixel))
        using (Font body = new Font(face, s.Body, FontStyle.Regular, GraphicsUnit.Pixel)) {
            if (!String.Equals(body.FontFamily.GetName(1033), face, StringComparison.OrdinalIgnoreCase))
                throw new InvalidOperationException("Microsoft YaHei is required for reproducibility.");
            g.Clear(s.Background);
            g.TextRenderingHint = TextRenderingHint.AntiAliasGridFit;
            for (int i = 0; i < lines.Length; i++) {
                Font font = i == 1 ? title : body;
                if (g.MeasureString(lines[i], font).Width + left > b.Width)
                    throw new InvalidOperationException("Synthetic panel would truncate text.");
                g.DrawString(lines[i], font, ink, left, top);
                top += i == 1 ? s.Title + 17 : gap;
            }
        }
        return b;
    }

    [STAThread] static int Main() {
        try { return Run(); }
        catch (Exception err) {
            using (var sink = new StreamWriter(Console.OpenStandardError(), new UTF8Encoding(false)))
                sink.WriteLine(err.GetType().Name + ": " + err.Message);
            return 1;
        }
    }
    static int Run() {
        if (!Reader.HasChinese()) {
            Console.Error.WriteLine("Install Windows OCR for zh-Hans-CN before testing.");
            return 2;
        }
        var json = new JavaScriptSerializer();
        var input = new StreamReader(Console.OpenStandardInput(), Encoding.UTF8);
        var cases = json.Deserialize<string[][]>(input.ReadToEnd());
        var observations = new List<object>();
        foreach (Style style in Styles) {
            foreach (string[] lines in cases) {
                using (var panel = Panel(style, lines)) {
                    var clock = Stopwatch.StartNew();
                    var text = Reader.Read(panel).GetAwaiter().GetResult();
                    clock.Stop();
                    observations.Add(new { title = style.Title, body = style.Body,
                        text = text, ms = clock.Elapsed.TotalMilliseconds });
                }
            }
        }
        // Parent Node process evaluates the production detector in memory.
        using (var sink = new StreamWriter(Console.OpenStandardOutput(), new UTF8Encoding(false)))
            sink.Write(json.Serialize(observations));
        return 0;
    }
}
