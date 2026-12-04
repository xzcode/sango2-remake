# Sango2 Remake

三国群英传Ⅱ经典玩法重制工程。独立于原版研究仓库，使用 Babylon.js 9.38.0 + TypeScript + Vite，先实现 PC Web 的 2D 单机战役。当前为 M0.4 / D1 起步，非可完整游玩的游戏。

## 开发

Node.js 22.16+（建议 24 LTS）：
```sh
npm ci
npm run dev
npm run typecheck
npm test
npm run build
# 可选浏览器核验（首次安装浏览器）
npx playwright install chromium
npm run test:browser
```
默认本地开发地址由 Vite 输出。当前只有明确标注的工程演示世界，不包含原版数据、素材或历史剧本。

## 策划与实施

- [冻结策划 R6.0](https://github.com/xzcode/sango2-research/blob/fd62a251fa11f242dbbe588c2a7a55dca574c921/docs/gdd/delivery/r60_01_original_gdd.md)
- [开发合同](https://github.com/xzcode/sango2-research/blob/fd62a251fa11f242dbbe588c2a7a55dca574c921/docs/gdd/delivery/r60_02_developer_spec.md)
- [R6.1 最终收尾](https://github.com/xzcode/sango2-research/blob/fd62a251fa11f242dbbe588c2a7a55dca574c921/docs/gdd/delivery/r61-final-closeout.md)
- [重制路线](docs/ROADMAP.md)
- [架构及验收约束](docs/ARCHITECTURE.md)
- [最新交接](docs/HANDOFF.md)

默认2.5D；经典2D、2.5D混合、3D占位模型可以运行时切换。战略地图及战场固定阵列共用同一渲染接口；战场预览不代表正式战斗。

首版目标为新局→战略→战前→战斗→结算→自有存档/续局。只实现已证机制及明确标注的候选/工程策略。真实原SAV兼容另行验收；原版全部异常、旧操作系统细节不是开工条件。不得向公开仓库提交原游戏二进制、未经授权的素材或原始配置。旧原型可经审阅选择性复用，不直接将临时研究代码引入正式世界。
