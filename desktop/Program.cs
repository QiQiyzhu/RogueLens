using System;
using System.IO;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
using System.Collections.Generic;
using System.Linq;
using System.Diagnostics;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
using System.Runtime.InteropServices;
using System.Text;
using System.Reflection;
[assembly: AssemblyTitle("RogueLens")]
[assembly: AssemblyVersion("0.36.0.0")]

sealed class Lens : Form {
    const string Origin="https://roguelens.local";
    readonly WebView2 view=new WebView2();
    readonly JavaScriptSerializer js=new JavaScriptSerializer{MaxJsonLength=8400000};
    readonly Timer ticker=new Timer{Interval=3400};
    readonly string test;
    IntPtr target=IntPtr.Zero;
    uint targetPid;
    bool busy, live;
    Task timedOutCapture;
    int generation,selection;
    readonly Stopwatch previewClock=Stopwatch.StartNew();
    Size oldSize;
    string targetName;
    delegate bool EnumProc(IntPtr handle,IntPtr arg);
    [DllImport("user32.dll")]static extern bool EnumWindows(EnumProc cb,IntPtr arg);
    [DllImport("user32.dll",CharSet=CharSet.Unicode)]static extern int GetWindowText(IntPtr h,StringBuilder buffer,int size);
    [STAThread] static int Main(string[] args){
        Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
        if(args.Length==1 && args[0]=="--test-ocr"){
            try{return Probe().GetAwaiter().GetResult()?0:2;}
            catch(Exception e){Console.Error.WriteLine(e);return 3;}
        }
        using(var app=new Lens(args.Length==2 && args[0]=="--test-ui" ? Path.GetFullPath(args[1]) : null))
            Application.Run(app);
        return Environment.ExitCode;
    }
    static async Task<bool> Probe(){
        using(var b=new Bitmap(1152,648)){
            using(var g=Graphics.FromImage(b)) using(var f=new Font("Microsoft YaHei",30)){
                g.Clear(Color.FromArgb(24,29,42));
                g.DrawString("紧急作战   坏邻居",f,Brushes.White,660,188);
                g.DrawString("人偶之家",f,Brushes.White,704,348);
            }
            byte[] pixels=Convert.FromBase64String(Reader.EncodePreview(b));
            using(var bytes=new MemoryStream(pixels))
            using(var shot=Image.FromStream(bytes)){
                if(shot.Width!=b.Width||shot.Height!=b.Height||pixels[0]!=0xff||pixels[1]!=0xd8)return false;
            }
            using(var hiDpi=new Bitmap(640,360)){
                hiDpi.SetResolution(192,192);
                using(var g=Graphics.FromImage(hiDpi)){
                    g.Clear(Color.Black);
                    g.FillRectangle(Brushes.White,560,280,80,80);
                }
                using(var bytes=new MemoryStream(Convert.FromBase64String(Reader.EncodePreview(hiDpi))))
                using(var resultImage=new Bitmap(bytes)){
                    if(resultImage.GetPixel(602,314).R<225||resultImage.GetPixel(301,157).R>25)return false;
                }
            }
            using(var blank=new Bitmap(600,300)){
                try{Reader.EncodePreview(blank);return false;}catch(InvalidOperationException){}
            }
            var result=(await Reader.Read(b)).Replace(" ","");
            return result.Contains("坏邻居") && result.Contains("紧急作战") && result.Contains("人偶之家");
        }
    }
    Lens(string testPath){
        test=testPath;
        Text="RogueLens   /   岔路    ·    萨卡兹的无终奇语";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(23,27,36);StartPosition=FormStartPosition.CenterScreen;
        MinimumSize=new Size(400,540);
        Size=new Size(Math.Min(1280,Screen.PrimaryScreen.WorkingArea.Width),Math.Min(902,Screen.PrimaryScreen.WorkingArea.Height));
        view.Dock=DockStyle.Fill;view.DefaultBackgroundColor=BackColor;Controls.Add(view);
        Shown+=Start; ticker.Tick+=async(o,e)=>{if(live)await Scan(false);};
        FormClosing+=(o,e)=>{ticker.Stop();generation++;};
    }
    async void Start(object sender,EventArgs args){
        try{
            string profile=test==null?Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"RogueLens","WebView"):test+".profile";
            var env=await CoreWebView2Environment.CreateAsync(null,profile);
            await view.EnsureCoreWebView2Async(env);
            var core=view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.AreDevToolsEnabled=false;core.Settings.IsStatusBarEnabled=false;
            core.Settings.AreDefaultContextMenusEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;core.Settings.IsGeneralAutofillEnabled=false;
            core.SetVirtualHostNameToFolderMapping("roguelens.local",Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"docs"),CoreWebView2HostResourceAccessKind.Deny);
            core.NavigationStarting+=(o,e)=>{if(e.Uri!=Origin+"/index.html"){e.Cancel=true;}else Stop();};
            core.NewWindowRequested+=(o,e)=>{
                e.Handled=true;Uri u;
                if(e.IsUserInitiated && Uri.TryCreate(e.Uri,UriKind.Absolute,out u) && u.Scheme=="https" &&
                   new[]{"prts.wiki","tomimi.dev","github.com","www.bilibili.com"}.Contains(u.Host))
                    Process.Start(new ProcessStartInfo(u.AbsoluteUri){UseShellExecute=true});
            };
            core.PermissionRequested+=(o,e)=>{e.State=CoreWebView2PermissionState.Deny;};
            core.WebMessageReceived+=Message;
            if(test!=null)core.NavigationCompleted+=TestUI;
            core.Navigate(Origin+"/index.html");
        }catch(Exception e){Fail("启动失败，请检查 Edge WebView2 运行时。\n"+e.Message);}
    }
    async void TestUI(object sender,CoreWebView2NavigationCompletedEventArgs e){
        try{
            await Task.Delay(800);
            string check=await view.CoreWebView2.ExecuteScriptAsync("document.body.dataset.ready === 'yes' && document.getElementById('stageName').innerText.length>0");
            if(check!="true")throw new Exception("UI not ready");
            using(var stream=new FileStream(test,FileMode.CreateNew,FileAccess.Write))await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            // A separate WebView profile is used for command-line self tests.
            // Validate the shipped files and the local worker, not only the shell.
            await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const d=document.getElementById('difficulty');d.value='18';d.dispatchEvent(new Event('change',{bubbles:true}));" +
                "document.querySelector('#routes [data-map=plan]').click();" +
                "document.querySelector('#planResult [data-map=sample]').click()})()");
            bool done=false;
            for(int i=0;i<90 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "document.querySelectorAll('#planAnswer .planMove').length>0 && document.querySelectorAll('#routeView .pin').length>0")=="true";
            }
            if(!done)throw new Exception("Route planner unavailable in packaged WebView");
            using(var stream=new FileStream(test+".plan.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            string voyageCheck=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x),click=x=>q(x).click();" +
                "click('[data-map=close]');click('nav [data-screen=voyage]');" +
                "click('[data-trip=start][data-value=practice]');click('[data-trip=begin]');" +
                "click('[data-trip=item][data-value=巴别塔誓言]');click('[data-trip=item][data-value=片瓣]');" +
                "click('[data-trip=item][data-value=阿纳萨羯磨]');" +
                "const f=q('#trip-floor');f.value='5';f.dispatchEvent(new Event('change',{bubbles:true}));" +
                "q('#toast').hidden=true;" +
                "return q('.tripNext').textContent==='朝谒' && q('.tripState').innerText.includes('练习')})()");
            if(voyageCheck!="true")throw new Exception("Itinerary test failed");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".trip.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            string riskCheck=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x),click=x=>q(x).click();" +
                "click('[data-trip=stage][data-value=朝谒]');click('#routes [data-map=open]');" +
                "return q('#intel').innerText.includes('托生莲座')&&document.querySelectorAll('#routeView .seatAlert').length===10})()");
            if(riskCheck!="true")throw new Exception("Karma route unavailable");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".risk.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('[data-map=close]').click();document.querySelector('nav [data-screen=about]').click()");
            await Task.Delay(150);
            await view.CoreWebView2.ExecuteScriptAsync("document.querySelector('[data-action=lotusLab]').click()");
            done=false;
            for(int i=0;i<150 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "document.querySelectorAll('.lotusCast').length===3 && document.querySelectorAll('#seatMarkers text').length===2 && !!document.querySelector('.drawReport')")=="true";
            }
            if(!done)throw new Exception("Lotus calculation did not produce a trajectory");
            string frame=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);" +
                "for(let i=0;i<4&&!q('#seatReadout').textContent.includes('礼炮落点');i++)q('[data-map=later]').click();" +
                "q('#planResult').scrollTop=490;" +
                "return q('#seatReadout').textContent.includes('礼炮落点') && q('.drawReport summary').textContent.includes('64')})()");
            if(frame!="true")throw new Exception("Lotus time axis unavailable");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".lotus.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('[data-map=close]').click();" +
                "document.querySelector('[data-action=crownLab][data-v=demo]').click()");
            done=false;
            for(int i=0;i<100 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "document.querySelector('#crownBoard[open]')?.dataset.busy==='false' && " +
                    "document.querySelectorAll('.cStep').length===7 && document.querySelectorAll('.cWithdraw').length===2 && " +
                    "document.querySelector('#cCompare').textContent.includes('G8')")=="true";
            }
            if(!done)throw new Exception("Crown party or deployment unavailable");
            string crown=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#crownBoard '+x);" +
                "q('[data-cmd=exit]').click();if(!q('.cCaption').textContent.includes('已撤回'))return false;" +
                "q('[data-cmd=jump]').click();q('[data-cmd=tab][data-value=waves]').click();" +
                "return q('#cOffset').textContent.includes('10.97') && q('#cPage').textContent.includes('震荡')})()");
            if(crown!="true")throw new Exception("Crown timing or reinforcements unavailable");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".crown.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#crownBoard [data-cmd=close]').click();" +
                "document.querySelector('[data-action=crownLab][data-v=truth]').click()");
            done=false;
            for(int i=0;i<240 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "document.querySelector('#crownBoard[open]')?.dataset.busy==='false' && " +
                    "document.querySelectorAll('.cToken').length===3 && !!document.querySelector('#cMap .pin.home')")=="true";
            }
            if(!done)throw new Exception("True-damage schedule not available");
            string core=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#crownBoard '+x);" +
                "q('.cToken').click(); if(!q('#cMap .pin.core')||q('#cMap .pin.home'))return false;" +
                "q('[data-cmd=tab][data-value=truth]').click();" +
                "const jump=t=>[...q('#cPage').querySelectorAll('[data-cmd=moment]')].find(b=>b.textContent===t+' 秒').click();" +
                "jump('78.87');if(q('.pin.home')||!q('.cCaption').textContent.includes('治疗范围'))return false;" +
                "jump('68.87');return !!q('#cMap .pin.home')&&q('#cMap .pin.core title').textContent.includes('G8')&&" +
                "q('.cCaption').textContent.includes('F7')&&q('#cPage').textContent.includes('32 击')})()");
            if(core!="true")throw new Exception("True-damage position mismatch");
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#cPage .cFacts:nth-last-of-type(2)').scrollIntoView({block:'center'})");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".truth.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            string finish=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#crownBoard '+x);" +
                "q('#cNav [data-value=finish]').click();" +
                "if(!q('#eMap .eHalo')||!q('#eReading').textContent.includes('受保护 11'))return false;" +
                "q('[data-end=page][data-ev=table]').click();" +
                "if(document.querySelectorAll('.eRoster button').length!==38)return false;" +
                "q('[data-end=page][data-ev=defend]').click();" +
                "return q('.eCompare').textContent.includes('G6')&&q('.eCompare').textContent.includes('7,240')})()");
            if(finish!="true")throw new Exception("Crown reinforcement forecast mismatch");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".finish.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#crownBoard [data-cmd=close]').click();" +
                "document.querySelector('[data-action=crownLab][data-v=guard]').click()");
            done=false;
            for(int i=0;i<240 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "document.querySelector('#crownBoard[open]')?.dataset.busy==='false' && " +
                    "!!document.querySelector('#gMap .ball') && document.querySelector('.gSummary')?.textContent.includes('砾 · C7')")=="true";
            }
            if(!done)throw new Exception("Opening guard layout unavailable");
            string guard=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#crownBoard '+x);" +
                "q('[data-guard=page][data-gv=schedule]').click();" +
                "if(document.querySelectorAll('.gTrade button').length!==4)return false;" +
                "q('[data-guard=step]').click();" +
                "return document.querySelectorAll('#gMap .cut').length===11 && q('#g_cell').value==='H6'})()");
            if(guard!="true")throw new Exception("Opening guard schedule mismatch");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".guard.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            string sermon=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{document.querySelector('#crownBoard [data-cmd=close]').click();" +
                "document.querySelector('[data-action=sermonLab][data-v=demo]').click();" +
                "const q=x=>document.querySelector('#sermonBoard '+x);" +
                "if(!q('#sPanel').textContent.includes('30.87'))return false;" +
                "q('[data-sact=tab][data-sv=end]').click();" +
                "if(document.querySelectorAll('#sMap .mOrder').length!==4)return false;" +
                "q('[data-sact=tab][data-sv=fires]').click();" +
                "if(!q('#sPanel').textContent.includes('E18'))return false;" +
                "q('[data-sact=tab][data-sv=ride]').click();" +
                "return q('#sMessage').textContent.includes('11.03')})()");
            if(sermon!="true")throw new Exception("Sermon transfer mismatched");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".sermon.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#sermonBoard [data-sact=close]').click();" +
                "document.querySelector('[data-action=sermonLab][data-v=power]').click()");
            done=false;
            for(int i=0;i<300 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "!!document.querySelector('#sermonBoard[open][data-computing=false] [data-sact=fAction]')")=="true";
            }
            if(!done)throw new Exception("Quilon action plan unavailable");
            string quilon=await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#sMessage').textContent.includes('25.57') && " +
                "document.querySelectorAll('#sPanel [data-sact=fAction]').length===9 && " +
                "document.querySelector('#sPanel').textContent.includes('1,709,322')");
            if(quilon!="true")throw new Exception("Quilon costs or damage mismatched");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".quilon.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#sermonBoard [data-sact=fPanel][data-sv=tail]').click()");
            done=false;
            for(int i=0;i<300 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "!!document.querySelector('#sermonBoard[open][data-computing=false] [data-sact=fBranch]')")=="true";
            }
            if(!done)throw new Exception("Sermon escort planner unavailable");
            string sweep=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#sermonBoard '+x);" +
                "if(!q('#sMessage').textContent.includes('40.27'))return false;" +
                "q('[data-sact=fBranch][data-sv=\"3\"]').click();" +
                "if(!q('#sPanel').textContent.includes('163,863'))return false;" +
                "q('[data-sact=fBranch][data-sv=\"2\"]').click();" +
                "q('[data-sact=fDetail][data-sv=units]').click();" +
                "return q('#sPanel').textContent.includes('4.97') && q('#sMessage').textContent.includes('56.8')})()");
            if(sweep!="true")throw new Exception("Sermon escort results mismatched");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".sweep.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "document.querySelector('#sermonBoard [data-sact=fPanel][data-sv=params]').click();" +
                "document.querySelector('#sermonBoard [data-sact=fStorm]').click()");
            done=false;
            for(int i=0;i<400 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "!!document.querySelector('#sermonBoard[open][data-computing=false] [data-sact=fPlan]')")=="true";
            }
            if(!done)throw new Exception("Sermon ranker unavailable");
            string storm=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#sermonBoard '+x);" +
                "if(!q('#sStrip').textContent.includes('思维混乱'))return false;" +
                "if(!q('#sPanel').textContent.includes('111 套排法'))return false;" +
                "q('[data-sact=fPage][data-sv=lag]').click();" +
                "if(!q('.sgStep[data-sact]'))return false;" +
                "q('[data-sact=fPage][data-sv=items]').click();" +
                "return q('#sPanel').textContent.includes('两件都带 · 当前') && q('#sPanel').textContent.includes('只加投币玩具')})()");
            if(storm!="true")throw new Exception("Sermon ranker results mismatched");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".storm.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            // Reuse the current formation. Select three centres through the
            // rendered map, then verify that advice preserves the old prefix.
            string marked=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#sermonBoard '+x);" +
                "q('[data-sact=fPanel][data-sv=bolt]').click();" +
                "for(const k of ['D24','E24','D23'])q('[data-sact=cell][data-sv='+k+']').dispatchEvent(new MouseEvent('click',{bubbles:true}));" +
                "if(!q('.sbCross3[data-sv=D24]')||!q('#sMessage').textContent.includes('首批漏 1'))return false;" +
                "q('[data-sact=fBTask][data-sv=rescue]').click();return true})()");
            if(marked!="true")throw new Exception("Thunder centres unavailable");
            done=false;
            for(int i=0;i<250 && !done;++i){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "!!document.querySelector('#sermonBoard[open][data-computing=false] .sbAdvice')")=="true";
            }
            if(!done)throw new Exception("Thunder adjustment unavailable");
            string bolts=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector('#sermonBoard '+x);" +
                "if(!q('.sbAdvice').textContent.includes('前 9 次输入')||!q('.sbAdvice').textContent.includes('12 / 12'))return false;" +
                "q('[data-sact=fBView][data-sv=repair]').click();" +
                "return q('#sMessage').textContent.includes('清掉首批')})()");
            if(bolts!="true")throw new Exception("Thunder replay mismatched");
            await Task.Delay(250);
            using(var stream=new FileStream(test+".thunder.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            // A neutral numeric fixture exercises the real image import path
            // and bundled classifiers without requiring a game or saved frame.
            await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);" +
                "q('#sermonBoard [data-sact=fPanel][data-sv=params]').click();" +
                "q('#sermonBoard [data-sact=fHand]').click();" +
                "const c=document.createElement('canvas');c.width=1280;c.height=720;" +
                "const g=c.getContext('2d');g.fillStyle='#263039';g.fillRect(0,0,1280,720);" +
                "g.translate(1116,415);g.textAlign='center';" +
                "function badge(x,y,s){g.save();g.translate(x,y);g.scale(s,s);" +
                "g.beginPath();g.moveTo(-23,0);g.lineTo(0,-23);g.lineTo(23,0);g.lineTo(0,23);" +
                "g.fillStyle='#fff';g.fill();g.strokeStyle='#000';g.lineWidth=5.8;" +
                "g.beginPath();g.arc(.3,0,8.8,.55,Math.PI*2-.55);g.stroke();g.restore()}" +
                "g.fillStyle='#fff';badge(0,0,1);g.font='69px Arial';g.fillText('28',81,20.8);" +
                "g.font='27px Microsoft YaHei';g.fillText('剩余可放置角色',-40,78);" +
                "g.font='30px Arial';g.fillText('5',105,78.35);" +
                "badge(82,120,.44);g.font='34px Arial';g.fillText('12',82,154.23);" +
                "c.toBlob(b=>{const d=new DataTransfer();d.items.add(new File([b],'test.png',{type:'image/png'}));" +
                "q('#pictureFile').files=d.files;q('#pictureFile').dispatchEvent(new Event('change'))});})()");
            done=false;
            for(int i=0;i<80&&!done;i++){
                await Task.Delay(150);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "!!document.querySelector('#reader[open] #handStatus')")=="true";
            }
            if(!done)throw new Exception("Hand reader did not start");
            string hand=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);" +
                "q('#handStart').click();" +
                "return q('#handDP').value==='28' && q('#handSlots').value==='5' && " +
                "q('#handFee0')?.value==='12' && !q('#applyImage').disabled})()");
            if(hand!="true")throw new Exception("Hand digits mismatch");
            await Task.Delay(200);
            using(var stream=new FileStream(test+".hand.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            if(await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);q('#applyImage').click();" +
                "if(q('#reader').open||q('#frameView').width!==1||q('[data-sparam=sf_dp]').value!=='28')return false;" +
                "q('[data-sact=fUndoHand]').click();return q('[data-sparam=sf_dp]').value!=='28'})()")!="true")
                throw new Exception("Hand transfer or undo failed");
            // Keep the watch drill independent of user files and desktop windows.
            string guide=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);q('#sermonBoard').close();" +
                "q('#capture [data-action=hand]').click();q('#watchExample').click();" +
                "return q('#watchName').textContent.includes('授法') && q('#watchNext').textContent.includes('3.2 秒') && " +
                "!!q('#watchMap svg') && q('#watchAction').textContent.includes('试放')})()");
            if(guide!="true")throw new Exception("Battle watch demo failed");
            await Task.Delay(200);
            using(var stream=new FileStream(test+".watch.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            if(await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);q('#watchSwitch').click();" +
                "if(!q('#watchStatus').textContent.includes('仁慈之触'))return false;" +
                "q('#escapeImage').click();return q('#battleWatch').hidden && !q('#reader').open})()")!="true")
                throw new Exception("Battle watch reset failed");
            // Exercise the ordinary file selector with a synthetic, local
            // JSON payload. No game or historical account data is required.
            string historyOpen=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);q('#sermonBoard').close();" +
                "q('[data-screen=voyage]').click();q('[data-trip=historic]').click();" +
                "q('[data-hist=sample]').click();return q('.hhBadge').textContent.includes('合成演示')})()");
            if(historyOpen!="true")throw new Exception("Local history demo did not open");
            await Task.Delay(200);
            using(var stream=new FileStream(test+".history.png",FileMode.CreateNew,FileAccess.Write))
                await view.CoreWebView2.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,stream);
            await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const e=document.getElementById('historyFile'),files=new DataTransfer();" +
                "const records=[{id:'smoke',modeGrade:18,startTs:1750000000,endTs:1750001100," +
                "success:0,score:40,band:{id:'rogue_4_band_7'},lastStage:'朝谒'}];" +
                "files.items.add(new File([JSON.stringify(records)],'example.json',{type:'application/json'}));" +
                "e.files=files.files;e.dispatchEvent(new Event('change',{bubbles:true}))})()");
            done=false;
            for(int i=0;i<100 && !done;++i){
                await Task.Delay(120);
                done=await view.CoreWebView2.ExecuteScriptAsync(
                    "!!document.querySelector('#historyDesk .hhBadge')?.textContent.includes('JSON')")=="true";
            }
            if(!done)throw new Exception("History file timed out");
            string historyRow=await view.CoreWebView2.ExecuteScriptAsync(
                "(()=>{const q=x=>document.querySelector(x);" +
                "if(!q('.hhAnnotation').textContent.includes('1 局明确失利'))return false;" +
                "if(!q('.hhFail').textContent.includes('朝谒'))return false;" +
                "q('[data-hist=close]').click();return !q('#historyDesk').open&&!q('#historyFile').value})()");
            if(historyRow!="true")throw new Exception("History results mismatched");
            Close();
        }catch(Exception ex){Fail(ex.ToString());}
    }
    void Fail(string s){
        Environment.ExitCode=1;
        if(test==null)MessageBox.Show(this,s,"RogueLens");else Console.Error.WriteLine(s);
        Close();
    }
    void Post(object value){
        if(!IsDisposed&&view.CoreWebView2!=null)view.CoreWebView2.PostWebMessageAsJson(js.Serialize(value));
    }
    void State(string hint){
        Post(new {type="state",target=targetName,selection=selection,live=live,pin=TopMost,hint=hint});
    }
    void Stop(){++generation;ticker.Stop();live=false;}
    async void Message(object sender,CoreWebView2WebMessageReceivedEventArgs args){
        if(args.Source.Split('#')[0]!=Origin+"/index.html")return;
        try{
            string m=args.TryGetWebMessageAsString();
            if(m!=null && m.StartsWith("preview:",StringComparison.Ordinal)){
                int id;
                if(m.Length<21 && int.TryParse(m.Substring(8),out id) && id>0){
                    await Preview(id);
                }
                return;
            }
            switch(m){
                case "hello":State(Reader.HasChinese()?"选择游戏窗口，或粘贴截图":"未检测到简体中文 OCR，请手动选关");break;
                case "choose":
                    Stop();Choose();State(target==IntPtr.Zero?"尚未选择窗口":"已选定，单次识别或开启连续读取");break;
                case "once":await Scan(false);break;
                case "paste":Stop();await Scan(true);break;
                case "live":
                    if(live){Stop();State("已暂停读屏");}
                    else if(target!=IntPtr.Zero){live=true;ticker.Start();State("识别中");await Scan(false);}
                    break;
                case "off":
                    Stop();target=IntPtr.Zero;targetName=null;State("已断开，停止读取");break;
                case "pin":TopMost=!TopMost;State("");break;
                case "compact":
                    if(Width>630){oldSize=Size;Width=456;Left=Screen.FromControl(this).WorkingArea.Right-Width;}
                    else {var area=Screen.FromControl(this).WorkingArea;Size=oldSize.Width>0?oldSize:new Size(1200,820);Left=area.Left+Math.Max(0,(area.Width-Width)/2);}
                    break;
                case "load":
                    Stop();State("已暂停读屏");
                    using(var d=new OpenFileDialog{Filter="截图|*.png;*.jpg;*.jpeg;*.bmp"}){
                        if(d.ShowDialog(this)==DialogResult.OK) await Scan(false,d.FileName);
                    }break;
            }
        } catch(Exception){Stop();State("操作失败，请重新选择窗口或手动查询。");}
    }
    void Choose(){
        var list=new Dictionary<IntPtr,string>();
        uint me=(uint)Process.GetCurrentProcess().Id;
        EnumWindows(delegate(IntPtr h,IntPtr p){
            if(!Reader.IsWindowVisible(h)||Reader.Owner(h)==me)return true;
            var name=new StringBuilder(160);GetWindowText(h,name,name.Capacity);
            if(name.Length>0 && name.ToString()!="Program Manager")list[h]=name.ToString();
            return true;
        },IntPtr.Zero);
        using(var dialog=new Form{Text="只读取你选择的窗口  ·  在本机识别",Size=new Size(540,435),StartPosition=FormStartPosition.CenterParent,MinimizeBox=false,MaximizeBox=false,ShowInTaskbar=false,Font=new Font("Microsoft YaHei UI",10)}){
            var choices=new ListBox{Dock=DockStyle.Fill,IntegralHeight=false,HorizontalScrollbar=true};
            var ordered=list.OrderByDescending(k=>new[]{"明日方舟","模拟器","雷电","MuMu","Arknights","BlueStacks"}.Any(x=>k.Value.Contains(x))).ToList();
            foreach(var entry in ordered)choices.Items.Add(entry.Value);
            var ok=new Button{Text="确认选择",Dock=DockStyle.Bottom,Height=44,Enabled=false,DialogResult=DialogResult.OK};
            choices.SelectedIndexChanged+=(o,e)=>ok.Enabled=choices.SelectedIndex>=0;
            choices.DoubleClick+=(o,e)=>{if(ok.Enabled)dialog.DialogResult=DialogResult.OK;};
            dialog.Controls.Add(choices);dialog.Controls.Add(ok);dialog.AcceptButton=ok;
            if(dialog.ShowDialog(this)==DialogResult.OK&&choices.SelectedIndex>=0){
                var item=ordered[choices.SelectedIndex];selection++;target=item.Key;targetPid=Reader.Owner(target);targetName=item.Value;
            }
        }
    }
    static async void ObserveTimeout(Task task){
        try{await task.ConfigureAwait(false);}catch(Exception){ /* Already timed out. */ }
    }
    async Task Preview(int id){
        // This one-shot action is distinct from continuous text OCR. Never let
        // a later window selection receive a frame from an earlier request.
        if(target==IntPtr.Zero){Post(new {type="preview",id=id,error="请先选择游戏窗口。"});return;}
        if(busy || (timedOutCapture!=null&&!timedOutCapture.IsCompleted)){
            Post(new {type="preview",id=id,error="前一次读取尚未结束。请稍候或改用截图。"});return;
        }
        Stop();busy=true;
        int token=generation;
        var handle=target;
        uint pid=targetPid;
        try{
            State("连续识别已暂停，仅读取一帧。");
            var task=Task.Run(delegate {
                long before=previewClock.ElapsedMilliseconds;
                using(var frame=Reader.Capture(handle,pid)){
                    long after=previewClock.ElapsedMilliseconds;
                    return new {
                        at=before+(after-before)/2, span=after-before, jpg=Reader.EncodePreview(frame)
                    };
                }
            });
            if(await Task.WhenAny(task,Task.Delay(9000))!=task){
                timedOutCapture=task;ObserveTimeout(task);
                if(token==generation)Post(new {type="preview",id=id,error="窗口没有及时响应。请粘贴游戏截图。"});
                return;
            }
            var sample=await task;
            if(token!=generation||handle!=target||pid!=targetPid)return;
            if(Reader.Owner(handle)!=pid||!Reader.IsWindowVisible(handle))
                throw new InvalidOperationException("窗口已关闭，请重新选择。");
            Post(new {type="preview",id=id,jpg=sample.jpg,at=sample.at,span=sample.span,
                age=previewClock.ElapsedMilliseconds-sample.at});
            State("截图仅用于本机核对。连续识别保持暂停。");
        }catch(Exception ex){
            if(token==generation)Post(new {type="preview",id=id,error=ex is InvalidOperationException?ex.Message:"窗口截图不可用。请改用图片文件。"});
        }finally{busy=false;}
    }
    async Task Scan(bool fromClip,string path=null){
        if(busy){if(!live)State("前一次识别仍在处理，请稍候");return;}
        if(!fromClip&&path==null&&target==IntPtr.Zero){State("请先选择游戏窗口");return;}
        bool captureWindow=!fromClip && path==null;
        if(captureWindow && timedOutCapture!=null && !timedOutCapture.IsCompleted){
            Stop();State("原窗口仍无响应，请使用粘贴截图或导入图片。");return;
        }
        busy=true;int token=generation;IntPtr win=target;uint pid=targetPid;
        try{
            if(!live)State("正在本地识别…");
            Bitmap input=null;
            if(fromClip){
                using(var source=Clipboard.GetImage()){
                    if(source==null){State("剪贴板里没有图片");return;}
                    input=new Bitmap(source);
                }
            }
            if(path!=null){
                if(new FileInfo(path).Length>32000000)throw new InvalidOperationException("文件超过 32 MB，请裁剪。");
                using(var source=Image.FromFile(path)){
                    if((long)source.Width*source.Height>36000000)throw new InvalidOperationException("图片分辨率过大，请裁剪。");
                    input=new Bitmap(source);
                }
            }
            var pending=Task.Run(async delegate {
                using(var frame=input??Reader.Capture(win,pid))return await Reader.Read(frame);
            });
            if(await Task.WhenAny(pending,Task.Delay(9000))!=pending){
                if(token==generation){Stop();State("识别超时，已停止连续读取。可粘贴截图。");}
                // A stalled PrintWindow must not block independent clipboard input.
                if(captureWindow)timedOutCapture=pending;
                ObserveTimeout(pending);return;
            }
            string text=await pending;
            if(token==generation)Post(new {type="ocr",text=text,live=live});
        }catch(Exception ex){
            if(token==generation){Stop();State(ex is InvalidOperationException ? ex.Message : "没有读到有效图像。请重选窗口或粘贴截图。");}
        }finally{busy=false;}
    }
}
