// ==UserScript==
// @name         网页图片批量下载器（Fatkun 轻量替代）
// @namespace    https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Batch-image-downloader
// @version      0.1.4
// @description  按 Option+Shift+I (Alt+Shift+I) 或通过篡改猴菜单呼出：提取当前网页全部图片与背景图，按尺寸/格式筛选并一键批量下载
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Batch-image-downloader
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Batch-image-downloader/Batch-image-downloader.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Batch-image-downloader/Batch-image-downloader.user.js
// @match        *://*/*
// @grant        GM_registerMenuCommand
// @grant        GM_download
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  const HOST_ID = '__ag_batch_img_dl_host__';
  const BATCH_CONFIRM_THRESHOLD = 20;
  let shadowRoot = null;
  let allImages = [];
  let selectedUrls = new Set();

  function normalizeSafeImageUrl(raw) {
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (!trimmed) return null;
    if (/^data:image\/(?:png|jpeg|jpg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)(?:;[a-z0-9=.+-]+)*,/i.test(trimmed)) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed, location.href);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:' || parsed.protocol === 'blob:') {
        return parsed.href;
      }
    } catch (_) {}
    return null;
  }

  function inferExt(url) {
    try {
      const m = url.match(/\.([a-zA-Z0-9]{2,5})(?:[?#]|$)/);
      if (m) {
        const ext = m[1].toLowerCase();
        if (['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'avif', 'bmp'].includes(ext)) {
          return ext === 'jpeg' ? 'jpg' : ext;
        }
      }
      if (/^data:image\//i.test(url)) {
        const dm = url.match(/^data:image\/([a-zA-Z0-9+]+)[;,]/i);
        if (dm) return dm[1].toLowerCase().replace('+xml', '').replace('jpeg', 'jpg');
      }
    } catch (_) {}
    return 'img';
  }

  function collectImages() {
    const map = new Map();

    const add = (url, w = 0, h = 0) => {
      const abs = normalizeSafeImageUrl(url);
      if (!abs) return;
      const prev = map.get(abs);
      if (!prev || (w * h > prev.w * prev.h)) {
        map.set(abs, { url: abs, w: Math.round(w), h: Math.round(h), ext: inferExt(abs) });
      }
    };

    // 1. <img> 标签与 srcset
    document.querySelectorAll('img').forEach(img => {
      const w = img.naturalWidth || img.clientWidth || 0;
      const h = img.naturalHeight || img.clientHeight || 0;
      if (img.currentSrc) add(img.currentSrc, w, h);
      if (img.src) add(img.src, w, h);
      ['data-src', 'data-original', 'data-lazy-src'].forEach(attr => {
        const v = img.getAttribute(attr);
        if (v) add(v, w, h);
      });
      if (img.srcset) {
        const parts = img.srcset.split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean);
        if (parts.length) add(parts[parts.length - 1], w, h);
      }
    });

    // 2. <picture> <source>
    document.querySelectorAll('picture source[srcset]').forEach(src => {
      const parts = src.srcset.split(',').map(s => s.trim().split(/\s+/)[0]).filter(Boolean);
      if (parts.length) add(parts[parts.length - 1], 0, 0);
    });

    // 3. CSS 背景图
    document.querySelectorAll('*').forEach(el => {
      const bg = getComputedStyle(el).backgroundImage;
      if (!bg || bg === 'none' || !bg.includes('url(')) return;
      const matches = bg.matchAll(/url\(["']?([^"')]+)["']?\)/g);
      const r = el.getBoundingClientRect();
      for (const m of matches) {
        add(m[1], r.width, r.height);
      }
    });

    return Array.from(map.values());
  }

  function sanitizeName(str) {
    return (str || 'image').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 48);
  }

  function downloadOne(item, index) {
    return new Promise(resolve => {
      const safeUrl = normalizeSafeImageUrl(item.url);
      if (!safeUrl) {
        resolve(false);
        return;
      }
      const ext = item.ext === 'img' ? 'png' : item.ext;
      const prefix = sanitizeName(document.title || location.hostname);
      const filename = `${prefix}_${String(index + 1).padStart(3, '0')}.${ext}`;
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        clearTimeout(guardTimer);
        resolve(ok);
      };
      const guardTimer = setTimeout(() => done(false), 20000);

      if (typeof GM_download === 'function' && !safeUrl.startsWith('data:')) {
        try {
          GM_download({
            url: safeUrl,
            name: filename,
            timeout: 15000,
            onload: () => done(true),
            onerror: () => done(false),
            ontimeout: () => done(false)
          });
        } catch (_) {
          done(false);
        }
      } else {
        const a = document.createElement('a');
        a.href = safeUrl;
        a.download = filename;
        a.click();
        setTimeout(() => done(true), 120);
      }
    });
  }

  function getFiltered() {
    const minW = parseInt(shadowRoot.getElementById('min-w').value, 10) || 0;
    const minH = parseInt(shadowRoot.getElementById('min-h').value, 10) || 0;
    const fmt = shadowRoot.getElementById('fmt').value;
    return allImages.filter(img => {
      if (minW > 0 && img.w > 0 && img.w < minW) return false;
      if (minH > 0 && img.h > 0 && img.h < minH) return false;
      if (fmt !== 'all' && img.ext !== fmt) return false;
      return true;
    });
  }

  function renderGrid() {
    const list = getFiltered();
    const grid = shadowRoot.getElementById('grid');
    grid.innerHTML = '';

    list.forEach(item => {
      const card = document.createElement('label');
      card.className = 'item' + (selectedUrls.has(item.url) ? ' selected' : '');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = selectedUrls.has(item.url);
      cb.onchange = (e) => {
        if (!e.isTrusted) {
          cb.checked = selectedUrls.has(item.url);
          return;
        }
        if (cb.checked) selectedUrls.add(item.url);
        else selectedUrls.delete(item.url);
        card.classList.toggle('selected', cb.checked);
        updateCount(list);
      };

      const img = document.createElement('img');
      img.src = item.url;
      img.loading = 'lazy';
      img.onload = () => {
        if (item.w === 0 && img.naturalWidth > 0) {
          item.w = img.naturalWidth;
          item.h = img.naturalHeight;
          meta.textContent = `${item.w}×${item.h} · ${item.ext.toUpperCase()}`;
        }
      };

      const meta = document.createElement('div');
      meta.className = 'meta';
      meta.textContent = `${item.w || '?'}×${item.h || '?'} · ${item.ext.toUpperCase()}`;

      card.appendChild(cb);
      card.appendChild(img);
      card.appendChild(meta);
      grid.appendChild(card);
    });

    updateCount(list);
  }

  function updateCount(list) {
    const filteredSet = new Set(list.map(i => i.url));
    let cnt = 0;
    selectedUrls.forEach(u => { if (filteredSet.has(u)) cnt++; });
    shadowRoot.getElementById('summary').textContent = `共发现 ${allImages.length} 张 · 当前筛选 ${list.length} 张 · 已选 ${cnt} 张`;
    shadowRoot.getElementById('btn-dl').textContent = `下载已选 (${cnt})`;
  }

  function openPanel() {
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      host.style.cssText = 'position:fixed;inset:0;z-index:2147483647;background:rgba(0,0,0,0.55);display:flex;align-items:center;justify-content:center;';
      shadowRoot = host.attachShadow({ mode: 'closed' });
      shadowRoot.innerHTML = `
        <style>
          .modal { width: min(960px, 92vw); height: min(82vh, 740px); background: #111827; color: #f9fafb; border: 1px solid #374151; border-radius: 12px; display: flex; flex-direction: column; overflow: hidden; font: 13px/1.4 system-ui,-apple-system,sans-serif; box-shadow: 0 20px 50px rgba(0,0,0,0.5); }
          .bar { padding: 12px 16px; background: #1f2937; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; justify-content: space-between; border-bottom: 1px solid #374151; }
          .filters { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
          input[type=number], select { background: #111827; color: #f9fafb; border: 1px solid #4b5563; border-radius: 6px; padding: 4px 8px; width: 76px; font-size: 12px; }
          select { width: 88px; }
          button { background: #2563eb; color: #fff; border: none; border-radius: 6px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer; }
          button.ghost { background: #374151; font-weight: 500; }
          .grid { flex: 1; overflow-y: auto; padding: 14px; display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 12px; align-content: start; }
          .item { position: relative; background: #1f2937; border: 2px solid transparent; border-radius: 8px; overflow: hidden; cursor: pointer; display: flex; flex-direction: column; }
          .item.selected { border-color: #3b82f6; }
          .item input { position: absolute; top: 8px; left: 8px; width: 16px; height: 16px; accent-color: #2563eb; }
          .item img { width: 100%; height: 120px; object-fit: contain; background: #0f172a; }
          .meta { padding: 6px 8px; font-size: 11px; color: #cbd5e1; text-align: center; }
          .foot { padding: 10px 16px; background: #1f2937; border-top: 1px solid #374151; display: flex; justify-content: space-between; align-items: center; font-size: 12px; color: #9ca3af; }
        </style>
        <div class="modal">
          <div class="bar">
            <div class="filters">
              <strong style="font-size:14px;color:#93c5fd;">图片批量下载</strong>
              <label>宽≥ <input id="min-w" type="number" value="200" min="0" step="50"></label>
              <label>高≥ <input id="min-h" type="number" value="150" min="0" step="50"></label>
              <select id="fmt">
                <option value="all">全部格式</option>
                <option value="jpg">JPG</option>
                <option value="png">PNG</option>
                <option value="webp">WEBP</option>
                <option value="gif">GIF</option>
                <option value="svg">SVG</option>
              </select>
            </div>
            <div style="display:flex;gap:8px;">
              <button class="ghost" id="btn-all">全选</button>
              <button class="ghost" id="btn-none">清空</button>
              <button id="btn-dl">下载已选 (0)</button>
              <button class="ghost" id="btn-close">关闭</button>
            </div>
          </div>
          <div class="grid" id="grid"></div>
          <div class="foot">
            <span id="summary">扫描中...</span>
            <span id="status"></span>
          </div>
        </div>
      `;
      document.documentElement.appendChild(host);

      ['min-w', 'min-h', 'fmt'].forEach(id => {
        shadowRoot.getElementById(id).addEventListener('input', renderGrid);
      });
      shadowRoot.getElementById('btn-all').onclick = (e) => {
        if (!e.isTrusted) return;
        getFiltered().forEach(i => selectedUrls.add(i.url));
        renderGrid();
      };
      shadowRoot.getElementById('btn-none').onclick = () => {
        selectedUrls.clear();
        renderGrid();
      };
      shadowRoot.getElementById('btn-close').onclick = () => { host.style.display = 'none'; };
      shadowRoot.getElementById('btn-dl').onclick = async (e) => {
        if (!e.isTrusted) return;
        const list = getFiltered().filter(i => selectedUrls.has(i.url));
        if (!list.length) return;
        if (list.length > BATCH_CONFIRM_THRESHOLD) {
          if (!window.confirm(`即将连续下载 ${list.length} 张图片，确定继续吗？`)) return;
        }
        const status = shadowRoot.getElementById('status');
        const btn = shadowRoot.getElementById('btn-dl');
        btn.disabled = true;
        let ok = 0;
        try {
          for (let i = 0; i < list.length; i++) {
            status.textContent = `正在下载 ${i + 1} / ${list.length}...`;
            if (await downloadOne(list[i], i)) ok++;
            await new Promise(r => setTimeout(r, 150));
          }
          status.textContent = `完成：成功触发 ${ok} / ${list.length} 张`;
        } finally {
          btn.disabled = false;
        }
      };
    }

    host.style.display = 'flex';
    allImages = collectImages();
    // 默认不全选，避免打开面板或误触直接触发批量下载
    selectedUrls = new Set();
    renderGrid();
  }

  function togglePanel() {
    const host = document.getElementById(HOST_ID);
    if (host && host.style.display !== 'none') {
      host.style.display = 'none';
    } else {
      openPanel();
    }
  }

  document.addEventListener('keydown', e => {
    if (!e.isTrusted || e.isComposing || e.keyCode === 229) return;
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyI') {
      e.preventDefault();
      togglePanel();
    }
  }, true);

  if (typeof GM_registerMenuCommand === 'function') {
    GM_registerMenuCommand('批量下载当前网页图片 (Option+Shift+I / Alt+Shift+I)', openPanel);
  }
})();
