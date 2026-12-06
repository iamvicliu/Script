// ==UserScript==
// @name         搜索引擎快捷跳转
// @namespace    https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Search-engine-jump
// @version      1.0.0
// @updated      2026-12-06
// @description  仅在主流搜索引擎结果页运行的轻量切换栏（告别全网空跑）：一键带着当前搜索词在 Google、Bing、百度、GitHub、知乎、B站、YouTube、Reddit、小红书等引擎间秒切，支持自定义开关与打开方式。
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Search-engine-jump
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Search-engine-jump/Search-engine-jump.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Search-engine-jump/Search-engine-jump.user.js
// @match        https://www.google.com/search*
// @match        https://www.google.com.hk/search*
// @match        https://www.google.co.jp/search*
// @match        https://www.bing.com/search*
// @match        https://cn.bing.com/search*
// @match        https://www.baidu.com/s*
// @match        https://duckduckgo.com/?*
// @match        https://github.com/search*
// @match        https://search.bilibili.com/*
// @match        https://www.zhihu.com/search*
// @match        https://www.xiaohongshu.com/search_result*
// @match        https://www.youtube.com/results*
// @match        https://www.reddit.com/search*
// @match        https://www.sogou.com/web*
// @match        https://yandex.com/search*
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @run-at       document-idle
// @noframes
// ==/UserScript==

