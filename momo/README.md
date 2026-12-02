# momo 羊绒团织

独立于 Party 的公开款式展示页，线上入口 `/momo/`，无游戏账号登录要求。

本地预览：在仓库根目录运行 `node momo/server.mjs`，打开 http://localhost:3030/momo/ 。生产由 Nginx 直接提供 `public/` 静态文件。

编辑 `public/catalog.json` 管理款式：`name` 为全名，`shortName` 为卡片标题，`image` 为图片路径，`status` 使用 `open`（正在开团）或 `closed`（已截团），`delivery` 为预计交付说明，`url` 为真实 http/https 拼团链接。所有资料确认后将 `demo` 改为 false，并删除交期里的演示字样。无链接时显示“待补充”，不会跳转到虚构地址。预览后按仓库约定提交并推送 master。

图片由负责人提供并确认对应：395 → IMG_5660.PNG；398 → 10332_1796207455.JPG；288 → IMG_5661.JPG。保留原图及原有水印。本演示中的状态和交期不是实际开团承诺。
