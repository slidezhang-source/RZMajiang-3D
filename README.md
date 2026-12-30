# RZMajiang 3D · 黔中牌室（Three.js 单机版）

基于 **Three.js + React + TypeScript + Vite** 构建的贵州捉鸡麻将 3D 纯前端项目。游戏规则引擎、「专家」决策算法、计分结算与听牌推演全部通过 Git 依赖复用自 [`slidezhang-source/RZMajiang`](https://github.com/slidezhang-source/RZMajiang)。

## 快速启动

环境要求：Node.js 18+

```bash
npm install      # 自动拉取 RZMajiang 核心依赖并同步牌面贴图资源
npm run dev      # 启动本地开发服务：http://localhost:5174/
```

生产构建与类型检查：

```bash
npm run build    # 执行 tsc --noEmit && vite build
npm run preview  # 预览构建产物（0.0.0.0:5993）
```

## 服务器一键部署（默认 `5993` 端口）

在服务器上克隆仓库后，直接运行 `./deploy.sh` 即可自动完成依赖安装、贴图同步、生产构建、后台守护启动以及 `/health` 健康检查：

```bash
git clone https://github.com/slidezhang-source/RZMajiang-3D.git
cd RZMajiang-3D
./deploy.sh          # 一键安装、构建并部署到 0.0.0.0:5993
```

常用运维命令（也可通过 `npm run server:*` 调用）：

```bash
./deploy.sh status   # 查看服务 PID、监听端口与构建版本
./deploy.sh logs     # 实时查看日志（.runtime/logs/web.log）
./deploy.sh restart  # 修改代码后重新构建并重启
./deploy.sh update   # 拉取最新代码 + 更新上游 RZMajiang 引擎依赖并重启
./deploy.sh stop     # 停止后台服务
```

如需自定义端口或接入本机 `8787` DeepSeek Agent 服务，可在项目根目录创建 `.env.local`（如 `MAHJONG_3D_PORT=5993`）。

## 专家决策

单机和联机默认使用「专家」。提示、托管、电脑席位和换牌推荐直接调用引擎。描金方印在当前能打听的合法舍牌里选出专家推荐的一张。完整提示还会考虑胡牌、杠牌等动作，所以两者可能不同。

依赖锁定到含十三烂的[专家引擎版本](https://github.com/slidezhang-source/RZMajiang/blob/6353f5c7de7b75137564316498b39ebd39d355d6/docs/expert.md)。升级时将下方的 `COMMIT_SHA` 替换为目标提交，保留更新后的清单与锁文件。

```bash
npm install "git+https://github.com/slidezhang-source/RZMajiang.git#COMMIT_SHA"
node --test tests/*.test.mjs
npm run build
```

## 核心特性

- **零规则双写**：通过 `package.json` 直接依赖 `RZMajiang`（锁定具体提交），完整复用 108/72 张牌墙、不洗牌续局、开局换牌、摸打响应状态机、报听锁牌、海底捞月、捉鸡/冲锋鸡/责任鸡/金鸡/烧鸡/素瓜豆与查叫结算。
- **108 张持久化实体圆角牌池**：基于 `RoundedBoxGeometry` 构建温润象牙白牌面与深竹青翡翠牌背，支持 17 批真实发牌、抓牌/甩牌抛物线轨迹、开局换牌滑行、报听宣言横置牌、立体杠牌来源铜标与结算全桌推牌亮面。
- **多视角与双端手势**：支持「实战视角 / 茶室俯视 / 自由观赏（OrbitControls）」平滑切换；桌面端支持悬停抬牌、同名牌全桌 3D 泛光联动、单击出牌与向上拖拽甩牌；触屏端支持二次点击确认防误触。
- **完整单机辅助与复盘工具**：内置开局大厅、随机数种子复现、规则速查手册、预制与自定义四维规则编辑器、实时听牌浮窗（`听 N` 底分看板与听牌方印，青印表示打出可听，描金朱印标出最优出牌）、AI 决策提示与智能托管、18 种国风仪式动效与实录语音播报、逐家计分明细、跨局总得分账本、决策快照 YAML 导出与单机搓牌调试器。