(function () {
    'use strict';

    // ============================================================================
    // 1. 搜索引擎定义与配置管理
    // ============================================================================
    const STORAGE_KEY = 'sej_lite_config_v1';
    const HOST_ID = '__sej_lite_host__';

    const ENGINES = [
        { id: 'google', name: 'Google', buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'bing', name: 'Bing', buildUrl: (q) => `https://www.bing.com/search?q=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'baidu', name: '百度', buildUrl: (q) => `https://www.baidu.com/s?wd=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'duckduckgo', name: 'DDG', buildUrl: (q) => `https://duckduckgo.com/?q=${encodeURIComponent(q)}`, defaultOn: false },
        { id: 'github', name: 'GitHub', buildUrl: (q) => `https://github.com/search?q=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'reddit', name: 'Reddit', buildUrl: (q) => `https://www.reddit.com/search/?q=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'v2ex', name: 'V2EX', buildUrl: (q) => `https://www.google.com/search?q=${encodeURIComponent(`site:v2ex.com/t ${q}`)}`, defaultOn: true },
        { id: 'zhihu', name: '知乎', buildUrl: (q) => `https://www.zhihu.com/search?type=content&q=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'youtube', name: 'YouTube', buildUrl: (q) => `https://www.youtube.com/results?search_query=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'bilibili', name: 'B站', buildUrl: (q) => `https://search.bilibili.com/all?keyword=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'xiaohongshu', name: '小红书', buildUrl: (q) => `https://www.xiaohongshu.com/search_result?keyword=${encodeURIComponent(q)}`, defaultOn: true },
        { id: 'douban', name: '豆瓣', buildUrl: (q) => `https://www.douban.com/search?q=${encodeURIComponent(q)}`, defaultOn: false },
    ];

    const ENGINE_IDS = new Set(ENGINES.map((e) => e.id));
    const DEFAULT_ENABLED_IDS = ENGINES.filter((e) => e.defaultOn).map((e) => e.id);

    const DEFAULT_CONFIG = {
        enabledIds: DEFAULT_ENABLED_IDS,
        openInNewTab: false,
        collapsed: false,
    };

    function sanitizeConfig(raw) {
        const merged = { ...DEFAULT_CONFIG, ...(raw && typeof raw === 'object' ? raw : {}) };
        const enabledIds = Array.isArray(merged.enabledIds)
            ? Array.from(new Set(merged.enabledIds.filter((id) => ENGINE_IDS.has(id))))
            : DEFAULT_ENABLED_IDS.slice();
        return {
            enabledIds: enabledIds.length > 0 ? enabledIds : DEFAULT_ENABLED_IDS.slice(),
            openInNewTab: Boolean(merged.openInNewTab),
            collapsed: Boolean(merged.collapsed),
        };
    }

    function loadConfig() {
        try {
            if (typeof GM_getValue === 'function') {
                const raw = GM_getValue(STORAGE_KEY, null);
                if (!raw) return sanitizeConfig(null);
                const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
                return sanitizeConfig(parsed);
            }
        } catch {
            // 忽略读取异常
        }
        return sanitizeConfig(null);
    }

    function saveConfig(cfg) {
        try {
            if (typeof GM_setValue === 'function') {
                GM_setValue(STORAGE_KEY, JSON.stringify(sanitizeConfig(cfg)));
            }
        } catch {
            // 忽略写入异常
        }
    }

    let config = loadConfig();

    // ============================================================================
    // 2. 当前搜索引擎识别与搜索词提取
    // ============================================================================
    const SITE_RULES = [
        { id: 'google', hostRe: /(^|\.)google\.com(\.hk)?$|(^|\.)google\.co\.jp$/i, param: 'q', input: 'textarea[name="q"], input[name="q"]' },
        { id: 'bing', hostRe: /(^|\.)bing\.com$/i, param: 'q', input: '#sb_form_q, input[name="q"]' },
        { id: 'baidu', hostRe: /(^|\.)baidu\.com$/i, param: 'wd', altParam: 'word', input: '#kw, input[name="wd"]' },
        { id: 'duckduckgo', hostRe: /(^|\.)duckduckgo\.com$/i, param: 'q', input: '#search_form_input, input[name="q"]' },
        { id: 'github', hostRe: /(^|\.)github\.com$/i, param: 'q', input: 'input[name="q"], #query-builder-test' },
        { id: 'bilibili', hostRe: /^search\.bilibili\.com$/i, param: 'keyword', input: 'input.search-input-el, input[type="text"]' },
        { id: 'zhihu', hostRe: /(^|\.)zhihu\.com$/i, param: 'q', input: 'input[type="search"], input.Input' },
        { id: 'xiaohongshu', hostRe: /(^|\.)xiaohongshu\.com$/i, param: 'keyword', input: '#search-input, input[type="search"]' },
        { id: 'youtube', hostRe: /(^|\.)youtube\.com$/i, param: 'search_query', input: 'input#search, input[name="search_query"]' },
        { id: 'reddit', hostRe: /(^|\.)reddit\.com$/i, param: 'q', input: 'input[name="q"]' },
        { id: 'sogou', hostRe: /(^|\.)sogou\.com$/i, param: 'query', input: '#upquery, input[name="query"]' },
        { id: 'yandex', hostRe: /(^|\.)yandex\.com$/i, param: 'text', input: 'input[name="text"]' },
    ];

    function detectCurrentSite(hostname = window.location.hostname) {
        const host = String(hostname || '').toLowerCase();
        for (let i = 0; i < SITE_RULES.length; i++) {
            if (SITE_RULES[i].hostRe.test(host)) return SITE_RULES[i];
        }
        return null;
    }

    function extractQueryFromUrl(urlStr, siteRule) {
        try {
            const url = new URL(urlStr);
            if (siteRule) {
                const primary = url.searchParams.get(siteRule.param);
                if (primary && primary.trim()) return primary.trim();
                if (siteRule.altParam) {
                    const alt = url.searchParams.get(siteRule.altParam);
                    if (alt && alt.trim()) return alt.trim();
                }
            }
            const fallbackKeys = ['q', 'wd', 'word', 'keyword', 'search_query', 'query', 'text'];
            for (let i = 0; i < fallbackKeys.length; i++) {
                const v = url.searchParams.get(fallbackKeys[i]);
                if (v && v.trim()) return v.trim();
            }
        } catch {
            // 忽略解析异常
        }
        return '';
    }

    function getCurrentQuery() {
        const site = detectCurrentSite();
        const fromUrl = extractQueryFromUrl(window.location.href, site);
        if (fromUrl) return fromUrl;
        if (site && site.input && document.querySelector) {
            const el = document.querySelector(site.input);
            if (el && typeof el.value === 'string' && el.value.trim()) {
                return el.value.trim();
            }
        }
        return '';
    }

    // ============================================================================
    // 3. Shadow DOM 悬浮条与设置弹窗（样式完全隔离，零 innerHTML）
    // ============================================================================
    const BAR_CSS = `
        :host {
            all: initial;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", sans-serif;
        }
        .sej-bar {
            position: fixed;
            left: 50%;
            bottom: 16px;
            transform: translateX(-50%);
            z-index: 2147483645;
            display: flex;
            align-items: center;
            gap: 4px;
            padding: 5px 8px;
            max-width: calc(100vw - 24px);
            overflow-x: auto;
            scrollbar-width: none;
            background: rgba(255, 255, 255, 0.90);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            border: 1px solid rgba(15, 23, 42, 0.10);
            border-radius: 999px;
            box-shadow: 0 8px 28px rgba(15, 23, 42, 0.12);
            color: #0f172a;
            box-sizing: border-box;
        }
        .sej-bar::-webkit-scrollbar { display: none; }
        .sej-item {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            padding: 4px 10px;
            border-radius: 999px;
            font-size: 12.5px;
            font-weight: 500;
            line-height: 1.3;
            color: #334155;
            text-decoration: none;
            white-space: nowrap;
            cursor: pointer;
            border: none;
            background: transparent;
            transition: background-color 0.15s ease, color 0.15s ease;
        }
        .sej-item:hover {
            background: rgba(37, 99, 235, 0.10);
            color: #2563eb;
        }
        .sej-item.is-current {
            background: #2563eb;
            color: #ffffff;
            cursor: default;
        }
        .sej-divider {
            width: 1px;
            height: 14px;
            background: rgba(15, 23, 42, 0.12);
            margin: 0 2px;
            flex-shrink: 0;
        }
        .sej-icon-btn {
            display: inline-flex;
            align-items: center;
            justify-content: center;
            width: 24px;
            height: 24px;
            border-radius: 50%;
            border: none;
            background: transparent;
            color: #64748b;
            font-size: 13px;
            cursor: pointer;
            flex-shrink: 0;
        }
        .sej-icon-btn:hover {
            background: rgba(15, 23, 42, 0.08);
            color: #0f172a;
        }
        .sej-fab {
            position: fixed;
            right: 16px;
            bottom: 16px;
            z-index: 2147483645;
            width: 36px;
            height: 36px;
            border-radius: 50%;
            border: 1px solid rgba(15, 23, 42, 0.12);
            background: rgba(255, 255, 255, 0.92);
            backdrop-filter: blur(10px);
            box-shadow: 0 6px 20px rgba(15, 23, 42, 0.14);
            color: #2563eb;
            font-size: 15px;
            cursor: pointer;
            display: inline-flex;
            align-items: center;
            justify-content: center;
        }
        .sej-modal-backdrop {
            position: fixed;
            inset: 0;
            z-index: 2147483646;
            background: rgba(15, 23, 42, 0.45);
            backdrop-filter: blur(4px);
            display: flex;
            align-items: center;
            justify-content: center;
        }
        .sej-modal {
            width: min(400px, calc(100vw - 32px));
            background: #ffffff;
            color: #0f172a;
            border-radius: 14px;
            padding: 18px 20px;
            box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
            font-size: 13.5px;
            box-sizing: border-box;
        }
        .sej-modal h3 {
            margin: 0 0 12px;
            font-size: 16px;
            font-weight: 600;
        }
        .sej-grid {
            display: grid;
            grid-template-columns: repeat(3, 1fr);
            gap: 8px;
            margin-bottom: 14px;
        }
        .sej-chip {
            display: flex;
            align-items: center;
            gap: 6px;
            padding: 7px 9px;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            cursor: pointer;
            font-size: 13px;
            user-select: none;
        }
        .sej-chip input {
            margin: 0;
            accent-color: #2563eb;
            cursor: pointer;
        }
        .sej-row {
            display: flex;
            align-items: center;
            gap: 8px;
            padding: 8px 10px;
            border: 1px solid #e2e8f0;
            border-radius: 8px;
            margin-bottom: 14px;
            cursor: pointer;
        }
        .sej-row input {
            margin: 0;
            accent-color: #2563eb;
        }
        .sej-actions {
            display: flex;
            justify-content: flex-end;
            gap: 8px;
        }
        .sej-btn {
            border: none;
            border-radius: 8px;
            padding: 7px 14px;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
        }
        .sej-btn-cancel { background: #f1f5f9; color: #334155; }
        .sej-btn-save { background: #2563eb; color: #ffffff; }

        @media (prefers-color-scheme: dark) {
            .sej-bar, .sej-fab {
                background: rgba(30, 41, 59, 0.90);
                border-color: rgba(148, 163, 184, 0.22);
                color: #f1f5f9;
            }
            .sej-item { color: #cbd5e1; }
            .sej-item:hover { background: rgba(96, 165, 250, 0.16); color: #60a5fa; }
            .sej-divider { background: rgba(148, 163, 184, 0.25); }
            .sej-icon-btn { color: #94a3b8; }
            .sej-icon-btn:hover { background: rgba(148, 163, 184, 0.16); color: #f8fafc; }
            .sej-modal { background: #1e293b; color: #f1f5f9; border: 1px solid #334155; }
            .sej-chip, .sej-row { border-color: #334155; }
            .sej-btn-cancel { background: #334155; color: #e2e8f0; }
        }
    `;

    let shadowRoot = null;

    function ensureShadowRoot() {
        if (shadowRoot) return shadowRoot;
        let host = document.getElementById(HOST_ID);
        if (!host) {
            host = document.createElement('div');
            host.id = HOST_ID;
            document.documentElement.appendChild(host);
        }
        shadowRoot = host.shadowRoot || host.attachShadow({ mode: 'open' });
        const style = document.createElement('style');
        style.textContent = BAR_CSS;
        shadowRoot.appendChild(style);
        return shadowRoot;
    }

    function clearShadowUi() {
        if (!shadowRoot) return;
        const nodes = shadowRoot.querySelectorAll('.sej-bar, .sej-fab, .sej-modal-backdrop');
        for (let i = 0; i < nodes.length; i++) nodes[i].remove();
    }

    function openSettingsModal() {
        const root = ensureShadowRoot();
        const existing = root.querySelector('.sej-modal-backdrop');
        if (existing) existing.remove();

        const draft = sanitizeConfig(config);

        const backdrop = document.createElement('div');
        backdrop.className = 'sej-modal-backdrop';

        const modal = document.createElement('div');
        modal.className = 'sej-modal';

        const h3 = document.createElement('h3');
        h3.textContent = '搜索引擎快捷跳转 · 设置';
        modal.appendChild(h3);

        const grid = document.createElement('div');
        grid.className = 'sej-grid';

        const selectedSet = new Set(draft.enabledIds);
        for (let i = 0; i < ENGINES.length; i++) {
            const eng = ENGINES[i];
            const label = document.createElement('label');
            label.className = 'sej-chip';

            const cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = selectedSet.has(eng.id);
            cb.addEventListener('change', () => {
                if (cb.checked) selectedSet.add(eng.id);
                else selectedSet.delete(eng.id);
            });

            const span = document.createElement('span');
            span.textContent = eng.name;

            label.appendChild(cb);
            label.appendChild(span);
            grid.appendChild(label);
        }
        modal.appendChild(grid);

        const newTabRow = document.createElement('label');
        newTabRow.className = 'sej-row';
        const ntCb = document.createElement('input');
        ntCb.type = 'checkbox';
        ntCb.checked = draft.openInNewTab;
        ntCb.addEventListener('change', () => { draft.openInNewTab = ntCb.checked; });
        const ntText = document.createElement('span');
        ntText.textContent = '默认在新标签页打开（不勾选则在当前页直接切换）';
        newTabRow.appendChild(ntCb);
        newTabRow.appendChild(ntText);
        modal.appendChild(newTabRow);

        const actions = document.createElement('div');
        actions.className = 'sej-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'sej-btn sej-btn-cancel';
        cancelBtn.textContent = '取消';
        cancelBtn.addEventListener('click', () => backdrop.remove());

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'sej-btn sej-btn-save';
        saveBtn.textContent = '保存并生效';
        saveBtn.addEventListener('click', () => {
            draft.enabledIds = ENGINES.map((e) => e.id).filter((id) => selectedSet.has(id));
            config = sanitizeConfig(draft);
            saveConfig(config);
            backdrop.remove();
            renderBar();
        });

        actions.appendChild(cancelBtn);
        actions.appendChild(saveBtn);
        modal.appendChild(actions);

        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) backdrop.remove();
        });
        backdrop.appendChild(modal);
        root.appendChild(backdrop);
    }

    function renderBar() {
        const query = getCurrentQuery();
        clearShadowUi();
        if (!query) return;

        const root = ensureShadowRoot();
        if (config.collapsed) {
            const fab = document.createElement('button');
            fab.type = 'button';
            fab.className = 'sej-fab';
            fab.title = '展开搜索引擎快捷跳转';
            fab.textContent = '🔍';
            fab.addEventListener('click', () => {
                config.collapsed = false;
                saveConfig(config);
                renderBar();
            });
            root.appendChild(fab);
            return;
        }

        const currentSite = detectCurrentSite();
        const currentId = currentSite ? currentSite.id : '';

        const bar = document.createElement('div');
        bar.className = 'sej-bar';

        const enabledSet = new Set(config.enabledIds);
        for (let i = 0; i < ENGINES.length; i++) {
            const eng = ENGINES[i];
            if (!enabledSet.has(eng.id)) continue;

            if (eng.id === currentId) {
                const span = document.createElement('span');
                span.className = 'sej-item is-current';
                span.textContent = eng.name;
                bar.appendChild(span);
                continue;
            }

            const a = document.createElement('a');
            a.className = 'sej-item';
            a.textContent = eng.name;
            a.href = eng.buildUrl(query);
            if (config.openInNewTab) {
                a.target = '_blank';
                a.rel = 'noopener noreferrer';
            }
            a.addEventListener('click', () => {
                // 点击前实时刷新一次搜索词，避免用户在输入框改了词还没回车
                const latest = getCurrentQuery();
                if (latest) a.href = eng.buildUrl(latest);
            });
            bar.appendChild(a);
        }

        const div = document.createElement('span');
        div.className = 'sej-divider';
        bar.appendChild(div);

        const setBtn = document.createElement('button');
        setBtn.type = 'button';
        setBtn.className = 'sej-icon-btn';
        setBtn.title = '设置搜索引擎与打开方式';
        setBtn.textContent = '⚙️';
        setBtn.addEventListener('click', openSettingsModal);
        bar.appendChild(setBtn);

        const closeBtn = document.createElement('button');
        closeBtn.type = 'button';
        closeBtn.className = 'sej-icon-btn';
        closeBtn.title = '收起到右下角';
        closeBtn.textContent = '×';
        closeBtn.addEventListener('click', () => {
            config.collapsed = true;
            saveConfig(config);
            renderBar();
        });
        bar.appendChild(closeBtn);

        root.appendChild(bar);
    }

    function hookHistoryChanges() {
        let lastHref = window.location.href;
        const onChange = () => {
            if (window.location.href === lastHref) return;
            lastHref = window.location.href;
            setTimeout(renderBar, 150);
        };
        const origPush = history.pushState;
        const origReplace = history.replaceState;
        history.pushState = function (...args) {
            const ret = origPush.apply(this, args);
            onChange();
            return ret;
        };
        history.replaceState = function (...args) {
            const ret = origReplace.apply(this, args);
            onChange();
            return ret;
        };
        window.addEventListener('popstate', onChange);
        window.addEventListener('hashchange', onChange);
    }

    function init() {
        if (typeof GM_registerMenuCommand === 'function') {
            GM_registerMenuCommand('⚙️ 设置搜索引擎快捷跳转', openSettingsModal);
        }
        renderBar();
        hookHistoryChanges();
    }

    if (typeof window !== 'undefined' && window.__SEJ_TEST_HOOK__) {
        window.__SEJ_TEST_HOOK__({
            ENGINES,
            detectCurrentSite,
            extractQueryFromUrl,
            sanitizeConfig,
        });
    } else {
        init();
    }
})();
