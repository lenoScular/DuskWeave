# Open Vetta 设计画布移植

来源：[Open Vetta](https://github.com/openvetta/open-vetta/tree/8c8c39a55c709fd43ab72c367ce070fdc5d35634/packages/plugins/presets/vetta-ui-design)，固定提交 `8c8c39a55c709fd43ab72c367ce070fdc5d35634`，Apache-2.0。保留上游许可证。`src/` 中保留原版画布、工具栏、交互设备壳、批注和历史界面；`engine/` 是原版 React/Vite 引擎；`history-runner/` 源码来自同一提交。

移植边界：暮色提供真实项目会话、目录选择、设计文件授权与隔离协议；预览由固定依赖静态构建，不执行项目安装脚本或开发服务器配置。画布中重新载入可重编预览。`DuskVettaHost.jsx` 和 `host-sdk.jsx` 是暮色适配层。未接入 Vetta 插件市场、批注自动派活、第三方稿件依赖安装和独立浏览器预览；不能以原版组件存在推断这些宿主特性可用。
