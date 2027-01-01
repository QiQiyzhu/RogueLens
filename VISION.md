# 本机识图

## 在截图上看落点

[先用一局固定演练](https://qiqiyzhu.github.io/RogueLens/#demo=gate)　·　[打开部署栏，导入自己的截图](https://qiqiyzhu.github.io/RogueLens/#demo=hand)

1. **读战斗画面**　Windows 版选游戏窗口，打开「部署栏 → 连续读数」。网页版在「部署栏」选择文件或粘贴截图。保留顶部计数、红蓝门和右下角费用区，尽量只截一个战斗窗口。
2. **核对关卡**　先设好本局难度。部署栏把顶部总数、出入口的位置和颜色一起比对。有多个候选时，普通与紧急、同图不同关都要自己核对。切换候选只改这里的提醒。出入口和已选关卡明显冲突时先停表。
3. **核对时间**　选「本场开局」并填这帧的游戏秒数。中途加入可以选刚出现的那只怪，填从它出现到这帧的秒数，点「按本帧校时」。例如「拆东补西」普通 7/28 时，队列第 7 个计数目标最早约在 35.4 秒出现，填 20 秒会停表。35.4 秒只是下限，不能还原这一帧的真实时间。[校验方法](METHODS.md#用计数发现校时冲突)
4. **看落点和面向**　薄荷色方框标出建议部署格，白箭头是朝向。打开「常态范围」检查常态射程。点格排除已占位置，再点恢复。切关或切分支会清空排除。点击只作用于助手里的预览。按回车或空格也能切换选中格。
5. **比较路线**　「目标路线」在预览上画出当前提示所指的一路。橙色圆点按未受阻的速度推算，飞行单位按地面投影显示。穿越地道时断开，消失等待期间隐藏圆点。真实击杀、阻挡、控制或变速会改变位置。演练默认显示路线，实图需要主动打开。

没有提前填编队时，「手牌试排」只采用本帧能核对职业、头像和费用的高分卡。同名重复、装置、费用缺失和未连续确认的动态读数都跳过。冷却卡还需读到剩余秒数，不能立刻下场。默认按最高精一、该阶段满级、技能最高 7 级试算，可切到最高精二或关闭。潜能按初始值，信赖按 0，技能用干员预设。**预设练度只用于比较。** 已存编队优先，预览不会补写成员和练度，也不会用本帧手牌代替「授法」决战的送达名单。

没有可信几何时仍可手选关卡、校时、看平面路线。若未找到 24 秒内可能进门的目标、可用卡片或来得及接敌的位置，就不画落点箭头。定格时只看最后一帧，实时超时会撤回提示。画面始终留在本机。请自行核实是否还有怪、格子是否空闲、干员的实际技能和等级。

### 摄像机与误差检查

- [提取工具](tools/camera.py)只接收本地准备好的 [MAA 数值表](https://github.com/MaaAssistantArknights/MaaAssistantArknights/tree/88e654690eace45535588fba9efd904277d7384a/resource/Arknights-Tile-Pos)。[记录来源和摘要](data/camera_sources.json)涵盖 123 份常规及紧急记录。核对地图尺寸、格子高度和门的位置，再压成 8 组镜头。78 张地图中有 4 个羯磨变体沿用经逐格比对的同形图，界面标明借用。多场地「不容拒绝」和狭路相逢不做自动画面标注。
- [坐标投影](docs/projection.js)参考 [TileCalc2 常量和坐标约定](https://github.com/MaaAssistantArknights/MaaAssistantArknights/blob/88e654690eace45535588fba9efd904277d7384a/3rdparty/include/Arknights-Tile-Pos/TileCalc2.hpp)及[镜头模型说明](https://github.com/ArknightsDevs/Arknights-Universal-Engine/blob/95da3811552bcdc798942f862c5428fc09d9e567/docs/adr/0026-camera-model.md)。垂直视野 40°，俯角 30°，侧视偏航 10°，高台高差 0.4 格。宽高变化的两份资料使用不同轴向，较高窗口会检验不同假设。先试原画面、标题栏、深色留边和居中显示，再比较红蓝门的线框。4∶3、特殊场地切镜和侧视遮挡还需要更多实机样本。
- 每扇门从 12 条边取样，比较色差、附近背景和填充比例。只有红、蓝两类门都得到支持、至少 55% 的可见门通过且平均分足够时才显示。[测试](tests/projection.test.js)还检查了纯色块、噪声、缺蓝门、遮罩、黑边和跨战场误判。分数表示轮廓吻合程度。
- [#11894](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/11894) 的调试标记提供正视 16 个可部署格中心。[#9901](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/9901) 的日志提供侧视 9 次坐标记录，其中有重复点。1280 × 720 下，投影四舍五入后与两组坐标全部一致，单点距离小于 0.61 像素。这些记录用于交叉检查坐标系，可能与参考模型同源，没有证明玩家每次部署都能成功。
- 另外检查 [#9737](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/9737) 的「拆东补西」、[#9972](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/9972) 的暂停画面、[#17267](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/17267) 的带标题栏窗口和 [#15330](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/15330) 的同图候选。「存亡之战」和「斩首」的总数、门位相同，必须并列。5 张原图包含 #11894。经过 Windows 实际预览编码后重新识别，5 张的计数和地图候选保持一致。

| 5 张开发图的复测 | 样本数 | 计数、候选与投影通过 | 放弃标注 | 已接受结果的最大偏移 |
| --- | ---: | ---: | ---: | ---: |
| 原始画面 | 5 | 5 | 0 | 作为变体的基准 |
| 固定压缩、亮度与边框 | 25 | 25 | 0 | 5.39 像素 |
| 随机缩放、压缩和留边 | 60 | 58 | 2 | 4.79 像素 |
| 四边留白分别取随机值 | 100 | 96 | 4 | 4.51 像素 |

用 [SHA-256 清单](tools/vision/hand_cases.json)匹配本机已有图片，再执行 `python tools/vision/verify_projection.py 目录 --require-all --sets original fixed random offset`。对每个可部署格，利用已知缩放和留边逆变换回原图，归一到 720 行后比较与原图投影的距离。任一格超过 8 像素、计数读错或候选集合不同都单列为错误。这里衡量的是变换稳定性。185 个变体共享 5 张原图，不足以估计新地图的识别率、自动操作成功率或 N18 整局胜率。

## 实战时怎么用

网页在第一次识图时才读取同站的图标模型文件。桌面版和解压后的离线网页从本地目录读取。若模型未加载，手牌仍可核对数字与职业，稍后重试可恢复头像判断。加载中切换图片或关闭识图会废弃旧任务。

1. **Windows 连续收集**。绑定游戏窗口，在「识图」里选择「编队横卡」或「底栏藏品」，再点「连续收集」。自己翻页，每页停到两次读数一致。可以限制为仅收已选干员。如果没找到完整横卡，请把界面停在编队页，确保窗口未最小化。
2. **单帧或跨图**。网页和桌面版都可以选择文件、拖入或在识图内按 `Ctrl+V`，桌面版还可获取已选窗口的一帧。手动修正识别错误，勾选需要的项目，点「暂存勾选，继续下一页」。点暂存中的名称即可移除。
3. **干员**。横卡尝试读取干员、精英阶段、等级、技能槽和角标。只支持技能等级 1–7 和专三。专一、专二请自己核对。每个名字只计入一次，同页重复时请用单帧选择要保留的卡。没有完整横卡时用「头像网格」框等大头像，设置行列和间隙。请在练度页核对缺失项、潜能、模组及信赖，未确认的干员可能含有预设值。复扫不会覆盖已经核对过的练度。
4. **藏品**。底栏前三格可连续收集。第四格被渐变遮挡，单帧识别只列候选，必须手选。点开更多藏品后可切到「藏品网格」重框选区，保留完整图标，去掉格间文字。「中央奖励」适合奖励页。20 组藏品按当前普通探索难度建议版本，有冲突时请手选。支援道具只保留一种。确认合并前请看新增、已有和替换清单，误录可立即撤销合并。
5. **核对后合并**。连续收集先点「停止并核对」。连续模式只暂存高分、无冲突、两帧一致的项目，跳过识别到的招募页、重复名、遮挡格和有冲突的版本。识图中的连续收集与关名文字识别分开操作。两帧一致能减少翻页时的误读，同一错误也可能连续出现。

暂停、失去可见性、超时或窗口异常时停止连续收集。关闭识图或切换目标窗口会丢弃预览和暂存。暂存只保留名称与候选练度。选区比例、行列可记忆。游戏截图不进入本地战绩、配置文件、分享链接或网络请求。

## 战斗部署栏

[打开读数页](https://qiqiyzhu.github.io/RogueLens/#demo=hand)，粘贴一张完整战斗截图。Windows 版可选定游戏窗口，点「部署栏 → 连续读数」，对着最新一帧核对。选定窗口切换或未能及时响应时清空预览。连续模式只在识图窗口打开且可见时工作，不会控制游戏。

### 战斗计数与时钟

[顶部读数](docs/counter.js)从下方费用标识反推搜索范围，另找顶部橙色或红色准星与保护目标图标。额外的进度条可能使整组读数横移。敌人进度按斜线分开，检查位数、字高、前导零和当前值是否超过总数。生命数字在压缩后容易丢失颜色细节，因此先按亮度分割字形，再独立核对红色。数字沿用十分类网络。1× 与 2× 需要清晰的倍速文字标志和箭头，另以双竖条或播放三角判断当前是否暂停。看不清单项就留空。

对上面 56 张同源画面重新人工标注顶部。46 张显示常规计数，另 9 张生息演算画面显示建设值，1 张有两个战斗面板。5 张常规图没有清晰的倍速文字。下表分子为与标注一致的字段数，分母包括未能读取的可见字段。

| 输入 | 进度两数均正确 | 生命 | 暂停状态 | 可见倍速 | 其余画面误触发 |
| --- | ---: | ---: | ---: | ---: | ---: |
| 原图 | 46 / 46 | 46 / 46 | 46 / 46 | 41 / 41 | 0 / 10 |
| Windows 预览 | 46 / 46 | 46 / 46 | 46 / 46 | 41 / 41 | 0 / 10 |
| 5 组固定变换 | 207 / 230 | 207 / 230 | 208 / 230 | 188 / 205 | 0 / 50 |
| 12 组固定种子随机变换 | 506 / 552 | 502 / 552 | 506 / 552 | 458 / 492 | 0 / 120 |

最终一轮没有输出与标注冲突的数值，缺口为留空。固定组曾出现红色 8 误读为 6、11 误读为 8 和双窗口只认一边的问题。修正后再测，另追加随机组。随机组高度 400–930 像素，JPEG 质量 58–94，亮度系数 0.72–1.05，附加不同宽度的边框。四行共享来源，含相邻画面和不同玩法。没有独立玩家留出集，也没有用完整 N18 录像测连续识别或误差积累。

原始文件按[清单](tools/vision/hand_cases.json)里的问题号和附件 SHA-256 配对。脚本只读取本机已有的匹配图片，不联网找用户画面。变体直接在内存中交给与页面共用的识别器。Windows 列另走桌面编码器。

```sh
python tools/vision/verify_meter.py /path/to/public-images --require-all --sets original fixed random
```

连续预览在截屏前后分别记录单调时刻，取中点，避免把传图和识别耗时当成截图时刻。失去计数、运行中看不清倍速、切换窗口、计数倒退、相邻帧间隔超过 3 秒或单次抓图超过 0.7 秒都会停止旧建议。两帧速度不同时按中点估算变速时刻，并累计切换造成的时间误差。超过 2.5 秒需要重新校时。即使连续两帧倍速相同，中间仍可能发生短时慢速，实际误差可能更大。

**显示延迟**。原生端把从抓图中点到发送预览的耗时一并传给界面。显示时再加上解码、识别和等下一帧的耗时。比如二倍速下识别用了 0.6 秒，路线向前推 1.2 游戏秒，卡上的 8.5 秒在补位条里就只需再等约 7.3 秒。卡面保留原读数，下一次对帧仍比较原来的抓图时刻。预估冷却已经结束时先等新画面，不能直接当成可部署。暂停游戏时不向前推，点「暂停并核对」则回到原图时刻。跨进程消息排队和最后一次界面绘制仍可能引入偏差。

### 什么时候带入

1. 在「授法 → 火力 → 条件」点「识图填费」。如果用 Windows 版，先选定要读取的游戏窗口。连续读取时先点「暂停并核对」。
2. 只给已经送达的乘客填卡费。职业和头像一致、名单中唯一、读到价格且没有疑似冷却时才可能预选。连续模式还检查相邻两帧的卡数、位置序号、职业、姓名和费用。没选中的乘客保留原值。可手动指定乘客、修正数字或跳过。装置、重复名、低分头像默认跳过。
3. **只在无忧觉刚转场且仍未部署时**，勾选一起带入当前费用和剩余部署位。预留席位等于本次推演上限减去画面空位。若上限不符，先核对本局设置。画面没有提供已部署者、站位、技能状态或完整冷却时间。
4. 点击确认后再看「模型排阵」或「重新试算」。可以撤销上次带入。再次手改费用或空位、恢复估算或换场景后，撤销入口会消失。

单独从「识图」进入只预览，不修改队伍、收藏品、战绩或推演。能付得起不等于能部署。画面上有两套可辨认的状态面板时要求单独截窗。部分遮挡、三位及以上的单卡费用、特殊主题改版和高度压缩时应优先手动核实。

### 送船途中校准

[错过登船的示例](https://qiqiyzhu.github.io/RogueLens/#demo=recover)与无忧觉起手使用相同的部署栏读数。打开「校准 → 从部署栏校准」，在正面暂停时核对血线和相对秒数。卡片只供本次仍在手上、等着上船的人选。检查卡费和姓名，可逐张跳过。默认不使用当下余额。勾选画面时刻吻合后才会带入当前费用和空位。已确认部署、已排除的人不会被重复加入。重复姓名、超出费用上限，或空位与已落地等船的人数冲突时先退回核对。

这次空位只约束本趟，原计划分给乘客的同时部署上限仍然有效。当前余额会取代推演值，手上卡费会持续到上船为止，不替你调整再部署次数。点「撤销本次读数」可恢复本轮估计。主界面的干员练度和存档保持原值。

离线测试以现场绘制的两张数字卡检查读入、确认、回算和撤销。另用 [MAA #9737 的公开游戏画面](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/9737)核对连接，读到 56 费、5 个空位和 7 张卡，维什戴尔的 22 费可带入估计。该图只用于读取部署栏，与「授法」示例的实际战斗无关。

### 读数与身份

- [hud.js](docs/hud.js) 用连通区域、亮暗分布、部署位文字行定位面板。文字行还用于校正缩放。窗口压住部分标记时，用六个相邻文字块的间距回推位置，同时要求数字与剩余标记支持该位置。
- 按列分割数字，用本机字体训练的十分类网络做五次轻微偏移。费用标记允许卡片上移、整排向左让位或间距缩短。卡片变暗仅作曝光补偿。红色遮罩与圆环用于定位冷却区域，有小数点且数字足够清晰时才显示秒数。
- 职业单独使用 29 维方向梯度与亮度统计量。26 张开发画面的 138 个可读职业与装置标记用于计算九个类别的中心。没有收录标记图片。
- [部署头像网络](tools/vision/train_deploy.py) 用既有头像参考数据训练 14,500 批，每批 320 个样本，训练和推理均屏蔽顶部中央的职业及费用区域。通用、头像、部署栏三个模型加权。高分还要求至少两路支持、部署网络首选相同且职业相符。职业不符的姓名会被过滤，后补候选必须人工选择。

### 冷却与补位

[切换三种剩余秒数](https://qiqiyzhu.github.io/RogueLens/#demo=ready)。部署栏里有冷却圈时，点卡片可以试放。没有秒数的红色卡只显示「疑似冷却」。暂停并核对后可以手选队员。**读到姓名也不能把冷却卡直接算成可用手牌。**

- **读秒**。在红底圆环内找数字列和小数点，以十分之一秒为单位。比较多个二值化阈值和字形位置。小数点不清楚、读数冲突、首位多余的零都可能留空。连续读数还核对相邻两帧的秒数变化与暂停、倍速和截图间隔是否相符。
- **先看单帧**。[冷却头像网络](tools/vision/train_redeploy.py)从图鉴参考数据训练 14,500 批，每批 320 个样本。32 × 32 网格只用外缘 204 个位置。去掉职业、费用、圆环、数字和异常颜色后，按通道减均值，再除以整体标准差。七次轻微平移或缩放中至少六次支持同一首选，平均分达到 0.86，职业也相同才显示姓名。装置跳过。
- **再看本场**。Windows 连续读数时，只有相邻两帧确认的非冷却手牌可以留下比对用的明暗顺序。每人保存 384 字节的位标记，另有名字、职业、费用和时间。保留至多 24 人。1,024 对相邻区域内的采样点分别记录能否看清、亮度是否接近和明暗顺序，遮挡点不参与相似度计算。匹配时先在所有人中比较，再核对职业和费用。若与单帧强判断冲突则不报姓名。相同职业和价格不能单独定人。停读、切换窗口、分辨率变化、计数不明或倒退、敌人总数变化及连续帧间隔超过 3 秒都会清空。五分钟未更新的条目失效。比对记录仅在本次预览内存中。
- **算能否接敌**。仅看 24 秒内可能进门的首个目标。把当前时间、误差上界、剩余冷却、0.1 秒读数余量和操作时间相加，再按帧向上取整，每秒 30 帧。操作时间按一倍速 0.4 游戏秒、二倍速 0.8 游戏秒。再用干员射程、面向、攻击准备和阻挡条件搜索。优先考虑有操作余地的阻挡格。对选定格与朝向每 0.1 秒重试，记到第一次错过原阻挡或攻击的时刻，最多再查 24 秒。这个窗口不能保证能击杀、站得住或拦住所有敌人。费用和空位按画面现值，不提前计入回费、撤退或剩余敌人的交战。

**读秒回归**。在下节的 56 帧之外加了 10 帧。[标注清单](tools/vision/cooldown_cases.json)与公开问题的图片通过 SHA-256 对应。66 张原图有 316 张卡，包含 1 张装置在内的 9 个冷却值全部相符，另外 307 张无误报。另用固定缩放、亮度、压缩和随机扰动复测。表中分母保留卡数未对齐的画面，未对齐的卡不逐位比对。

| 输入 | 卡数未对齐的画面 | 读对的冷却值 | 误报冷却 / 可对位的普通卡 |
| --- | ---: | ---: | ---: |
| 固定五组 | 36 / 330 | 45 / 45 | 0 / 1,328 |
| 随机十二组 | 72 / 792 | 108 / 108 | 0 / 3,292 |

**姓名交叉核对**。在 [#9737](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/9737) 的《拆东补西》画面上，第 2 张读出香草 27.1 秒，第 5 张读出焰影苇草 25.1 秒。在 [#15851](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/15851) 上读出灰喉 52.5 秒。这三张和遮住数字后的图鉴相关性比较一致。[#11526](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/11526) 里四张带批注的卡，单帧全部留空。单独拿同一条反馈里的明亮卡面做配对，匹配到风笛、闪灵、星熊、塞雷娅。**两图的计数和尺寸不同，只检验配对，不作为连续实战。** [#15147](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/15147) 有一张缺少对照的狙击卡，未计入姓名核对。参考名与训练图共享来源，缺少独立标注。这些画面参与过开发，重复变换也没有增加独立样本。

```sh
python tools/vision/verify_cooldown.py /path/to/public-images --require-all --sets original fixed random
python tools/vision/verify_redeploy.py /path/to/public-images --sets original fixed random
```

**压缩与相似头像**。同样的 17 种变换下，三张有图鉴对照的冷却卡中，单帧有 46 / 51 个高分姓名与参考相符。用未变换的明亮画面作对照，比对四张批注卡，有 57 / 68 次相符。其余均未报告姓名。这里固定了参照卡，尚未检验两侧同时严重压缩的情况。

另用 451 名干员的 1,394 张图鉴头像生成两种红底卡。每次只改缩放、位置和底色，压缩组再缩到 78 像素并编码为 JPEG。冷却号码固定，提供正确的职业和裁剪框。单帧测试用种子 697815。配对另加种子 113817。测试时还拿走同名的所有服装，只留下其他同职业干员。表中未报的项目全部留空，两轮同职业反例都没有选中错误人选。这是用训练参考图做的**受控测试**，职业、裁剪和画面遮挡在实战中会额外出错。

| 项目 | 未二次压缩 | 缩小后压缩 |
| --- | ---: | ---: |
| 单帧识别 | 1,257 / 1,394 | 1,232 / 1,394 |
| 与本场明亮头像配对 | 1,394 / 1,394 | 1,241 / 1,394 |
| 换种子再配对 | 1,394 / 1,394 | 1,244 / 1,394 |

按[离线复核和再训练](#离线复核和再训练)准备图鉴缓存。以下命令从仓库根目录运行。

```sh
python tools/vision/verify_redeploy_refs.py --cache tools/vision/cache --seed 697815 --network
python tools/vision/verify_redeploy_refs.py --cache tools/vision/cache --seed 113817
```

### 公开画面回放

按文件 SHA-256 去重。55 张单窗口画面来自 37 条公开问题，有来自同一局的相邻帧和不同模式的画面。另有 1 张双窗口画面。两个输入列使用同一批图片。Windows 列由实际的 `Reader.EncodePreview` 处理，JPEG 质量 94，最长宽高分别 2,560 和 1,600。192 DPI 把画面挤到左上角的情况已加入 Windows 自检。

| 核对项 | 原图 | Windows 预览 |
| --- | ---: | ---: |
| 当前费用、空位、卡数三者均相符 | 55 / 55 | 55 / 55 |
| 卡费与可读标注一致 | 255 / 255 | 255 / 255 |
| 职业或装置与已知标注一致 | 254 / 257 | 252 / 257 |
| 职业或装置留空 | 3 | 5 |
| 检测到两套面板，拒绝混用 | 1 / 1 | 1 / 1 |

260 张卡中有 5 个价格和 3 个职业被标注遮住，分别从对应分母剔除。219 张其他界面和缺失完整面板的画面上，两个输入版本均无可用读数。原图与 Windows 预览均经过开发回归。首次检查另取的 17 张画面时，15 张读全了关键数值，两张低分辨率画面未能定位。修正后才得到上表结果。以上数据不代表未知设备或 N18 的总体正确率。

**身份交叉检查**。把原图中卡面中央与公开参考头像做相关性比较，排除装置和相似度低于 0.65 的项目，留下 224 张候选。原图有 202 张通过高分条件，Windows 预览有 201 张通过，均与参考匹配的姓名一致。这里的参考匹配与模型共享图鉴来源，缺少独立人工真值，不能据此认定其余卡片的姓名，也不能当成实测准确率。

**复测**。公开问题例如 [MAA #9737](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/9737)、[双窗口 #11958](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/11958)、[抬起的卡片 #12721](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/12721)、[低分辨率 #15851](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/15851) 以及 [高 DPI #16439](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/16439)。[标注清单](tools/vision/hand_cases.json) 包含公开问题编号、文件摘要、价格和职业标注。工具按文件摘要匹配自备原图，只显示计数、差异和可选的职业统计值，不联网。文件名可以不同。

```sh
python tools/vision/verify_hand.py ./local-images --require-all --fit-jobs
```

复测工具仅覆盖上表原图列。需要 Python 3.10+、NumPy、OpenCV 和 Node.js。只核对部分原图时去掉两个参数。仅测试合成数字和界面流程可运行 `node --test tests/hud.test.js tests/reader.test.cjs`，界面测试还需要 Playwright Core 和 Edge。

## 识别方法

- **头像**。32×32 通用分类器覆盖 451 位干员的 1,394 张图和 290 个藏品本体。增加一个针对小图、偏移、压缩和遮挡训练的 32×32 头像分类器，两个首选一致且分数过线才有机会预选。
- **横卡**。按等级圆环和职业标志底板定位。检测选中技能的亮下划线，比较厚度与对比度，利用下划线到圆环的距离修正缩放误差。数字使用本地字体训练的分类器，三角排列的三点标志单独判读。招募判断还检查希望价格条的宽度和高度，金色技能不会单独触发。
- **藏品**。通用分类器与 48×48 藏品分类器、32×32 压缩图分类器加权。再用 48×48 特征网络，比较三种取景的图案相似度和近邻分差。小图允许三次特征复核一致的强候选补选。大图可对截边处作最多五次额外复核，额外取样限在本格内。对相似封面、协议和论断另有 48×48 专用网络，职业书封再看右上角。支援道具单独分类。最后检查相似图标清单、色相和轮廓指纹。小图还会检查裁剪位置略变后名称是否稳定。低于 0.15 的最终候选不展示名称。分数用于排序，不能解释成正确概率。详见 [vision.js](docs/vision.js)。
- **遮挡格**。先找底栏位置并补偿暗色遮罩，末格只用左侧可见区域的 512 位指纹，比较 99 种位置偏移。最高分达到 0.82 才列出候选，前两名分差达到 0.065 才突出首选。两种情况都不勾选。详见 [belt.js](docs/belt.js)。
- 十个图标网络按输出通道做有符号 8 位权重量化，本机解码后用浮点数推理。每个网络用 12 组固定合成输入和 PyTorch 比较，120 组首选一致，最大绝对误差小于 0.000026。这项检查只验证两个运行时算出的结果相符。

## 奖励和交换页

[实机样本重放程序](tools/vision/verify_offers.py) · [定位实现](docs/offer-detect.js)

截取全窗并保留底栏。在「识图 → 二选一 / 失与得」中，先用底栏计数器校准界面缩放，再检查两张奖励卡下方按钮的颜色、字形亮点、边框和上方标题，或检查右侧五列交换区的格边、间隙和格内对比。交换页按顺序读最多三行，从左上角开始，出现缺格就停止，至少要认出连续两格。**不会据此推断背包总数或换回的物品。**

双卡页两项都不自动选中。低分候选可在预览中对比，但必须先核名。奖励不能跨图暂存。交换页只补录勾选项，已知不可交换的物品需要重新核对。没有定位到页面时，可改用手填「取舍」、中央单件框选或手动网格。

| 来源 | 图片 | 格子 | 首选与参考一致 | 识别高分 | 预选 |
| --- | ---: | ---: | ---: | ---: | ---: |
| [MAA #13510](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13510) 的双卡 | 1 | 2 | 2 | 1 | 0 |
| [MAA #14133](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/14133) 的交换页 | 2 | 14 | 14 | 14 | 14 |

参考名用另一套颜色、边缘和位置模板独立复核，两张奖励另有清楚的文字。其余 46 张已登记的底栏图未触发这两种页面。三张开发用原图分别缩放到 7 种宽度，比较原尺寸比例、JPEG 83 和加边框三种处理，63 个变体定位成功，336 个格子的首选均与参考名一致。重复变换不能增加独立样本数。**只找到三张可复核的原图**，宽屏适配、滚动、其他奖励颜色、动画中截图和改版都可能影响定位。无底栏时本模式不会猜测卡片位置。

复现时将 [shelf_cases.json](tools/vision/shelf_cases.json) 中对应的本地原图放到同一目录。脚本只处理哈希匹配的文件。第一条核对全部 49 张，第二条只需三张事件图。

```sh
python tools/vision/verify_offers.py cache/eval --sweep
python tools/vision/verify_offers.py cache/eval --vary
```

## 藏品识别复核

[打开底栏识图](https://qiqiyzhu.github.io/RogueLens/#demo=belt) · [公开问题编号、原图指纹与参考名](tools/vision/shelf_cases.json) · [复测工具](tools/vision/verify_shelf.py)

普通「直面魂灵」中有 20 组藏品按难度换版本。识别先给出本体，再按 N3、N6、N9 三档推到 α、β、γ。**N18 会建议 γ，版本来自难度推断。** 其他模式、难度有误或已有不同版本时请手选。用[国服主题表](https://github.com/Kengxxiao/ArknightsGameData/blob/947d8064edd40d0b0174d6cb87525d5153944d84/zh_CN/gamedata/excel/roguelike_topic_table.json)的 `difficultyUpgradeRelicGroups` 核对 20 组 × 4 个输入版本 × 19 个难度，1,520 种组合一致。支援道具按[图鉴](https://prts.wiki/w/萨卡兹的无终奇语/想象实体图鉴#支援补给站)单列，识图覆盖 6 种。

### v0.21 公开原图

从 MAA 的 32 个公开问题选出 49 张有底栏的画面，含后文历史对照中的原图。用颜色、边缘和位置模板另作参考名，疑难处目视核对，仍有两格不能确定。所有画面均定位到底栏。下表按格子计，首选看本体。高分还要通过同名、版本和模式检查才会预选。连续收集另需两帧一致。

| 格子 | 数量 | 首选符合参考 | 通过高分复核 |
| --- | ---: | ---: | ---: |
| 完整藏品 | 100 | 100 | 96 |
| 支援道具 | 15 | 15 | 14 |
| 遮挡格 | 29 | 28 | 0 |
| 空格 | 50 | 50 格均无候选 | 0 |
| 参考名不确定 | 2 | 不计 | 0 |

15 个支援图标里有 13 个补给站，另两个是起重机和防暴桩。地雷组、轰隆隆、雾机在这组原图中没有样本。样本用于开发，重复场景与同一图标较多，未覆盖所有屏幕。**不能用 115 格全对推算任意实机截图的识别率。**

### v0.21 裁片与误选

种子 199736 与 v0.8 使用相同裁片，已用于开发对照。分类器训练用同一批本体图标，未用玩家的截图训练。为减少跨主题误选，遇到[外观极近的图标](tools/vision/lookalikes.json)时保留候选并要求手选。代价是部分清晰图标也无法直接预选。

| 藏品条件 | 数量 | 首选符合 | 可见正确 | v0.8 高分 | v0.21 高分 | v0.21 高分出错 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 居中 | 290 | 290 | 290 | 288 | 275 | 0 |
| 小图 | 290 | 278 | 278 | 211 | 208 | 0 |
| 强扰动 | 290 | 245 | 229 | 18 | 54 | 0 |
| 截边 | 290 | 290 | 289 | 189 | 169 | 0 |
| 跨主题 | 216 | — | — | 2 | 0 | 0 |

四种正例共 1,160 张，两版同为 706 张通过高分复核。强扰动多选对 36 张，其他三组减少 36 张。旧版两次把跨主题「疗养礼品卡」高分误认作「疗养体验卡」，本版均转手选。完整回放 8,876 张，包含下文的干员、互换和噪声样本，4,258 张高分，未观察到高分错误。

另用 179 个其他主题图标、97 个本主题思绪和券各做两种裁剪，每个种子共 552 张，三组都没有高分误选。其中包括用于找相似图标的参考图。支援道具按 6 种 × 4 种条件 × 15 次重复，每组 360 张。

| 种子 | 支援首选符合 | 支援高分 | 其中错误 | 其他图标高分 |
| --- | ---: | ---: | ---: | ---: |
| 7430271 | 354 | 305 | 0 | 0 / 552 |
| 5815903 | 349 | 294 | 0 | 0 / 552 |
| 76399991 | 354 | 296 | 0 | 0 / 552 |

前两组参与调试，第三组另换随机变换，图标身份仍相同。高分阈值降低误选风险，无法保证从未见过的图标或游戏更新后也能正确拒绝。

## 公开游戏画面抽查

没有收录玩家截图、录像或账号资料。以下均为公开材料的小样本回放。有的画面用于开发，同一设备、录像、干员、藏品会重复出现。JPEG 复测是同一组画面经过 Windows 版预览编码，不能把两组相加当作独立样本。

**横卡**。14 帧标注了 88 张完整可读横卡，含 48 张招募卡和 40 张编队卡。两种输入下，首选姓名、精英阶段、等级均与标注一致。原图 83 张、JPEG 85 张达到头像高分条件。40 张编队卡中 10 张无可读技能，30 张有技能角标。可读的槽位与角标在两种输入下均与标注一致，其中 S1 有 25 张，S2 有 4 张，S3 仅 1 张。等级分布为 1 级 1 张、6 级 3 张、7 级 22 张、专三 4 张。尚缺 2–5 级、专一和专二的实机样本。只统计这些卡，未测所有屏幕中漏检卡片的比例。

画面来源为 MAA 公开问题 [10386](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/10386)、[10412](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/10412)、[10949](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/10949)、[14124](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/14124)、[17276](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/17276)、[17404](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/17404) 及 [15563](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/15563) 的录像第 15、20、25、30、40、70 秒。

**底栏历史对照（v0.8）**。18 张图的 72 个格子先用独立的颜色与位置模板比对记录参考名，1 格无法可靠标注，未计入命中率。参考名可能出错。原图和 JPEG 上，30 个完整图标首选与参考名均相符，旧版各为 17 个。7 个遮挡格从旧版 0 个相符提高到 7 个，JPEG 中有 2 个分差偏小。34 个空格均无候选。未标注的那格得分偏低，未预选。

底栏抽查来自 [11972](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/11972)、[11982](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/11982)、[11992](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/11992)、[12255](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/12255)、[12617](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/12617)、[12762](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/12762)、[12873](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/12873)、[13166](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13166)、[13169](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13169)、[13199](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13199)、[13397](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13397)、[13526](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13526)、[15661](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/15661)、[17211](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/17211)。另用 [13822](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13822) 等定位底栏。

## v0.8 固定种子的裁片测试

种子 199736 在冻结图像模型后用于新旧对照。相同图鉴的同一个图标生成四种输入，训练与测试的图标身份有交集，增强样本由不同的程序生成。总共 8,876 个裁片，包括 6,736 个本主题图标、1,684 个类别互换、240 个空白或噪声、216 个跨主题。首选按分数排序，在界面隐藏弱候选之前统计。「可见正确」要求首选正确且分数至少 0.15。「高分」还需通过多路复核，实际预选另受页面、版本、重复名和练度约束。

| 输入 | 数量 | v0.7 首选正确 | v0.8 首选正确 | v0.8 可见正确 | v0.8 高分 | 其中错误 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 藏品居中 | 290 | 290 | 290 | 290 | 288 | 0 |
| 藏品小图 | 290 | 275 | 278 | 278 | 211 | 0 |
| 藏品强扰动 | 290 | 139 | 245 | 229 | 18 | 0 |
| 藏品截边 | 290 | 287 | 290 | 289 | 189 | 0 |
| 干员居中 | 1,394 | 1,394 | 1,394 | 1,394 | 1,394 | 0 |
| 干员小图 | 1,394 | 1,381 | 1,388 | 1,388 | 1,180 | 0 |
| 干员强扰动 | 1,394 | 596 | 1,020 | 1,001 | 128 | 0 |
| 干员截边 | 1,394 | 1,256 | 1,393 | 1,393 | 850 | 0 |

小图为 27–46 像素并加 JPEG 压缩，强扰动为 18–36 像素并增加偏移、遮挡。全部输入中高分由 3,714 增至 4,260，高分错误由 6 降至 2。两次仍然出错的跨主题输入都被识别为「疗养体验卡」。跨主题复用相似图标不能靠分数消歧。跨主题参考图先排除 11 个极相似样本，固定分配 161 个训练、108 个留验，每个留验图标测两种裁剪。类别互换和噪声均未得到高分。开发时用过的种子 483851、185991、6731289 不计入上表。

### 第四格遮挡

另测 4 个种子 561973、604823、916317、106321，开发种子 7246 未计。每个种子用 290 个藏品按三种条件模拟右侧渐暗，再测 108 个跨主题负例。前三列检验排序，后几列对应界面筛选。**突出首选仍需手选**。

| 图标与条件 | 总数 | 首选正确 | 前三含答案 | 列出候选 | 突出首选 | 突出但错误 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 62 像素，渐暗 | 1,160 | 1,058 | 1,106 | 1,154 | 925 | 0 |
| 65–109 像素，压暗和 JPEG | 1,160 | 1,030 | 1,097 | 1,100 | 858 | 0 |
| 34–49 像素，强压缩 | 1,160 | 1,004 | 1,075 | 882 | 598 | 0 |
| 跨主题 | 432 | — | — | 36 | 1 | 1 |

识图准确度、关卡推演和真实整局通关率是三个独立指标。以上结果不能用来推断玩家在 N18 的通关率。

## 离线复核和再训练

运行已发布模型无需安装 Python。复核使用 Python 3.11、Node.js 24、PyTorch 2.7.1、NumPy 2.4.6、OpenCV 4.13 和 Pillow 11.3。仅比较两个运行时不需要图像资料。

```sh
python tools/vision/check_runtime.py
```

训练资料来自 [PRTS](https://prts.wiki/w/萨卡兹的无终奇语/想象实体图鉴) 图标目录 `roguelike_topic_itempic` 和 [ArknightsGameResource 的 avatar 目录](https://github.com/yuanyan3060/ArknightsGameResource/tree/main/avatar)。资源权利归相应权利人。本仓库只含权重、代码、名称和指纹。自行准备有权使用的本地参考图后，按 [inputs.json](tools/vision/inputs.json) 将 PNG 文件分别放入 `cache/faces`、`cache/icons` 和 `cache/rejects`。不要把私人游戏画面放进该目录。其他输入按 [支援道具](tools/vision/support_inputs.json)、[其他主题](tools/vision/other_icons.json)、[思绪与券](tools/vision/other_ui.json) 的相对路径和 SHA-256 放在 `cache` 下，保留原始字节。脚本不联网下载图片。

以下命令从 `tools/vision` 运行。本地先执行 `python prepare.py`。只重测随附权重时，在空目录中用 `python unpack_models.py --out .` 提取十个 RLV 文件以及 `left.bin` 和 `contour.bin`，跳过训练。提取脚本拒绝覆盖已有的同名文件。再训练时使用以下命令。不同硬件、库版本和本机字体会带来差异。

```sh
python fit_model.py --out v3 --steps 21000 --batch 320 --seed 711 --interval 1000
python fit_model.py --relic --out relic48 --steps 12800 --batch 224 --seed 1925 --interval 800 --rest 0.23
python train_noisy.py --out noise32
python train_noisy.py --portraits --out portrait32 --seed 18413 --batch 320 --steps 26500 --rest .32
python train_noisy.py --books --out book48 --seed 317752 --batch 224 --steps 15500 --rest .46
python train_deploy.py --out deploy32
python train_redeploy.py --out redeploy32
python fit_signatures.py
python train_anchor.py
python train_support.py
python train_corner.py
python find_lookalikes.py
python fit_contours.py
python package_models.py v3.rlv relic48.rlv --out local-models.js
python check_runtime.py --bundle local-models.js
python train_digits.py --out local-digits.js
```

复核 v0.21。第二条可改用种子 5815903、76399991 并更换日志名。第三条要求原图文件字节和清单相符，去掉 `--require-all` 可只测手头有的部分。最后一条读取国服数据目录中的 `roguelike_topic_table.json`。

```sh
python verify_model.py --model v3.rlv --expert relic48.rlv --noisy noise32.rlv --portrait portrait32.rlv --books book48.rlv --anchor anchor48.rlv --support support32.rlv --contour contour.bin --corner corner32.rlv --seed 199736 --negatives --exclude cache/excluded.json --log latest.ndjson
python verify_other.py --seed 7430271 --log other-icons.ndjson
python verify_shelf.py cache/eval --require-all
python check_tiers.py cache
```

使用相同输入运行历史对照和遮挡格评估。将最后一条的种子和日志名换成上表其余三组即可汇总。不要额外传入 `--ui`，该选项会改变负例采样。每行日志只含类别、候选和计时等数值，不含图像。

```sh
python verify_model.py --model v3.rlv --expert relic48.rlv --seed 199736 --negatives --exclude cache/excluded.json --log old.ndjson
python verify_model.py --model v3.rlv --expert relic48.rlv --noisy noise32.rlv --portrait portrait32.rlv --books book48.rlv --seed 199736 --negatives --exclude cache/excluded.json --log new.ndjson
python verify_belt.py --seed 561973 --log belt-561973.ndjson
```
