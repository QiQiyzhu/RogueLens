using System;
using System.Drawing;
using System.IO;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Threading.Tasks;
using Windows.Media.Ocr;
using Windows.Globalization;
using Windows.Graphics.Imaging;
using Pixel = System.Drawing.Imaging.PixelFormat;

internal static class Reader {
    [StructLayout(LayoutKind.Sequential)] struct Rect {public int left,top,right,bottom;}
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr h,out Rect rect);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr h);
    [DllImport("user32.dll")] static extern bool PrintWindow(IntPtr h,IntPtr dc,uint flags);
    [DllImport("user32.dll")] internal static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] internal static extern uint GetWindowThreadProcessId(IntPtr h,out uint pid);
    internal static uint Owner(IntPtr h){uint p;GetWindowThreadProcessId(h,out p);return p;}
    internal static bool HasChinese(){return OcrEngine.IsLanguageSupported(new Language("zh-Hans-CN"));}
    // Ask the selected window to paint itself. Never fall back to reading the full desktop.
    internal static Bitmap Capture(IntPtr hwnd, uint pid){
        Rect r;
        if(pid==0 || Owner(hwnd)!=pid || !IsWindowVisible(hwnd) || !GetWindowRect(hwnd,out r))
            throw new InvalidOperationException("窗口已关闭，请重新选择。");
        if(IsIconic(hwnd))throw new InvalidOperationException("请先还原模拟器窗口。");
        int w=r.right-r.left, h=r.bottom-r.top;
        if(w<160||h<100||w>7680||h>4320)throw new InvalidOperationException("窗口尺寸异常，请调整后再试。");
        Bitmap b=new Bitmap(w,h,Pixel.Format32bppRgb);
        try{
            using(Graphics g=Graphics.FromImage(b)){
                IntPtr dc=g.GetHdc();
                try{if(!PrintWindow(hwnd,dc,2))throw new InvalidOperationException("窗口未返回画面，请改用粘贴截图。");}
                finally{g.ReleaseHdc(dc);}
            }
            if(Owner(hwnd)!=pid || !IsWindowVisible(hwnd))throw new InvalidOperationException("窗口已经改变，请重新选择。");
            return b;
        } catch {b.Dispose();throw;}
    }
    internal static string EncodePreview(Bitmap image){
        int lo=255,hi=0;
        for(int y=0;y<image.Height;y+=Math.Max(1,image.Height/60))
            for(int x=0;x<image.Width;x+=Math.Max(1,image.Width/90)){
                var p=image.GetPixel(x,y);
                int value=(p.R+2*p.G+p.B)/4;
                lo=Math.Min(lo,value);hi=Math.Max(hi,value);
            }
        if(hi-lo<10)throw new InvalidOperationException("画面空白或过暗，请检查游戏窗口或粘贴截图。");
        double scale=Math.Min(1,Math.Min(2560.0/image.Width,1600.0/image.Height));
        int w=Math.Max(1,(int)Math.Round(image.Width*scale)),h=Math.Max(1,(int)Math.Round(image.Height*scale));
        using(var output=new Bitmap(w,h,Pixel.Format24bppRgb))
        using(var stream=new MemoryStream())
        using(var options=new EncoderParameters(1)){
            using(Graphics g=Graphics.FromImage(output)){
                // DrawImageUnscaled may honour physical DPI on Windows. A
                // 192 DPI frame then fills only a quarter of a 96 DPI bitmap.
                if(scale!=1)g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.DrawImage(image,new Rectangle(0,0,w,h),0,0,image.Width,image.Height,GraphicsUnit.Pixel);
            }
            options.Param[0]=new EncoderParameter(System.Drawing.Imaging.Encoder.Quality,94L);
            var encoder=ImageCodecInfo.GetImageEncoders().First(c=>c.MimeType=="image/jpeg");
            output.Save(stream,encoder,options);
            if(stream.Length>5800000)throw new InvalidOperationException("画面过大，请裁剪或导入图片。");
            return Convert.ToBase64String(stream.GetBuffer(),0,(int)stream.Length);
        }
    }
    // Look for isolated short text on flat panels. A single bounded pass over
    // the existing pixels produces at most eight strips, never another capture.
    static async Task<string> ReadShortLines(OcrEngine engine, byte[] pixels, int w, int h) {
        var bands = new System.Collections.Generic.List<Rectangle>();
        int last = -1, top = -1, left = w, right = -1;
        for (int y = 0; y <= h; y++) {
            int x0 = w, x1 = -1;
            if (y < h) {
                // Compare against the green channel near both margins. Ignore
                // busy rows, and tolerate a few blank rows within a glyph.
                int row = y * w * 4, background = pixels[row + 4 * 4 + 1];
                if (Math.Abs(background - pixels[row + (w-5)*4 + 1]) <= 28) {
                    for (int x = 4; x < w-4; x++) {
                        if (Math.Abs(pixels[row + x*4 + 1] - background) < 88) continue;
                        x0 = Math.Min(x0, x);
                        x1 = x;
                    }
                }
            }
            if (x1 >= x0) {
                if (top < 0) top = y;
                last = y;
                left = Math.Min(left, x0);
                right = Math.Max(right, x1);
            } else if (top >= 0 && (y == h || y-last > 5)) {
                int height = last + 1 - top, width = right - left + 1;
                if (height >= 16 && height < 180 && width > height*1.3 && width < height*4.6) {
                    bands.Add(new Rectangle(left, top, width, height));
                    if (bands.Count == 8) break;
                }
                top = -1;
                left = w;
                right = -1;
            }
        }
        if (bands.Count == 0) return "";

        // Short two-character titles can fall below the OCR line detector's
        // width threshold. Tile their pixels and require matching readings.
        const int size = 30, gap = 3, pitch = size + 24;
        int widthOut = 3 * (3*size + gap) + 36, heightOut = pitch * bands.Count;
        var panel = new byte[widthOut * heightOut * 4];
        for (int i = 0; i < panel.Length; i++) panel[i] = 255;
        var repeated = new bool[bands.Count];
        for (int n = 0; n < bands.Count; n++) {
            var band = bands[n];
            int span = band.Width * size / band.Height;
            bool dark = pixels[(band.Y*w + 4)*4 + 1] < 128;
            repeated[n] = span < 2.8*size;
            int copies = repeated[n] ? 3 : 1;
            for (int y = 0; y < size; y++) {
                int sy = band.Y + y * band.Height / size;
                for (int x = 0; x < span; x++) {
                    int sx = band.X + x * band.Width / span;
                    int value = pixels[(sy*w + sx)*4 + 1];
                    if (dark ? value <= 113 : value > 140) continue;
                    for (int t = 0; t < copies; t++) {
                        int j = ((n*pitch + 12 + y)*widthOut + 18 + t*(span+gap) + x)*4;
                        panel[j] = panel[j+1] = panel[j+2] = 0;
                    }
                }
            }
        }
        var extra = new System.Text.StringBuilder();
        using (var crop = SoftwareBitmap.CreateCopyFromBuffer(panel.AsBuffer(),
                BitmapPixelFormat.Bgra8, widthOut, heightOut, BitmapAlphaMode.Ignore)) {
            var result = await engine.RecognizeAsync(crop);
            foreach (var line in result.Lines) {
                if (line.Words.Count == 0) continue;
                int n = (int)(line.Words[0].BoundingRect.Y / pitch);
                if (n < 0 || n >= bands.Count) continue;
                string s = line.Text.Replace(" ", "");
                if (repeated[n]) {
                    if (s.Length == 6 && s.Substring(0,2) == s.Substring(2,2) &&
                        s.Substring(0,2) == s.Substring(4,2)) extra.AppendLine(s.Substring(0,2));
                } else if (s.Length >= 3 && s.Length <= 5) extra.AppendLine(s);
            }
        }
        return extra.ToString();
    }
    internal static async Task<string> Read(Bitmap src){
        var engine=OcrEngine.TryCreateFromLanguage(new Language("zh-Hans-CN"));
        if(engine==null)throw new InvalidOperationException("请在 Windows 可选功能中安装简体中文 OCR，或改用手动搜索。");
        int max=(int)Math.Min(OcrEngine.MaxImageDimension,2304u);
        double scale=Math.Min(2.0,max/(double)Math.Max(src.Width,src.Height));
        int w=Math.Max(40,(int)(src.Width*scale)),h=Math.Max(40,(int)(src.Height*scale));
        byte[] buf=new byte[w*h*4];
        using(var b=new Bitmap(w,h,Pixel.Format32bppArgb)){
            using(var g=Graphics.FromImage(b)){
                g.InterpolationMode=InterpolationMode.HighQualityBicubic;
                g.DrawImage(src,new Rectangle(0,0,w,h));
            }
            var raw=b.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadOnly,Pixel.Format32bppArgb);
            try{Marshal.Copy(raw.Scan0,buf,0,buf.Length);}finally{b.UnlockBits(raw);}
        }
        int hi=0,lo=255;
        for(int i=0;i<buf.Length;i+=4){
            int v=(buf[i]*1+buf[i+1]*5+buf[i+2]*2)>>3;
            hi=Math.Max(v,hi);lo=Math.Min(v,lo);buf[i+3]=255;
        }
        if(hi-lo<12) throw new InvalidOperationException("收到单色画面。请用系统截图后在助手按 Ctrl+V。");
        string text;
        using(var f=SoftwareBitmap.CreateCopyFromBuffer(buf.AsBuffer(),BitmapPixelFormat.Bgra8,w,h,BitmapAlphaMode.Ignore)){
            var res=await engine.RecognizeAsync(f);
            text=String.Join("\n",res.Lines.Select(line=>line.Text));
        }
        var extra = await ReadShortLines(engine, buf, w, h);
        if (extra.Length > 0) text += "\n" + extra;
        // High contrast inverse pass preserves white stage titles on patterned backgrounds.
        for(int i=0;i<buf.Length;i+=4){
            int gray=(buf[i]+buf[i+1]*5+buf[i+2]*2)>>3;
            buf[i]=buf[i+1]=buf[i+2]=(byte)Math.Max(0,Math.Min(255,(210-gray)*3));
        }
        using(var f=SoftwareBitmap.CreateCopyFromBuffer(buf.AsBuffer(),BitmapPixelFormat.Bgra8,w,h,BitmapAlphaMode.Ignore)){
            var res=await engine.RecognizeAsync(f);
            return text+"\n"+String.Join("\n",res.Lines.Select(line=>line.Text));
        }
    }
}
