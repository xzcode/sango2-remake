# A3.1 模块化低面数角色样板（2026-12-18）

## 交付与边界
A3 已进入真实网格、蒙皮及可重组角色的制作阶段。本批为原创程序建模的低面数试制资产，不是 A4 高质量正式角色，不声称由2D立绘自动还原人物真容。首尔环境未安装 Blender/bpy；使用 Python 标准库确定性生成真实 GLB 2.0。没有外部模型下载、原版模型复用或额外运行时资源管理系统。未改变核心玩法、V11、M8/M9基线。2D候选资源不变。

## 模块与组装
- `scripts/art/build_a3_modular.py`：生成22节点固定人体骨骼、16个独立几何/权重部件JSON（包含低面数兵卒变体）、10种基础PBR色彩材质定义及两套装配配方，按材质合并图元输出GLB；支持使用既有部件重新装配。
- 统一Y向上、Z前向建模；导出基变换及清单yaw=180校正Babylon实际+X战斗前向，实际手/胸锚点X差为正。每顶点权重归一化，武器独立weapon_R关节连接hand_R；披风独立三段骨骼。5个命名动画Idle、Walk、SpearThrust、Hit、Death映射现有动作。
- 武将8个部件：人体、脸型、束发、袍裙、重札甲、护臂胫、披风、直枪。兵卒6个低面数部件：人体、脸、盔、轻甲、护具、长枪。保留较高精度的轻甲/头盔变体供再组装。
- 从独立已有部件文件重新生成两模型，GLB逐字节与v02一致；换头饰、甲胄、移除披风并改配色生成第三个内部验证用装配（3731顶点/5376面），16源部件均未改变，骨骼一致；未将第三套试装占用其他真实武将编号。

| 游戏资源键 | 顶点 | 三角面 | 骨骼 | GLB字节 |
| --- | ---: | ---: | ---: | ---: |
| model.general.310 | 5951 | 8328 | 22 | 358372 |
| model.troop.2 | 642 | 1036 | 22 | 58604 |

v01枪兵5184面，v02降低至1036面，约减少80%；武将GLB与v01完全一致，只校正模型包朝向。实际分开的皮肤、铁甲、织物、铜、皮革、木等PBR基础材质参数，不含正式UV贴图/法线/烘焙纹理。无真实手指细分骨骼、复杂表情或专业动作捕捉；比例、关节、衣物穿插和角色辨识度尚需美术精修。64外部兵卒上限保持，本批没有验证400个外部高精角色的实际FPS。

## 使用
从仓库根目录执行（输出目录必须尚不存在）：

```sh
python3 scripts/art/build_a3_modular.py /path/to/private/a3-sample
python3 scripts/art/build_a3_modular.py /path/to/private/reassembled --library /path/to/private/a3-sample
python3 scripts/art/build_a3_modular.py /path/to/private/variant --library /path/to/private/a3-sample --loadouts /path/to/edited-loadouts.json
```

修改配方前阅读生成的loadouts.json。部件按固定槽位选择，同槽位不能叠加；人体/脸/头饰/甲胄/兵器必须存在；可选裙、护具和披风。所有部件使用human-v1骨骼。保持已确认的来源编号，只有经审核的角色才绑定正式资源键。导出model-pack/与a3-modular-model-pack.zip；使用游戏既有设置→本地3D模型包导入解压目录。现阶段默认仅会话预览，完整3D生效，2D/2.5D仍用原渲染资源。

## 实际验证
1. `node --experimental-strip-types scripts/verify-a3-modular-browser.mjs /path/to/private/a3-sample`：使用实际生成GLB与真实Babylon/WebGL，在渲染器场景加载赵云及两个枪兵，22骨骼、5片段、独立骨骼/动画对象、全部网格蒙皮、内置模型隐藏、五动作切换及切回2.5D清理通过；实际CPU蒙皮后枪杆长度1.8503503米（静止1.8503502米），攻击端点位移1.5380米，验证武器随骨骼刚性运动，不宣称动作美术已精修。留有实际渲染截图。
2. 生产构建存在时，`node --experimental-strip-types scripts/verify-private-a3-model-browser.mjs /path/to/authorized/config-directory /path/to/private/a3-sample`：由冻结授权数据第四期真实出征，正常领域指令34步行军并进入战前准备，导入该V11战前档，从实际UI启动赵云战斗（自然force=2）；62战斗实体、31外部角色实例（1武将+30枪兵），真实模型包导入、完整3D与2.5D切换、V11深比较一致，无页面异常。不是全程手动UI出征或自然终局测试；不正式安装。
3. 已验证生成清单、GLB结构、部件可重组性及两模型可重复生成。此前全量81项测试和CI基线成功；本轮没有改动核心领域代码，不将此前测试冒充本轮重跑。

