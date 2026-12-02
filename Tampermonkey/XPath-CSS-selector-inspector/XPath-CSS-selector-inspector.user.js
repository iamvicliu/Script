// ==UserScript==
// @name         XPath & CSS 选择器定位助手
// @namespace    https://github.com/iamvicliu/Script/tree/main/Tampermonkey/XPath-CSS-selector-inspector
// @version      0.1.3
// @description  按 Option+X / Alt+X 或通过篡改猴菜单呼出：悬停高亮元素、点击锁定、同时提取 XPath 与 CSS 选择器，并支持实时测试表达式匹配数量
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/XPath-CSS-selector-inspector
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/XPath-CSS-selector-inspector/XPath-CSS-selector-inspector.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/XPath-CSS-selector-inspector/XPath-CSS-selector-inspector.user.js
// @match        *://*/*
// @grant        GM_registerMenuCommand
// @grant        GM_setClipboard
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  const HOST_ID = '__ag_selector_inspector_host__';
  let active = false;
  let locked = false;
  let currentEl = null;
  let shadowRoot = null;
  let overlayEl = null;
  let matchBoxes = [];

  function escapeCssIdent(str) {
    if (window.CSS && typeof window.CSS.escape === 'function') {
      return window.CSS.escape(str);
    }
    return str.replace(/([!"#$%&'()*+,./:;<=>?@[\\\]^`{|}~])/g, '\\$1');
  }

  function getCssSelector(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) {
      const idSel = `#${escapeCssIdent(el.id)}`;
      if (document.querySelectorAll(idSel).length === 1) return idSel;
    }
    const parts = [];
    let cur = el;
    while (cur && cur.nodeType === 1 && cur !== document.documentElement) {
      let part = cur.tagName.toLowerCase();
      if (cur.id) {
        part = `#${escapeCssIdent(cur.id)}`;
        parts.unshift(part);
        break;
      }
      const classes = Array.from(cur.classList || [])
        .filter(c => c && !/^(hover|active|focus|selected|open|show)/.test(c))
        .slice(0, 2);
      if (classes.length) {
        part += '.' + classes.map(escapeCssIdent).join('.');
      }
      const parent = cur.parentElement;
      if (parent) {
        const siblings = Array.from(parent.children).filter(s => s.tagName === cur.tagName);
        if (siblings.length > 1) {
          const idx = siblings.indexOf(cur) + 1;
          part += `:nth-of-type(${idx})`;
        }
      }
      parts.unshift(part);
      const candidate = parts.join(' > ');
      try {
        if (document.querySelectorAll(candidate).length === 1) return candidate;
      } catch (_) {}
      cur = cur.parentElement;
    }
    return parts.join(' > ');
  }

  function toXPathLiteral(str) {
    const s = String(str);
    if (!s.includes('"')) return `"${s}"`;
    if (!s.includes("'")) return `'${s}'`;
    const parts = s.split('"').map(p => `"${p}"`);
    return `concat(${parts.join(', \'"\', ')})`;
  }

  function getXPath(el) {
    if (!el || el.nodeType !== 1) return '';
    if (el.id) {
      const candidate = `//*[@id=${toXPathLiteral(el.id)}]`;
      try {
        const res = document.evaluate(candidate, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
        if (res.snapshotLength === 1) return candidate;
      } catch (_) {}
    }
    const segs = [];
    let cur = el;
    while (cur && cur.nodeType === 1) {
      const tag = cur.tagName.toLowerCase();
      let idx = 1;
      let sib = cur.previousElementSibling;
      while (sib) {
        if (sib.tagName === cur.tagName) idx++;
        sib = sib.previousElementSibling;
      }
      let hasSameNext = false;
      let next = cur.nextElementSibling;
      while (next) {
        if (next.tagName === cur.tagName) {
          hasSameNext = true;
          break;
        }
        next = next.nextElementSibling;
      }
      segs.unshift(idx > 1 || hasSameNext ? `${tag}[${idx}]` : tag);
      cur = cur.parentElement;
    }
    return '/' + segs.join('/');
  }

  function clearMatchBoxes() {
    matchBoxes.forEach(b => b.remove());
    matchBoxes = [];
  }

  function highlightElements(elements) {
    clearMatchBoxes();
    elements.slice(0, 80).forEach(el => {
      if (!el || typeof el.getBoundingClientRect !== 'function') return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) return;
      const box = document.createElement('div');
      box.style.cssText = `position:fixed;left:${r.left}px;top:${r.top}px;width:${r.width}px;height:${r.height}px;border:2px solid #f59e0b;background:rgba(245,158,11,0.12);pointer-events:none;z-index:2147483645;box-sizing:border-box;`;
      document.documentElement.appendChild(box);
      matchBoxes.push(box);
    });
  }

  async function copyText(text, btn) {
    if (!text) return;
    let copied = false;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      try {
        await navigator.clipboard.writeText(text);
        copied = true;
      } catch (_) {}
    }
    if (!copied && typeof GM_setClipboard === 'function') {
      GM_setClipboard(text, 'text');
      copied = true;
    }
    if (copied && btn) {
      const old = btn.textContent;
      btn.textContent = '已复制';
      setTimeout(() => { btn.textContent = old; }, 1000);
    }
  }

  function ensureUI() {
    if (document.getElementById(HOST_ID)) return;
    const host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:2147483647;';
    shadowRoot = host.attachShadow({ mode: 'closed' });

    shadowRoot.innerHTML = `
      <style>
        .card { width: 420px; background: #111827; color: #f9fafb; border: 1px solid #374151; border-radius: 10px; box-shadow: 0 12px 32px rgba(0,0,0,0.45); font: 12px/1.45 system-ui,-apple-system,sans-serif; padding: 12px; }
        .head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
        .title { font-weight: 600; font-size: 13px; color: #93c5fd; }
        .badge { font-size: 11px; padding: 2px 7px; border-radius: 999px; background: #1f2937; color: #fbbf24; margin-left: 6px; }
        .row { margin-top: 8px; }
        .label { display: flex; justify-content: space-between; align-items: center; color: #9ca3af; margin-bottom: 4px; }
        textarea { width: 100%; box-sizing: border-box; background: #1f2937; color: #f3f4f6; border: 1px solid #4b5563; border-radius: 6px; padding: 6px 8px; font: 12px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace; resize: vertical; min-height: 44px; }
        textarea:focus { outline: none; border-color: #60a5fa; }
        button { background: #2563eb; color: #fff; border: none; border-radius: 5px; padding: 3px 9px; font-size: 11px; cursor: pointer; }
        button.ghost { background: #374151; }
        button:hover { opacity: 0.9; }
        .tip { margin-top: 8px; color: #9ca3af; font-size: 11px; display: flex; justify-content: space-between; }
      </style>
      <div class="card">
        <div class="head">
          <div><span class="title">XPath & CSS 定位器</span><span class="badge" id="state">拾取中</span></div>
          <div style="display:flex;gap:6px;">
            <button class="ghost" id="btn-toggle-lock">锁定 / 解锁</button>
            <button class="ghost" id="btn-close">关闭</button>
          </div>
        </div>
        <div class="row">
          <div class="label"><span>XPath（可直接编辑测试）</span><span><span id="xpath-cnt" style="margin-right:8px;color:#34d399;"></span><button id="copy-xpath">复制</button></span></div>
          <textarea id="xpath-in" spellcheck="false" placeholder="移动鼠标悬停任意元素..."></textarea>
        </div>
        <div class="row">
          <div class="label"><span>CSS 选择器（可直接编辑测试）</span><span><span id="css-cnt" style="margin-right:8px;color:#34d399;"></span><button id="copy-css">复制</button></span></div>
          <textarea id="css-in" spellcheck="false" placeholder="移动鼠标悬停任意元素..."></textarea>
        </div>
        <div class="tip">
          <span>左键点击锁定元素 · Option+X / Alt+X 开关</span>
          <span id="tag-info"></span>
        </div>
      </div>
    `;
    document.documentElement.appendChild(host);

    overlayEl = document.createElement('div');
    overlayEl.style.cssText = 'position:fixed;pointer-events:none;z-index:2147483646;border:2px solid #3b82f6;background:rgba(59,130,246,0.16);box-sizing:border-box;display:none;';
    document.documentElement.appendChild(overlayEl);

    const xpathIn = shadowRoot.getElementById('xpath-in');
    const cssIn = shadowRoot.getElementById('css-in');
    const xpathCnt = shadowRoot.getElementById('xpath-cnt');
    const cssCnt = shadowRoot.getElementById('css-cnt');

    shadowRoot.getElementById('copy-xpath').onclick = e => {
      if (!e.isTrusted) return;
      copyText(xpathIn.value.trim(), e.target);
    };
    shadowRoot.getElementById('copy-css').onclick = e => {
      if (!e.isTrusted) return;
      copyText(cssIn.value.trim(), e.target);
    };
    shadowRoot.getElementById('btn-close').onclick = e => {
      if (!e.isTrusted) return;
      stop();
    };
    shadowRoot.getElementById('btn-toggle-lock').onclick = e => {
      if (!e.isTrusted) return;
      locked = !locked;
      updateStateBadge();
    };

    xpathIn.addEventListener('input', () => {
      const expr = xpathIn.value.trim();
      if (!expr) { xpathCnt.textContent = ''; clearMatchBoxes(); return; }
      try {
        const res = document.evaluate(expr, document, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
        const els = [];
        for (let i = 0; i < res.snapshotLength; i++) els.push(res.snapshotItem(i));
        xpathCnt.textContent = `匹配 ${els.length} 个`;
        xpathCnt.style.color = '#34d399';
        highlightElements(els);
      } catch (_) {
        xpathCnt.textContent = '语法无效';
        xpathCnt.style.color = '#f87171';
        clearMatchBoxes();
      }
    });

    cssIn.addEventListener('input', () => {
      const expr = cssIn.value.trim();
      if (!expr) { cssCnt.textContent = ''; clearMatchBoxes(); return; }
      try {
        const els = Array.from(document.querySelectorAll(expr));
        cssCnt.textContent = `匹配 ${els.length} 个`;
        cssCnt.style.color = '#34d399';
        highlightElements(els);
      } catch (_) {
        cssCnt.textContent = '语法无效';
        cssCnt.style.color = '#f87171';
        clearMatchBoxes();
      }
    });
  }

  function updateStateBadge() {
    if (!shadowRoot) return;
    const badge = shadowRoot.getElementById('state');
    badge.textContent = locked ? '已锁定' : '拾取中';
    badge.style.color = locked ? '#34d399' : '#fbbf24';
  }

  function isOwnNode(el) {
    const host = document.getElementById(HOST_ID);
    return !el || el === host || el === overlayEl || (host && host.contains(el));
  }

  function inspectElement(el) {
    if (!el || isOwnNode(el)) return;
    currentEl = el;
    const r = el.getBoundingClientRect();
    overlayEl.style.display = 'block';
    overlayEl.style.left = r.left + 'px';
    overlayEl.style.top = r.top + 'px';
    overlayEl.style.width = r.width + 'px';
    overlayEl.style.height = r.height + 'px';

    const xp = getXPath(el);
    const cs = getCssSelector(el);
    shadowRoot.getElementById('xpath-in').value = xp;
    shadowRoot.getElementById('css-in').value = cs;
    shadowRoot.getElementById('xpath-cnt').textContent = '匹配 1 个';
    let cssCountText = '匹配 0 个';
    try {
      cssCountText = `匹配 ${document.querySelectorAll(cs).length} 个`;
    } catch (_) {
      cssCountText = '匹配失败';
    }
    shadowRoot.getElementById('css-cnt').textContent = cssCountText;
    shadowRoot.getElementById('tag-info').textContent = `<${el.tagName.toLowerCase()}> ${Math.round(r.width)}×${Math.round(r.height)}`;
  }

  function onMouseMove(e) {
    if (!active || locked) return;
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && el !== currentEl && !isOwnNode(el)) {
      inspectElement(el);
    }
  }

  function onClick(e) {
    if (!active || !e.isTrusted) return;
    const path = e.composedPath ? e.composedPath() : [];
    const host = document.getElementById(HOST_ID);
    if (host && path.includes(host)) return;
    e.preventDefault();
    e.stopPropagation();
    const el = document.elementFromPoint(e.clientX, e.clientY);
    if (el && !isOwnNode(el)) {
      inspectElement(el);
      locked = true;
      updateStateBadge();
    }
  }

  function start() {
    ensureUI();
    active = true;
    locked = false;
    updateStateBadge();
    document.getElementById(HOST_ID).style.display = 'block';
    document.addEventListener('mousemove', onMouseMove, true);
    document.addEventListener('click', onClick, true);
  }

  function stop() {
    active = false;
    locked = false;
    clearMatchBoxes();
    if (overlayEl) overlayEl.style.display = 'none';
    const host = document.getElementById(HOST_ID);
    if (host) host.style.display = 'none';
    document.removeEventListener('mousemove', onMouseMove, true);
    document.removeEventListener('click', onClick, true);
  }

  function toggle() {
    if (active) stop(); else start();
  }

  document.addEventListener('keydown', e => {
    if (!e.isTrusted || e.isComposing || e.keyCode === 229) return;
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyX') {
      e.preventDefault();
      toggle();
    } else if (active && e.key === 'Escape') {
      stop();
    }
  }, true);

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('开启 / 关闭 XPath & CSS 定位器 (Option+X / Alt+X)', toggle);
  }
})();
