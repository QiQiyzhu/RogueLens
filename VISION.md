# 本机图像识别

## 从一张图开始

1. 打开网页或桌面端，点击「识图」。选本地图片，拖入文件或在识图弹窗按 `Ctrl+V`。绑定窗口的 Windows 版也可以手动获取一帧。桌面连续读屏仍然走文字识别。
2. 「编队横卡」在等比画面中搜索等级圆环，尝试读取头像、等级、精英化和技能槽。识别不到圆环时可改用「头像网格」。框住相同大小的头像，填行列数和间隙，点击识别。预览中只画候选框，不需要上传游戏画面。
3. 「底栏藏品」默认框住 16:9 画面底边四格。「中央奖励」适合若有所悟的奖励页。布局不同可以拖动重画选区，或选择「藏品网格」。裁剪尽量保留完整图标，去掉格间文字。
4. 查看小图和分数，改错项，取消不想加入的候选。空白格可以输入完整名称。藏品本体和 α、β、γ 共用候选，必须手动选具体版本。检测到招募界面时默认不勾选。干员识别结果还要核对携带技能、等级、信赖、潜能和专精。
5. 关闭弹窗清除预览。可记住同一宽高比下的相对选框和行列，图像本身不写入配置、战绩或分享链接。手动获取的窗口图只接收当前请求，切换目标会清除旧预览。

不要把游戏外截图当作识别输入。图像分数用来排序，无法解释成正确概率。遮挡、换肤、压缩、异主题同图图标、天赋和技能选中框都会影响结果。

## 模型和检查

- 32×32 RGB 分类器有 451 名干员、290 个藏品本体及一个拒识类。共 1,394 张干员图和 290 张藏品图。20 组对应的 60 个强化版本用人工选择消歧。第二个 48×48 分类器复核藏品，另有一套用系统字体数字训练的小型分类器读等级。
- 两个图标网络都使用四层步幅为 2 的卷积和两个全连接层。导出时折叠批归一化，按输出通道做有符号 8 位权重量化。浏览器在本机解码后用浮点数做前向计算。每个网络在 12 组固定合成输入上的首选与 PyTorch 一致。32 和 48 模型输出的最大绝对误差分别约 0.0000172、0.0000072。这只验证运行时实现。
- 先检查裁剪尺寸和对比度，再比较原图与不同缩放的分类结果。两路藏品分类首选一致，各自得分至少 0.60、0.86，按 36% 和 64% 加权后至少 0.90，才标高分。低于 0.15 的最终候选不显示猜测姓名。高分格也要核对后提交。规则见 [vision.js](docs/vision.js)、[识图弹窗](docs/recognize.js)。
- 目前没有用整局通关标签训练图像模型。头像识别、出怪计算、战斗复盘的指标各自独立。

## 测了什么

下表是固定种子 483851 的浏览器模型回放。每一行的首选正确数包含需要人工核对的候选，统计点在界面隐藏低分结果之前。「高分错误」仅统计通过图像阈值后仍选错的格子。测试与训练使用相同图鉴本体，合成裁剪由另一段采样器生成。它只能反映对裁剪误差的耐受程度。

| 输入 | 图标数 | 首选正确 | 高分 | 高分错误 |
| --- | ---: | ---: | ---: | ---: |
| 藏品，居中 | 290 | 290 | 278 | 0 |
| 藏品，27–46 像素加 JPEG 压缩 | 290 | 280 | 157 | 0 |
| 藏品，18–36 像素加遮挡和强偏移 | 290 | 156 | 3 | 0 |
| 藏品，放大截边 | 290 | 288 | 71 | 0 |
| 干员，居中 | 1,394 | 1,394 | 1,394 | 0 |
| 干员，小图 | 1,394 | 1,382 | 1,069 | 0 |
| 干员，强扰动 | 1,394 | 577 | 96 | 0 |
| 干员，放大截边 | 1,394 | 1,262 | 593 | 1 |

- 将干员和藏品的输入类型互换 1,684 次，240 个空白、边框和噪声格，520 个助手自身界面裁剪，均未得到高分。异主题图标预先排除 11 个非常相似的图例，再固定划分 161 个训练、108 个留验。留验图标每个测两种裁剪，216 次中有 5 次被误判为本主题高分。跨主题复用图标不能依靠图像消歧。
- **实机画面小样本**来自 MAA 公开问题 [10386](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/10386)、[10412](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/10412)、[14124](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/14124)、[17404](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/17404) 的五张截图和 [15563](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/15563) 录像。五图共 27 张完整横卡、四帧共 27 张完整横卡用于调试。最终每组首选姓名、等级和精英阶段符合人工标注，26 和 24 张达到姓名高分阈值。另留出同一录像的第 15 秒和第 25 秒，在 16 张完整横卡上三个字段均与人工标注一致。录像可能重复出现相同干员，分辨率与设备没有独立抽样。技能槽尚未单独计分，不可外推成所有玩家的实测准确率。
- [13822](https://github.com/MaaAssistantArknights/MaaAssistantArknights/issues/13822) 公开截图用于调试底栏位置。前三个图标与人工比对一致，右侧遮挡的第四格首选错误且低分，界面留空。该样例不足以估计实机藏品的误报率。没有收录原始截图、录像或用户战绩。

## 离线复核和再训练

运行已发布模型无需安装 Python。复核使用 Python 3.11、Node.js 24、PyTorch 2.7.1、NumPy 2.4.6、OpenCV 4.13 和 Pillow 11.3。仅比较两个运行时不需要图像资料。

```sh
python tools/vision/check_runtime.py
```

训练资料来自 [PRTS](https://prts.wiki/w/萨卡兹的无终奇语/想象实体图鉴) 图标目录 `roguelike_topic_itempic` 和 [ArknightsGameResource 的 avatar 目录](https://github.com/yuanyan3060/ArknightsGameResource/tree/main/avatar)。资源权利归相应权利人。本仓库只含权重、代码、名称和指纹。自行准备有权使用的本地参考图后，按 [inputs.json](tools/vision/inputs.json) 将 PNG 文件分别放入 `cache/faces`、`cache/icons` 和 `cache/rejects`。不要把私人游戏画面放进该目录。脚本不联网下载图片。

以下命令从 `tools/vision` 运行。训练会生成本地权重和检查点，使用不同硬件或软件版本时结果会有波动。发布包中的模型可以用 `check_runtime.py` 单独检验。若需重测发布模型，用 `unpack_models.py` 在新目录提取两个 RLV 文件，跳过训练命令。

```sh
python prepare.py
python fit_model.py --out v3 --steps 21000 --batch 320 --seed 711 --interval 1000
python fit_model.py --relic --out relic48 --steps 12800 --batch 224 --seed 1925 --interval 800 --rest 0.23
python verify_model.py --model v3.rlv --expert relic48.rlv --negatives --exclude cache/excluded.json --seed 483851
python package_models.py v3.rlv relic48.rlv --out local-models.js
python check_runtime.py --bundle local-models.js
python train_digits.py --out local-digits.js
```

可用 `--ui` 传入一张自行截取的助手界面图测试负例。基准使用当时的开发版窗口，原始负例不随程序分发。缺省时跳过界面裁剪，此后的随机采样会变化。字体按本机可用文件选择。训练、评估和前端推理都不需要玩家登录或游戏进程。
