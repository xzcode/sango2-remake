# 全内容美术设计 v1.0

2026-12-21｜写实国风 2D / 2.5D｜依据冻结原版资料与当前玩法接口制定。

本目录是后续角色、动画、兵卒、场景和技能制作的统一入口。**规范完成不等于画稿完成。** 唯一已批准的视觉方向仍为 A5-STYLE-REF-001；赵云 v05 保持拒收，正式 A5 五动作尚未通过。

## 阅读与制作入口

| 文件 | 用途 |
| --- | --- |
| [ART_BIBLE_V1.md](ART_BIBLE_V1.md) | 玩法驱动的总标准、A/B/C分层、统一视觉、接口边界、制作顺序 |
| [MAJOR_OFFICER_DESIGN.md](MAJOR_OFFICER_DESIGN.md) | 全部142位主要名将逐人脸、冠发、配色、衣甲、兵器与识别点 |
| [major-officer-designs.csv](major-officer-designs.csv) | 方便筛选和排期的名将设计表，UTF-8 BOM；Sequence按文本导入 |
| [major-officer-designs.json](major-officer-designs.json) | 供制作管线使用的142人原创设计记录；不直接替换游戏数据 |
| [REUSE_AND_ANIMATION_STANDARD.md](REUSE_AND_ANIMATION_STANDARD.md) | 258实名复用、随机外观、部件目标、兼容矩阵、五动作与12动作族 |
| [character_identity.schema.json](character_identity.schema.json) | 离线生产侧身份与验收记录格式提案；不是V11存档或现有运行接口 |
| [asset-budget.json](asset-budget.json) | 全量与样板工作集的像素、键数与RGBA8展开估算 |
| [TROOPS_SCENES_SKILLS_STANDARD.md](TROOPS_SCENES_SKILLS_STANDARD.md) | 13兵种、骑乘来源分支、12地形、44技能主体和界面/战略场景 |
| [troop_catalog.csv](troop_catalog.csv) / [JSON](troop_catalog.json) | 13兵种逐项设计与五动作要求 |
| [terrain_catalog.csv](terrain_catalog.csv) / [JSON](terrain_catalog.json) | 12原地形编号、设计、分层与当前接入状态 |
| [skill_visual_families.csv](skill_visual_families.csv) / [JSON](skill_visual_families.json) | 44技能主体、110成员、执行器、视觉语义与修正项 |
| [ROSTER_RESEARCH.md](ROSTER_RESEARCH.md) | 名将分级依据、来源资格、编号和外观原创设计边界 |
| [EVIDENCE_AND_VALIDATION.md](EVIDENCE_AND_VALIDATION.md) | 资料索引、当前能力与待接入事项、本轮验证和交付范围 |

## 已定范围

- 原版稳定身份400个；当前可制作397个。主要名将142人中139个可制作，孙尚香131、貂蝉266、关凤387只预留设计；其余258个实名身份使用固定复用配方。
- 主要名将分蜀31、魏晋41、吴29、群雄与特殊41；这是制作管理分层，不增加游戏稀有度或永久归属。P0/P1/P2为12/88/42人，品质要求一致。
- 原13兵符类型与原12地形全部覆盖；普通兵52条资源系列含骑乘命名分支，当前引擎尚不能按troopClass分别绑定。110武将技归44主体；军师技和物品另按真实作用制作界面资源。
- 随机新武将、运行时分层换装、独立施法/骑乘动作、12地形选择与按需加载属于后续接入事项，不因已有设计文档就标成可用。

## 生产和审批

角色先锁同一身份母版，再派生头像、立绘和五动作；复用是共享相容的生产部件与动作模板，不是给同一张脸换色。每份正式资源需通过 [A5技术与质量门](../A5_ART_STANDARD.md)，来源状态锁定的角色不得进入当前工坊正式队列。

先完成赵云310及枪兵mask2的同源实机样板，再扩展12动作族与13兵种；复用库先做24个整套样机（12实名B＋12离线随机）。全量2844个角色/兵卒资源键超过现有1200键预算，批量上线需先解决装载，不能一次塞进v1包。

只有原创标准、必要身份索引及汇总进入公开仓库。授权原配置、完整源名册、原版图像、参考原图及生产原稿留私有素材库。本文不触碰原版程序或保护研究。

- [A5-V 战场整体视觉样板](BATTLE_VISUAL_SAMPLE.md) · [验证结果](battle-visual-sample-validation.json)

- [侧视战场与骨骼美术生产路线图 v18–v25](ART_ROADMAP_V18_V25.md)：2026-12-24 后续生产顺序；主战场采用经典侧视，正式角色改为六动作连续骨骼，优先于本目录旧五动作序列帧/斜俯视生产要求；其他身份、U1视觉锁与原版数据边界保留。规划不等于美术完成。
