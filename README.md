# Party Games

好友聚会游戏平台：游戏大厅、Party 与马尼拉。源码导入自 2026-12-01 的服务器版本。

| 目录 | 内容 | 本地入口 |
| --- | --- | --- |
| game-hub | 登录、资料、签到、头像框、好友与房间入口 | /games/ |
| party-host | 狼人杀、阿瓦隆、谁是卧底、真假释义等聚会游戏 | /party/ |
| manila | 多人马尼拉桌游 | /manila/ |
| momo | 羊绒团织：开团款式、截团与预计交付 | /momo/ |

## 本地运行

需要 Node.js 22 或更新版本。项目不需要安装 npm 依赖，使用的第三方库已随源码保存。

```sh
git clone https://github.com/AuferGachet/party-games.git
cd party-games
npm run dev
```

打开 http://localhost:3021/games/ 。首次启动自动生成 player1 至 player8 八个开发账号，各自随机密码保存在 `.local/credentials.json`。运行数据和凭据都在被 Git 忽略的 `.local/` 下。不要将它们提交或用于生产账号。

开发入口 3021 将请求代理到 Party 的 3022 和 Manila 的 3013，保持同源登录、头像与头像框共享。请先确保这三个端口空闲；按 Ctrl+C 结束全部开发服务。

可在首次启动前用环境变量 `GAME_USERS` 指定恰好八个不重复的账号名，以英文逗号分隔。已有本地种子时必须使用匹配的账号名单；启动器不会覆盖已有账号密码。

## 验证与协作

```sh
npm test
npm run check:secrets
```

`npm test` 顺序运行三个项目的测试；部分集成测试会监听本地端口。凭据检查针对 Git 已跟踪的文件，新文件需暂存后再检查。GitHub Actions 会在推送与 PR 时执行检查和测试。

### 每次修改后同步到远程 master

**所有参与者每次修改完成并通过验证后，都必须将改动提交并同步到 GitHub 的 `master` 分支，不能只保留在本地或服务器上。** 默认分支和协作基线统一使用 `master`。

有写权限的成员可以在 `master` 提交并推送。例如（将文件名替换为本次实际修改的文件）：

```sh
git switch master
git pull --ff-only origin master
# 完成修改及必要的验证后：
git add README.md CONTRIBUTING.md
git diff --cached
npm run check:secrets
git commit -m "说明本次修改内容"
git pull --rebase origin master
git push origin master
```

如果拉取时有未提交修改或出现冲突，先妥善保存改动、解决冲突并重新验证，再推送；不要强制覆盖别人的提交。使用功能分支的成员应创建以 `master` 为目标的 Pull Request，合并到远程 `master` 后才算同步完成。没有写权限的成员可通过 Fork 和 PR 提交。

推送后确认 GitHub 上的 `master` 已包含本次提交，并查看自动测试结果。协作细节见 [CONTRIBUTING.md](CONTRIBUTING.md)。本仓库没有自动部署到生产服务器的流程。

## 部署说明

三个服务分别运行各目录下的 `node server.mjs`。生产使用反向代理提供同域的 `/games/`、`/party/`、`/manila/`，并配置 HTTPS。常用配置：

- 三个服务：`HOST`、`PORT`、`DATA_DIR`；Party 与 Manila 另设 `BASE_PATH`。
- 大厅：`GAME_USERS`（八个账号名）、`ACCOUNT_SEED`（仓库外的 scrypt 密码记录 JSON 文件）、`COOKIE_SECURE=1`。
- Party 与 Manila：`HUB_REQUIRE_LOGIN=1`、`HUB_ORIGIN` 指向大厅内部地址。

公开版本默认账号名为 player1 至 player8。部署到已有环境时，必须将大厅的 `GAME_USERS` 配为原有账号名单，并保留原数据目录和密码记录；不能直接用开发账号替换线上配置。生产种子可使用 `game-hub/profiles.mjs` 的 `passwordRecord` 生成，结构与开发启动器生成的种子相同。

各子项目 `deploy/` 和 README 保留历史部署资料；执行前请核对路径、域名及环境参数。玩家资料、题库、房间与历史牌局等运行数据没有上传，迁移时应单独备份和恢复。导入范围见 [docs/IMPORT.md](docs/IMPORT.md)。

## 素材与许可

公开仓库不代表第三方角色、美术或商标可自由商用。素材来源与依赖许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。本仓库未为全部项目内容授予统一开源许可证。

## momo 羊绒团织展示页

独立预览运行 `node momo/server.mjs`，访问 http://localhost:3030/momo/ 。款式、交期和拼团链接在 `momo/public/catalog.json` 维护，详见 [momo/README.md](momo/README.md)。
