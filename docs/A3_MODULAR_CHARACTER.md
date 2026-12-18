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