## 资源位置
私有工作区 `/home/chatgpt/sango2-research-private/art-production/A3/modular-v02`：rig.json、materials.json、parts/、loadouts.json、model-pack/、ZIP、report.json、assembly-validation.json、browser-validation.json、source-browser-validation.json、实际渲染与战斗截图。v01保留，不公开用户原始配置、已生成私有画稿或未验收素材。

下一步 A3.2：增加可复用体型、脸型和文士服装、剑/关刀/羽扇部件，武器专属动作；完成可用于A4的正式贴图与模型迭代，逐个验证首批四人。先做样板，不启动397人全量3D生产。

## A3.2–A3.3 扩充首批武将试制部件（2026-12-20）

基线594a449（CI成功）。新增 `scripts/art/build_a3_variants.py`，复用既有 human-v1 22节点骨骼、材质与16个部件；新增19个独立蒙皮部件，总计35个。三种新人体断面（宽壮、厚实、清瘦）保留原骨骼位置/握点，属于可替换网格体型，不是三套不同骨骼。新增长髯、统帅、文士三类脸型，头巾、冠帽、文士宽袖长袍、长裙、宽披风、差异化札甲、曲刃关刀、出鞘直剑、独立空鞘与羽扇。原赵云与低面数枪兵GLB、16个旧部件保持不变。曹操的战斗模型采用出鞘剑与腰部空鞘（与A2立绘入鞘姿态有意区分）。不宣称武器或冠服为精确史实复原。

| 资源键 | 顶点 | 三角面 | GLB字节 | 攻击片段 |
| --- | ---: | ---: | ---: | --- |
| model.general.310 | 5951 | 8328 | 358372 | SpearThrust |
| model.general.385 | 6107 | 8620 | 367644 | GlaiveSweep |
| model.general.220 | 5899 | 8152 | 353824 | SwordCut |
| model.general.347 | 2961 | 5448 | 196260 | FanGesture |
| model.troop.2 | 642 | 1036 | 58604 | SpearThrust |

保持Idle/Walk/Hit/Death基础共享片段，按装备模块选择攻击片段；不是独立的施法事件动画，也没有更改伤害、射程、技能或V11。羽扇挥动映射现有attack，不代表改变诸葛亮实际武器/技能规则；人物模型当前为离线装配的固定装备设计，尚未实现战斗中的动态换装。正式动作、手指、衣物碰撞和贴图仍需制作。

### 生成与再组装

```sh
python3 scripts/art/build_a3_variants.py /path/to/private/a3-v03 --library /path/to/private/a3-v02
python3 scripts/art/build_a3_variants.py /path/to/private/rebuild --library /path/to/private/a3-v03 --rebuild
python3 scripts/art/build_a3_variants.py /path/to/private/variant --library /path/to/private/a3-v03 --loadouts /path/to/edited-loadouts.json
```

保留同槽位唯一性及基础部件、武器/攻击配方相符检查，独立剑鞘只允许直剑配方。以实际已保存的35个部件重新组装五个模型，GLB逐字节相同；切换曹操配方冠帽、甲胄、移除披风并改色生成另一个3945顶点/5756三角面的内部试装，源部件均保持不变，仍为22节点/SwordCut。第三方或原版原始配置均不进入资源生成器。

### 验收结果

