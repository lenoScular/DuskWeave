# 暮色 · DuskWeave

| 目录 | 内容 |
| --- | --- |
| [dusk/](dusk/) | 暮色桌面应用。在这边开发，依赖和启动命令都在该目录独立运行。 |

上游 EnsoCode 源码见 [J3n5en/EnsoCode](https://github.com/J3n5en/EnsoCode)，基线 `ded32f21`，本仓库不再保留副本。

当前设计稿是[浅色交互画板](dusk/design/dusk-workspace-light.vetd/)，与其他[设计素材](dusk/design/)放在同一目录。

## 运行暮色

需要 Node.js 22 或更新版本。已安装 pnpm 的环境可以省略 `corepack`：

```bash
cd dusk
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

详见[暮色开发说明](dusk/README.md)。暮色使用自己的应用数据，不读取或迁移上游版本的设置。
