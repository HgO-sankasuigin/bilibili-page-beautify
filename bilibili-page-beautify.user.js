// ==UserScript==
// @name         bilibili-page-beautify
// @name:zh-CN   环境光 · 页面美化（Bilibili / YouTube）
// @name:zh-TW   環境光 · 頁面美化（Bilibili / YouTube）
// @namespace    https://github.com/HgO-sankasuigin/bilibili-page-beautify
// @version      1.0.0
// @description  配合「Bilibili 环境光」使用：① 页面文字随背景明暗自动切黑/白（含评论区）；② 滚出光晕后把背景渐变成视频封面或自定义图片，最多 5 个预设；③ 一键换全站字体（含可下载的网页字体）；④ YouTube 自绘环境光。右下角悬浮球 / Alt+Shift+S 打开设置。
// @author       HgO-sankasuigin
// @license      MIT
// @homepageURL  https://github.com/HgO-sankasuigin/bilibili-page-beautify
// @supportURL   https://github.com/HgO-sankasuigin/bilibili-page-beautify/issues
// @updateURL    https://raw.githubusercontent.com/HgO-sankasuigin/bilibili-page-beautify/main/bilibili-page-beautify.user.js
// @downloadURL  https://raw.githubusercontent.com/HgO-sankasuigin/bilibili-page-beautify/main/bilibili-page-beautify.user.js
// @match        https://www.bilibili.com/*
// @match        https://space.bilibili.com/*
// @match        https://search.bilibili.com/*
// @match        https://t.bilibili.com/*
// @match        https://www.youtube.com/*
// @run-at       document-end
// @grant        none
// ==/UserScript==

/* 两个脚本合到一个文件里，各自仍是独立 IIFE：
   任何一边出错都不影响另一边启动。 */