- 五个GLB均通过现有inspectGLB和模型包清单约束；四武将稳定身份在五期原始授权来源匹配。ZIP CRC通过，既有两模型SHA256不变。
- `node --experimental-strip-types scripts/verify-a3-variants-browser.mjs /path/to/private/a3-v03`：在实际Babylon/WebGL渲染器测试场景中导入5键模型包，四武将与枪兵各独立骨骼/动画实例，22节点、五片段、实际蒙皮、内置回退模型隐藏。四武将逐一切换动作，读取实际CPU蒙皮后的装备顶点，长枪、关刀、直剑、羽扇抽检跨度变化小于0.000001个模型单位；攻击顶点均有非零位移，几何有限。曹操直剑握持与空鞘分别使用weapon_R与pelvis骨骼（验证权重，不宣称每个动作均无穿插）。切回2.5D清理、无页面异常。
- 实际截图为渲染器测试场景，不是自然战役。此次没有逐一重新进行原始剧本战斗或真机FPS测试；A3.1真实赵云出征验证仍保留。没有正式安装候选模型包，也没有重新执行此前81项领域测试（本轮仅离线生成脚本及专项验证脚本）。
- 角色形状仍是原创程序生成的试制网格，非专业手工建模/高质量UV纹理；现有调色参数不等于正式PBR贴图。文士长裙与袖口、关刀/直剑动作、脸部、披风和腰部遮挡需美术精修。此次4种攻击仅为基本关键帧，不等于已完成A3.4整套动作库。

私有输出 `/home/chatgpt/sango2-research-private/art-production/A3/modular-v03`，保留model-pack/、a3-modular-model-pack.zip、35个parts/、rig.json、loadouts.json、report.json、assembly-validation.json、browser-validation.json与实际渲染截图。下一步A3.4进一步完善分类攻击、施法动画事件衔接及行走/受击/倒地姿态，A3.5正式材质贴图与模型精修；继续复用共享骨骼与现有模型包。不得把4个程序模型称为完成A4正式美术。

## A4 视觉质量纠偏（2026-12-20）

用户明确否决A3武将的积木化、玩偶化外观。A3 modular-v01/v02/v03中的程序拼接武将保留为骨骼、装备及加载器技术测试资源，**全部不通过正式美术验收**。不得将35部件、四个GLB或动作数量当作A4完成度；不得继续用程序堆叠几何体批量生产正式武将。核心规则、已有2D候选及V11不变。

首尔私有工作区安装了官方Blender 4.5.16 LTS Linux x64，官方SHA256核验通过；独立用户目录兼容库，无sudo或系统软件变更。实际使用Cycles CPU渲染了公开CC0许可声明的Mint Ancient Chinese Warrior GLB正面、斜前方、侧面、背面（来源 https://mint.gg/free-3d-models/ancient-chinese-warrior）。文件SHA256 df72cb2804ca113fe15091863dbd3ba5f66ca1a7ff6280a8fe1b27f38ddf2249，19664三角面、15096导入顶点、3张2048×2048纹理（diffuse/normal/orm）、无骨骼/动画。实际多视角观察：轮廓、甲胄质感、人体比例明显比旧样板可信，但红金服甲、盔饰、姿态并非赵云银甲蓝披风方案，且是一个静态融合网格，**仅作外部质量对照，拒绝作为赵云替代资产**；未提交或安装该外部资源。

首尔/东京现有服务器未检测到GPU，首尔仅2 vCPU、3.6GiB内存，当前不适合稳妥运行高质量图生3D推理。已找到可选专业图生3D服务fal，但尚未获得已连接的账号/API能力，未发生付费生成、未向该服务上传私有原画。独立赵云参考原画复核原SHA256并保存到私有A4/zhaoyun-rebuild，production-review.json明确production_approved=false。真正定制高质量赵云GLB尚未生成，A4未完成。

### 硬性美术门

1. 仅先做赵云单人，直接沿用A2-v02原画作为风格参照，银灰甲胄、白色衣袍、蓝青披风、正确人体比例和独立长枪。严禁用其他人物替代。
2. 从同一个实际GLB渲染正面、斜前、侧面、背面及必要面手近景；检查身份、轮廓、自然关节、甲胄层次、布料与皮革、武器轴线、贴图与背面。任何显著玩偶化、穿插、熔融、残缺、材质错误即退回，不批准、不继续量产。
3. 视觉通过后才做拓扑/UV/PBR、骨骼、独立装备、动画绑定与游戏接入。技术通过不替代美术通过；真实游戏镜头验收之后才可能纳入正式资源。
4. 现有渲染对照来自真实已下载外部GLB而非AI效果图。私有对照图、Blender文件、质检记录可供检查，原始资料及未验收模型不公开。

本轮是工具链切换与实物质量校准，不是新赵云成品交付。后续必须实际取得高质量定制网格再进行目视评审，避免继续耗费轮次制作粗糙角色。
