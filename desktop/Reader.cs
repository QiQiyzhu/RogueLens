using System;
using System.Drawing;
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
            return b;
        } catch {b.Dispose();throw;}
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
