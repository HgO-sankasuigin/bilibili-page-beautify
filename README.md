# bilibili-page-beautify

> 配合 [bilibili-ambilight](https://github.com/iceorange-dev/bilibili-ambilight) 使用的用户脚本：让环境光底下的页面**看得清、接得上、换个字体**。

An all-in-one userscript for [bilibili-ambilight](https://github.com/iceorange-dev/bilibili-ambilight). Text adapts to the moving glow, the background carries on past the player, and the site font is one click away. **Unofficial.**

[![version](https://img.shields.io/badge/version-1.0.0-fb7299)](CHANGELOG.md)
[![license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

---

## 它解决什么问题

开了环境光之后，页面底色会随着视频画面一直在变。于是：

- 视频很亮 → 页面变白 → 原来的白字全糊了
- 视频很暗 → 页面变黑 → 原来的黑字全糊了
- 往下翻到评论区 → 光晕没了 → 背景「啪」地断成一块纯黑

这个脚本补上这些：

| 功能 | 说明 |
|---|---|
| **文字自适应** | 逐元素判断「它脚下多亮」，背景暗→亮字、背景亮→暗字，翻面带 600ms 渐变 |
| **背景延续** | 滚出光晕后背景渐变到视频封面 / 自定义图片，带模糊与浓度滑杆，最多 5 个预设 |
| **全站字体** | 13 个本机字体 + 7 个可下载网页字体，点击自动下载并应用 |
| **YouTube 自绘环境光** | YouTube 没有官方环境光扩展，这里自己画一层 |

支持 B 站（视频 / 番剧 / 列表 / 收藏夹 / 活动 / 课堂 / 空间 / 搜索 / 动态）与 YouTube。

---

## 先装环境光本体

⚠️ **本脚本不自带环境光**，它只是增强。请先去装本体：

👉 **https://github.com/iceorange-dev/bilibili-ambilight/releases**

在最新 Release（v0.1.4）里下载 **`bilibili-ambilight.user.js`**。

装完先开个视频，确认**视频四周有光洇出来**，再继续。

> 顺序反了会怎样：字体和背景还能用，但「文字自适应」和「背景延续」不会有任何效果——它们依赖环境光写入的 `html[data-ambientlight-enabled]` 属性。
>
> 也**不要**同时装环境光的扩展版（`-chrome.zip` / `-firefox.zip`）和用户脚本版，会叠两层画布。

---

## 安装

### Safari（macOS）

1. App Store 装 [Userscripts](https://apps.apple.com/app/id1463298887)（免费）
2. Safari → 设置 → 扩展 → 勾选 **Userscripts**，允许访问 `bilibili.com` / `youtube.com`（选「始终允许」）
3. 点工具栏图标，首次会让你选一个文件夹存放脚本
4. 点 `+` 新建脚本，把脚本全文粘进去，保存
5. 刷新页面

> Userscripts 不识别 `.user.js` 文件，直接打开只会看到纯文本，必须复制粘贴。

### Edge

1. Edge 加载项商店装 [Tampermonkey](https://microsoftedge.microsoft.com/addons/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)
2. 点图标 → 管理面板
3. 把 `bilibili-page-beautify.user.js` 拖进浏览器窗口 → 弹安装页 → 安装
4. 拖拽无效时：管理面板 → 实用工具 → **从文件导入**

### Chrome

1. Chrome 网上应用店装 [Tampermonkey](https://chromewebstore.google.com/detail/tampermonkey/dhdgffkkebhmkfjojejmpbldmpobfkfo)
2. 同上，拖入或「从文件导入」
3. 如果装了完全不动：把 Tampermonkey 更新到最新版（新版 Chrome 对旧扩展引擎有限制）

### 在线安装（已发布到 GitHub 后）

```text
https://raw.githubusercontent.com/HgO-sankasuigin/bilibili-page-beautify/main/bilibili-page-beautify.user.js
```

浏览器装有 Tampermonkey / Violentmonkey 时，打开这个地址会直接弹安装页。

---

## 使用

右下角有可拖动的悬浮球 **`◐`**，点开面板，或按快捷键。

| 快捷键 | 功能 |
|---|---|
| `Alt+Shift+S` | 打开 / 关闭面板 |
| `Alt+Shift+R` | 复位面板与悬浮球位置 |
| `Alt+C` | 单独开关「文字自适应」 |
| `Alt+D` | 诊断面板（排查用） |

面板分区：

1. **环境光（自绘）** — YouTube 专用，B 站装了扩展可忽略
2. **滚出光晕后的背景** — 纯黑 / 视频封面 / 自定义背景
3. **背景浓度、背景模糊** — 两个滑杆
4. **文字字体** — 上排本机、下排可下载
5. **其他** — 评论区输入框透明
6. **面板外观** — 深色 / 浅色 / 强调色
7. **状态** — 环境光状态、背景来源、命中元素

设置存 `localStorage`，不可用时自动退回 cookie。

---

## 常见问题

**装了完全没反应**
先确认环境光装好并已开启；刷新页面；Safari 确认扩展权限是「始终允许」；确认没有同时装旧版本脚本。

**文字颜色不变**
环境光没开时脚本拿不到光晕亮度，会退化成看页面底色。按 `Alt+D` 看 `elements` 是否为 0。

**字体点了没变化**
那个字体本机没装，看格子下方提示会给出相近的开源替代。

**评论区输入框还是黑的**
面板「其他」→ 评论区输入框透明。

**YouTube 上没有背景延续**
需要面板顶部「环境光（自绘）」处于开启状态；若提示「浏览器不允许读取视频像素」，说明该视频是受保护内容。

---

## 隐私

脚本会：

- 把视频画面画进 32×18 离屏 canvas，**只算平均亮度**，不保存不上传
- 把设置存在本地（localStorage / cookie）
- 从 jsDelivr 下载你**主动点选**的网页字体

除此之外不发送任何数据：无统计、无遥测、不连第三方接口。

---

## 已知限制

- 依赖 B 站当前类名（`.bpx-player-*`、`#commentapp` 等），**站点改版可能失效**
- 评论区是 Web Component（`bili-comments`），文字在 shadow DOM 内，靠递归遍历处理，极深嵌套可能漏
- 作者主要在 Safari 实测，Chrome / Edge / Firefox 未逐一验证
- YouTube 的自绘环境光是整帧模糊，观感比真扩展的「分块取色」粗，但开销极低

---

## 许可与致谢

MIT，见 [LICENSE](LICENSE)。

- 环境光本体：[iceorange-dev/bilibili-ambilight](https://github.com/iceorange-dev/bilibili-ambilight)（MIT）
- 其上游：[WesselKroos/youtube-ambilight](https://github.com/WesselKroos/youtube-ambilight)
- 本脚本与上述项目**无代码重叠**，仅通过 `html[data-ambientlight-enabled]`、`.ambientlight__container`、`--ytal-*` 变量协作
- 网页字体来自 jsDelivr 上的 OFL 开源字体，只引用、不打包
