# Sango2 Remake

三国群英传Ⅱ经典玩法重制工程。独立于原版研究仓库，使用 Babylon.js 9.38.0 + TypeScript + Vite，先实现 PC Web 的 2D 单机战役。当前为 M5 技能系统第二批，非可完整游玩的游戏。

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
默认本地开发地址由 Vite 输出。默认启动人工演示；历史战役入口支持导入已授权的原版配置目录，仓库不包含原版数据或素材。导入需使用 R6.0 固定指纹的10份INI；Script/Magic.SO、Script/System.SO可选核验。配置在浏览器本地读取，不上传。选择剧本与可选势力后进入来源初始化地图，可查询城池和武将并保存/读取自有格式。重新打开页面需再次导入来源才能恢复战役。源名册与实际可战斗武将、原版运行时状态不能等同。

## 策划与实施

- [冻结策划 R6.0](https://github.com/xzcode/sango2-research/blob/fd62a251fa11f242dbbe588c2a7a55dca574c921/docs/gdd/delivery/r60_01_original_gdd.md)
- [开发合同](https://github.com/xzcode/sango2-research/blob/fd62a251fa11f242dbbe588c2a7a55dca574c921/docs/gdd/delivery/r60_02_developer_spec.md)
- [R6.1 最终收尾](https://github.com/xzcode/sango2-research/blob/fd62a251fa11f242dbbe588c2a7a55dca574c921/docs/gdd/delivery/r61-final-closeout.md)
- [重制路线](docs/ROADMAP.md)
- [架构及验收约束](docs/ARCHITECTURE.md)
- [最新交接](docs/HANDOFF.md)

默认2.5D；经典2D、2.5D混合、3D占位模型可以运行时切换。战略地图及战场固定阵列共用同一渲染接口；战场预览不代表正式战斗。

首版目标为新局→战略→战前→战斗→结算→自有存档/续局。只实现已证机制及明确标注的候选/工程策略。真实原SAV兼容另行验收；原版全部异常、旧操作系统细节不是开工条件。不得向公开仓库提交原游戏二进制、未经授权的素材或原始配置。旧原型可经审阅选择性复用，不直接将临时研究代码引入正式世界。

## 私有来源验证

在有授权的原版配置目录上运行：

`node --experimental-strip-types scripts/verify-private-source.mjs /path/to/authorized/source`

脚本只输出汇总计数和验证结果；禁止提交真实配置、真实存档和素材。

M1 属性增量：点击城池和武将可查看当前属性、装备、容量与候选学习表；己方已登用驻将可以在已知允许掩码内切换兵种和阵型。以R6.0/A59候选算术初始化属性，采用owner源初选阵型作为重制工程选择，不宣称原Win32同版等价。历史战役存档升级为v2；旧v1保留原键，不自动迁移，需重新建立新局。实际兵额、装备更换事务、军团和技能施放尚未实现。

## M2 战略玩法

导入授权来源后选剧本、势力；在战略指挥区选择己方经济城市、目的地、1–5名武将及随军金钱，确认出征。开始时间或单步推进，1×/2×/4×可选。军团沿来源路网移动，点击地图军旗或军团列表可查看进度；友城/无主经济城抵达后按容量归入，满城等待可改道，敌城/敌军接触停在独立战前状态，可在符合条件时从敌城撤回友城。当前时间与位移、初始兵额是明确的重制工程策略；年度、NPC自主行动和战斗结算仍待后续阶段。V3历史存档支持在途军团、遭遇及时间，读取V2自动补齐战略状态，原V2键不删除。

私有来源战略检查：

`node --experimental-strip-types scripts/verify-private-strategy.mjs /path/to/authorized/source`

私有浏览器检查（先构建，正常需WebGL）：

`node --experimental-strip-types scripts/verify-private-strategy-browser.mjs /path/to/authorized/config-directory`


## M3 内政与战略AI

历史战役右侧内政面板：选择己方经济城与驻城武将，可任命太守/军师、建设、搜索、设置五种自治策略、采购/调拨预备兵、查看势力库存并更换符合等级的普通武器与坐骑。搜索可以获得道具或招募在野武将，满城招募进入待入城队列；每位武将每年度建设/搜索行动一次，每年度自治按钮一次。战略逻辑时间驱动日常募兵、恢复与NPC出征；3600逻辑步到期暂停并等待年度结算。NPC按当前城市及人员执行基础策略，不自动伪造战斗胜负。

V4自有存档持久化内政状态、年度门、随机状态、库存、发现、待入城队列及军团；读取V2/V3补齐新增字段，旧键不删除。原版SAV仍未支持。私有真实数据核验（不随公开仓库提供原版配置）：

`node --experimental-strip-types scripts/verify-private-civic.mjs /path/to/authorized/source`

M3的搜索/年度/AI属于明确范围的候选与重制实现，非保护版等价声明。详细取舍见架构及交接。

## M4 即时战斗

玩家相关敌城/敌军遭遇先进入战前准备，在战术面板选择当前己方可战武将及可用阵型，再进入正式战场。当前每场使用双方各一名主将及其当前两类兵员，最多每侧200士兵和1个独立主将。可控制主将、全体士兵和七个分组，支持待命、前进、追击、后退、外展、中线、跟随、全侧撤离，以及暂停/单步/倍速。三种渲染模式共享战斗快照。M4已实现普通战斗及结果记录；尚未实现多武将连续对阵、完整原版33种阵型场景、技能施放或战略战后结算。

战斗期间锁定战略与内政。战果独立保存在战役V5存档，M6接入结果事务前不会永久扣兵、改变城池或自动回到战略。V5读取V2/V3/V4，原键保留。普通战斗命中/主将伤害参考GDD 38–39章的有界候选整数公式；布局、移动、攻击时序、射程、时间和撤退是明确的工程规则，不是原Win32等价证明。

私有来源核验（不提供原版文件）：

`node --experimental-strip-types scripts/verify-private-battle.mjs /path/to/authorized/source`

`node --experimental-strip-types scripts/verify-private-battle-browser.mjs /path/to/authorized/config-directory`

公开CI还包含合成402个表现实体的实际WebGL检查（2D/2.5D/3D、位置更新不重建场景、死亡隐藏）。

## M5 技能系统（第一批）

当前战斗按冻结R6.0来源配置绑定110 MAGIC、67 WISE、44共享主体；实际开放14个武将技、21个军师技（5个共享主体的限定工程实现），其余技能禁用且不支付费用。

武将技：源序号1/60治疗；5/17/19/31/37/57/81补兵；2/13/52/59直线投射；58冻结。战术面板显示当前已学习配置、MP、技能准备、施法进度及结果；NPC具有有限施法策略。军师技按EXECUTE 15–29、41–43、58–60接入对应数值消费者，开战前每侧至多一次；实际守城军师优先，否则以当前参战名册最高智力者作为工程默认军师。完整原SO解释器、其余96武将技/46军师技、真实特效图像及精确原时序未实现。

V6自有存档保存学习资格、军师技状态、任务及费用账本、技能准备与冻结状态、召唤单位、随机状态和独立战果；V2–V5旧存档读取迁移，保留旧键。战斗结果仍等待M6，不自动回写战略。

私有来源核验：

`node --experimental-strip-types scripts/verify-private-skills.mjs /path/to/authorized/source`

`node --experimental-strip-types scripts/verify-private-skills-browser.mjs /path/to/authorized/config-directory`


## M5 技能系统（第二批）

累计开放32/110武将技、33/67军师技，12/44共享主体具有明确范围的重制执行器。新增18个武将技：F03地泉3/18/26，F10炎龙10/21/29/33/41，F12持续拦截12/27/40，F14召龙25，F15地震38，F24旋龙51/75/100，F36生死门71/101。范围/波次/几何参数为明确的工程配置，不是从原始脚本完整恢复的wrapper参数。机关施法完成后留场，每个实际新接触消耗一次，三次耗尽，不按时间删除。其他78个武将技仍禁用。

WISE新增35–40资源累计恢复、50–52/65–67准备速度；恢复按严格大于6000的累计器、每步最多1点、当前上限；准备倍率映射到已有重制冷却而不是原120000准备值全生命周期。其他34个WISE仍禁用。V7自有存档保存机关及恢复账本，支持V2–V6迁移；V6迁移保持已有施法费用和任务，不追加已用军师技或留场效果。战略结算仍M6。
