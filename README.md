# RZMajiang 3D · 黔中牌室（Three.js 单机版）

基于 **Three.js + React + TypeScript + Vite** 构建的贵州捉鸡麻将 3D 纯前端项目。游戏规则引擎、6 档贵州确定性算法 AI、计分结算与听牌推演全部通过 Git 依赖复用自 [`slidezhang-source/RZMajiang`](https://github.com/slidezhang-source/RZMajiang)。

## 快速启动

环境要求：Node.js 18+

```bash
npm install      # 自动拉取 RZMajiang 核心依赖并同步牌面贴图与语音资源
npm run dev      # 启动本地开发服务：http://localhost:5174/
```

生产构建与类型检查：

```bash
npm run build    # 执行 tsc --noEmit && vite build
npm run preview  # 预览构建产物
```

升级上游规则引擎与 AI 算法：

```bash
npm update rzmajiang
```

## 核心特性

- **零规则双写**：通过 `package.json` 直接依赖 `RZMajiang`（`#dev`），完整复用 108/72 张牌墙、不洗牌续局、开局换牌、摸打响应状态机、报听锁牌、海底捞月、捉鸡/冲锋鸡/责任鸡/金鸡/烧鸡/素瓜豆与查叫结算。
- **108 张持久化实体圆角牌池**：基于 `RoundedBoxGeometry` 构建温润象牙白牌面与深竹青翡翠牌背，支持 17 批真实发牌、抓牌/甩牌抛物线轨迹、开局换牌滑行、报听宣言横置牌、立体杠牌来源铜标与结算全桌推牌亮面。
- **多视角与双端手势**：支持「实战视角 / 茶室俯视 / 自由观赏（OrbitControls）」平滑切换；桌面端支持悬停抬牌、同名牌全桌 3D 泛光联动、单击出牌与向上拖拽甩牌；触屏端支持二次点击确认防误触。
- **完整单机辅助与复盘工具**：内置开局大厅、随机数种子复现、规则速查手册、预制与自定义四维规则编辑器、实时听牌浮窗（`听 N` 底分看板与最优出牌金环）、AI 决策提示与智能托管、18 种国风仪式动效与实录语音播报、逐家计分明细、跨局总得分账本、决策快照 YAML 导出与单机搓牌调试器。
