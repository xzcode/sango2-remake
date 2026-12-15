# 当前交接

2026-12-15：M9第一批性能与多年度实测完成。基线e3b991d（CI成功），正确工作区 /home/chatgpt/workspaces/sango2-remake-m5-final-20261214。新增scripts/verify-private-campaign-long.mjs、verify-private-campaign-browser.mjs、docs/m9-validation.md。优化冻结路网缓存、分离的单批次战略草稿、驻将/成长索引；无规则、RNG、V11变更。公开advanceStrategy保持输入不变，内部草稿独占；旧路径结果可变不污染缓存。新增两项基础回归。

实际验收：70/70测试、TypeScript、Vite生产构建通过（主JS约1.35MB、gzip354KB）。同第五剧本同开局一年实际102战斗，优化前21.996s、后5.481s，P95单次advanceCampaign 657→81ms，最终完整JSON哈希2b8237d2d22c1bddd5e93430aeddb1fbcc7ce5c8fec80968a11c27c367b74a6b一致。五期正常新局各三年54,000战略步、15年度、879实际战斗、657完成遭遇、23次玩家出征、51次V11保存恢复后继续，均未自然终局。最大检查点416386字节。真实Chromium/WebGL从times5正常新局、出征、28步行军（途中tick3保存恢复）、战前、自然学习技能施放、战斗V11恢复、三显示模式、撤退及真实战后结算、战略返回和恢复通过。非预建战前存档。当前提交CI以远端为准。具体数据/哈希见m9-validation.md。

限制：性能为首尔同环境单次比较，不是FPS；NPC同步结算及表现线程仍有卡顿风险。五局自然三年未到统一/失败；受控终局不能冒充自然整局。真实手机、其他浏览器、正式IT逐项范围裁决尚未完成。原版保护程序、真实SAV及正式高精美术不在此次通过范围。下一步M9继续自然终局与兼容/性能、发布IT；不重启常规逆向，不公开私有输入或素材。

本地普通chatgpt账户用 /home/chatgpt/.nvm/versions/node/v24.21.0/bin/node，Chromium1243，LD_LIBRARY_PATH=/home/chatgpt/sango2-research-private/browser-a122-libs/usr/lib64:/app/agent/sango2-remake-20261204/.browser-libs/root/usr/lib64，已验证WebGL。R6.0/R6.1冻结。
