# 星栈酒馆无插件版构建

本地构建 `0.3.1`（版本代码 8）沿用 `0.3.0` 的包名。APK 位于 `artifacts/xingzhan-tavern-v0.3.1.apk`。从带星栈合成的版本覆盖安装时会移除该扩展目录及设置，请先备份所需数据。

在「API 连接 → 聊天补全 → Google Vertex AI」的模型列表中，可以选择 Gemini 4 Hydrogen、Neon 和 Carbon。直连时请将区域设置为 `global`、`us` 或 `eu`，详见 [Google Cloud 的 Gemini 4 指南](https://docs.cloud.google.com/gemini/platform/models/start/get-started-with-gemini-4)。切换模型会保留原有区域设置。

点击列表下方的「自定义模型 ID」，输入模型 ID 后点「使用此模型」。只填 ID，例如 `gemini-4-neon`，不要填完整网址或资源路径。当前选择会随连接设置保存，也可通过绑定连接的预设恢复。

正式版 `0.3.0`（版本代码 7）沿用下述 `slim-local.5` 功能和包名。

`0.2-probe-nosynthesis-slim-local.5`（版本代码 6）在单聊和群聊的输入框左侧增加「最近的聊天」时钟按钮。点击后返回并展开酒馆首页的最近聊天列表，点一条记录就能打开对应会话。正在生成回复时，先停止生成再切换。

`0.2-probe-nosynthesis-slim-local.4`（版本代码 5）支持在手机上打开「世界书 → 选择以编辑」，输入书名片段，在当前用户的全部已导入世界书中检索。点选结果即可打开对应世界书编辑，无需切换角色卡。

`0.2-probe-nosynthesis-slim-local.3`（版本代码 4）使用相同包名和签名，可覆盖 local.1 和 local.2。启动 SillyTavern 1.19.0 时会校验四个聊天运行文件，再原子替换已识别的旧文件。打开启动计时插桩、手工改过这些文件或切换到其他酒馆版本时，宿主会在日志中记录跳过原因。

普通单聊可通过 `python -X utf8 scripts/chat-timings.py <ADB序列号> --count 3` 查看最近三次发送。每行毫秒数相对于点击发送。OpenAI 兼容接口可以关联前后端的同一请求编号，看到本地保存、向上游发出请求、收到上游响应头与首块、WebView 处理首个事件，以及正文首次具备可见文字的渲染帧。只有思考或工具调用的回复可以没有正文首字时间。计时记录仅包含请求编号、阶段和时间。

local.3 在首段正文到达时立即安排显示。正文达到 1,024 个 UTF-16 代码单元后，流式输出期间两次完整 Markdown 排版至少间隔 100 毫秒，收尾时立即排版最后一段。只有思考内容变化时，思考面板继续更新。意外断流会给出提示，已有正文和思考随当前候选一起保存。手动停止沿用正常的停止流程。

`0.2-probe-nosynthesis-slim-local.1` 是独立预发布构建，包名为 `cn.jiuguan.probe`，版本代码为 `2`。它不包含星栈合成插件资源。它与普通无插件版相比，仅裁剪酒馆依赖包中的测试/示例/文档/覆盖率素材、源码映射、TypeScript 声明及重复的 ONNX WASM 文件；酒馆代码、`onnxruntime-web` 的 JS 运行库和 `sillytavern-transformers/dist` 的 WASM 文件保留。

`0.3.1` 将 `src/prompt-converters.js` 纳入升级校验，共覆盖五个运行文件。如果修改了 `scripts/make-chat-patch.py` 中列出的任一 vendor 文件，构建前请用 local.2 和 v0.3.0 两份原始 APK 重新生成补丁。加上 `--check` 可只校验生成结果。

```powershell
python -X utf8 scripts/make-chat-patch.py artifacts/xingzhan-tavern-v0.2-probe-nosynthesis-slim-local.2.apk artifacts/xingzhan-tavern-v0.3.0.apk
```

在配置好项目原有 Android 构建环境与 `vendor/SillyTavern` 依赖后，运行以下命令构建无插件 APK。

```powershell
node scripts/pack-tavern.mjs --slim
./scripts/build-slim.ps1
```

脚本将构建结果另存到 `artifacts/`，并恢复常规 `app/src/main/assets/tavern.zip` 与 `app-debug.apk`。瘦身打包时会先逐一验证两套 WASM 文件的 SHA-256 相同，若不同则停止构建。

本次 local.3 已在一加 PKX110 上从 local.2 覆盖安装，校验了签名、手机实际安装包、两层 ZIP 和启动后生效的四个聊天运行文件。本轮实测使用远端 OpenAI 兼容连接和可控流服务。覆盖安装旧的有插件版本会移除插件目录及其设置，请先备份数据。既有安装上的 `.ready-v1` 标记会使新的酒馆依赖包跳过整包解压，已知版本的聊天脚本会单独升级。
