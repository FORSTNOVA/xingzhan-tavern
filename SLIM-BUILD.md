# 无星栈合成插件的瘦身测试版

`0.2-probe-nosynthesis-slim-local.1` 是独立预发布构建，包名为 `cn.jiuguan.probe`，版本代码为 `2`。它不包含星栈合成插件资源。它与普通无插件版相比，仅裁剪酒馆依赖包中的测试/示例/文档/覆盖率素材、源码映射、TypeScript 声明及重复的 ONNX WASM 文件；酒馆代码、`onnxruntime-web` 的 JS 运行库和 `sillytavern-transformers/dist` 的 WASM 文件保留。

在配置好项目原有 Android 构建环境与 `vendor/SillyTavern` 依赖后，运行：

```powershell
node scripts/pack-tavern.mjs --slim
./scripts/build-slim.ps1
```

脚本将构建结果另存到 `artifacts/`，并恢复常规 `app/src/main/assets/tavern.zip` 与 `app-debug.apk`。瘦身打包时会先逐一验证两套 WASM 文件的 SHA-256 相同，若不同则停止构建。

这份 APK 完成了 Gradle 构建、APK 签名、两层 ZIP 完整性及文件清单检查，尚未在手机上验证启动或本地模型推理。覆盖安装旧的有插件版本会移除插件目录及其设置；请先备份数据。既有安装上的 `.ready-v1` 标记还会使新的酒馆依赖包跳过重新解包，因此 APK 变小不等于原安装数据立即变小。
