# 岔路 · RogueLens

《明日方舟》集成战略「萨卡兹的无终奇语」的关前助手。站在岔路口时，选两关，填入手里能用的干员和藏品，先看哪一边会卡起手、漏飞机或接不住重型敌人。

**[打开在线作战台](https://qiqiyzhu.github.io/RogueLens/)**　·　**[下载 Windows x64 版](https://github.com/QiQiyzhu/RogueLens/releases/latest)**　·　[试比「坏邻居」和「公害」](https://qiqiyzhu.github.io/RogueLens/#stage=坏邻居&n=15&vs=公害)　·　[计算方法](DATA.md)

![岔路桌面版的作战台，以 N15 坏邻居为例](media/preview.png)

## 第一分钟

1. 在网页按 `/` 搜关名或敌人。桌面端也可以点「选择窗口」绑定模拟器，再点「读取一次」。先核对关名、难度和紧急标记。
2. 在「按干员选择」里勾选队伍，按本局技能修正能力。填起手干员的基础部署费和接敌时单人剩下的阻挡数。没有验证的能力可以保留问号。
3. 加收藏品，点「对比另一关」。两边分别选普通或紧急。点「查看这关」看开局提示和敌人。点「分享选关」可以把同一对关发给朋友，让对方用自己的队伍试。
4. 打完点「通过」或「失利」，写一句下次要记住的事。打开「复盘」能按失败原因回看，也能载入当时的配置。

**可以先做一个小实验。** 在普通「坏邻居」填起手 12 费。初始 10 费会触发费用提醒。加上「人偶之家」再看费用和建议。接着打开「试算爆发时机」，把首位输出就绪时间从 10 秒推到 30 秒，观察开场的积压怎么变。

## 能查到什么

| 内容 | 覆盖与边界 |
| --- | --- |
| 选关 | 74 个关卡条目，含特殊节点和 49 个紧急变体对应的普通关。可选 N0 至 N18 |
| 队伍 | 50 位常用干员预设，九种能力可手动改。未确认技能、练度和站位可能改变结论 |
| 收藏品 | 350 件可查，51 件含计算项。其余仅供记录和查图鉴 |
| 开局 | 56 关的普通版前 90 秒分桶统计，试算一次爆发的收益。没有模拟行走、伤害交换和实际漏怪 |
| 敌人 | 按层数、难度、紧急变化和部分藏品估算面板，比较物理、法术和真实伤害所需攻击次数 |
| 复盘 | 同关、同难度、同模式、同层满 10 场后才展示个人历史比例与区间。[离线回测](EVALUATION.md)只使用先前战绩 |

## Windows 使用

需要 Windows 10 或 11 x64、.NET Framework 4.8、Edge WebView2 运行时。读屏另需系统简体中文 OCR。下载 Release 中的 `RogueLens-Windows-x64.zip`，完整解压后启动 `RogueLens.exe`。请保留旁边的 DLL 和 docs 目录。程序未签名，可对照 Release 的 SHA-256 或自行构建。

- 点「置顶」「窄窗」放到游戏旁边。手动读取或开启约每 3.4 秒一次的连续识别。默认只列关名候选，点选才切换。只有连接窗口后才能打开自动切关。
- 多个标题、单字干员、花体和藏品后缀容易漏读。先核对候选。没匹配时会保留上次的关卡。
- 模拟器最小化、显卡渲染黑屏或卡住时，先点「断开」，再截取关名区域。回到助手按 `Ctrl+V` 或点「导入图片」。网页端可直接手动查关。

## 本地数据

没有登录、分析脚本或云端 OCR。仅在选择时显示本机可见窗口列表。绑定后只向目标窗口请求画面，程序不会在读取失败时退回截取整个桌面。图片只在本机内存中处理。工具不向游戏发送输入，不读游戏进程内存，不要求游戏凭据。

战绩、笔记与配置存于当前浏览器的本地存储，桌面版使用 `%LOCALAPPDATA%\RogueLens\WebView`。切换设备或清缓存前先到复盘页导出 JSON。网页和桌面互通需要手动导入。CSV 用于表格分析。分享链接只含关名、模式、难度、层数和对比关。首次加载网页、下载依赖或主动打开外链需要联网。

## 开发和验证

直接打开 `docs/index.html` 即可使用已生成的离线版。GitHub Pages 从 main 分支的 `/docs` 发布。改动 data 后重新打包。建议使用 Python 3.11 与 Node.js 22 或更新版本。界面测试使用本机 Edge，测试时关闭网络访问。

```sh
python tools/bundle.py
npm ci --ignore-scripts
npm test
npm run test:ui
python -m unittest discover -s tests -p "test*.py"
```

Windows PowerShell 下执行以下命令构建桌面版和复现场景测试。构建会下载固定版本的 WebView2 SDK 并校验哈希，使用 .NET Framework 自带编译器和 Windows 元数据。

```powershell
.\desktop\build.ps1
.\tests\capture-bench.ps1
.\tests\ocr-bench.ps1 -Examples 1
```

构建输出在 `dist\RogueLens`。如提交问题，建议附关名、难度、模式、预期和实际差异。请先去除账号、聊天、UID 等个人信息。

独立玩家工具，未经游戏官方背书。游戏名称及相关权利归其权利人。感谢 [PRTS](https://prts.wiki/w/萨卡兹的无终奇语)、[Tomimi](https://tomimi.dev/zh/sarkaz)、[ArknightsGameData](https://github.com/Kengxxiao/ArknightsGameData) 和 [Arknights Timeline](https://github.com/SusieGlitter/arknights-timeline)。
