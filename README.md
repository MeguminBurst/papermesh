# PaperMesh

[下载 v0.1.0](https://github.com/MeguminBurst/papermesh/releases/tag/v0.1.0)　·　下载单个 HTML 后可在本地浏览器离线打开。源码与预构建版本包含在 ZIP 文件中。

![PaperMesh 运行界面](docs/preview.jpg)

A local-first spatial notebook with convergent field-level edits.

打开同一画板的两个标签页。在 B 页暂停同步并改标题，在 A 页拖动同一张便签，回到 B 页恢复同步。标题和位置应该同时保留。可动手切换列表与画布，编辑标签、连线，搜索，或从回收站恢复。

- 双击画布空白处新建。N 新建，0 全览，Ctrl+Enter 保存，Ctrl+Z 条件撤销。手机默认列表阅读。
- 跨设备通过 JSON 快照导入合并。分享前检查数据。快照包括回收站，Markdown 仅包含匹配当前搜索的便签。
- 同源标签页使用 BroadcastChannel 和 IndexedDB。首次打开有一块示例板，之后自动读取同源持久化内容。浏览器的 file 协议隔离和隐私设置可能影响同步或保存。需要固定来源时可在 dist 目录运行 `python -m http.server 7813 --bind 127.0.0.1`，然后用同一个本机地址打开两次。暂停期间新修改留在内存，请先恢复或导出。

## 冲突策略

`src/core.ts` 按便签 ID 合并映射。每个字段保留一个带逻辑时钟和作者 ID 的寄存器。时钟优先，相同时按作者标识排序。异常同版本值按规范化后的字段序列化文本打破平局。位置作为整体提交。删除写入独立标记，过期文本更新不会复活便签。恢复操作保留其他字段的新值。撤销仅在相关字段和删除状态未被替换时执行。

两人同时离线改同一文本时只保留一个版本。不同字段可独立合并。无字符级合并、账号、云服务器或权限系统。每板含删除记录最多 1500 项。导入只接受受信快照。全量合并的耗时随便签数量增长，适合个人小型白板。`test/suite.ts` 用固定种子重复 300 轮乱序和重复交付测试，浏览器测试覆盖双页离线编辑、恢复与持久化。

## 开发与测试

双击 `dist/PaperMesh.html` 即可离线体验。开发环境使用 Node.js 24.14+ 和本机 Chromium 系浏览器。若安装路径非常规，可指定 `CHROME_PATH`。

```sh
npm ci
npm run verify
npm run format:check
```

`verify` 顺序执行严格类型检查、打包、核心测试和浏览器测试。浏览器测试会将桌面与手机截图写入 `artifacts/`。提交前运行 `npm run fmt`。仓库内附 GitHub Actions 配置。开发依赖只用于构建与测试。

## 许可

MIT · 0.1.0 · MeguminBurst
