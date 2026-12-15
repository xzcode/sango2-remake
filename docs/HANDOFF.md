# 当前交接

2026-12-15：M8第六批角色美术制作工坊完成，基线3ca967c GitHub CI成功。新增characterProduction.ts、characterWorkshop.ts、artPackZip.ts及离线任务导出脚本。真实五期400个稳定Sequence、397可制作、3锁定、5无编号源记录、0身份冲突；头像/全身立绘794个本地制作任务。新增illustration.<Sequence>独立显示于武将详情，不替代HUD头像。设置工坊搜索/分页/筛选、任务与返工提示JSON、完成稿批量技术门（格式/身份/比例/尺寸/近乎空白/透明提示）、人工审核、仅通过候选安全合并原美术包及导出ZIP；保留不相关键/共享文件，原包加载预算与本机安装流程不变。工坊游戏副本256×256/320×480，原始高精图不修改，需外部保管。候选和审核记录当前会话保留（可导出），正式画稿、AI生成和自动语义质检尚未接入，不把自制测试图冒充正式资产。源输入及794任务JSON均留私有本地，公开仓库仅程序与规范。V11/领域逻辑/RNG不改，M9不回退。

核验：81/81基础测试、TypeScript、Vite构建通过。授权五期离线实际导出794任务，真实来源浏览器自制测试图3合格、2拒绝，2张人工通过应用、1返工及原因导出；原map.city/effect.1共享资源保留；ZIP文件CRC/中心目录/4个文件核验，实际武将详情头像/全身立绘、安装刷新恢复及V11存档完全一致。原版保护程序/原SAV、实际高精画稿及真设备性能未验。制作规范docs/CHARACTER_PRODUCTION.md。下一阶段进入正式原创美术批量生产（需实际画稿或确定生成工具及质量规范），不要把更多工具开发计为立绘完成。工作区不变，R6.0/R6.1冻结。

## M8/M9 已完成基线（保留）

2026-12-15：M8第五批外部3D模型资源管线完成，基线db498d0 GitHub CI成功。新增render/modelPack.ts与glbRuntime.ts，独立GLB2.0本地模型包，按武将Sequence、13兵种mask及地图city/waypoint/army键绑定；支持静态网格、内嵌PNG/JPEG纹理、骨骼蒙皮与idle/move/attack/pain/dead命名动画。实际Babylon加载/克隆验证后原子交换包，独立IndexedDB安装/恢复/删除；完整3D模式使用，2D/2.5D维持位图。每场景缓存模型容器，各actor独立骨骼/动画，追随现有视觉快照，内置模型在加载失败/缺失/超预算时保持。每场景64外部兵卒实例上限，非所有400兵卒高精动画承诺。严格自包含GLB、资源预算和纹理头预检，禁止URI/扩展/形态键。V11、领域规则和RNG不变，不上传素材。规范docs/MODEL_PACK.md。

验收：77/77基础测试、TypeScript、Vite生产构建通过；实际Chromium WebGL自制双关节GLB夹具验证独立骨骼、关节变换、五动作、位移、64兵卒配额与剩余内置模型、静态城池、切模式和清除，实际游戏设置导入/无效动作拒绝/安装/刷新恢复/删除通过。原有美术音频包、实际WebAudio及触控浏览器回归通过。新增CI模型浏览器测试。GLB loader动态拆分，生产主chunk约1.140MB（gzip303.47KB），另glbRuntime约201KB（gzip48.47KB）及共享依赖；仍有chunk告警。未制作正式逐人专属高精模型/立绘，未验证外部全部高精资源、各导出器与真实设备FPS。M8可继续正式美术制作与体验精修；M9基线不回退。

## M8/M9 已完成的基线（保留）

2026-12-15：按用户明确要求补做M8第四批表现层，基线c4f049d（M9第一批，GitHub CI成功）。本轮新增localPackStore.ts、soundPack.ts：3主题背景音乐+12类事件音效固定本地WAV/Ogg/MP3替换，音乐循环、实际音效及试听，未覆盖键回退原原创合成音频。artPack新增2D/2.5D map.city/map.waypoint/map.army，扩展现有地表/头像/人物帧/技能纹理。美术与音频包分别显式安装至同站点IndexedDB、刷新重新校验恢复、失败保持有效包、清除安装；仅保存引用Blob及清单。V11、战略/战斗规则/RNG不改，不上传素材。完整格式见docs/ART_PACK.md、docs/SOUND_PACK.md。

核验：73/73基础测试、TypeScript、生产构建及实际Chromium WebAudio/触控浏览器回归通过（自生成测试WAV实际循环、确认音效、试听、13秒音效拒绝、音频静音、地图/动作帧实际像素、两个包各自安装/刷新恢复/删除、错误导入原包保持、单指/双指/点按）。本轮未制作逐人专属高精立绘或录制正式游戏音乐，不声称外部3D骨骼资源、真手机、不同编解码器和真实听感已经验收；浏览器站点数据可能被清理。下一轮可补外部模型资源接口或正式美术制作，M9自然战役、兼容及IT验收不回退。

## M9 已完成的基线（保留）

2026-12-15：M9第一批性能与多年度实测完成。基线e3b991d（CI成功），正确工作区 /home/chatgpt/workspaces/sango2-remake-m5-final-20261214。新增scripts/verify-private-campaign-long.mjs、verify-private-campaign-browser.mjs、docs/m9-validation.md。优化冻结路网缓存、分离的单批次战略草稿、驻将/成长索引；无规则、RNG、V11变更。公开advanceStrategy保持输入不变，内部草稿独占；旧路径结果可变不污染缓存。新增两项基础回归。

实际验收：70/70测试、TypeScript、Vite生产构建通过（主JS约1.35MB、gzip354KB）。同第五剧本同开局一年实际102战斗，优化前21.996s、后5.481s，P95单次advanceCampaign 657→81ms，最终完整JSON哈希2b8237d2d22c1bddd5e93430aeddb1fbcc7ce5c8fec80968a11c27c367b74a6b一致。五期正常新局各三年54,000战略步、15年度、879实际战斗、657完成遭遇、23次玩家出征、51次V11保存恢复后继续，均未自然终局。最大检查点416386字节。真实Chromium/WebGL从times5正常新局、出征、28步行军（途中tick3保存恢复）、战前、自然学习技能施放、战斗V11恢复、三显示模式、撤退及真实战后结算、战略返回和恢复通过。非预建战前存档。当前提交CI以远端为准。具体数据/哈希见m9-validation.md。

限制：性能为首尔同环境单次比较，不是FPS；NPC同步结算及表现线程仍有卡顿风险。五局自然三年未到统一/失败；受控终局不能冒充自然整局。真实手机、其他浏览器、正式IT逐项范围裁决尚未完成。原版保护程序、真实SAV及正式高精美术不在此次通过范围。下一步M9继续自然终局与兼容/性能、发布IT；不重启常规逆向，不公开私有输入或素材。

本地普通chatgpt账户用 /home/chatgpt/.nvm/versions/node/v24.21.0/bin/node，Chromium1243，LD_LIBRARY_PATH=/home/chatgpt/sango2-research-private/browser-a122-libs/usr/lib64:/app/agent/sango2-remake-20261204/.browser-libs/root/usr/lib64，已验证WebGL。R6.0/R6.1冻结。