try {
(function () {
  'use strict';

  if (window.__ambExtrasLoaded) return;
  window.__ambExtrasLoaded = true;

  /* ---------------------------------------------------------------- 配置 */

  const STORE_KEY = 'ambExtras.v1';
  const VERSION = '1.0.0';

  const DEFAULTS = {
    fontOn: false,
    font: 'PingFang SC',
    bgMode: 'black',      // black | cover | page（默认纯黑）
    pageBgCustom: '',     // 手动指定的主页背景（链接或 data: URL）
    bgStrength: 0.30,
    bgBlur: 30,
    glowOn: null,         // null = 自动（YouTube 默认开，B 站有扩展就不揽这活）
    glowStrength: 65,     // 0–100
    glowBlur: 90,         // px
    ballHidden: false,
    ballPos: null,
    clearCommentBox: true,  // 评论区输入框底板透明
    uiTheme: 'dark',        // dark | light
    uiAccent: '#fb7299',    // 面板强调色
    presets: [],            // 背景预设，最多 5 个
  };

  let storeMode = '未用';

  function cookieSet(name, value) {
    try {
      document.cookie = name + '=' + encodeURIComponent(value) + ';path=/;max-age=31536000;SameSite=Lax';
      return cookieGet(name) === value;
    } catch (e) { return false; }
  }
  function cookieGet(name) {
    try {
      const m = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
      return m ? decodeURIComponent(m[1]) : null;
    } catch (e) { return null; }
  }

  function readStore() {
    try {
      const v = localStorage.getItem(STORE_KEY);
      if (v) { storeMode = 'localStorage'; return v; }
    } catch (e) { /* ignore */ }
    const c = cookieGet(STORE_KEY);
    if (c) { storeMode = 'cookie'; return c; }
    return null;
  }

  function writeStore(text) {
    try {
      localStorage.setItem(STORE_KEY, text);
      if (localStorage.getItem(STORE_KEY) === text) { storeMode = 'localStorage'; return true; }
    } catch (e) { /* 被沙箱拦了 */ }
    if (cookieSet(STORE_KEY, text)) { storeMode = 'cookie'; return true; }
    storeMode = '都没有';
    return false;
  }

  let cfg = Object.assign({}, DEFAULTS);
  try {
    const raw = JSON.parse(readStore() || '{}');
    Object.assign(cfg, raw);
    if (raw.bgOn !== undefined) {
      cfg.bgMode = raw.bgOn ? (raw.bgSource === 'page' ? 'page' : 'cover') : 'black';
      delete cfg.bgOn;
      delete cfg.bgSource;
    }
  } catch (e) { /* ignore */ }

  let saveOk = false;
  function save() {
    saveOk = writeStore(JSON.stringify(cfg));
  }

  // 从 localStorage 重新对齐一次配置（防止 B 站整页刷新 / 另一个标签页把设置改回去）
  function reloadCfg() {
    let raw;
    try { raw = JSON.parse(readStore() || '{}'); } catch (e) { return; }
    if (!raw || typeof raw !== 'object' || !Object.keys(raw).length) return;
    const next = Object.assign({}, DEFAULTS, raw);
    if (next.bgMode !== cfg.bgMode) {
      cfg.bgMode = next.bgMode;
      bgUrl = null;
    }
    cfg.bgStrength = next.bgStrength;
    cfg.bgBlur = next.bgBlur;
    if (next.uiTheme !== cfg.uiTheme || next.uiAccent !== cfg.uiAccent) {
      cfg.uiTheme = next.uiTheme;
      cfg.uiAccent = next.uiAccent;
      applyUiTheme();
    }
    if (Array.isArray(next.presets)) cfg.presets = next.presets;
    if (next.font !== cfg.font || next.fontOn !== cfg.fontOn || next.fontCss !== cfg.fontCss) {
      cfg.font = next.font;
      cfg.fontOn = next.fontOn;
      cfg.fontCss = next.fontCss;
      applyFont();
    }
  }

  const FONT_PRESETS = [
    ['苹方', 'PingFang SC'],
    ['冬青黑体', 'Hiragino Sans GB'],
    ['华文黑体', 'STHeiti'],
    ['蘭亭黑', 'Lantinghei SC'],
    ['宋体', 'Songti SC'],
    ['思源宋体', 'Source Han Serif SC'],
    ['楷体', 'Kaiti SC'],
    ['圆体', 'Yuanti SC'],
    ['翩翩体', 'Hannotate SC'],
    ['手札体', 'Hanzipen SC'],
    ['娃娃体', 'Wawati SC'],
    ['思源黑体', 'Source Han Sans SC'],
  ];

  // 能真的从网上下下来的字体（jsDelivr，国内可达）。系统字体没有网页版，
  // 苹果那批（圆体/娃娃体/翩翩体…）是闭源系统字体，所以只能给“相近”的开源字体。
  const WEBFONTS = [
    { key: 'wenkai',      label: '霞鹜文楷',     family: 'LXGW WenKai',       css: 'https://cdn.jsdelivr.net/npm/lxgw-wenkai-webfont@1.7.0/lxgwwenkai-regular.css' },
    { key: 'wenkai-sc',   label: '霞鹜文楷·屏幕', family: 'LXGW WenKai Screen', css: 'https://cdn.jsdelivr.net/npm/lxgw-wenkai-screen-webfont@1.7.0/lxgwwenkaigbscreen.css' },
    { key: 'noto-sans',   label: '思源黑体',     family: 'Noto Sans SC',      css: 'https://cdn.jsdelivr.net/npm/@fontsource/noto-sans-sc/index.css' },
    { key: 'noto-serif',  label: '思源宋体',     family: 'Noto Serif SC',     css: 'https://cdn.jsdelivr.net/npm/@fontsource/noto-serif-sc/index.css' },
    { key: 'kuaile',      label: '站酷快乐体',   family: 'ZCOOL KuaiLe',      css: 'https://cdn.jsdelivr.net/npm/@fontsource/zcool-kuaile/index.css' },
    { key: 'mashanzheng', label: '马善政楷书',   family: 'Ma Shan Zheng',     css: 'https://cdn.jsdelivr.net/npm/@fontsource/ma-shan-zheng/index.css' },
    { key: 'xiaowei',     label: '站酷小薇体',   family: 'ZCOOL XiaoWei',     css: 'https://cdn.jsdelivr.net/npm/@fontsource/zcool-xiaowei/index.css' },
  ];

  // 本机字体没装时，用哪个可下载字体顶上
  const FONT_SIMILAR = {
    'PingFang SC': 'noto-sans',
    'Hiragino Sans GB': 'noto-sans',
    'STHeiti': 'noto-sans',
    'Lantinghei SC': 'noto-sans',
    'Source Han Sans SC': 'noto-sans',
    'Songti SC': 'noto-serif',
    'Source Han Serif SC': 'noto-serif',
    'Kaiti SC': 'wenkai',
    'Yuanti SC': 'kuaile',
    'Wawati SC': 'kuaile',
    'Hannotate SC': 'mashanzheng',
    'Hanzipen SC': 'mashanzheng',
  };

  function webByKey(key) {
    return WEBFONTS.find((w) => w.key === key) || null;
  }

  function webByFamily(family) {
    return WEBFONTS.find((w) => w.family === family) || null;
  }

  /* ---------------------------------------------------------------- 样式 */

  const CSS = `
html[data-amb-font] body,
html[data-amb-font] body *:not(i):not(svg):not(path):not([class*="icon"]):not([class*="Icon"]) {
  font-family: var(--amb-font-family) !important;
}

/* 环境光自己铺了一层不透明的 .ambientlight__container 当页面黑板（z-index:-1），
   它比背景层高，必须设成透明，否则永远只看得到纯黑。 */
html[data-ambientlight-enabled][data-amb-bg] .ambientlight__container {
  background: transparent !important;
}

/* 自绘环境光：一块压在页面内容下面的画布，贴着视频边缘往外洇。
   z-index 比背景延续层再低一层，这样「滚下去看评论区」时仍然由背景层接管。 */
#amb-glow-layer {
  position: fixed;
  inset: -12vmax;
  z-index: -3;
  pointer-events: none;
  display: none;
}
#amb-glow-layer canvas {
  width: 100%;
  height: 100%;
  display: block;
}

/* YouTube：环境光自己就是页面底色，必须让 ytd-app 那层不透明底透出来。 */
html[data-amb-glow] ytd-app,
html[data-amb-glow] ytd-watch-flexy,
html[data-amb-glow] #page-container,
html[data-amb-glow] ytd-app #content {
  background: transparent !important;
}

/* YouTube：没有 .ambientlight__container 这块黑板，挡住背景层的是
   ytd-app / ytd-watch-flexy 自己的不透明底色，要让它们透出来才看得到背景。 */
html[data-amb-yt][data-amb-bg] ytd-app,
html[data-amb-yt][data-amb-bg] ytd-watch-flexy,
html[data-amb-yt][data-amb-bg] #page-container,
html[data-amb-yt][data-amb-bg] ytd-app #content {
  background: transparent !important;
}

#amb-bg-layer {
  position: fixed;
  left: -8vw;
  top: -8vh;
  width: 116vw;
  height: 116vh;
  z-index: -2;
  pointer-events: none;
  overflow: hidden;
}
#amb-bg-layer .amb-bg-img {
  position: absolute;
  inset: 0;
  background-size: cover;
  background-position: center top;
  background-repeat: no-repeat;
  transform: scale(1.02);
}
#amb-bg-layer::after {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(0, 0, 0, var(--amb-bg-scrim, 1));
}

#amb-extras-fab {
  position: fixed;
  right: 18px;
  bottom: 140px;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  z-index: 2147483001;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  user-select: none;
  touch-action: none;
  font: 18px/1 -apple-system, "PingFang SC", sans-serif;
  color: var(--amb-fg, #fff);
  background: var(--amb-fab-bg, rgba(28, 28, 32, 0.72));
  border: 1px solid var(--amb-line, rgba(255, 255, 255, 0.18));
  box-shadow: 0 8px 22px rgba(0, 0, 0, 0.45);
  opacity: 0.45;
  transition: opacity 0.18s ease, transform 0.18s ease;
  backdrop-filter: blur(12px);
}
#amb-extras-fab:hover {
  opacity: 1;
  transform: scale(1.06);
}
#amb-extras-fab.dragging {
  opacity: 1;
  transition: none;
}

#amb-extras-panel {
  position: fixed;
  top: 84px;
  right: 24px;
  width: 330px;
  max-height: calc(100vh - 24px);
  overflow: auto;
  z-index: 2147483000;
  box-sizing: border-box;
  padding: 16px;
  border-radius: 14px;
  color: var(--amb-fg, #e8e8ea);
  background: var(--amb-panel-bg, rgba(22, 22, 26, 0.96));
  border: 1px solid var(--amb-line, rgba(255, 255, 255, 0.1));
  box-shadow: 0 18px 50px rgba(0, 0, 0, 0.55);
  font: 13px/1.5 -apple-system, "PingFang SC", sans-serif;
  backdrop-filter: blur(20px);
}
#amb-extras-panel h3 {
  margin: 0 0 10px;
  font-size: 14px;
  font-weight: 600;
  letter-spacing: 0.02em;
}
#amb-extras-panel .amb-sec {
  margin: 14px 0 6px;
  font-size: 12px;
  color: var(--amb-fg-dim, #9a9aa2);
  letter-spacing: 0.06em;
}
#amb-extras-panel .amb-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
#amb-extras-panel button {
  padding: 6px 8px;
  border-radius: 8px;
  border: 1px solid var(--amb-line, rgba(255, 255, 255, 0.12));
  background: var(--amb-btn, rgba(255, 255, 255, 0.06));
  color: var(--amb-fg, #e8e8ea);
  font: inherit;
  cursor: pointer;
  text-align: left;
  transition: background 0.15s ease, border-color 0.15s ease;
}
#amb-extras-panel button:hover {
  background: var(--amb-btn-hover, rgba(255, 255, 255, 0.14));
}
#amb-extras-panel button.on {
  background: var(--amb-on-bg, rgba(251, 114, 153, 0.26));
  border-color: var(--amb-on-border, rgba(251, 114, 153, 0.75));
  color: var(--amb-on-fg, #fff);
}
#amb-extras-panel .amb-row {
  display: flex;
  gap: 6px;
  margin-top: 6px;
}
#amb-extras-panel .amb-row button {
  flex: 1;
  text-align: center;
}
#amb-extras-panel .amb-slider {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-top: 6px;
}
#amb-extras-panel .amb-slider input[type="range"] {
  flex: 1;
  -webkit-appearance: none;
  appearance: none;
  height: 4px;
  border-radius: 2px;
  background: var(--amb-btn-hover, rgba(255, 255, 255, 0.2));
  outline: none;
}
#amb-extras-panel .amb-slider input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  border-radius: 50%;
  background: var(--amb-accent, #fb7299);
  border: 2px solid var(--amb-fg, rgba(255, 255, 255, 0.9));
  cursor: pointer;
}
#amb-extras-panel .amb-slider .amb-val {
  min-width: 44px;
  text-align: right;
  font: 12px ui-monospace, Menlo, monospace;
  color: var(--amb-fg, #f0f0f4);
}
#amb-extras-panel .amb-progress {
  height: 4px;
  margin-top: 8px;
  border-radius: 2px;
  background: var(--amb-btn-hover, rgba(255, 255, 255, 0.14));
  overflow: hidden;
}
#amb-extras-panel .amb-progress[hidden] { display: none; }
#amb-extras-panel .amb-progress i {
  display: block;
  height: 100%;
  width: 0%;
  border-radius: 2px;
  background: linear-gradient(90deg, var(--amb-accent, #fb7299), var(--amb-accent-soft, #ffb3c9));
  transition: width 0.25s ease;
}
#amb-extras-panel .amb-progress.indet i {
  width: 35%;
  animation: ambIndet 1.1s ease-in-out infinite;
}
@keyframes ambIndet {
  0% { transform: translateX(-110%); }
  100% { transform: translateX(320%); }
}
#amb-extras-panel .amb-note {
  margin-top: 4px;
  font-size: 11px;
  color: var(--amb-accent, #f0a0b8);
  line-height: 1.5;
}
#amb-extras-panel .amb-status {
  margin-top: 4px;
  padding: 8px 10px;
  border-radius: 8px;
  background: var(--amb-btn, rgba(255, 255, 255, 0.05));
  font: 12px/1.7 ui-monospace, Menlo, monospace;
  color: var(--amb-fg-dim, #b9b9c2);
  word-break: break-all;
}
#amb-extras-panel .amb-status b {
  color: var(--amb-fg, #f0f0f4);
  font-weight: 500;
}
#amb-extras-panel .amb-presets .amb-row button:last-child {
  flex: 0 0 34px;
  padding: 6px 0;
  text-align: center;
}
#amb-extras-panel .amb-color-row {
  align-items: center;
}
#amb-extras-panel .amb-color-label {
  flex: 1;
  font-size: 12px;
  color: var(--amb-fg-dim, #9a9aa2);
}
#amb-extras-panel input[type="color"] {
  width: 46px;
  height: 26px;
  padding: 0;
  border: 1px solid var(--amb-line, rgba(255, 255, 255, 0.12));
  border-radius: 6px;
  background: none;
  cursor: pointer;
}
#amb-extras-panel .amb-hint {
  margin-top: 12px;
  font-size: 11px;
  color: var(--amb-fg-dim, #7d7d86);
  line-height: 1.6;
}
#amb-extras-panel .amb-close {
  position: absolute;
  top: 10px;
  right: 12px;
  border: none;
  background: none;
  font-size: 16px;
  color: var(--amb-fg-dim, #9a9aa2);
  cursor: pointer;
  padding: 0 4px;
  width: auto;
  flex: none;
}
`;

  function injectStyle() {
    if (document.getElementById('amb-extras-style')) return;
    const el = document.createElement('style');
    el.id = 'amb-extras-style';
    el.textContent = CSS;
    (document.head || document.documentElement).appendChild(el);
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
    if (!m) return [251, 114, 153];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  // 把面板配色写成 CSS 变量，面板/悬浮球都吃这些变量
  function applyUiTheme() {
    const h = document.documentElement;
    const light = cfg.uiTheme === 'light';
    const [r, g, b] = hexToRgb(cfg.uiAccent || '#fb7299');
    const soft = `rgb(${Math.min(255, Math.round(r + (255 - r) * 0.45))}, ${Math.min(255, Math.round(g + (255 - g) * 0.45))}, ${Math.min(255, Math.round(b + (255 - b) * 0.45))})`;

    h.style.setProperty('--amb-accent', `rgb(${r}, ${g}, ${b})`);
    h.style.setProperty('--amb-accent-soft', soft);
    h.style.setProperty('--amb-panel-bg', light ? 'rgba(250, 250, 252, 0.97)' : 'rgba(22, 22, 26, 0.96)');
    h.style.setProperty('--amb-fab-bg', light ? 'rgba(250, 250, 252, 0.9)' : 'rgba(28, 28, 32, 0.72)');
    h.style.setProperty('--amb-fg', light ? '#1b1b1f' : '#e8e8ea');
    h.style.setProperty('--amb-fg-dim', light ? '#6b6b73' : '#9a9aa2');
    h.style.setProperty('--amb-line', light ? 'rgba(0, 0, 0, 0.10)' : 'rgba(255, 255, 255, 0.10)');
    h.style.setProperty('--amb-btn', light ? 'rgba(0, 0, 0, 0.045)' : 'rgba(255, 255, 255, 0.06)');
    h.style.setProperty('--amb-btn-hover', light ? 'rgba(0, 0, 0, 0.10)' : 'rgba(255, 255, 255, 0.14)');
    h.style.setProperty('--amb-on-bg', `rgba(${r}, ${g}, ${b}, ${light ? 0.16 : 0.26})`);
    h.style.setProperty('--amb-on-border', `rgba(${r}, ${g}, ${b}, 0.75)`);
    h.style.setProperty('--amb-on-fg', light ? `rgb(${Math.round(r * 0.75)}, ${Math.round(g * 0.75)}, ${Math.round(b * 0.75)})` : '#fff');
  }

  // 本地图片先缩到 1600px 再存 —— 5 个预设要塞进 localStorage，原图会直接爆配额
  function shrinkImage(file) {
    return new Promise((res) => {
      const done = (url) => res(url || '');
      try {
        if (typeof createImageBitmap === 'function') {
          createImageBitmap(file).then((bmp) => {
            try {
              const max = 1600;
              const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
              const c = document.createElement('canvas');
              c.width = Math.max(1, Math.round(bmp.width * scale));
              c.height = Math.max(1, Math.round(bmp.height * scale));
              c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
              if (bmp.close) bmp.close();
              done(c.toDataURL('image/jpeg', 0.84));
            } catch (e) { done(''); }
          }).catch(() => done(''));
          return;
        }
      } catch (e) { /* 退回 FileReader */ }
      const fr = new FileReader();
      fr.onload = () => done(String(fr.result || ''));
      fr.onerror = () => done('');
      fr.readAsDataURL(file);
    });
  }

  /* ---------------------------------------------------------------- 字体 */

  function fontStack(name) {
    if (!name) return '';
    return `"${name}", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Heiti SC", sans-serif`;
  }

  // 字体到底装没装：拿三组基准字体比宽度，宽度变了说明这个字体真的存在
  const _measureCtx = document.createElement('canvas').getContext('2d');
  const _MEASURE_TEXT = 'mmmmmmmmmmlli中文测试WWW';
  function fontAvailable(name) {
    if (!name || !_measureCtx) return false;
    for (const base of ['monospace', 'serif', 'sans-serif']) {
      _measureCtx.font = `72px ${base}`;
      const w0 = _measureCtx.measureText(_MEASURE_TEXT).width;
      _measureCtx.font = `72px "${name}", ${base}`;
      const w1 = _measureCtx.measureText(_MEASURE_TEXT).width;
      if (Math.abs(w1 - w0) > 0.6) return true;
    }
    return false;
  }

  // 网页字体：注入一个 <link>，再用 document.fonts 等它真的下完
  function ensureFontLink(css) {
    if (!css) return null;
    const id = 'amb-font-' + css.replace(/[^a-z0-9]+/gi, '-').slice(-40);
    let link = document.getElementById(id);
    if (!link) {
      link = document.createElement('link');
      link.id = id;
      link.rel = 'stylesheet';
      link.href = css;
      (document.head || document.documentElement).appendChild(link);
    }
    return link;
  }

  function loadWebfont(item) {
    return new Promise((resolve) => {
      const link = ensureFontLink(item.css);
      const fam = `"${item.family}"`;
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        const fonts = document.fonts;
        if (!fonts || !fonts.load) { resolve(true); return; }
        fonts.load(`16px ${fam}`, '中文abcABC').then(() => resolve(true)).catch(() => resolve(false));
        setTimeout(() => { if (!settled) return; resolve(!!(fonts.check && fonts.check(`16px ${fam}`))); }, 8000);
      };
      if (!link) { resolve(false); return; }
      if (link.sheet) finish();
      else link.addEventListener('load', finish, { once: true });
      setTimeout(finish, 9000);
    });
  }

  /* 播放器的弹幕列表、评论区这些是 Web Component，页面样式表进不去它们的 shadow root，
     所以字体对它们不生效。做法：把同一条 font-family 规则塞进每个 shadow root
     （CSS 变量会继承进 shadow 树，所以 var(--amb-font-family) 照样读得到）。 */
  const SHADOW_FONT_CSS =
    '*:not(i):not(svg):not(path):not([class*="icon"]):not([class*="Icon"]) { font-family: var(--amb-font-family, inherit) !important; }';
  let shadowFontDone = new WeakSet();
  let shadowFontStyles = [];

  function injectShadowFonts(root, depth) {
    if (!root || depth > 8) return;
    let n = 0;
    for (const el of root.querySelectorAll('*')) {
      if (++n > 3000) break;
      const sr = el.shadowRoot;
      if (!sr) continue;
      if (!shadowFontDone.has(sr)) {
        shadowFontDone.add(sr);
        if (cfg.fontOn) {
          const st = document.createElement('style');
          st.setAttribute('data-amb-font-shadow', '');
          st.textContent = SHADOW_FONT_CSS;
          sr.appendChild(st);
          shadowFontStyles.push(st);
        }
      }
      injectShadowFonts(sr, depth + 1);
    }
  }

  function refreshShadowFonts() {
    if (!cfg.fontOn) {
      for (const st of shadowFontStyles) { try { st.remove(); } catch (e) { /* ignore */ } }
      shadowFontStyles = [];
      shadowFontDone = new WeakSet();
      return;
    }
    try { injectShadowFonts(document.body || document.documentElement, 0); } catch (e) { /* ignore */ }
  }

  function applyFont() {
    const html = document.documentElement;
    if (cfg.fontCss) ensureFontLink(cfg.fontCss);
    if (!cfg.fontOn || !cfg.font) {
      html.removeAttribute('data-amb-font');
      refreshShadowFonts();
      return;
    }
    html.style.setProperty('--amb-font-family', fontStack(cfg.font));
    html.setAttribute('data-amb-font', '');
    refreshShadowFonts();
  }

  function setFont(name, css) {
    cfg.font = name || '';
    cfg.fontOn = !!cfg.font;
    cfg.fontCss = css || '';
    applyFont();
    save();
    renderPanel();
  }

  /* ------------------------------------------------------------ 背景延续 */

  const BG_ATTR = 'data-amb-bg';
  let bgUrl = null;
  let bgMeta = '未取';
  let progress = 0;
  let targetProgress = 0;
  let rafId = 0;
  let lastHref = location.href;
  let forceTest = false;
  let layer = null;
  let layerImg = null;
  let progressHit = '-';

  /* 环境光是否开着：B 站靠扩展挂的 html 属性。
     YouTube 没有 Safari 版的环境光扩展（官方只发 Chrome/Edge/Firefox），
     那边用户多半配「Turn Off the Lights for Safari」的「氛围照明」，
     它挂的是自己的标记。所以 YouTube 上退化成「有视频就当开着」。 */
  function isAmbilightOn() {
    const h = document.documentElement;
    if (h.hasAttribute('data-ambientlight-enabled')) return true;
    return IS_YT && !!document.querySelector(SITE.videoSel);
  }

  /* 站点适配层：B 站和 YouTube 的播放器结构不同，其余逻辑（文字对比、
     背景层、字体、面板）两边通用 —— 环境光本体就是同一套代码移植过去的，
     连 --ytal-* 变量名和 .ambientlight__container 都一模一样。 */
  const IS_YT = /(^|\.)youtube\.com$/.test(location.hostname);
  const SITE = IS_YT
    ? {
        videoSel: '#movie_player video, video.html5-main-video, video',
        playerSels: ['#movie_player', '.html5-video-player'],
        pathRe: /^\/(watch|shorts)\b/
      }
    : {
        videoSel: '#bilibili-player video, .bpx-player-container video, video',
        playerSels: ['#playerWrap', '#bilibili-player', '.bpx-player-container'],
        pathRe: /^\/(video|bangumi\/play|list|medialist\/play|festival|cheese\/play)\b/
      };

  function isVideoPage() {
    return SITE.pathRe.test(location.pathname);
  }

  function findVideo() {
    return document.querySelector(SITE.videoSel);
  }

  // 给 CSS 一个站点标记（YouTube 要把 ytd-app 的底色捅开才看得到背景层）
  if (IS_YT) document.documentElement.setAttribute('data-amb-yt', '');

  function urlFromCss(bi, allowData) {
    if (!bi || bi === 'none') return null;
    const m = bi.match(/url\(["']?(.+?)["']?\)/);
    if (!m || !m[1]) return null;
    const u = m[1];
    if (u.startsWith('data:')) return allowData && u.length <= 3000000 ? u : null;
    return u;
  }

  function matchUrl(str) {
    if (!str) return null;
    const m = str.match(/https?:\/\/[^\s"'\\<>]+?\.(?:jpg|jpeg|png|webp|avif|gif)/i);
    return m ? m[0] : null;
  }

  /* 「自定义背景」：只认用户自己指定的（链接或本地图片）。
     自动去 BewlyBewly / 页面 DOM 里嗅探背景这条路已经放弃 ——
     B 站评论区的头像、视频封面都可能被误认成背景（曾经抓到过用户头像）。 */
  let bgCandidates = [];

  function fixProtocol(u) {
    if (!u) return u;
    if (u.startsWith('//')) return 'https:' + u;
    return u.replace(/^http:/, 'https:');
  }

  /* 封面：优先玩家当前 poster（SPA 换视频时会更新），
     其次 __INITIAL_STATE__（B 站换视频会重写），最后才是 meta —— 
     meta 标签在 SPA 跳转后通常还是上一支视频的。 */
  function playerPosterUrl() {
    const wrap = document.querySelector('#playerWrap') || document.querySelector('.bpx-player-container');
    const scopes = [];
    if (wrap) scopes.push(wrap);
    scopes.push(document);   // 播放器有时候会把 poster 挂到别处
    for (const scope of scopes) {
      const nodes = scope.querySelectorAll('[class*="poster"], [style*="background-image"]');
      let n = 0;
      for (const el of nodes) {
        if (++n > 60) break;
        if (el.closest('#amb-bg-layer')) continue;
        const u = urlFromCss(el.style && el.style.backgroundImage) || urlFromCss(getComputedStyle(el).backgroundImage);
        if (u && /hdslb|bilibili/i.test(u) && /bfs\/(archive|bangumi)/.test(u)) return u;
      }
    }
    return null;
  }

  // YouTube：播放器当前帧的缩略图 / ytInitialPlayerResponse 里的封面
  /* 实在拿不到封面时，直接从当前画面截一帧当背景 —— 反正背景层本来就要糊，
     640×360 放大到全屏看不出毛刺。Safari 读不到像素就返回 null。 */
  let ytSnap = '';
  let ytSnapFor = '';
  function ytSnapshot() {
    const v = findVideo();
    if (!v || v.readyState < 2 || !v.videoWidth) return '';
    const key = v.currentSrc || v.src || location.href;
    if (ytSnapFor === key && ytSnap) return ytSnap;
    try {
      const c = document.createElement('canvas');
      c.width = 640;
      c.height = Math.round(640 * v.videoHeight / v.videoWidth) || 360;
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      ytSnap = c.toDataURL('image/jpeg', 0.7);
      ytSnapFor = key;
      return ytSnap;
    } catch (e) {
      ytSnapFor = key;
      return '';
    }
  }

  function ytCoverUrl() {
    // YouTube 会给页面挂一个 <link itemprop="thumbnailUrl">，SPA 换视频也会更新，
    // 比 og:image 可靠得多，放在最优先
    const link = document.querySelector('link[itemprop="thumbnailUrl"], link[itemprop="image"]');
    if (link && link.href) return link.href;
    const ov = document.querySelector('#movie_player .ytp-cued-thumbnail-overlay-image');
    if (ov) {
      const u = urlFromCss(getComputedStyle(ov).backgroundImage);
      if (u) return u;
    }
    const ipr = window.ytInitialPlayerResponse;
    const t = ipr && ipr.videoDetails && ipr.videoDetails.thumbnail && ipr.videoDetails.thumbnail.thumbnailUrl;
    if (Array.isArray(t) && t.length) return fixProtocol(t[t.length - 1]);
    const img = document.querySelector('ytd-watch-flexy #player-container img, #movie_player img');
    if (img && img.src) return img.src;
    const snap = ytSnapshot();
    if (snap) return snap;
    return null;
  }

  function coverUrl() {
    if (IS_YT) {
      const u = ytCoverUrl();
      if (u) return { url: u, from: 'YouTube 封面' };
      const meta = document.querySelector('meta[property="og:image"]');
      if (meta && meta.content) return { url: fixProtocol(meta.content), from: 'og:image' };
      return null;
    }
    const posterEl = playerPosterUrl();
    if (posterEl) return { url: fixProtocol(posterEl), from: 'player poster' };

    const v = findVideo();
    if (v && v.poster) return { url: fixProtocol(v.poster), from: 'video poster' };

    const st = window.__INITIAL_STATE__;
    const pic = st && st.videoData && st.videoData.pic;
    if (pic) return { url: fixProtocol(pic), from: '__INITIAL_STATE__' };

    const meta = document.querySelector('meta[property="og:image"]') ||
                 document.querySelector('meta[itemprop="image"]');
    if (meta && meta.content) return { url: fixProtocol(meta.content), from: 'og:image' };

    const img = document.querySelector('.bili-video-card__image--wrap img, .bili-video-card__cover img');
    if (img && img.src) return { url: img.src, from: 'card img' };
    return null;
  }

  const MAX_PRESETS = 5;

  function presetReady() {
    return cfg.bgMode === 'page' && !!cfg.pageBgCustom;
  }

  function savePreset() {
    if (!presetReady()) { setNote('先选一张自定义图片（上面「指定图片链接 / 选本地图片」），再来存预设。'); return; }
    if (cfg.presets.length >= MAX_PRESETS) { setNote('预设已经 5 个了，先删一个。'); return; }
    cfg.presets.push({ url: cfg.pageBgCustom, blur: cfg.bgBlur, strength: cfg.bgStrength });
    save();
    if (!saveOk) {
      cfg.presets.pop();
      setNote('存不下了（浏览器本地存储已满），换张小一点的图再试。');
      renderPanel();
      return;
    }
    setNote('');
    renderPanel();
  }

  function applyPreset(i) {
    const p = cfg.presets[i];
    if (!p) return;
    cfg.bgMode = 'page';
    cfg.pageBgCustom = p.url;
    cfg.bgBlur = p.blur;
    cfg.bgStrength = p.strength;
    save();
    bgUrl = null;
    refreshBg();
    updateSliders();
    setNote('');
    renderPanel();
  }

  function delPreset(i) {
    if (i < 0 || i >= cfg.presets.length) return;
    cfg.presets.splice(i, 1);
    save();
    renderPanel();
  }

  /* 评论区输入框那块黑色底板：是 B 站自己的不透明背景，
     而且新版评论是 Web Component，页面 CSS 打不进去。
     所以从 textarea 往上爬，把「够宽 + 不透明」的祖先一层层清成透明。 */
  const boxCleared = new Set();

  function deepFind(sel, root, out, depth) {
    if (!root || depth > 8) return;
    try { root.querySelectorAll(sel).forEach((n) => out.push(n)); } catch (e) { /* ignore */ }
    let n = 0;
    for (const el of root.querySelectorAll('*')) {
      if (++n > 4000) break;
      if (el.shadowRoot) deepFind(sel, el.shadowRoot, out, depth + 1);
    }
  }

  function isOpaqueColor(bg) {
    const m = /rgba?\(([^)]+)\)/.exec(bg || '') || /color\(srgb ([^)]+)\)/.exec(bg || '');
    if (!m) return false;
    const parts = m[1].replace(/\//g, ' ').split(/[,\s]+/).filter(Boolean).map(Number);
    if (parts.length < 3) return false;
    const a = parts.length > 3 ? parts[3] : 1;
    return a > 0.55;
  }

  function clearCommentBox() {
    if (!cfg.clearCommentBox || !isAmbilightOn()) return;
    const boxes = [];
    deepFind('textarea, [contenteditable="true"]', document.body, boxes, 0);
    for (const box of boxes.slice(0, 12)) {
      let node = box;
      let depth = 0;
      while (node && depth < 8) {
        const r = node.getBoundingClientRect ? node.getBoundingClientRect() : null;
        const wide = !!r && r.width > window.innerWidth * 0.4;
        let bg = '';
        try { bg = getComputedStyle(node).backgroundColor; } catch (e) { bg = ''; }
        if (wide && isOpaqueColor(bg)) {
          node.style.setProperty('background-color', 'transparent', 'important');
          boxCleared.add(node);
        }
        const parent = node.parentElement;
        node = parent || (node.getRootNode && node.getRootNode().host) || null;
        depth++;
      }
    }
  }

  function restoreCommentBox() {
    for (const el of boxCleared) el.style.removeProperty('background-color');
    boxCleared.clear();
  }

  function resolveBg() {
    if (cfg.bgMode === 'page') {
      if (cfg.pageBgCustom) return { url: cfg.pageBgCustom, from: '自定义图片' };
      const c = coverUrl();
      return c ? { url: c.url, from: '未指定图片，暂用视频封面' } : null;
    }
    if (cfg.bgMode === 'cover') return coverUrl();
    return null;
  }

  function progressCandidates() {
    const list = [];
    const push = (el) => { if (el) list.push(el); };
    for (const sel of SITE.playerSels) push(document.querySelector(sel));
    document.querySelectorAll('video').forEach(push);
    return list;
  }

  function computeTargetProgress() {
    if (!isVideoPage()) { progressHit = '非视频页'; return 0; }
    const vh = window.innerHeight || 800;
    let best = 0;
    let hit = '-';
    for (const el of progressCandidates()) {
      const r = el.getBoundingClientRect();
      if (r.height < 80) continue;
      const p = Math.min(1, Math.max(0, -r.bottom / (vh * 0.9)));
      if (p > best) {
        best = p;
        hit = el.id ? '#' + el.id : (el.className && typeof el.className === 'string' ? el.className.split(' ')[0] : el.tagName);
        hit += ' ' + Math.round(r.bottom);
      }
    }
    const scrollProxy = Math.min(1, Math.max(0, (window.scrollY - vh * 0.55) / (vh * 0.9)));
    if (scrollProxy > best) {
      best = scrollProxy;
      hit = 'scrollY ' + Math.round(window.scrollY);
    }
    progressHit = hit || '-';
    return best;
  }

  function ensureLayer() {
    if (layer && document.body.contains(layer)) return layer;
    layer = document.createElement('div');
    layer.id = 'amb-bg-layer';
    layer.style.display = 'none';
    layerImg = document.createElement('div');
    layerImg.className = 'amb-bg-img';
    layer.appendChild(layerImg);
    document.body.appendChild(layer);
    return layer;
  }

  let bgLumaRaw = null;      // 圖片本身的平均亮度（0–1）
  let bgLumaFor = '';        // 這個值是哪張圖算出來的
  const lumaMemo = new Map();

  function measureUrlLuma(url) {
    return new Promise((res) => {
      const img = new Image();
      if (/^https?:/i.test(url)) img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const c = document.createElement('canvas');
          c.width = 32;
          c.height = 18;
          const ctx = c.getContext('2d', { willReadFrequently: true });
          ctx.drawImage(img, 0, 0, 32, 18);
          const d = ctx.getImageData(0, 0, 32, 18).data;
          let sum = 0;
          let n = 0;
          for (let i = 0; i < d.length; i += 4) {
            sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
            n++;
          }
          res(n ? sum / n : null);
        } catch (e) {
          res(null);           // 跨域污染，讀不到像素
        }
      };
      img.onerror = () => res(null);
      img.src = url;
    });
  }

  function ensureLuma(url) {
    if (!url) { bgLumaRaw = null; bgLumaFor = ''; return; }
    if (bgLumaFor === url) return;
    bgLumaFor = url;
    bgLumaRaw = lumaMemo.has(url) ? lumaMemo.get(url) : null;
    if (lumaMemo.has(url)) return;
    measureUrlLuma(url).then((l) => {
      if (bgLumaFor !== url) return;
      lumaMemo.set(url, l);
      bgLumaRaw = l;
      schedule();
    });
  }

  function paint() {
    const html = document.documentElement;
    const p = forceTest ? 1 : progress;
    if (html.dataset.ambMode !== cfg.bgMode) html.dataset.ambMode = cfg.bgMode;
    const active = (forceTest || cfg.bgMode !== 'black') && isAmbilightOn() && !!bgUrl && p > 0.001;
    const L = ensureLayer();

    if (!active) {
      L.style.display = 'none';
      if (html.hasAttribute(BG_ATTR)) html.removeAttribute(BG_ATTR);
      html.removeAttribute('data-amb-bg-luma');
      return;
    }

    ensureLuma(bgUrl);
    // 背景 = 圖 × 濃度，再被黑色遮罩壓暗 → 亮度要乘 (strength × 進度)
    if (bgLumaRaw == null) {
      html.removeAttribute('data-amb-bg-luma');
    } else {
      const eff = Math.max(0, Math.min(1, bgLumaRaw * cfg.bgStrength * p));
      html.setAttribute('data-amb-bg-luma', eff.toFixed(3));
    }

    L.style.display = 'block';
    if (html.dataset.ambBgSrc !== bgUrl) {
      layerImg.style.backgroundImage = `url("${bgUrl.replace(/"/g, '\\"')}")`;
      html.dataset.ambBgSrc = bgUrl;
    }
    layerImg.style.filter = cfg.bgBlur > 0 ? `blur(${cfg.bgBlur}px)` : 'none';
    html.style.setProperty('--amb-bg-scrim', (1 - cfg.bgStrength * p).toFixed(4));
    if (!html.hasAttribute(BG_ATTR)) html.setAttribute(BG_ATTR, '');
  }

  function tick() {
    rafId = 0;
    if (document.hidden) return;
    applyGlow();
    targetProgress = computeTargetProgress();
    const diff = targetProgress - progress;
    if (Math.abs(diff) < 0.002) {
      progress = targetProgress;
      paint();
      return;
    }
    progress += diff * 0.16;
    paint();
    rafId = requestAnimationFrame(tick);
  }

  function schedule() {
    if (!rafId) rafId = requestAnimationFrame(tick);
  }

  /* ------------------------------------------------ 自繪環境光
     環境光本體在 Safari 上沒有 YouTube 版（作者只發了 Chrome/Edge/Firefox），
     所以在沒有擴展的站點自己畫：把 video 縮到 64×36 的畫布上，靠 CSS 模糊
     放大鋪滿整頁。畫布在頁面內容下面，只有影片邊緣露出來的部分會亮。
     這跟原擴展不是一回事（它做的是邊緣逐塊採樣），但觀感夠近，而且不吃 GPU。 */
  const GLOW_FPS = 24;
  let glowWrap = null;
  let glowCanvas = null;
  let glowCtx = null;
  let glowRaf = 0;
  let glowLast = 0;
  let glowSig = '';
  let glowFail = '';
  let glowDrew = false;

  function glowAuto() {
    return cfg.glowOn === null || cfg.glowOn === undefined ? IS_YT : !!cfg.glowOn;
  }

  function glowWanted() {
    return glowAuto() && isVideoPage() && isAmbilightOn() && !glowFail;
  }

  function ensureGlow() {
    if (glowWrap && document.body.contains(glowWrap)) return glowWrap;
    glowWrap = document.createElement('div');
    glowWrap.id = 'amb-glow-layer';
    glowCanvas = document.createElement('canvas');
    glowCanvas.width = 64;
    glowCanvas.height = 36;
    glowWrap.appendChild(glowCanvas);
    document.body.appendChild(glowWrap);
    glowCtx = glowCanvas.getContext('2d', { alpha: false });
    return glowWrap;
  }

  function drawGlowFrame() {
    const v = findVideo();
    if (!v || !glowCtx) return;
    if (v.readyState < 2 || !v.videoWidth) return;
    try {
      glowCtx.drawImage(v, 0, 0, glowCanvas.width, glowCanvas.height);
      glowDrew = true;
    } catch (e) {
      // Safari 对受保护内容 / 跨域视频会拒绝，读不到就直接放弃并说明原因
      glowFail = (e && e.name === 'SecurityError') ? '浏览器不允许读取视频像素（受保护内容）' : String((e && e.name) || e);
      console.warn('[ambilight-extras] 自绘环境光失败：', e);
      stopGlow();
    }
  }

  function glowLoop(ts) {
    glowRaf = 0;
    if (document.hidden || !glowWanted()) { return; }
    if (ts - glowLast >= 1000 / GLOW_FPS) {
      glowLast = ts;
      drawGlowFrame();
    }
    scheduleGlow();
  }

  function scheduleGlow() {
    if (!glowRaf) glowRaf = requestAnimationFrame(glowLoop);
  }

  function stopGlow() {
    if (glowRaf) cancelAnimationFrame(glowRaf);
    glowRaf = 0;
    if (glowWrap) glowWrap.style.display = 'none';
    document.documentElement.removeAttribute('data-amb-glow');
    glowSig = '';
    glowDrew = false;
  }

  function applyGlow() {
    if (!glowWanted()) { stopGlow(); return; }
    const W = ensureGlow();
    const html = document.documentElement;
    const sig = cfg.glowStrength + '/' + cfg.glowBlur;
    if (sig !== glowSig) {
      glowSig = sig;
      glowCanvas.style.filter = 'blur(' + cfg.glowBlur + 'px) saturate(1.35)';
      W.style.opacity = String(Math.max(0, Math.min(1, cfg.glowStrength / 100)));
    }
    if (W.style.display !== 'block') W.style.display = 'block';
    if (!html.hasAttribute('data-amb-glow')) html.setAttribute('data-amb-glow', '');
    // 影片在播才跑循环；暫停就畫一幀然後停手，省電
    const v = findVideo();
    if (v && !v.paused) scheduleGlow();
    else if (v && !glowDrew && v.readyState >= 2) drawGlowFrame();
  }

  function refreshGlowNote() {
    const el = panel && panel.querySelector('[data-role="glow-note"]');
    if (!el) return;
    if (glowFail) el.textContent = '画不出来：' + glowFail;
    else if (!glowAuto()) el.textContent = '已关闭（B 站有环境光扩展时不建议开）';
    else if (!isVideoPage()) el.textContent = '当前不是视频页，不绘制';
    else el.textContent = '已开启 · ' + GLOW_FPS + 'fps · 64×36 采样后模糊放大';
  }

  document.addEventListener('play', (e) => {
    if (e.target && e.target.tagName === 'VIDEO' && glowWanted()) scheduleGlow();
  }, true);
  document.addEventListener('pause', (e) => {
    if (e.target && e.target.tagName === 'VIDEO') drawGlowFrame();
  }, true);

  function refreshBg(quiet) {
    const next = resolveBg();
    bgUrl = next ? next.url : null;
    bgMeta = next ? next.from : '未取到';
    const html = document.documentElement;
    delete html.dataset.ambBgSrc;
    if (!quiet) schedule();
  }

  function watchRoute() {
    if (location.href === lastHref) return;
    lastHref = location.href;
    progress = 0;
    targetProgress = 0;
    bgUrl = null;
    reloadCfg();
    refreshBg(true);
    glowFail = '';
    glowSig = '';
    applyGlow();
    schedule();
    // SPA 换视频后 poster / __INITIAL_STATE__ 会晚一点才更新，多补几次
    [600, 2200].forEach((t) => setTimeout(() => { refreshBg(); }, t));
  }

  function watchAmbilight() {
    const mo = new MutationObserver(() => schedule());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-ambientlight-enabled', 'class'] });
  }

  /* ------------------------------------------------------------ 悬浮球 */

  let fab = null;
  let panel = null;

  function placeFab() {
    if (!fab) return;
    const pos = cfg.ballPos;
    if (pos && typeof pos.left === 'number') {
      fab.style.left = Math.max(4, Math.min(window.innerWidth - 48, pos.left)) + 'px';
      fab.style.top = Math.max(4, Math.min(window.innerHeight - 48, pos.top)) + 'px';
      fab.style.right = 'auto';
      fab.style.bottom = 'auto';
    }
  }

  function placePanel() {
    if (!panel || !fab) return;
    const prevVis = panel.style.visibility;
    panel.style.visibility = 'hidden';
    panel.style.display = 'block';

    const r = fab.getBoundingClientRect();
    const h = panel.offsetHeight || 420;
    const w = panel.offsetWidth || 330;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let top = r.top - 60;
    top = Math.max(12, Math.min(vh - h - 12, top));

    let left;
    if (r.left < vw / 2) left = Math.min(vw - w - 12, r.right + 12);
    else left = Math.max(12, r.left - w - 12);

    panel.style.top = Math.round(top) + 'px';
    panel.style.left = Math.round(left) + 'px';
    panel.style.right = 'auto';
    panel.style.visibility = prevVis || '';
  }

  function buildFab() {
    if (fab && document.body.contains(fab)) return fab;
    fab = document.createElement('div');
    fab.id = 'amb-extras-fab';
    fab.textContent = '◐';
    fab.title = 'bilibili-page-beautify（点击打开，可拖动）';
    document.body.appendChild(fab);
    placeFab();

    let dragging = false;
    let moved = false;
    let startX = 0, startY = 0, originL = 0, originT = 0;

    fab.addEventListener('pointerdown', (e) => {
      dragging = true;
      moved = false;
      startX = e.clientX;
      startY = e.clientY;
      const r = fab.getBoundingClientRect();
      originL = r.left;
      originT = r.top;
      fab.classList.add('dragging');
      try { fab.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });

    fab.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) moved = true;
      const left = Math.max(4, Math.min(window.innerWidth - 48, originL + dx));
      const top = Math.max(4, Math.min(window.innerHeight - 48, originT + dy));
      fab.style.left = left + 'px';
      fab.style.top = top + 'px';
      fab.style.right = 'auto';
      fab.style.bottom = 'auto';
    });

    fab.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      fab.classList.remove('dragging');
      try { fab.releasePointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      if (moved) {
        const r = fab.getBoundingClientRect();
        cfg.ballPos = { left: Math.round(r.left), top: Math.round(r.top) };
        save();
      } else {
        togglePanel();
      }
    });

    return fab;
  }

  function showFab() {
    cfg.ballHidden = false;
    save();
    if (fab) fab.style.display = 'flex';
    else buildFab();
  }

  function hideFab() {
    cfg.ballHidden = true;
    save();
    if (fab) fab.style.display = 'none';
    hidePanel();
  }

  /* ---------------------------------------------------------------- 面板 */

  function buildPanel() {
    if (panel && document.body.contains(panel)) return panel;
    panel = document.createElement('div');
    panel.id = 'amb-extras-panel';
    panel.innerHTML = `
      <button class="amb-close" title="关闭">×</button>
      <h3>页面美化 <span style="opacity:.45;font-size:11px;font-weight:400">v${VERSION}</span></h3>

      <div class="amb-sec">环境光（自绘 · 给没有扩展的站点，比如 Safari 上的 YouTube）</div>
      <div class="amb-row">
        <button data-role="glow-on">开启</button>
        <button data-role="glow-off">关闭</button>
      </div>
      <div class="amb-note" data-role="glow-note"></div>

      <div class="amb-sec">光晕强度</div>
      <div class="amb-slider">
        <input type="range" data-role="glow-range" min="0" max="100" step="1">
        <span class="amb-val" data-role="glow-val"></span>
      </div>

      <div class="amb-sec">光晕模糊</div>
      <div class="amb-slider">
        <input type="range" data-role="glow-blur-range" min="0" max="200" step="5">
        <span class="amb-val" data-role="glow-blur-val"></span>
      </div>

      <div class="amb-sec">滚出光晕后的背景</div>
      <div class="amb-row">
        <button data-role="mode-black">默认纯黑</button>
        <button data-role="mode-cover">视频封面</button>
        <button data-role="mode-page">自定义背景</button>
      </div>

      <div class="amb-sec">背景浓度</div>
      <div class="amb-slider">
        <input type="range" data-role="strength-range" min="0" max="100" step="1">
        <span class="amb-val" data-role="strength-val"></span>
      </div>

      <div class="amb-sec">背景模糊</div>
      <div class="amb-slider">
        <input type="range" data-role="blur-range" min="0" max="80" step="2">
        <span class="amb-val" data-role="blur-val"></span>
      </div>

      <div class="amb-row">
        <button data-role="bg-test">强制显示（排查用）</button>
        <button data-role="bg-refresh">重取背景</button>
      </div>
      <div class="amb-row">
        <button data-role="bg-link">指定图片链接…</button>
        <button data-role="bg-file">选本地图片…</button>
      </div>

      <div class="amb-sec">背景预设（自定义图片 · 最多 5 个）</div>
      <div class="amb-presets" data-role="presets"></div>
      <div class="amb-row">
        <button data-role="preset-save">保存当前为预设</button>
        <button data-role="preset-clear">清空</button>
      </div>

      <div class="amb-sec">文字字体 · 本机</div>
      <div class="amb-grid" data-role="fonts"></div>

      <div class="amb-sec">文字字体 · 可下载（点了自动下载）</div>
      <div class="amb-grid" data-role="webfonts"></div>

      <div class="amb-progress" data-role="font-progress" hidden><i data-role="font-bar"></i></div>
      <div class="amb-note" data-role="font-note"></div>
      <div class="amb-row">
        <button data-role="font-off">恢复默认</button>
        <button data-role="font-custom">自定义…</button>
      </div>

      <div class="amb-sec">其他</div>
      <div class="amb-row">
        <button data-role="clear-box">评论区输入框透明</button>
        <button data-role="clear-box-off">不处理</button>
      </div>

      <div class="amb-sec">面板外观</div>
      <div class="amb-row">
        <button data-role="ui-dark">深色</button>
        <button data-role="ui-light">浅色</button>
      </div>
      <div class="amb-row amb-color-row">
        <span class="amb-color-label">界面颜色</span>
        <input type="color" data-role="ui-accent">
      </div>

      <div class="amb-sec">状态</div>
      <div class="amb-status" data-role="status"></div>

      <div class="amb-row">
        <button data-role="hide-ball">隐藏悬浮球</button>
      </div>

      <div class="amb-hint">面板可上下滚动 · Alt+Shift+S 开关<br>背景只在环境光开启、且视频滚出视野后出现。<br>「可下载」里的字体点了才开始下网，首次慢（几 MB），之后走浏览器缓存。</div>
    `;
    document.body.appendChild(panel);

    if (!document.getElementById('amb-bg-file')) {
      const fi = document.createElement('input');
      fi.type = 'file';
      fi.accept = 'image/*';
      fi.id = 'amb-bg-file';
      fi.style.display = 'none';
      fi.addEventListener('change', () => {
        const f = fi.files && fi.files[0];
        if (!f) return;
        shrinkImage(f).then((url) => {
          if (!url) { setNote('这张图读不出来，换一张试试。'); return; }
          cfg.pageBgCustom = url;
          cfg.bgMode = 'page';
          save(); bgUrl = null; refreshBg(); renderPanel();
        });
        fi.value = '';
      });
      document.body.appendChild(fi);
    }

    panel.addEventListener('input', (e) => {
      const r = e.target;
      if (!r || r.tagName !== 'INPUT') return;
      if (r.dataset.role === 'glow-range') {
        cfg.glowOn = true;
        cfg.glowStrength = Number(r.value);
        glowSig = '';
        applyGlow();
        updateSliders();
      } else if (r.dataset.role === 'glow-blur-range') {
        cfg.glowOn = true;
        cfg.glowBlur = Number(r.value);
        glowSig = '';
        applyGlow();
        updateSliders();
      } else if (r.dataset.role === 'strength-range') {
        cfg.bgStrength = Number(r.value) / 100;
        schedule();
        updateSliders();
      } else if (r.dataset.role === 'blur-range') {
        cfg.bgBlur = Number(r.value);
        schedule();
        updateSliders();
      }
    });
    panel.addEventListener('change', (e) => {
      const t = e.target;
      if (!t || t.tagName !== 'INPUT') return;
      if (t.dataset.role === 'ui-accent') {
        cfg.uiAccent = t.value || '#fb7299';
        applyUiTheme();
      }
      save();
    });

    panel.addEventListener('click', (e) => {
      const btn = e.target.closest('button');
      if (!btn) return;
      const role = btn.dataset.role || '';

      if (btn.classList.contains('amb-close')) { hidePanel(); return; }

      if (role === 'font-off') {
        cfg.fontOn = false; applyFont(); save(); renderPanel();
      } else if (role === 'font-custom') {
        const name = window.prompt('输入字体名称；系统没装就填「网页字体」的 CSS 地址，例如 https://…/style.css', cfg.font || '');
        if (name !== null) {
          const v = name.trim();
          if (/^https?:\/\//.test(v)) chooseWebfontByUrl(v);
          else setFont(v, '');
        }
      } else if (role === 'font') {
        const target = btn.dataset.font || '';
        if (fontAvailable(target)) {
          setFont(target, '');
        } else {
          const web = webByFamily(target) || webByKey(FONT_SIMILAR[target]);
          if (web) {
            setNote('「' + btn.textContent + '」本机没有，正在下载相近的「' + web.label + '」…');
            downloadAndApply(web);
          } else {
            setFont(target, '');
          }
        }
      } else if (role === 'font-web') {
        const web = webByKey(btn.dataset.key);
        if (web) downloadAndApply(web);
      } else if (role === 'font-download') {
        const web = webByKey(btn.dataset.key);
        if (web) downloadAndApply(web);
      } else if (role === 'glow-on') {
        cfg.glowOn = true; glowFail = ''; glowSig = '';
        save(); applyGlow(); refreshGlowNote(); renderPanel();
      } else if (role === 'glow-off') {
        cfg.glowOn = false; glowSig = '';
        save(); stopGlow(); refreshGlowNote(); renderPanel();
      } else if (role.startsWith('mode-')) {
        cfg.bgMode = role.slice(5);
        save(); bgUrl = null; refreshBg(); renderPanel();
      } else if (role === 'bg-test') {
        forceTest = !forceTest; save(); schedule(); renderPanel();
      } else if (role === 'bg-refresh') {
        bgUrl = null; refreshBg(); renderPanel();
      } else if (role === 'bg-link') {
        const v = window.prompt('粘贴背景图片地址（http/https，留空则清除自定义）', cfg.pageBgCustom.startsWith('http') ? cfg.pageBgCustom : '');
        if (v !== null) {
          cfg.pageBgCustom = /^https?:\/\//.test(v.trim()) ? v.trim() : '';
          cfg.bgMode = 'page';
          save(); bgUrl = null; refreshBg(); renderPanel();
        }
      } else if (role === 'bg-file') {
        const input = document.getElementById('amb-bg-file');
        if (input) input.click();

        cfg.clearCommentBox = true; save(); clearCommentBox(); renderPanel();
      } else if (role === 'clear-box-off') {
        cfg.clearCommentBox = false; save(); restoreCommentBox(); renderPanel();
      } else if (role === 'ui-dark' || role === 'ui-light') {
        cfg.uiTheme = role === 'ui-dark' ? 'dark' : 'light';
        applyUiTheme(); save(); renderPanel();
      } else if (role === 'preset-save') {
        savePreset();
      } else if (role === 'preset-apply') {
        applyPreset(Number(btn.dataset.i));
      } else if (role === 'preset-del') {
        delPreset(Number(btn.dataset.i));
      } else if (role === 'preset-clear') {
        if (cfg.presets.length && window.confirm('清空全部背景预设？')) {
          cfg.presets = [];
          save();
          renderPanel();
        }
      } else if (role === 'hide-ball') {
        hideFab();
      }
    });

    return panel;
  }

  function updateSliders() {
    if (!panel) return;
    const sr = panel.querySelector('[data-role="strength-range"]');
    const br = panel.querySelector('[data-role="blur-range"]');
    const sv = panel.querySelector('[data-role="strength-val"]');
    const bv = panel.querySelector('[data-role="blur-val"]');
    const gr = panel.querySelector('[data-role="glow-range"]');
    const gb = panel.querySelector('[data-role="glow-blur-range"]');
    const gv = panel.querySelector('[data-role="glow-val"]');
    const gbv = panel.querySelector('[data-role="glow-blur-val"]');
    if (gr) gr.value = cfg.glowStrength;
    if (gb) gb.value = cfg.glowBlur;
    if (gv) gv.textContent = cfg.glowStrength + '%';
    if (gbv) gbv.textContent = cfg.glowBlur + 'px';
    if (sr) sr.value = Math.round(cfg.bgStrength * 100);
    if (br) br.value = cfg.bgBlur;
    if (sv) sv.textContent = Math.round(cfg.bgStrength * 100) + '%';
    if (bv) bv.textContent = cfg.bgBlur + 'px';
  }

  let fontBusy = false;

  function setNote(text) {
    const note = panel && panel.querySelector('[data-role="font-note"]');
    if (note) note.textContent = text || '';
  }

  function setProgress(p, text) {
    const wrap = panel && panel.querySelector('[data-role="font-progress"]');
    const bar = panel && panel.querySelector('[data-role="font-bar"]');
    if (!wrap || !bar) return;
    if (p === null) { wrap.hidden = true; wrap.classList.remove('indet'); return; }
    wrap.hidden = false;
    if (p < 0) {
      wrap.classList.add('indet');
      bar.style.width = '35%';
    } else {
      wrap.classList.remove('indet');
      bar.style.width = Math.round(Math.max(0, Math.min(1, p)) * 100) + '%';
    }
    if (text) setNote(text);
  }

  function rewriteCssUrls(cssText, base) {
    return cssText.replace(/url\(\s*["']?([^"')]+)["']?\s*\)/g, (m, u) => {
      if (/^(data:|https?:|\/\/)/.test(u)) return m;
      try { return `url("${new URL(u, base).href}")`; } catch (e) { return m; }
    });
  }

  async function fetchCssWithProgress(url, onPct) {
    const res = await fetch(url, { credentials: 'omit' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const total = Number(res.headers.get('content-length') || 0);
    if (!res.body || !total || !res.body.getReader) return await res.text();
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0;
    for (;;) {
      const r = await reader.read();
      if (r.done) break;
      chunks.push(r.value);
      got += r.value.length;
      onPct(Math.min(0.99, got / total));
    }
    const buf = new Uint8Array(got);
    let off = 0;
    for (const c of chunks) { buf.set(c, off); off += c.length; }
    return new TextDecoder('utf-8').decode(buf);
  }

  // 下载网页字体：0-30% 拉样式，30-95% 等分片字体到货，100% 完成
  function downloadAndApply(item) {
    if (!item) return;
    const fam = `"${item.family}"`;
    fontBusy = true;
    setProgress(-1, '正在下载「' + item.label.replace(/^⬇\s*/, '') + '」的样式…');

    fetchCssWithProgress(item.css, (p) => setProgress(p * 0.3))
      .then((cssText) => {
        const styleId = 'amb-font-inline-' + item.family.replace(/\W+/g, '');
        let style = document.getElementById(styleId);
        if (!style) {
          style = document.createElement('style');
          style.id = styleId;
          (document.head || document.documentElement).appendChild(style);
        }
        style.textContent = rewriteCssUrls(cssText, item.css);
        setProgress(-1, '正在下载字体分片…（首次较慢，之后会缓存）');

        const load = document.fonts && document.fonts.load
          ? document.fonts.load(`16px ${fam}`, '中文测试 ABC abc 012')
          : Promise.resolve();
        return Promise.race([
          load.catch(() => null),
          new Promise((r) => setTimeout(r, 25000)),
        ]).then(() => {
          const ok = !!(document.fonts && document.fonts.check && document.fonts.check(`16px ${fam}`));
          return ok;
        });
      })
      .then((ok) => {
        fontBusy = false;
        if (ok) {
          cfg.font = item.family;
          cfg.fontOn = true;
          cfg.fontCss = item.css;
          applyFont();
          save();
          renderPanel();
          setProgress(1, '「' + item.family + '」已应用');
          setTimeout(() => setProgress(null, ''), 1600);
        } else {
          renderPanel();
          setProgress(null, '字体没下载成功（网络或 CDN 不通），已先用回退字体');
        }
      })
      .catch((err) => {
        fontBusy = false;
        renderPanel();
        setProgress(null, '下载失败：' + (err && err.message ? err.message : '未知错误'));
      });
  }

  function chooseWebfontByUrl(url) {
    const fam = window.prompt('这个 CSS 里定义的字体名是什么？（例如 Noto Sans SC）', cfg.font || '');
    if (!fam) return;
    downloadAndApply({ label: fam.trim(), family: fam.trim(), css: url });
  }

  function statusHtml() {
    const amb = isAmbilightOn();
    const pct = Math.round((forceTest ? 1 : progress) * 100);
    let font = '关（默认字体）';
    if (cfg.fontOn && cfg.font) {
      font = cfg.font + (fontAvailable(cfg.font) ? '' : '（本机无此字体，已回退）');
    }
    const mode = { black: '默认纯黑', cover: '视频封面', page: '自定义背景' }[cfg.bgMode] || cfg.bgMode;
    return [
      `环境光：<b>${amb ? '已开启' : '未开启'}</b>`,
      `背景模式：<b>${mode}</b>`,
      `背景图：<b>${bgUrl ? '已取到' : '未取到'}</b>${bgUrl ? `（${bgMeta}）` : ''}`,
      `地址：${bgUrl ? String(bgUrl).slice(0, 76) : '-'}`,
      `滚动进度：<b>${pct}%</b>${forceTest ? ' · 强制显示中' : ''}`,
      `命中元素：${progressHit}`,
      `字体：<b>${font}</b>`,
      `配置：<b>${(saveOk || storeMode === 'localStorage' || storeMode === 'cookie') ? '已保存' : '未保存'}</b> · 存储：<b>${storeMode}</b>`,
      `自定义背景：<b>${cfg.pageBgCustom ? '已指定' : '未指定（用封面顶上）'}</b>`,
      `背景亮度：<b>${bgLumaRaw == null ? '未知（跨域读不到）' : bgLumaRaw.toFixed(2)}</b>`,
    ].join('<br>');
  }

  function renderPanel() {
    if (!panel) return;
    panel.querySelector('[data-role="status"]').innerHTML = statusHtml();
    refreshGlowNote();

    const grid = panel.querySelector('[data-role="fonts"]');
    const current = cfg.fontOn ? (cfg.font || '').toLowerCase() : '';
    grid.innerHTML = '';
    FONT_PRESETS.forEach(([label, value]) => {
      const b = document.createElement('button');
      b.dataset.role = 'font';
      b.dataset.font = value;
      b.textContent = label;
      if (current && current === value.toLowerCase()) b.classList.add('on');
      grid.appendChild(b);
    });
    const webGrid = panel.querySelector('[data-role="webfonts"]');
    webGrid.innerHTML = '';
    WEBFONTS.forEach((w) => {
      const b = document.createElement('button');
      b.dataset.role = 'font-web';
      b.dataset.key = w.key;
      b.textContent = w.label;
      if (current && current === w.family.toLowerCase()) b.classList.add('on');
      webGrid.appendChild(b);
    });

    const note = panel.querySelector('[data-role="font-note"]');
    if (note && !fontBusy) {
      const missing = cfg.fontOn && cfg.font && !fontAvailable(cfg.font);
      if (missing) {
        const web = webByFamily(cfg.font) || webByKey(FONT_SIMILAR[cfg.font]);
        if (web) {
          note.innerHTML = '「' + cfg.font + '」本机没有，实际是回退字体。'
            + '<button data-role="font-download" data-key="' + web.key + '" style="margin-left:6px;padding:2px 8px">下载该字体（' + web.label + '）</button>';
        } else {
          note.textContent = '「' + cfg.font + '」本机没有，也没有可下载的相近字体，实际用的是回退字体。';
        }
      } else {
        note.textContent = '';
      }
    }

    const custom = panel.querySelector('[data-role="font-custom"]');
    const isCustom = !!current
      && !FONT_PRESETS.some(([, v]) => v.toLowerCase() === current)
      && !WEBFONTS.some((w) => w.family.toLowerCase() === current);
    custom.classList.toggle('on', isCustom);
    custom.textContent = isCustom ? cfg.font : '自定义…';

    panel.querySelector('[data-role="font-off"]').classList.toggle('on', !cfg.fontOn);

    const presetBox = panel.querySelector('[data-role="presets"]');
    presetBox.innerHTML = '';
    if (!cfg.presets.length) {
      const d = document.createElement('div');
      d.className = 'amb-hint';
      d.style.marginTop = '2px';
      d.textContent = presetReady()
        ? '还没存过预设。调好浓度和模糊后点下面「保存当前为预设」。'
        : '先选一张自定义图片（上面两行），再保存预设。';
      presetBox.appendChild(d);
    } else {
      cfg.presets.forEach((p, i) => {
        const row = document.createElement('div');
        row.className = 'amb-row';
        const b = document.createElement('button');
        b.dataset.role = 'preset-apply';
        b.dataset.i = String(i);
        b.textContent = '预设 ' + (i + 1) + ' · ' + Math.round(p.strength * 100) + '% / ' + p.blur + 'px';
        if (cfg.bgMode === 'page' && p.url === cfg.pageBgCustom) b.classList.add('on');
        const del = document.createElement('button');
        del.dataset.role = 'preset-del';
        del.dataset.i = String(i);
        del.textContent = '×';
        row.appendChild(b);
        row.appendChild(del);
        presetBox.appendChild(row);
      });
    }

    panel.querySelector('[data-role="clear-box"]').classList.toggle('on', !!cfg.clearCommentBox);
    panel.querySelector('[data-role="clear-box-off"]').classList.toggle('on', !cfg.clearCommentBox);

    panel.querySelector('[data-role="ui-dark"]').classList.toggle('on', cfg.uiTheme !== 'light');
    panel.querySelector('[data-role="ui-light"]').classList.toggle('on', cfg.uiTheme === 'light');
    const ac = panel.querySelector('[data-role="ui-accent"]');
    const accent = cfg.uiAccent || '#fb7299';
    if (ac && ac.value !== accent) ac.value = accent;

    ['black', 'cover', 'page'].forEach((m) => {
      panel.querySelector(`[data-role="mode-${m}"]`).classList.toggle('on', cfg.bgMode === m);
    });
    updateSliders();
    panel.querySelector('[data-role="bg-test"]').classList.toggle('on', forceTest);
  }

  function showPanel() {
    buildFab();
    buildPanel().style.display = 'block';
    renderPanel();
    placePanel();
  }

  function hidePanel() {
    if (panel) panel.style.display = 'none';
  }

  function togglePanel() {
    if (panel && panel.style.display === 'block') hidePanel();
    else showPanel();
  }

  /* ---------------------------------------------------------------- 启动 */

  injectStyle();
  applyFont();

  let bootTimer = 0;
  function boot() {
    clearTimeout(bootTimer);
    bootTimer = setTimeout(() => {
      reloadCfg();
      applyUiTheme();
      refreshBg(true);
      schedule();
      try { watchAmbilight(); } catch (e) { /* ignore */ }
    }, 800);
  }

  function start() {
    applyUiTheme();
    if (!cfg.ballHidden) buildFab();
    boot();
  }

  if (document.body) start();
  else document.addEventListener('DOMContentLoaded', start, { once: true });

  let lastShadowFont = 0;

  window.addEventListener('scroll', schedule, { passive: true });
  window.addEventListener('resize', () => { placeFab(); placePanel(); schedule(); }, { passive: true });
  setInterval(() => { if (!document.hidden) watchRoute(); }, 1000);
  setInterval(() => {
    if (document.hidden) return;
    if (cfg.clearCommentBox) clearCommentBox();
    if (cfg.fontOn) {
      const now = Date.now();
      if (now - lastShadowFont > 2500) { lastShadowFont = now; refreshShadowFonts(); }
    }
    schedule();
    if (panel && panel.style.display === 'block') renderPanel();
  }, 1200);

  window.addEventListener('keydown', (e) => {
    if (!e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.key.toLowerCase();
    if (k === 's' && e.shiftKey) {
      e.preventDefault();
      showFab();
      togglePanel();
      return;
    }
    if (k === 'r' && e.shiftKey) {
      e.preventDefault();
      cfg = Object.assign({}, DEFAULTS, { ballPos: cfg.ballPos });
      save(); applyFont(); bgUrl = null; refreshBg(); renderPanel();
    }
  });

  [1500, 3000, 6000].forEach((t) => setTimeout(() => { refreshBg(true); schedule(); }, t));

  window.__ambExtras = function () {
    return {
      version: VERSION,
      cfg,
      progress,
      targetProgress,
      forceTest,
      ambilight: isAmbilightOn(),
      bgUrl,
      bgMeta,
      progressHit,
      attrBg: document.documentElement.hasAttribute(BG_ATTR),
      glow: { on: glowWanted(), fail: glowFail, drew: glowDrew, raf: !!glowRaf },
      fontAttr: document.documentElement.hasAttribute('data-amb-font'),
    };
  };
})();
} catch (e) { console.error('[page-beautify] 页面美化启动失败', e); }

try {
(function () {
  'use strict';

  // ---- 可調參數 ----
  const SAMPLE_INTERVAL = 250;   // 取樣間隔（ms）
  const TRANSITION_MS = 600;     // 文字變色的過渡時長（ms），越大越柔和
  const DARK_THRESHOLD = 0.44;   // 平滑亮度低於此值 → 白字
  const LIGHT_THRESHOLD = 0.56;  // 平滑亮度高於此值 → 黑字
  const SMOOTHING = 0.25;        // 亮度平滑係數，越小越穩但反應越慢
  const MAX_SATURATION = 0.30;   // 彩色文字（連結、UP 名）保留原色

  const TEXT_ALPHA = 0.80;       // 文字不透明度（0.8 = 80%）
  const ACCENT_MIX = 0.12;       // 文字向影片主色調和的比例，越大越「融入」背景
  const MIN_RATIO = 4.5;         // WCAG AA 對比度；不夠時自動加不透明度、去掉染色
  const ADD_TEXT_SHADOW = true;

  const DARK_TEXT = [16, 16, 16];    // 黑字
  const LIGHT_TEXT = [242, 242, 242]; // 白字
  const MAX_ELEMENTS = 4000;         // 單次掃描上限，防止超大頁面卡頓
  const GLOW_MARGIN_RATIO = 0.9;     // 光暈半徑 ≈ 影片高度 × 此值（強效版 spread=200 約這麼大）

  // 播放器內部（彈幕、字幕、控制條）不碰
  // 播放器容器不再整块跳过（弹幕列表、播放器菜单都在里面，它们的字也需要适配），
  // 只跳过真正画在 canvas 上的东西
  const SKIP_SELECTOR = [
    // B 站
    '.bpx-player-row-dm-wrap', '#danmukuBox', '.bilibili-player-video-danmaku',
    '.bpx-player-video-area', '.bpx-player-video-wrap',
    // YouTube：字幕窗（黑白跟着画面走，别抢）、顶栏提示
    '.ytp-caption-window-container', '.ytp-chrome-top'
  ].join(',');
  const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'LINK', 'META', 'TITLE', 'CANVAS', 'SVG', 'VIDEO']);

  // 自带实心底色的元素要更严格才算“够清楚”：弹幕列表那种灰字压深板，
  // 按 WCAG 4.5 算是过关的（约 5.3），但观感就是一片灰 —— 那正是要改的
  const SOLID_MIN_RATIO = 6.0;

  const stats = { color: 0, sat: 0, opaque: 0 };
  const OPAQUE_SAMPLES = [];  // 最近被「實心底色」擋下的元素，供診斷
  const applied = new Map();    // el -> { mode, origRgb, color, fill, shadow, transition }
  const origColors = new WeakMap(); // 元素原本的顏色（只讀一次）
  const rejected = new WeakSet(); // 靜態檢查沒過，不再重複判定
  let mode = null;              // 全域模式：'light'（白字）| 'dark'（黑字）
  let smoothed = -1;
  let avgColor = null;          // 影片平均色（給文字染色用）
  let timer = null;
  let scanTimer = null;

  /* 站点适配层：环境光本体（YouTube 版与 B 站移植版）用的是同一套 DOM 契约
     —— html[data-ambientlight-enabled]、.ambientlight__container、--ytal-*，
     所以除了播放器选择器和深色主题标记，其余逻辑两边通用。 */
  const IS_YT = /(^|\.)youtube\.com$/.test(location.hostname);
  const SITE = IS_YT
    ? {
        videoSel: '#movie_player video, video.html5-main-video, video',
        isDark: () => document.documentElement.hasAttribute('dark')
      }
    : {
        videoSel: '#bilibili-player video, .bpx-player-video-wrap video, video',
        isDark: () => document.documentElement.classList.contains('night-mode')
      };

  const video = () => document.querySelector(SITE.videoSel);

  /* 环境光是否开着：B 站靠扩展挂的 html 属性；YouTube 没有 Safari 版扩展
     （官方只发 Chrome/Edge/Firefox），那边多半配「Turn Off the Lights」的
     氛围照明，标记不一样。所以 YouTube 上退化成「有视频就当开着」。 */
  function ambientOn() {
    const h = document.documentElement;
    if (h.hasAttribute('data-ambientlight-enabled')) return true;
    return IS_YT && !!document.querySelector(SITE.videoSel);
  }

  // 解析顏色：Safari 對 color-mix() 的求值結果常是 `color(srgb 0 0 0)`，
  // 也可能是 `rgb(0 0 0 / 0.5)` 這種空白分隔寫法，都要吃得下。
  const parseRgb = (str) => {
    if (!str) return null;
    const s = String(str).trim().toLowerCase();
    if (!s || s === 'transparent' || s === 'none') return null;

    let parts = null;
    let alpha = 1;

    const mix = /^color\(\s*srgb\s+([^)]+)\)$/.exec(s);
    if (mix) {
      const bits = mix[1].split(/[\s/]+/).filter(Boolean).map(Number);
      if (bits.length < 3 || bits.slice(0, 3).some(Number.isNaN)) return null;
      parts = bits.slice(0, 3).map((v) => Math.max(0, Math.min(1, v)));
      if (bits.length > 3 && !Number.isNaN(bits[3])) alpha = bits[3];
    } else {
      const m = /^rgba?\(([^)]+)\)$/.exec(s);
      if (!m) return null;
      const raw = m[1].split(/[\s,/]+/).filter(Boolean);
      const nums = raw.map((t) => (t.endsWith('%') ? (parseFloat(t) / 100) * 255 : parseFloat(t)));
      if (nums.length < 3 || nums.slice(0, 3).some(Number.isNaN)) return null;
      parts = nums.slice(0, 3).map((v) => Math.max(0, Math.min(255, v)) / 255);
      if (nums.length > 3 && !Number.isNaN(nums[3])) alpha = nums[3];
    }

    if (alpha < 0.5) return null;
    return parts;
  };
  // 同 parseRgb，但保留 alpha —— 半透明底板要靠它叠加出真实底色
  const parseRgba = (str) => {
    if (!str) return null;
    const s = String(str).trim().toLowerCase();
    if (!s || s === 'transparent' || s === 'none') return null;
    let parts = null;
    let alpha = 1;
    const mix = /^color\(\s*srgb\s+([^)]+)\)$/.exec(s);
    if (mix) {
      const bits = mix[1].split(/[\s/]+/).filter(Boolean).map(Number);
      if (bits.length < 3 || bits.slice(0, 3).some(Number.isNaN)) return null;
      parts = bits.slice(0, 3).map((v) => Math.max(0, Math.min(1, v)));
      if (bits.length > 3 && !Number.isNaN(bits[3])) alpha = bits[3];
    } else {
      const m = /^rgba?\(([^)]+)\)$/.exec(s);
      if (!m) return null;
      const nums = m[1].split(/[\s,/]+/).filter(Boolean)
        .map((t) => (t.endsWith('%') ? (parseFloat(t) / 100) * 255 : parseFloat(t)));
      if (nums.length < 3 || nums.slice(0, 3).some(Number.isNaN)) return null;
      parts = nums.slice(0, 3).map((v) => Math.max(0, Math.min(255, v)) / 255);
      if (nums.length > 3 && !Number.isNaN(nums[3])) alpha = nums[3];
    }
    if (alpha <= 0.02) return null;
    return [parts[0], parts[1], parts[2], alpha];
  };

  const luma = ([r, g, b]) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const saturation = ([r, g, b]) => {
    const max = Math.max(r, g, b), min = Math.min(r, g, b);
    return max === 0 ? 0 : (max - min) / max;
  };
  const relLum = ([r, g, b]) => {
    const f = (v) => (v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contrastRatio = (a, b) => {
    const la = relLum(a), lb = relLum(b);
    const hi = Math.max(la, lb), lo = Math.min(la, lb);
    return (hi + 0.05) / (lo + 0.05);
  };

  // ---- 取樣影片亮度與平均色 ----
  let sampleCanvas = null, sampleCtx = null, warned = false;

  function sampleVideo() {
    const v = video();
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    try {
      if (!sampleCanvas) {
        sampleCanvas = document.createElement('canvas');
        sampleCanvas.width = 32;
        sampleCanvas.height = 18;
        sampleCtx = sampleCanvas.getContext('2d', { willReadFrequently: true });
      }
      sampleCtx.drawImage(v, 0, 0, 32, 18);
      const data = sampleCtx.getImageData(0, 0, 32, 18).data;
      let lum = 0, weight = 0, r = 0, g = 0, b = 0, n = 0;
      for (let i = 0; i < data.length; i += 4) {
        const cr = data[i] / 255, cg = data[i + 1] / 255, cb = data[i + 2] / 255;
        const l = luma([cr, cg, cb]);
        lum += l * l;    // 平方加權：亮部對觀感影響更大
        weight += l;
        r += cr; g += cg; b += cb; n++;
        }
      return {
        luma: weight === 0 ? 0 : lum / weight,
        rgb: [r / n, g / n, b / n]
      };
    } catch (ex) {
      if (!warned) { warned = true; console.warn('[ambilight-contrast] 讀不到影片像素，退回跟隨頁面主題', ex); }
      return null;
    }
  }

  // ---- 找出頁面上「自己帶文字」的元素 ----
  const hasOwnText = (el) => {
    for (const n of el.childNodes) {
      if (n.nodeType === 3 && n.textContent.trim()) return true;
    }
    return false;
  };

  function textElements() {
    const out = [];
    collectFrom(document.body, out, 0);
    return out;
  }

  // 遞迴收集，包含 Shadow DOM（B 站評論是 <bili-comments> 等 Web Component，內容全在 shadow root 裡，
  // 普通 DOM 遍歷和頁面級 CSS 都進不去 —— 這也是主腳本選擇器裡有 :not(#commentapp) 的原因）
  function collectFrom(root, out, depth) {
    if (depth > 8) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT, {
      acceptNode(el) {
        if (SKIP_TAGS.has(el.tagName)) return NodeFilter.FILTER_REJECT;
        // 注意：這裡必須是 SKIP 而不是 REJECT —— REJECT 會把整個子樹一起丟掉，
        // 而 #danmukuBox / 播放器容器底下就藏著彈幕列表，砍了就永遠掃不到
        if (el.matches(SKIP_SELECTOR)) return NodeFilter.FILTER_SKIP;
        if (el.hasAttribute('data-amb-contrast-skip')) return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let node = walker.nextNode();
    while (node && out.length < MAX_ELEMENTS) {
      if (hasOwnText(node)) out.push(node);
      const sr = node.shadowRoot;
      if (sr) {
        observeRoot(sr);
        collectFrom(sr, out, depth + 1);
      }
      node = walker.nextNode();
    }
  }

  // ---- 背景亮度：依元素距離光暈的遠近做混合 ----
  // 影片畫面 → 靠近影片的元素用影片亮度；頁面下方（捲到評論區、影片已出畫面）用頁面底色亮度。
  // 環境光把整頁底色換成 --ytal-page-background（night-mode 下是純黑，
  // 其他模式是 color-mix(#808080 greyness%, #fff 或 #000)）。
  // 這個值是自訂屬性，getPropertyValue 只會拿到未求值的 token 串，
  // 必須塞進一個探針元素的真實屬性上，讓瀏覽器算成 rgb() 再讀回來。
  let pageBgCache = { at: 0, luma: -1 };
  let lastProbeRaw = '';   // 診斷用：探針求值後的原始字串

  function ambientPageBg() {
    const html = document.documentElement;
    if (!ambientOn()) return null;
    let probe = null;
    try {
      probe = document.createElement('div');
      probe.setAttribute('data-amb-contrast-skip', '');
      probe.style.cssText =
        'position:fixed;left:-9999px;top:0;width:1px;height:1px;pointer-events:none;' +
        'background-color:var(--ytal-page-background,rgba(0,0,0,0))';
      html.appendChild(probe);
      lastProbeRaw = getComputedStyle(probe).backgroundColor;
      return parseRgb(lastProbeRaw);
    } catch (e) {
      lastProbeRaw = '(探針失敗: ' + e.message + ')';
      return null;
    } finally {
      if (probe) probe.remove();
    }
  }

  function pageBackdropLuma() {
    const now = Date.now();
    if (pageBgCache.luma >= 0 && now - pageBgCache.at < 2000) return pageBgCache.luma;

    const html = document.documentElement;
    let value = -1;

    // 最優先：外觀擴展腳本鋪的自定義背景（圖片的亮度它已經算好並公布出來）。
    // 不然選了亮圖，這裡還以為頁面是黑的 → 上白字 → 白字壓亮圖。
    const pub = parseFloat(html.getAttribute('data-amb-bg-luma') || '');
    if (isFinite(pub) && pub >= 0 && pub <= 1) value = pub;

    // 次選：環境光實際鋪上去的頁面底色（捲到評論區時就是這塊顏色）
    if (value < 0) {
      const ambient = ambientPageBg();
      if (ambient) value = luma(ambient);
    }

    // 次選：環境光 + 夜間模式時頁面就是純黑（腳本自己的 CSS 這樣定義），
    // 不依賴顏色解析，保證「捲下去一定變白字」這條路走得通
    if (value < 0 && ambientOn() && SITE.isDark()) {
      value = 0.02;
    }

    // 備援：往上找第一個不透明背景
    if (value < 0) {
      let node = document.body;
      while (node) {
        const bg = parseRgb(getComputedStyle(node).backgroundColor);
        if (bg) { value = luma(bg); break; }
        node = node.parentElement;
      }
    }

    // 最後備援：用 body 文字色推斷主題（深色主題下文字是淺色 → 頁面是暗的）
    if (value < 0) {
      const bodyColor = parseRgb(getComputedStyle(document.body).color);
      value = bodyColor && luma(bodyColor) > 0.5 ? 0.06 : 0.92;
    }

    pageBgCache = { at: now, luma: value };
    return value;
  }

  function backdropLumaAt(rect, pageLuma) {
    const v = video();
    if (!v || smoothed < 0) return pageLuma;
    const r = v.getBoundingClientRect();
    if (!r.width || !r.height) return pageLuma;

    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = Math.max(r.left - cx, 0, cx - r.right);
    const dy = Math.max(r.top - cy, 0, cy - r.bottom);
    const margin = Math.max(r.height * GLOW_MARGIN_RATIO, 240);
    const d = Math.hypot(dx, dy) / margin;
    if (d >= 1) return pageLuma;

    // 用比線性更「陡」的曲線：只有真正貼著影片的元素才完全採用影片亮度，
    // 稍微離開一點就快速回到頁面底色 —— 免得把頁面暗底誤判成亮底
    const eased = Math.pow(1 - d, 1.6);
    return pageLuma + (smoothed - pageLuma) * eased;
  }

  // 有滯回：已改成白字的，要亮過 LIGHT_THRESHOLD 才翻黑；反之亦然
  function decideMode(value, current) {
    if (current === 'light') return value > LIGHT_THRESHOLD ? 'dark' : 'light';
    if (current === 'dark') return value < DARK_THRESHOLD ? 'light' : 'dark';
    return value < 0.5 ? 'light' : 'dark';
  }

  // 文字顏色 = 基色 + 一點影片主色（呼應背景），再用對比度把不透明度頂上去
  function buildTextColor(m, backdrop) {
    const base = m === 'light' ? LIGHT_TEXT : DARK_TEXT;
    const bg = [backdrop, backdrop, backdrop];
    const tintSrc = avgColor || base;

    for (const alpha of [TEXT_ALPHA, Math.min(1, TEXT_ALPHA + 0.1), 1]) {
      // 越不透明，染色越少（保持對比）
      const mix = ACCENT_MIX * (1 - (alpha - TEXT_ALPHA));
      const c = base.map((v, i) => (v * (1 - mix) + tintSrc[i] * 255 * mix) / 255);
      const effective = c.map((v) => v * alpha + backdrop * (1 - alpha));
      if (contrastRatio(effective, bg) >= MIN_RATIO) {
        const out = c.map((v) => Math.round(v * 255));
        return `rgba(${out[0]}, ${out[1]}, ${out[2]}, ${alpha.toFixed(2)})`;
      }
    }
    return m === 'light' ? '#f2f2f2' : '#101010';
  }

  function shadowFor(m) {
    if (!ADD_TEXT_SHADOW) return null;
    return m === 'light'
      ? '0 0 2px rgba(0,0,0,.55), 0 1px 0 rgba(0,0,0,.25)'
      : '0 0 2px rgba(255,255,255,.5), 0 1px 0 rgba(255,255,255,.2)';
  }

  const forceOpaqueSet = new WeakSet();

  function paint(el, m, backdrop, transition, shadow, forceOpaque) {
    const color = buildTextColor(m, backdrop, forceOpaque);
    el.style.setProperty('transition', transition, 'important');
    el.style.setProperty('color', color, 'important');
    el.style.setProperty('-webkit-text-fill-color', color, 'important');
    if (shadow) el.style.setProperty('text-shadow', shadow, 'important');
  }

  function restore(el) {
    const orig = applied.get(el);
    if (!orig) return;
    const set = (prop, value) => {
      if (value == null || value === '') el.style.removeProperty(prop);
      else el.style.setProperty(prop, value, 'important');
    };
    set('color', orig.color);
    set('-webkit-text-fill-color', orig.fill);
    set('text-shadow', orig.shadow);
    set('transition', orig.transition);
    applied.delete(el);
  }

  function restoreAll() {
    for (const el of Array.from(applied.keys())) restore(el);
  }

  // 往上三層找實心底色：有实心背景的元素文字本來就有對比，別亂改
  // 跨 shadow 邊界的父節點
  function parentOf(node) {
    if (!node) return null;
    if (node.parentElement) return node.parentElement;
    const root = node.getRootNode && node.getRootNode();
    return (root && root.host) || null;
  }

  // 播放器區域（彈幕列表、播放器面板都在裡面）：那裡的次要文字常是
  // rgba(255,255,255,.8) 這種「灰白」，看著發悶，這裡要拉滿不透明度
  const PLAYER_HINT = /bpx-player|danmaku|dm-list|dm-panel|dm-wrap|ytp-|html5-video-player|movie_player/i;
  function inPlayerRegion(el) {
    let n = el, d = 0;
    while (n && d < 14) {
      const cn = typeof n.className === 'string' ? n.className : (n.id || '');
      if (cn && PLAYER_HINT.test(cn)) return true;
      n = parentOf(n);
      d++;
    }
    return false;
  }
  const alphaCache = new WeakMap();

  /* 元素底下究竟是啥顏色：把祖先链上半透明的背景一层层叠上去，
     最底下用「视频光晕/页面底色」当底。弹幕列表那种 rgba(0,0,0,.4) 的板子，
     以前因为 alpha<0.5 被当成「没底色」，现在能算出它盖在视频上到底多暗。 */
  function chainBackdrop(el, base) {
    const chain = [];
    let alphaSum = 0;
    let node = el;
    let depth = 0;
    while (node && depth < 12) {
      const c = parseRgba(getComputedStyle(node).backgroundColor);
      if (c) {
        chain.push(c);
        alphaSum += c[3] * (1 - Math.min(1, alphaSum));
        if (alphaSum >= 0.985) break;
      }
      if (node === document.body) break;
      node = parentOf(node);
      depth++;
    }
    if (!chain.length) return null;
    let out = [base, base, base];
    for (let i = chain.length - 1; i >= 0; i--) {
      const a = chain[i][3];
      out = [
        chain[i][0] * a + out[0] * (1 - a),
        chain[i][1] * a + out[1] * (1 - a),
        chain[i][2] * a + out[2] * (1 - a)
      ];
    }
    return { rgb: out, alphaSum: Math.min(1, alphaSum) };
  }

  const nearViewport = (rect) => {
    const vh = window.innerHeight;
    return rect.bottom > -vh * 0.5 && rect.top < vh * 1.5;
  };

  const visible = new Set();
  const rectCache = new WeakMap();
  const observedEls = new WeakSet();
  const io = typeof IntersectionObserver !== 'undefined'
    ? new IntersectionObserver((entries) => {
      let dirty = false;
      for (const e of entries) {
        const r = e.boundingClientRect;
        rectCache.set(e.target, { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom, right: r.right });
        if (e.isIntersecting) {
          if (!visible.has(e.target)) { visible.add(e.target); dirty = true; }
        } else {
          visible.delete(e.target);
        }
      }
      if (dirty) scheduleScan();
    }, { rootMargin: '60% 0px 60% 0px', threshold: 0 })
    : null;

  function refreshRects() {
    for (const el of visible) {
      const r = el.getBoundingClientRect();
      rectCache.set(el, { top: r.top, left: r.left, width: r.width, height: r.height, bottom: r.bottom, right: r.right });
    }
  }

  // 掃描全程不重建列表：元素只註冊一次給 IO，之後只看「正在視口附近」那批。
  let lastObserve = 0;
  function observeAll(force) {
    if (!io) return;
    const now = Date.now();
    if (!force && now - lastObserve < 3000) return;
    lastObserve = now;
    for (const el of textElements()) {
      if (observedEls.has(el)) continue;
      observedEls.add(el);
      io.observe(el);
    }
  }

  function applyMode() {
    observeAll(false);
    const pageLuma = pageBackdropLuma();
    const transition =
      `color ${TRANSITION_MS}ms ease, -webkit-text-fill-color ${TRANSITION_MS}ms ease, text-shadow ${TRANSITION_MS}ms ease`;

    const list = io ? visible : textElements();
    for (const el of list) {
      if (rejected.has(el)) continue;

      const rect = rectCache.get(el) || el.getBoundingClientRect();
      if (!rect.width && !rect.height) continue;   // 隱藏元素
      if (!io && !nearViewport(rect)) continue;    // 沒有 IO 時退回舊做法

      const rec = applied.get(el);
      let origRgb = origColors.get(el);

      if (origRgb === undefined) {
        const rgb = parseRgb(getComputedStyle(el).color);
        if (!rgb) { stats.color++; rejected.add(el); continue; }
        if (saturation(rgb) > MAX_SATURATION) { stats.sat++; rejected.add(el); continue; }
        origColors.set(el, rgb);
        origRgb = rgb;
      }

      const base = backdropLumaAt(rect, pageLuma);
      const bd = chainBackdrop(el, base);
      const backdrop = bd ? luma(bd.rgb) : base;
      // 底下是（近）实心板时用更严的门槛；半透明板仍然按普通标准
      const gate = bd && bd.alphaSum >= 0.85 ? SOLID_MIN_RATIO : MIN_RATIO;

      const target = decideMode(backdrop, rec ? rec.mode : null);
      const shadow = shadowFor(target);

      if (rec) {
        // 同方向：不重新判定（否則會把我的顏色當原文 → 來回閃）。
        // 例外：播放器裡的灰白字，第一輪就要求拉滿不透明度
        const needSolid = rec.alpha < 0.98 && inPlayerRegion(el);
        if (rec.mode === target && !needSolid) continue;
        if (rec.mode !== target) rec.mode = target;
        if (needSolid) { rec.alpha = 1; paint(el, target, backdrop, transition, shadow, true); }
        else paint(el, target, backdrop, transition, shadow);
        continue;
      }

      let alphaNow = alphaCache.get(el);
      if (alphaNow === undefined) {
        const c = parseRgba(getComputedStyle(el).color);
        alphaNow = c ? c[3] : 1;
        alphaCache.set(el, alphaNow);
      }
      const forceOpaque = alphaNow < 0.98 && inPlayerRegion(el);

      // 新元素：原本的顏色已經夠對比就不動（播放器裡的灰白字除外）
      if (!forceOpaque && contrastRatio(origRgb, [backdrop, backdrop, backdrop]) >= gate) {
        if (gate === SOLID_MIN_RATIO) {
          stats.opaque++;
          if (OPAQUE_SAMPLES.length < 12) OPAQUE_SAMPLES.push(describe(el));
        }
        // 只跳過這一輪。以前這裡會 rejected.add(el) 永久拉黑，
        // 頁面一換底板就再也改不回來 —— 這也是「怎麼調都沒反應」的原因之一
        continue;
      }

      applied.set(el, {
        mode: target,
        alpha: forceOpaque ? 1 : 0.8,
        origRgb,
        color: el.style.getPropertyValue('color'),
        fill: el.style.getPropertyValue('-webkit-text-fill-color'),
        shadow: el.style.getPropertyValue('text-shadow'),
        transition: el.style.getPropertyValue('transition')
      });
      paint(el, target, backdrop, transition, shadow, forceOpaque);
    }
  }

  let lastScan = 0;
  let scrollTimer = 0;
  function scheduleScan() {
    if (scanTimer) return;
    const wait = Math.max(120, 900 - (Date.now() - lastScan));
    scanTimer = setTimeout(() => {
      scanTimer = null;
      if (document.hidden) return;
      if (!ambientOn()) return;
      lastScan = Date.now();
      applyMode();
    }, wait);
  }

  // 捲動時不掃描（那正是卡頓的來源），等停下來 180ms 再算一次
  function onScroll() {
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      if (io) refreshRects();
      scheduleScan();
    }, 180);
  }

  // ---- 主循環 ----
  function tick() {
    if (document.hidden) return;
    if (!ambientOn()) {
      if (applied.size) restoreAll();
      mode = null;
      smoothed = -1;
      return;
    }
    const sample = sampleVideo();

    if (!sample) {
      const night = document.documentElement.classList.contains('night-mode');
      const fallback = night ? 'light' : 'dark';
      if (fallback !== mode) { mode = fallback; applyMode(); }
      return;
    }

    smoothed = smoothed < 0 ? sample.luma : smoothed + (sample.luma - smoothed) * SMOOTHING;
    avgColor = avgColor
      ? avgColor.map((v, i) => v + (sample.rgb[i] - v) * SMOOTHING)
      : sample.rgb;

    let next = mode;
    if (mode === null) next = smoothed < 0.5 ? 'light' : 'dark';
    else if (mode === 'light' && smoothed > LIGHT_THRESHOLD) next = 'dark';
    else if (mode === 'dark' && smoothed < DARK_THRESHOLD) next = 'light';

    if (next !== mode) {
      mode = next;
      applyMode();
    }
  }

  // ---- 監聽 ----
  let mo = null;
  const observedRoots = new WeakSet();
  let shadowRootCount = 0;
  function observeRoot(root) {
    if (!mo || observedRoots.has(root)) return;
    observedRoots.add(root);
    shadowRootCount++;
    mo.observe(root, { childList: true, subtree: true });
  }
  function startObservers() {
    if (mo) return;
    mo = new MutationObserver(() => {
      if (ambientOn()) scheduleScan();
    });
    mo.observe(document.body, { childList: true, subtree: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
  }
  function stopObservers() {
    if (mo) { mo.disconnect(); mo = null; }
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onScroll);
  }

  function start() {
    if (timer) return;
    startObservers();
    observeAll(true);
    tick();
    timer = setInterval(tick, SAMPLE_INTERVAL);
  }
  function stop() {
    clearInterval(timer);
    timer = null;
    stopObservers();
  }

  new MutationObserver(() => {
    if (ambientOn()) start();
    else { stop(); restoreAll(); }
  }).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-ambientlight-enabled']
  });

  if (ambientOn()) start();

  // YouTube：SPA 换视频不会动任何属性，靠轮询看视频元素在不在
  if (IS_YT) {
    setInterval(() => {
      const on = ambientOn();
      if (on && !timer) start();
      else if (!on && timer) { stop(); restoreAll(); }
    }, 2000);
  }

  let disabled = false;
  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.code === 'KeyC') {
      disabled = !disabled;
      if (disabled) { stop(); restoreAll(); }
      else start();
      console.debug('[ambilight-contrast]', disabled ? '已停用' : '已啟用');
    }
  }, true);

  // ---- 診斷面板（不用開控制台）----
  function describe(el) {
    const cs = getComputedStyle(el);
    const cls = (typeof el.className === 'string' ? el.className : '').split(/\s+/).filter(Boolean).slice(0, 2).join('.');
    const txt = (el.textContent || '').trim().replace(/\s+/g, ' ').slice(0, 16);
    return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''} color=${cs.color} bg=${cs.backgroundColor} "${txt}"`;
  }

  function bgChain(el) {
    const out = [];
    let node = el, depth = 0;
    while (node && depth < 4) {
      const bg = getComputedStyle(node).backgroundColor;
      if (bg && bg !== 'rgba(0, 0, 0, 0)') out.push(`${node.tagName.toLowerCase()}:${bg}`);
      node = node.parentElement; depth++;
    }
    return out.join(' > ') || '(全透明)';
  }

  // 播放器区域（弹幕列表就在里面）抽 4 个纯文字节点，把祖先链上每一层的
  // background-color / background-image 全打出来 —— 用来确认「底色到底从哪来的」
  function dumpPlayerSample() {
    const root = document.querySelector('#playerWrap, #bilibili-player, .bpx-player-container');
    if (!root) return ['播放器取样：(找不到容器)'];
    const pageL = pageBackdropLuma();
    const out = [];
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let n, picked = 0, seen = 0;
    while ((n = w.nextNode()) && picked < 4 && seen < 4000) {
      seen++;
      if (n.childNodes.length !== 1 || n.firstChild.nodeType !== 3) continue;
      const t = (n.textContent || '').trim();
      if (t.length < 2 || t.length > 24) continue;
      const r = n.getBoundingClientRect();
      if (r.width < 6 || r.height < 6) continue;
      // 優先取播放器右側面板（彈幕列表在那邊）裡的文字
      const vr = root.getBoundingClientRect();
      if (picked < 2 && r.left < vr.left + vr.width * 0.5) continue;
      const cs = getComputedStyle(n);
      const chain = [];
      let node = n, depth = 0, alphaSum = 0;
      while (node && depth < 12) {
        const c = parseRgba(getComputedStyle(node).backgroundColor);
        if (c) {
          chain.push(`${node.tagName.toLowerCase()}${node.className && typeof node.className === 'string' ? '.' + node.className.trim().split(/\s+/).slice(0, 2).join('.') : ''} ${getComputedStyle(node).backgroundColor}`);
          alphaSum += c[3] * (1 - Math.min(1, alphaSum));
        }
        if (node === document.body) break;
        node = node.parentElement;
        depth++;
      }
      const base = backdropLumaAt(r, pageL);
      const bd = chainBackdrop(n, base);
      const bdL = bd ? luma(bd.rgb).toFixed(3) : 'null';
      const gate = bd && bd.alphaSum >= 0.85 ? SOLID_MIN_RATIO : MIN_RATIO;
      const ratio = bd ? contrastRatio(parseRgba(cs.color) || [0, 0, 0], bd.rgb).toFixed(2) : '?';
      out.push(`· <${n.tagName.toLowerCase()}> "${t.slice(0, 14)}"  color=${cs.color}  backdrop=${bdL} (alphaSum=${alphaSum.toFixed(2)})  ratio=${ratio}  gate=${gate}  ${applied.has(n) ? '已改' : '未改'}`);
      out.push(`    image=${cs.backgroundImage.slice(0, 90)}`);
      out.push(`    chain=${chain.join(' < ') || '(无 background-color)'}`);
      picked++;
    }
    if (!picked) out.push('播放器取样：(没找到合适的纯文字节点)');
    return out;
  }

  function diagnosticReport() {
    const els = textElements();
    const inShadow = els.filter((el) => el.getRootNode() !== document).length;
    const host = document.querySelector('#commentapp') || document.querySelector('bili-comments');
    const lines = [];

    lines.push(`mode=${mode}  smoothedLuma=${smoothed.toFixed(3)}  pageLuma=${pageBackdropLuma().toFixed(3)}`);
    const ambBg = ambientPageBg();
    lines.push(`頁面底色來源：${ambBg ? '--ytal-page-background' : 'night-mode / body 推斷'}` +
      `  night-mode=${document.documentElement.classList.contains('night-mode')}` +
      `  探針求值=${lastProbeRaw || '(未跑)'}` +
      `  --ytal-page-background=${getComputedStyle(document.documentElement).getPropertyValue('--ytal-page-background').trim() || '(未設定)'}`);
    lines.push(`elements=${els.length}  inShadowDOM=${inShadow}  shadowRoots=${shadowRootCount}  applied=${applied.size}`);
    lines.push(`rejected: 讀不到色=${stats.color}  彩色=${stats.sat}  實心底色=${stats.opaque}`);

    if (!host) {
      lines.push('留言區容器：找不到 #commentapp / bili-comments（可能還沒載入，或不在這頁）');
    } else {
      let srHost = null;
      const w = document.createTreeWalker(host, NodeFilter.SHOW_ELEMENT);
      let n;
      while ((n = w.nextNode())) { if (n.shadowRoot) { srHost = n; break; } }
      const hostSr = host.shadowRoot;
      lines.push(`留言區容器：<${host.tagName.toLowerCase()}> 自身shadowRoot=${hostSr ? 'open' : 'null'}` +
        (srHost ? `  內部shadow host=<${srHost.tagName.toLowerCase()}>` : '  內部找不到 open shadow host'));

      // 能跨 shadow 邊界往上找：先看 parentNode，走到 shadow root 就跳到它的 host
      const within = (el, root) => {
        let n = el;
        for (let i = 0; i < 200 && n; i++) {
          if (n === root) return true;
          const r = n.getRootNode && n.getRootNode();
          n = (r && r.host) ? r.host : (n.parentNode || null);
        }
        return false;
      };
      const inComments = (el) => within(el, host);
      const sample = els.filter(inComments).slice(0, 6);
      lines.push(`留言區內掃到文字元素：${els.filter(inComments).length} 個`);
      for (const el of sample) {
        const rec = applied.get(el);
        lines.push(`  · ${describe(el)}${rec ? ' [已改:' + rec.mode + ']' : ' [未改]'}`);
      }
      if (sample.length) lines.push(`  底色鏈：${bgChain(sample[0])}`);

      // 關閉型 shadow root 只能靠繼承進去的 CSS 變數控制，把宿主上的變數列出來
      const varcs = getComputedStyle(host);
      const vars = [];
      for (let i = 0; i < varcs.length && vars.length < 40; i++) {
        const k = varcs[i];
        if (k && k.startsWith('--')) vars.push(`${k}=${varcs.getPropertyValue(k).trim()}`);
      }
      lines.push(`  宿主 CSS 變數(${vars.length})：${vars.join('  ') || '(取不到)'}`);
    }

    lines.push('—— 播放器取样 ——');
    lines.push(...dumpPlayerSample());
    if (OPAQUE_SAMPLES.length) {
      lines.push('被「實心底色」擋下的樣本：');
      for (const t of OPAQUE_SAMPLES.slice(-5)) lines.push('  · ' + t);
    }
    return lines.join('\n');
  }

  let panel = null;
  function showPanel(text) {
    if (!panel) {
      panel = document.createElement('div');
      panel.setAttribute('data-amb-contrast-skip', '');
      panel.style.cssText = [
        'position:fixed', 'left:12px', 'bottom:12px', 'z-index:2147483647',
        'max-width:min(760px,92vw)', 'max-height:60vh', 'overflow:auto',
        'padding:12px 14px', 'border-radius:10px', 'background:rgba(16,16,18,.94)',
        'color:#e8e8ea', 'font:12px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace',
        'white-space:pre-wrap', 'word-break:break-all', 'box-shadow:0 8px 32px rgba(0,0,0,.5)',
        'border:1px solid rgba(255,255,255,.15)'
      ].join(';');
      document.body.appendChild(panel);
      panel.addEventListener('click', (e) => { if (e.target === panel) panel.remove(), panel = null; });
    }
    panel.textContent = text + '\n\n(按 Alt+D 重新整理，點空白處關閉)';
  }

  // 測試用：Alt+X 直接把留言區所有文字強制變白，用來判斷是「沒掃到」還是「被規則擋掉」
  let forcedStyle = null;
  function toggleForce() {
    if (forcedStyle) {
      forcedStyle.remove(); forcedStyle = null;
      console.debug('[ambilight-contrast] 已取消強制白字');
      return;
    }
    forcedStyle = document.createElement('style');
    forcedStyle.textContent =
      '#commentapp, #commentapp *, bili-comments, bili-comments * { color:#f2f2f2 !important; -webkit-text-fill-color:#f2f2f2 !important; }';
    document.head.appendChild(forcedStyle);
    console.debug('[ambilight-contrast] 已對留言區強制套用白字');
  }

  document.addEventListener('keydown', (e) => {
    if (!e.altKey) return;
    if (e.code === 'KeyD') {
      e.preventDefault();
      const text = diagnosticReport();
      console.info('[ambilight-contrast]\n' + text);
      showPanel(text);
    } else if (e.code === 'KeyX') {
      e.preventDefault();
      toggleForce();
    }
  }, true);

  // 診斷用：控制台執行 __ambContrastDebug()
  window.__ambContrastDebug = () => {
    const els = textElements();
    const inShadow = els.filter((el) => el.getRootNode() !== document).length;
    console.info('[ambilight-contrast]',
      'mode=' + mode,
      'smoothedLuma=' + smoothed.toFixed(3),
      'pageLuma=' + pageBackdropLuma().toFixed(3),
      'elements=' + els.length,
      'inShadowDOM=' + inShadow,
      'shadowRoots=' + shadowRootCount,
      'applied=' + applied.size);
    return els;
  };
})();
} catch (e) { console.error('[page-beautify] 文字对比启动失败', e); }
