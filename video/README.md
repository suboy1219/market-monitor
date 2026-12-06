# Market Monitor 视频素材

按 `D:\projects\cpg-github\PUBLISHING.md` 的交付格式生成当前项目介绍视频：中文供抖音、快手使用，英文供 X 使用。此次任务仅制作素材，不包含上传或发布。发布流程中的平台账号、历史作品和其他项目的功能承诺均未沿用。

## 交付

| 语言 | 视频 | 封面 | 发布文案 | 可选字幕 |
| --- | --- | --- | --- | --- |
| 中文 | `zh/market-monitor-zh.mp4` | `zh/market-monitor-zh-cover.png` | `zh/market-monitor-zh.md` | `zh/market-monitor-zh.srt` |
| English | `en/market-monitor-en.mp4` | `en/market-monitor-en-cover.png` | `en/market-monitor-en.md` | `en/market-monitor-en.srt` |

规格：1080 × 1920、9:16、30 fps、H.264 / yuv420p、AAC 48 kHz 双声道、MP4 faststart。两版均有对应语言的 AI 配音、内嵌字幕、界面截图动效及配套 PNG 封面。没有使用第三方音乐或媒体。封面与成片保持同一画幅。

## 内容与事实范围

- 使用隔离浏览器会话，截取本项目实际的本地浏览器演示界面，不读取真实用户配置。
- 行情和历史均为项目明确标注的演示数据，成片全程有对应说明。浏览器界面为中文，英文版另配英文讲解和字幕。
- 展示指数、美股与港股自选、历史曲线和明暗主题。指标身份与单位按共享核心保留。
- 区分 Android / Windows / VS Code 可安装客户端与 HarmonyOS NEXT / 微信小程序 / 浏览器源码预览；不将各端功能描述为完全一致，也不宣称跨端同步。
- 展示 GitHub 仓库地址与 VS Code 扩展标识。没有继承其他项目的无遥测、完全离线等承诺。
- 合成配音：中文 `zh-CN-XiaoxiaoNeural`，英文 `en-US-AriaNeural`。发布时应按平台提供的声明入口披露。

## 重新生成

需要 Node.js 22+、项目依赖、可用的 Microsoft Edge，以及 Python 3.8+。渲染脚本使用 Windows 自带微软雅黑字体。Edge TTS 生成配音需要网络，会发送脚本中公开的产品介绍文字；截图和视频合成在本机完成。

```powershell
python -m pip install -r scripts/video/requirements.txt
npm run build
node scripts/video/capture.cjs
python scripts/video/render.py
```

`brief.json` 保存双语脚本、标题和分镜。最终中英文视频、封面、字幕和发布文案纳入 Git，便于直接获取配套素材。中间素材、逐场配音、时间线清单和分段视频位于 `video/work/`；该目录不纳入 Git。已生成配音会复用，修改配音文本或声音后需先删除对应 `video/work/<语言>-<场次>.mp3` 再运行。`--prepare-only` 只准备画面与配音，`--render-only` 使用现有素材重新编码。

检查方式：全片解码、分辨率 / 帧率 / 编码与音频检查、逐场画面抽检、字幕时间线与配音脚本核对。任何真实行情、平台发布状态或商店页面变化应在正式发布前另行核实。
