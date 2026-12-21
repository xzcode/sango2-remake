# Sango2 本地美术包 v1

## 使用

打开游戏顶部「设置」→「本地美术包」。选择包含清单 `sango2-art-pack.json` 和图片的目录；不支持目录选择的设备可多选同一目录下的平铺文件。使用自己制作或已获授权的素材。程序不会上传图片，不把素材复制到公开仓库，不把素材放入V11存档。默认只在会话内预览；点击「安装到本机」后，程序将已核验的清单及其引用文件保存在当前浏览器的IndexedDB，下次打开同一站点自动重新核验并恢复。「恢复内置素材」同时移除本机安装。清理站点数据、浏览器存储回收或变更站点地址可能导致安装丢失，原素材目录仍需自行保留。允许仅替换一个键，其余保持内置原创程序美术。

## 清单示例

```json
{
  "format": "sango2-art-pack",
  "version": 1,
  "name": "My original art",
  "assets": [
    {"key": "terrain.strategy", "file": "terrain/map.png"},
    {"key": "terrain.field", "file": "terrain/field.webp"},
    {"key": "portrait.123", "file": "portraits/123.png"},
    {"key": "illustration.123", "file": "illustrations/123.png"},
    {"key": "unit.general.123.idle", "file": "units/general123-idle.png", "frames": 2},
    {"key": "unit.troop.8.move", "file": "units/archer-walk.png", "frames": 4},
    {"key": "effect.10", "file": "effects/dragon.png"}
  ]
}
```

123是示例来源Sequence编号，而非特定真实角色或当前worldId。实际角色使用本地来源记录的Sequence，兵种使用既有来源掩码，技能使用冻结GDD共享family。不要以阵营名、当前武将运行ID、渲染模式、技能CallSign替代这些键。

| 键 | 含义 |
| --- | --- |
| terrain.strategy / terrain.field / terrain.city | 战略、野战、攻城地表纹理；按地表尺寸拉伸 |
| map.city / map.waypoint / map.army | 2D/2.5D战略地图城市、辅助地点、军团通用图标，建议透明正方形；3D继续使用内置模型 |
| portrait.<Sequence> | 武将详情与战斗HUD头像，等比居中 |
| illustration.<Sequence> | 武将详情中独立全身立绘，建议2:3竖幅 |
| unit.general.<Sequence>.<action> | 武将2D/2.5D动作素材 |
| unit.troop.<mask>.<action> | 兵种2D/2.5D动作素材，掩码1、2、4…4096 |
| effect.<family> | 0施法提示；1–44为共享主体效果，同一family各技能共享 |

动作键：idle(2帧)、move(4帧)、attack(3帧)、pain(2帧)、dead(1帧)。支持单张静态图（frames省略或为1），也支持上述固定帧数的横向等宽条；宽度必须可整除帧数。人物基准朝右，程序按战场朝向镜像。建议每帧透明画布256×256，保持脚部/重心位置一致。头像建议正方形，技能建议透明位图。效果可由现有family规则表现为地面或面向镜头的素材；不支持修改技能持续时间、伤害、图层回调或任务定义。

## 边界与校验

只接受本地PNG/JPEG/WebP栅格图，核验文件签名和实际解码。禁止URL、绝对路径、路径遍历、SVG、脚本及任意新逻辑键。每个键唯一；一个文件可被多个键引用。清单至多256KiB，最多1200素材条目/1201选择文件，单图16MiB，引用文件总量96MiB、单边4096像素、总解码96Mi像素；这是浏览器会话内存保护预算。平铺模式不能引用子目录。失败和取消释放临时解码对象，保持此前的有效包。只保存引用文件，不保存目录内的其它文件。独立的本地音频包见 [SOUND_PACK.md](SOUND_PACK.md)。完整3D模式的外部模型及骨骼动画使用独立的 [模型包规范](MODEL_PACK.md)。

## 测试

`npm test`覆盖清单与安全边界；`node tests/browser-presentation-smoke.mjs`覆盖真实浏览器导入、地图图标/帧像素、无效文件回退、IndexedDB安装/刷新恢复与删除。

逐人美术任务、审核/返工、批量合并和ZIP导出见 [武将美术制作规范](CHARACTER_PRODUCTION.md)。

## A5-U1：入口背景与对齐战略底图

兼容 v1 格式的新增可选位图键，每键仅1帧：

| 键 | 用途 | 约束 |
| --- | --- | --- |
| `ui.title` | 独立标题背景 | 建议16:9；等比覆盖，文字和交互独立 |
| `ui.scenario.times1` ～ `ui.scenario.times5` | 五期真实剧本背景及卡片 | 独立无文字图；缺失时回退title或内置CSS |
| `terrain.strategy.aligned` | 原版坐标定位底图 | 仅1280×960或2560×1920，完整4:3画布 |

对齐键只对真实来源战略地图有效，世界平面1280/36×960/36，纹理2560×1920；旧terrain.strategy与演示地图保持原行为。严格验证本地位图、帧数、解码预算、尺寸及原子替换；无效包保留现有包。不烘焙城市、道路交互、动态旗帜或文字。显式安装才持久化，候选原稿/QA网格均不随公开代码发布。

### VL1 主菜单可选独立图层

`ui.title.cast`：透明同源武将群像；`ui.title.logo`：透明独立书法字标。单帧本地位图，原有尺寸/容量限制与校验不变，缺图明确回退，不将概念板作运行素材。正式资源仍待制作和审核。
