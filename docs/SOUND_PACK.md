# Sango2 本地音频包 v1

## 使用方法

进入游戏「设置」→「本地音频包」，选择含 `sango2-sound-pack.json` 及授权/原创声音文件的目录；也可以多选平铺文件。有效包立即在当前会话生效，未替换的键仍使用原创合成音频。点击「安装到本机」会将核验后的清单及引用文件存入同站点 IndexedDB，下次打开自动重新核验并恢复。音频与美术安装独立。点「恢复内置音频」停止包内声音并移除本机安装。若浏览器没有持久存储权限，仍可会话预览，安装失败会明确提示；用户自行保留原目录以应对浏览器清理或存储回收。

## 清单

```json
{
  "format": "sango2-sound-pack",
  "version": 1,
  "name": "My original soundtrack",
  "assets": [
    {"key": "music.menu", "file": "music/menu.ogg"},
    {"key": "music.strategy", "file": "music/strategy.ogg"},
    {"key": "music.battle", "file": "music/battle.ogg"},
    {"key": "cue.cast", "file": "effects/cast.wav"},
    {"key": "cue.confirm", "file": "effects/confirm.wav"}
  ]
}
```

| 键 | 消费者 |
|---|---|
| music.menu | 非历史战役入口 |
| music.strategy | 历史战略场景 |
| music.battle | 历史即时战场 |
| cue.click / cue.confirm | 按钮及确认 |
| cue.march / cue.battle | 出征及进入战场 |
| cue.cast / cue.heal / cue.summon | 施法、恢复、补兵 |
| cue.clash / cue.impact | 普攻及命中 |
| cue.win / cue.loss / cue.draw | 胜败平局 |

音乐按当前场景循环整个文件，循环点需由素材作者准备；音效按已有事件门消费一次，保持现有并发及节流上限。设置中可试听任一已导入资源（音乐最多8秒，音效最多12秒）。试听不会修改游戏场景；结束后恢复当前背景音乐。音量仍使用已有总音量、音乐与音效通道。需真实用户操作解锁AudioContext，禁用声音或页面进入后台会停止相关声音。不同浏览器支持的编解码器可能不同，不支持的文件会拒绝并保留原包。

## 安全与预算

只允许固定的15个键、唯一键、本地安全相对路径、WAV/Ogg/MP3文件签名及浏览器实际解码。拒绝URL、绝对路径、路径遍历、脚本及重复键。清单至多256KiB；单文件16MiB，引用文件合计48MiB；单音乐最长180秒，单音效最长12秒；最多2声道，32kHz解码目标，唯一文件合计24Mi采样值预算（约96MiB Float32，不含解码过程临时内存）。支持部分替换和一个文件被多个键引用，但必须满足每个引用的时长限制。校验失败不替换当前包或本机安装。解码前核验签名与文件大小，解码后检查时长、声道和采样预算，不能把预算理解成操作系统级内存隔离。

不包含第三方媒体或远程资源，不上传文件，不影响RNG、任务时序、世界revision或V11存档。未实现音频分轨、逐曲循环点、自定义事件映射及外部3D骨骼模型。

## 验收

`npm test` 校验15个音频键、路径/重复/签名及安装记录；`node tests/browser-presentation-smoke.mjs` 使用自生成短测试音验证实际WebAudio循环、替换确认音效、试听、超时长拒绝、静音、持久恢复和删除。
