// ==UserScript==
// @name         违禁词检查助手（纯本地无限次）
// @namespace    https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Banned-words-checker
// @version      0.1.0
// @description  按 Option+Shift+W (Alt+Shift+W) 或通过篡改猴菜单呼出：纯本地离线检测广告法极限词、医疗功效夸大词、虚假承诺词与平台引流限流词，支持整页高亮定位、文案粘贴检查与自定义词库，永久不限次数
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Banned-words-checker
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Banned-words-checker/Banned-words-checker.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Banned-words-checker/Banned-words-checker.user.js
// @match        *://*/*
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @run-at       document-idle
// ==/UserScript==

(() => {
  'use strict';

  const HOST_ID = '__ag_banned_words_host__';
  const HIGHLIGHT_CLASS = '__ag_bw_mark__';
  const STYLE_ID = '__ag_bw_page_style__';
  const STORAGE_CUSTOM_KEY = 'custom_words_text';
  const STORAGE_CATS_KEY = 'enabled_categories';

  const CATEGORIES = [
    {
      id: 'extreme',
      name: '广告法极限词',
      level: 'high',
      color: '#dc2626',
      bg: '#fee2e2',
      words: [
        '国家级', '世界级', '宇宙级', '全球级', '最高级', '最佳', '最大', '最好', '最优', '最先进',
        '最新科学', '最新技术', '最先进科学', '最便宜', '最低价', '全网最低', '全网最低价', '史上最低',
        '最流行', '最受欢迎', '最聚拢', '最符合', '最舒适', '最先', '最优秀', '极具', '最具', '最赚',
        '最火', '最爽', '第一', '中国第一', '全网第一', '销量第一', '排名第一', '唯一', '独一无二',
        '绝无仅有', '史无前例', '前无古人', '后无来者', '万能', '绝对', '永久', '终极', '极致', '极品',
        '顶级', '顶尖', '尖端', '顶级享受', '王牌', '冠军', '销冠', '领袖', '领导品牌', '领袖品牌',
        '巅峰', '至臻', '首选', '第一品牌', '金牌', '名牌', '独家', '独家配方', '首家', '首个', '首发',
        '全网首发', '全国首家', '填补国内空白', '绝对值', '100%', '百分之百', '绝版', '抄底', '错过再无',
        '全球首发', '世界领先', '遥遥领先', '行业第一', '行业领先', '霸主', '王者', '神器', '天花板'
      ]
    },
    {
      id: 'medical',
      name: '医疗/功效夸大',
      level: 'high',
      color: '#b91c1c',
      bg: '#fecaca',
      words: [
        '根治', '包治', '包治百病', '药到病除', '立竿见影', '特效', '神效', '奇效', '防癌', '抗癌',
        '防脱发', '生发', '生发液', '治疗', '治愈', '疗效', '处方', '祖传秘方', '宫廷秘方', '秘方',
        '纯天然无副作用', '零副作用', '无副作用', '无毒副作用', '增强免疫力', '提高免疫力',
        '降血压', '降血糖', '降血脂', '减肥神效', '一周瘦', '月瘦', '暴瘦', '永久脱毛', '彻底祛斑',
        '祛斑', '彻底去除', '三天见效', '七天美白', '一抹白', '永久美白', '抗衰老', '逆龄', '冻龄',
        '干细胞', '医疗级', '医用级', '杀菌率100%', '抑菌率100%', '消炎', '杀菌', '排毒', '养颜',
        '延年益寿', '起死回生', '一贴见效', '一盒见效', '永不反弹', '永不复发'
      ]
    },
    {
      id: 'promise',
      name: '权威背书/承诺',
      level: 'medium',
      color: '#c2410c',
      bg: '#ffedd5',
      words: [
        '国家免检', '质量免检', '无需国家质量检测', '免抽检', '专供', '特供', '国家机关推荐',
        '老字号', '中国驰名商标', '驰名商标', '专家推荐', '权威认证', '权威推荐', '假一赔十',
        '假一赔百', '无效退款', '无风险', '零风险', '保本', '保收益', '稳赚不赔', '翻倍收益',
        '绝对安全', '100%有效', '100%正品', '绝对正品', '秒杀全网', '买到就是赚到', '稳过', '包过',
        '必过', '全网独家', '官方指定', '政府推荐', '央视推荐'
      ]
    },
    {
      id: 'platform',
      name: '平台引流/限流词',
      level: 'low',
      color: '#a16207',
      bg: '#fef9c3',
      words: [
        '加微信', '加V', '加微', '微信号', '加我微信', '私信我', '私聊领', '私信领', 'VX', 'vx',
        '点击下方链接', '私下交易', '站外交易', '好评返现', '返现', '刷单', '兼职日结', '日入过万',
        '月入过万', '躺赚', '暴力引流', '薅羊毛', '白嫖', '免费领', '戳主页', '看置顶', '看简介',
        '进群', '拉群', '二维码', '扫码领', '企微', '扣扣', 'QQ群', '微商', '代理加盟', '招代理'
      ]
    }
  ];

  let shadowRoot = null;
  let activeTab = 'page'; // 'page' | 'text' | 'custom'
  let enabledCats = loadEnabledCategories();
  let customWordsText = loadCustomWordsText();
  let pageMatches = []; // { word, category, color, bg, elements: HTMLElement[] }

  function loadEnabledCategories() {
    try {
      const saved = GM_getValue(STORAGE_CATS_KEY, null);
      if (Array.isArray(saved) && saved.length > 0) return new Set(saved);
    } catch (_) {}
    return new Set(CATEGORIES.map((c) => c.id).concat(['custom']));
  }

  function saveEnabledCategories() {
    try {
      GM_setValue(STORAGE_CATS_KEY, Array.from(enabledCats));
    } catch (_) {}
  }

  function loadCustomWordsText() {
    try {
      const saved = GM_getValue(STORAGE_CUSTOM_KEY, '');
      return typeof saved === 'string' ? saved : '';
    } catch (_) {
      return '';
    }
  }

  function saveCustomWordsText(text) {
    customWordsText = text;
    try {
      GM_setValue(STORAGE_CUSTOM_KEY, text);
    } catch (_) {}
  }

  function parseCustomWords(text) {
    return Array.from(
      new Set(
        text
          .split(/[\n,，、;；]+/)
          .map((w) => w.trim())
          .filter((w) => w.length > 0)
      )
    );
  }

  function escapeRegExp(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function buildWordIndex() {
    const wordMap = new Map();
    for (const cat of CATEGORIES) {
      if (!enabledCats.has(cat.id)) continue;
      for (const w of cat.words) {
        const key = w.toLowerCase();
        if (!wordMap.has(key)) {
          wordMap.set(key, {
            word: w,
            catId: cat.id,
            catName: cat.name,
            color: cat.color,
            bg: cat.bg
          });
        }
      }
    }
    if (enabledCats.has('custom')) {
      for (const w of parseCustomWords(customWordsText)) {
        const key = w.toLowerCase();
        if (!wordMap.has(key)) {
          wordMap.set(key, {
            word: w,
            catId: 'custom',
            catName: '自定义词库',
            color: '#7c3aed',
            bg: '#ede9fe'
          });
        }
      }
    }

    const sorted = Array.from(wordMap.values()).sort((a, b) => b.word.length - a.word.length);
    if (sorted.length === 0) return { regex: null, wordMap };
    const pattern = sorted.map((item) => escapeRegExp(item.word)).join('|');
    return {
      regex: new RegExp(pattern, 'gi'),
      wordMap
    };
  }

  function ensurePageHighlightStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = `
      mark.${HIGHLIGHT_CLASS} {
        padding: 1px 3px !important;
        border-radius: 3px !important;
        font-weight: 600 !important;
        box-shadow: 0 0 0 1px rgba(0,0,0,0.12) !important;
        cursor: pointer !important;
      }
      mark.${HIGHLIGHT_CLASS}.__ag_bw_focus__ {
        outline: 2px solid #2563eb !important;
        outline-offset: 2px !important;
      }
    `;
    (document.head || document.documentElement).appendChild(style);
  }

  function clearPageHighlights() {
    const marks = document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}`);
    marks.forEach((mark) => {
      const parent = mark.parentNode;
      if (!parent) return;
      parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
      parent.normalize();
    });
    pageMatches = [];
  }

  function isSkippableElement(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) return true;
    const tag = el.tagName;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION', 'SVG', 'CANVAS', 'IFRAME'].includes(tag)) {
      return true;
    }
    if (el.id === HOST_ID || el.closest(`#${HOST_ID}`)) return true;
    if (el.classList && el.classList.contains(HIGHLIGHT_CLASS)) return true;
    if (el.isContentEditable) return true;
    return false;
  }

  function scanCurrentPage() {
    clearPageHighlights();
    ensurePageHighlightStyle();

    const { regex, wordMap } = buildWordIndex();
    if (!regex) return [];

    const textNodes = [];
    const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
        const parent = node.parentElement;
        if (!parent || isSkippableElement(parent)) return NodeFilter.FILTER_REJECT;
        const style = window.getComputedStyle(parent);
        if (style.display === 'none' || style.visibility === 'hidden') return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });

    let current;
    while ((current = walker.nextNode())) {
      textNodes.push(current);
    }

    const statMap = new Map();

    for (const node of textNodes) {
      const text = node.nodeValue;
      regex.lastIndex = 0;
      if (!regex.test(text)) continue;

      regex.lastIndex = 0;
      const frag = document.createDocumentFragment();
      let lastIdx = 0;
      let match;

      while ((match = regex.exec(text)) !== null) {
        const matchedText = match[0];
        const start = match.index;
        if (start > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, start)));
        }

        const meta = wordMap.get(matchedText.toLowerCase()) || {
          word: matchedText,
          catId: 'extreme',
          catName: '违禁词',
          color: '#dc2626',
          bg: '#fee2e2'
        };

        const mark = document.createElement('mark');
        mark.className = HIGHLIGHT_CLASS;
        mark.textContent = matchedText;
        mark.style.backgroundColor = meta.bg;
        mark.style.color = meta.color;
        mark.title = `[${meta.catName}] 违禁词：${matchedText}`;
        frag.appendChild(mark);

        const statKey = meta.word.toLowerCase();
        if (!statMap.has(statKey)) {
          statMap.set(statKey, {
            word: meta.word,
            catId: meta.catId,
            catName: meta.catName,
            color: meta.color,
            bg: meta.bg,
            elements: [],
            cursor: 0
          });
        }
        statMap.get(statKey).elements.push(mark);

        lastIdx = start + matchedText.length;
      }

      if (lastIdx < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIdx)));
      }

      if (node.parentNode) {
        node.parentNode.replaceChild(frag, node);
      }
    }

    pageMatches = Array.from(statMap.values()).sort((a, b) => b.elements.length - a.elements.length);
    return pageMatches;
  }

  function analyzePlainText(text) {
    const { regex, wordMap } = buildWordIndex();
    if (!regex || !text) {
      return { html: escapeHtml(text || ''), hits: [], total: 0 };
    }

    const statMap = new Map();
    let html = '';
    let lastIdx = 0;
    let total = 0;
    let match;
    regex.lastIndex = 0;

    while ((match = regex.exec(text)) !== null) {
      const matchedText = match[0];
      const start = match.index;
      if (start > lastIdx) {
        html += escapeHtml(text.slice(lastIdx, start));
      }
      const meta = wordMap.get(matchedText.toLowerCase()) || {
        word: matchedText,
        catId: 'extreme',
        catName: '违禁词',
        color: '#dc2626',
        bg: '#fee2e2'
      };
      html += `<mark style="background:${meta.bg};color:${meta.color};padding:1px 3px;border-radius:3px;font-weight:600;" title="${escapeHtml(meta.catName)}">${escapeHtml(matchedText)}</mark>`;
      total += 1;

      const statKey = meta.word.toLowerCase();
      if (!statMap.has(statKey)) {
        statMap.set(statKey, {
          word: meta.word,
          catName: meta.catName,
          color: meta.color,
          bg: meta.bg,
          count: 0
        });
      }
      statMap.get(statKey).count += 1;
      lastIdx = start + matchedText.length;
    }

    if (lastIdx < text.length) {
      html += escapeHtml(text.slice(lastIdx));
    }

    const hits = Array.from(statMap.values()).sort((a, b) => b.count - a.count);
    return { html, hits, total };
  }

  function removePanel() {
    const host = document.getElementById(HOST_ID);
    if (host) host.remove();
    shadowRoot = null;
  }

  function renderPanel() {
    if (!shadowRoot) return;

    const totalPageHits = pageMatches.reduce((sum, item) => sum + item.elements.length, 0);
    const customCount = parseCustomWords(customWordsText).length;

    const catPillsHtml = CATEGORIES.map((cat) => {
      const checked = enabledCats.has(cat.id) ? 'checked' : '';
      return `
        <label class="cat-pill">
          <input type="checkbox" data-cat="${cat.id}" ${checked} />
          <span class="dot" style="background:${cat.color}"></span>
          <span>${cat.name} (${cat.words.length})</span>
        </label>
      `;
    }).join('') + `
      <label class="cat-pill">
        <input type="checkbox" data-cat="custom" ${enabledCats.has('custom') ? 'checked' : ''} />
        <span class="dot" style="background:#7c3aed"></span>
        <span>自定义 (${customCount})</span>
      </label>
    `;

    let bodyHtml = '';
    if (activeTab === 'page') {
      const listHtml = pageMatches.length === 0
        ? `<div class="empty">当前网页未发现已勾选分类的违禁词 ✅<br><span class="sub">可点击上方「重新扫描网页」或切换「贴文案检查」</span></div>`
        : pageMatches.map((item, idx) => `
            <div class="hit-row" data-idx="${idx}">
              <div class="hit-left">
                <span class="word-chip" style="background:${item.bg};color:${item.color}">${escapeHtml(item.word)}</span>
                <span class="cat-tag">${escapeHtml(item.catName)}</span>
              </div>
              <div class="hit-right">
                <span class="count-badge">${item.elements.length} 处</span>
                <button class="mini-btn" data-jump="${idx}">定位</button>
              </div>
            </div>
          `).join('');

      bodyHtml = `
        <div class="toolbar">
          <button class="btn primary" id="btn-rescan">重新扫描网页</button>
          <button class="btn" id="btn-clear-hl">清除网页标红</button>
          <span class="summary">共命中 <b>${totalPageHits}</b> 处（${pageMatches.length} 个词）</span>
        </div>
        <div class="list">${listHtml}</div>
      `;
    } else if (activeTab === 'text') {
      bodyHtml = `
        <textarea id="input-text" class="textarea" placeholder="把小红书、抖音、公众号或商品文案粘贴到这里，实时标红违禁词（纯本地检测，不上传网络、不限次数）..."></textarea>
        <div class="toolbar">
          <button class="btn primary" id="btn-copy-clean">复制去掉违禁词后的文案</button>
          <button class="btn" id="btn-clear-text">清空</button>
          <span class="summary" id="text-summary">等待输入文案</span>
        </div>
        <div id="text-preview" class="preview">检测结果会显示在这里...</div>
        <div id="text-hits" class="hits-wrap"></div>
      `;
    } else {
      bodyHtml = `
        <div class="tip">每行一个词，或用逗号、顿号分隔。保存后自动跨网站生效，完全存在你本地浏览器里。</div>
        <textarea id="custom-words-input" class="textarea" placeholder="例如：\n内部价\n独家秘制\n限时特惠">${escapeHtml(customWordsText)}</textarea>
        <div class="toolbar">
          <button class="btn primary" id="btn-save-custom">保存自定义词库</button>
          <span class="summary" id="custom-status">当前共 ${customCount} 个自定义词</span>
        </div>
      `;
    }

    shadowRoot.innerHTML = `
      <style>
        :host { all: initial; }
        .panel {
          position: fixed;
          top: 20px;
          right: 20px;
          width: 440px;
          max-width: calc(100vw - 32px);
          max-height: calc(100vh - 40px);
          background: #ffffff;
          color: #111827;
          border: 1px solid #e5e7eb;
          border-radius: 14px;
          box-shadow: 0 20px 50px rgba(15, 23, 42, 0.22);
          font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
          font-size: 13px;
          z-index: 2147483647;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 12px 14px;
          background: #111827;
          color: #ffffff;
        }
        .title {
          font-weight: 600;
          font-size: 14px;
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .badge {
          font-size: 11px;
          background: #10b981;
          color: #fff;
          padding: 1px 6px;
          border-radius: 999px;
          font-weight: 500;
        }
        .close-btn {
          background: transparent;
          border: none;
          color: #d1d5db;
          font-size: 18px;
          cursor: pointer;
          line-height: 1;
          padding: 2px 6px;
          border-radius: 6px;
        }
        .close-btn:hover { background: rgba(255,255,255,0.12); color: #fff; }
        .tabs {
          display: flex;
          border-bottom: 1px solid #e5e7eb;
          background: #f9fafb;
        }
        .tab {
          flex: 1;
          padding: 9px 6px;
          border: none;
          background: transparent;
          font-size: 13px;
          font-weight: 500;
          color: #4b5563;
          cursor: pointer;
          border-bottom: 2px solid transparent;
        }
        .tab.active {
          color: #2563eb;
          border-bottom-color: #2563eb;
          background: #fff;
        }
        .cats {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
          padding: 10px 12px;
          border-bottom: 1px solid #f3f4f6;
          background: #fcfcfd;
        }
        .cat-pill {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 8px;
          border-radius: 999px;
          background: #f3f4f6;
          font-size: 12px;
          cursor: pointer;
          user-select: none;
        }
        .cat-pill input { margin: 0; }
        .dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; }
        .content {
          padding: 12px;
          overflow-y: auto;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .toolbar {
          display: flex;
          align-items: center;
          gap: 8px;
          flex-wrap: wrap;
        }
        .btn {
          padding: 6px 11px;
          border-radius: 8px;
          border: 1px solid #d1d5db;
          background: #fff;
          color: #111827;
          font-size: 12px;
          cursor: pointer;
          font-weight: 500;
        }
        .btn:hover { background: #f3f4f6; }
        .btn.primary {
          background: #2563eb;
          border-color: #2563eb;
          color: #fff;
        }
        .btn.primary:hover { background: #1d4ed8; }
        .summary {
          margin-left: auto;
          font-size: 12px;
          color: #4b5563;
        }
        .list {
          display: flex;
          flex-direction: column;
          gap: 6px;
          max-height: 360px;
          overflow-y: auto;
        }
        .hit-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 7px 10px;
          border: 1px solid #f3f4f6;
          border-radius: 8px;
          background: #f9fafb;
        }
        .hit-left { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .hit-right { display: flex; align-items: center; gap: 6px; }
        .word-chip {
          padding: 2px 7px;
          border-radius: 6px;
          font-weight: 600;
          font-size: 12px;
        }
        .cat-tag { font-size: 11px; color: #6b7280; }
        .count-badge { font-size: 12px; color: #374151; font-weight: 500; }
        .mini-btn {
          padding: 3px 8px;
          border-radius: 6px;
          border: 1px solid #d1d5db;
          background: #fff;
          font-size: 11px;
          cursor: pointer;
        }
        .mini-btn:hover { background: #eff6ff; border-color: #93c5fd; color: #1d4ed8; }
        .empty {
          text-align: center;
          padding: 28px 12px;
          color: #374151;
          background: #f9fafb;
          border-radius: 10px;
          line-height: 1.7;
        }
        .empty .sub { font-size: 12px; color: #6b7280; }
        .textarea {
          width: 100%;
          min-height: 110px;
          box-sizing: border-box;
          padding: 10px;
          border: 1px solid #d1d5db;
          border-radius: 8px;
          font-size: 13px;
          line-height: 1.6;
          resize: vertical;
          font-family: inherit;
        }
        .preview {
          padding: 10px;
          border-radius: 8px;
          background: #f9fafb;
          border: 1px solid #e5e7eb;
          max-height: 180px;
          overflow-y: auto;
          white-space: pre-wrap;
          word-break: break-word;
          line-height: 1.7;
          color: #1f2937;
        }
        .hits-wrap {
          display: flex;
          flex-wrap: wrap;
          gap: 6px;
        }
        .tip {
          font-size: 12px;
          color: #4b5563;
          background: #f3f4f6;
          padding: 8px 10px;
          border-radius: 8px;
          line-height: 1.5;
        }
      </style>
      <div class="panel">
        <div class="header">
          <div class="title">
            <span>违禁词检查助手</span>
            <span class="badge">本地无限次</span>
          </div>
          <button class="close-btn" id="btn-close" title="关闭面板">×</button>
        </div>
        <div class="tabs">
          <button class="tab ${activeTab === 'page' ? 'active' : ''}" data-tab="page">扫描当前网页</button>
          <button class="tab ${activeTab === 'text' ? 'active' : ''}" data-tab="text">贴文案检查</button>
          <button class="tab ${activeTab === 'custom' ? 'active' : ''}" data-tab="custom">自定义词库</button>
        </div>
        <div class="cats">${catPillsHtml}</div>
        <div class="content">${bodyHtml}</div>
      </div>
    `;

    bindPanelEvents();
  }

  function bindPanelEvents() {
    if (!shadowRoot) return;

    shadowRoot.getElementById('btn-close')?.addEventListener('click', removePanel);

    shadowRoot.querySelectorAll('.tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeTab = btn.dataset.tab;
        renderPanel();
      });
    });

    shadowRoot.querySelectorAll('input[data-cat]').forEach((checkbox) => {
      checkbox.addEventListener('change', () => {
        const catId = checkbox.dataset.cat;
        if (checkbox.checked) enabledCats.add(catId);
        else enabledCats.delete(catId);
        saveEnabledCategories();
        if (activeTab === 'page') {
          scanCurrentPage();
          renderPanel();
        } else if (activeTab === 'text') {
          updateTextCheck();
        }
      });
    });

    if (activeTab === 'page') {
      shadowRoot.getElementById('btn-rescan')?.addEventListener('click', () => {
        scanCurrentPage();
        renderPanel();
      });
      shadowRoot.getElementById('btn-clear-hl')?.addEventListener('click', () => {
        clearPageHighlights();
        renderPanel();
      });
      shadowRoot.querySelectorAll('button[data-jump]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const idx = Number(btn.dataset.jump);
          const item = pageMatches[idx];
          if (!item || !item.elements.length) return;
          document.querySelectorAll(`mark.${HIGHLIGHT_CLASS}.__ag_bw_focus__`).forEach((el) => {
            el.classList.remove('__ag_bw_focus__');
          });
          const el = item.elements[item.cursor % item.elements.length];
          item.cursor = (item.cursor + 1) % item.elements.length;
          el.classList.add('__ag_bw_focus__');
          el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        });
      });
    } else if (activeTab === 'text') {
      const textarea = shadowRoot.getElementById('input-text');
      const selected = window.getSelection()?.toString()?.trim();
      if (textarea && selected) {
        textarea.value = selected;
        updateTextCheck();
      }
      textarea?.addEventListener('input', updateTextCheck);
      shadowRoot.getElementById('btn-clear-text')?.addEventListener('click', () => {
        if (textarea) textarea.value = '';
        updateTextCheck();
      });
      shadowRoot.getElementById('btn-copy-clean')?.addEventListener('click', async () => {
        const raw = textarea?.value || '';
        const { regex } = buildWordIndex();
        const cleaned = regex ? raw.replace(regex, '') : raw;
        try {
          await navigator.clipboard.writeText(cleaned);
          const sum = shadowRoot.getElementById('text-summary');
          if (sum) sum.textContent = '已复制清理后的文案 ✅';
        } catch (_) {}
      });
    } else if (activeTab === 'custom') {
      shadowRoot.getElementById('btn-save-custom')?.addEventListener('click', () => {
        const input = shadowRoot.getElementById('custom-words-input');
        saveCustomWordsText(input ? input.value : '');
        const count = parseCustomWords(customWordsText).length;
        const status = shadowRoot.getElementById('custom-status');
        if (status) status.textContent = `已保存，当前共 ${count} 个自定义词 ✅`;
        renderPanel();
      });
    }
  }

  function updateTextCheck() {
    if (!shadowRoot) return;
    const textarea = shadowRoot.getElementById('input-text');
    const preview = shadowRoot.getElementById('text-preview');
    const summary = shadowRoot.getElementById('text-summary');
    const hitsEl = shadowRoot.getElementById('text-hits');
    if (!textarea || !preview || !summary || !hitsEl) return;

    const text = textarea.value;
    if (!text.trim()) {
      preview.textContent = '检测结果会显示在这里...';
      summary.textContent = '等待输入文案';
      hitsEl.innerHTML = '';
      return;
    }

    const { html, hits, total } = analyzePlainText(text);
    preview.innerHTML = html;
    summary.innerHTML = total === 0
      ? '未发现违禁词 ✅'
      : `命中 <b>${total}</b> 处（${hits.length} 个词）`;
    hitsEl.innerHTML = hits.map((h) => (
      `<span class="word-chip" style="background:${h.bg};color:${h.color}">${escapeHtml(h.word)} ×${h.count}</span>`
    )).join('');
  }

  function openPanel(defaultTab = 'page') {
    activeTab = defaultTab;
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      document.documentElement.appendChild(host);
      shadowRoot = host.attachShadow({ mode: 'open' });
    }
    if (activeTab === 'page') {
      scanCurrentPage();
    }
    renderPanel();
  }

  function togglePanel() {
    if (document.getElementById(HOST_ID)) {
      removePanel();
    } else {
      const selected = window.getSelection()?.toString()?.trim();
      openPanel(selected ? 'text' : 'page');
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW') {
      e.preventDefault();
      togglePanel();
    }
  }, true);

  GM_registerMenuCommand('🔍 违禁词检查（扫描网页 / 贴文案）', () => openPanel('page'));
  GM_registerMenuCommand('📝 粘贴文案检查违禁词', () => openPanel('text'));
  GM_registerMenuCommand('🧹 清除当前网页违禁词标红', clearPageHighlights);
})();
