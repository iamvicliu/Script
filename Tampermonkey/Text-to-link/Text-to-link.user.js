// ==UserScript==
// @name         网页纯文本转链接 (清爽安全版)
// @namespace    https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Text-to-link
// @version      1.0.0
// @updated      2026-12-06
// @description  自动把网页中不可点击的纯文本网址（http/https/www/常见裸域名）变成可点击链接；默认不碰邮箱且自动避开隐私打码区域，支持按需开启邮箱/磁力链接、三种外观风格与按站点暂停。
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Text-to-link
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Text-to-link/Text-to-link.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Text-to-link/Text-to-link.user.js
// @match        *://*/*
// @grant        GM_addStyle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_unregisterMenuCommand
// @run-at       document-idle
// ==/UserScript==

(function () {
    'use strict';

    // ============================================================================
    // 1. 配置管理
    // ============================================================================
    const STORAGE_KEY = 'ttl_config_v1';
    const VALID_STYLES = new Set(['subtle', 'classic', 'minimal']);

    const DEFAULT_CONFIG = {
        enableUrl: true,
        enableEmail: false,
        enableDownload: false,
        styleMode: 'subtle',
        openInNewTab: true,
        pausedHosts: [],
    };

    function sanitizeConfig(raw) {
        const merged = { ...DEFAULT_CONFIG, ...(raw && typeof raw === 'object' ? raw : {}) };
        const styleMode = VALID_STYLES.has(merged.styleMode) ? merged.styleMode : 'subtle';
        return {
            enableUrl: Boolean(merged.enableUrl),
            enableEmail: Boolean(merged.enableEmail),
            enableDownload: Boolean(merged.enableDownload),
            styleMode,
            openInNewTab: Boolean(merged.openInNewTab),
            pausedHosts: Array.isArray(merged.pausedHosts)
                ? Array.from(new Set(merged.pausedHosts.map((h) => String(h || '').trim().toLowerCase()).filter(Boolean)))
                : [],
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
            // 忽略读取异常，回退默认配置
        }
        return sanitizeConfig(null);
    }

    function saveConfig(cfg) {
        try {
            if (typeof GM_setValue === 'function') {
                GM_setValue(STORAGE_KEY, JSON.stringify(sanitizeConfig(cfg)));
            }
        } catch {
            // 忽略存储异常
        }
    }

    let config = loadConfig();

    function getCurrentHost() {
        return (window.location && window.location.hostname ? window.location.hostname : '').toLowerCase();
    }

    function isHostPaused(cfg = config) {
        const host = getCurrentHost();
        if (!host) return false;
        return cfg.pausedHosts.includes(host);
    }

    // ============================================================================
    // 2. 纯文本匹配引擎（零 innerHTML，严格防误伤）
    // ============================================================================
    const ALLOWED_SECOND_LEVEL_TLDS = new Set([
        'com.cn', 'org.cn', 'net.cn', 'edu.cn', 'gov.cn',
        'co.uk', 'co.jp', 'com.hk', 'com.tw',
    ]);

    const ALLOWED_TLDS = new Set([
        'com', 'cn', 'net', 'org', 'io', 'dev', 'app', 'ai', 'me', 'co', 'cc', 'tv',
        'top', 'xyz', 'vip', 'info', 'gov', 'edu', 'uk', 'jp', 'de', 'fr', 'hk', 'tw',
        'sg', 'us', 'ca', 'au', 'ru', 'kr', 'eu', 'gg', 'fm', 'im', 'ly', 'to', 'vc',
        'pro', 'site', 'online', 'store', 'tech', 'cloud', 'wiki', 'news', 'blog',
        'club', 'work', 'link', 'page', 'run', 'fun', 'live', 'life', 'space', 'world',
        'studio', 'design', 'digital', 'agency', 'network', 'systems', 'solutions',
        'services', 'support', 'shop', 'bank', 'pay',
    ]);

    // 可能与常见文件名后缀冲突的短域名后缀（无路径且单主干时需避开常见文件名）
    const AMBIGUOUS_FILE_TLDS = new Set([
        'ai', 'io', 'app', 'dev', 'pro', 'run', 'top', 'page', 'work', 'link',
    ]);

    const COMMON_FILE_BASENAMES = new Set([
        'logo', 'icon', 'design', 'main', 'test', 'app', 'index', 'config', 'build',
        'dist', 'out', 'demo', 'sample', 'banner', 'poster', 'avatar', 'cover',
        'vector', 'art', 'sketch', 'layout', 'draft', 'backup', 'export', 'temp',
    ]);

    const EMAIL_RE = /([A-Za-z0-9][A-Za-z0-9._%+-]{0,63}@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+)/g;
    const HTTP_URL_RE = /https?:\/\/[^\s<>"'`\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+/gi;
    const WWW_URL_RE = /www\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+(?::\d{1,5})?(?:[/?#][^\s<>"'`\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]*)?/gi;
    const BARE_DOMAIN_RE = /(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+(?:com\.cn|org\.cn|net\.cn|edu\.cn|gov\.cn|co\.uk|co\.jp|com\.hk|com\.tw|[A-Za-z]{2,12})(?::\d{1,5})?(?:[/?#][^\s<>"'`\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]*)?/gi;
    const MAGNET_RE = /magnet:\?xt=urn:[A-Za-z0-9:._-]+(?:&[^\s<>"'`\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+)*/gi;
    const ED2K_RE = /ed2k:\/\/\|file\|[^\s<>"'`\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]+/gi;
    const THUNDER_RE = /thunder:\/\/[A-Za-z0-9+/=_-]+/gi;

    const TRAILING_PUNCT_RE = /[.,;:!?'。，、；：！？》」』】’”]+$/;
    const PAIRING_CLOSERS = { ')': '(', ']': '[', '}': '{' };

    function trimTrailingPunctuation(raw) {
        let s = raw;
        while (s.length > 0) {
            const before = s;
            s = s.replace(TRAILING_PUNCT_RE, '');
            const lastChar = s.charAt(s.length - 1);
            if (PAIRING_CLOSERS[lastChar]) {
                const opener = PAIRING_CLOSERS[lastChar];
                let balance = 0;
                for (let i = 0; i < s.length; i++) {
                    if (s[i] === opener) balance++;
                    else if (s[i] === lastChar) balance--;
                }
                if (balance < 0) {
                    s = s.slice(0, -1);
                }
            }
            if (s === before) break;
        }
        return s;
    }

    function isWordLikeChar(ch) {
        return Boolean(ch && /[A-Za-z0-9@./_:-]/.test(ch));
    }

    function isSafeHref(href) {
        if (!href || typeof href !== 'string') return false;
        const lower = href.trim().toLowerCase();
        return (
            lower.startsWith('http://') ||
            lower.startsWith('https://') ||
            lower.startsWith('mailto:') ||
            lower.startsWith('magnet:?') ||
            lower.startsWith('ed2k://') ||
            lower.startsWith('thunder://')
        );
    }

    function hasOverlap(start, end, ranges) {
        for (let i = 0; i < ranges.length; i++) {
            const r = ranges[i];
            if (start < r.end && end > r.start) return true;
        }
        return false;
    }

    function findLinkMatches(text, cfg = config) {
        if (!text || text.length < 4) return [];
        if (!cfg.enableUrl && !cfg.enableEmail && !cfg.enableDownload) return [];

        const candidates = [];
        const excludedRanges = [];

        // 1. 识别所有邮箱：开启时加入候选，关闭时记入排除区间以防裸域名误拆
        EMAIL_RE.lastIndex = 0;
        let m;
        while ((m = EMAIL_RE.exec(text)) !== null) {
            const raw = m[1];
            const start = m.index;
            const end = start + raw.length;
            const prev = start > 0 ? text[start - 1] : '';
            const next = end < text.length ? text[end] : '';
            if (isWordLikeChar(prev) || (next && /[A-Za-z0-9@.]/.test(next))) continue;
            const lastDot = raw.lastIndexOf('.');
            const tld = lastDot >= 0 ? raw.slice(lastDot + 1) : '';
            if (!/^[A-Za-z]{2,24}$/.test(tld)) continue;

            if (cfg.enableEmail) {
                candidates.push({
                    start,
                    end,
                    text: raw,
                    href: `mailto:${raw}`,
                    kind: 'email',
                    priority: 3,
                });
            } else {
                excludedRanges.push({ start, end });
            }
        }

        // 2. 完整 http/https URL
        if (cfg.enableUrl) {
            HTTP_URL_RE.lastIndex = 0;
            while ((m = HTTP_URL_RE.exec(text)) !== null) {
                const cleaned = trimTrailingPunctuation(m[0]);
                if (cleaned.length <= 10) continue;
                const restAfterProtocol = cleaned.replace(/^https?:\/\//i, '');
                if (!restAfterProtocol || restAfterProtocol.startsWith('/')) continue;
                if (!isSafeHref(cleaned)) continue;
                candidates.push({
                    start: m.index,
                    end: m.index + cleaned.length,
                    text: cleaned,
                    href: cleaned,
                    kind: 'url',
                    priority: 1,
                });
            }
        }

        // 3. 磁力与下载链接
        if (cfg.enableDownload) {
            const dlPatterns = [MAGNET_RE, ED2K_RE, THUNDER_RE];
            for (const re of dlPatterns) {
                re.lastIndex = 0;
                while ((m = re.exec(text)) !== null) {
                    const cleaned = trimTrailingPunctuation(m[0]);
                    if (cleaned.length < 12 || !isSafeHref(cleaned)) continue;
                    candidates.push({
                        start: m.index,
                        end: m.index + cleaned.length,
                        text: cleaned,
                        href: cleaned,
                        kind: 'download',
                        priority: 2,
                    });
                }
            }
        }

        // 4. www. 开头网址
        if (cfg.enableUrl) {
            WWW_URL_RE.lastIndex = 0;
            while ((m = WWW_URL_RE.exec(text)) !== null) {
                const start = m.index;
                const prev = start > 0 ? text[start - 1] : '';
                if (isWordLikeChar(prev)) continue;
                const cleaned = trimTrailingPunctuation(m[0]);
                if (cleaned.length < 7) continue;
                const href = `https://${cleaned}`;
                if (!isSafeHref(href)) continue;
                candidates.push({
                    start,
                    end: start + cleaned.length,
                    text: cleaned,
                    href,
                    kind: 'url',
                    priority: 4,
                });
            }

            // 5. 常见裸域名
            BARE_DOMAIN_RE.lastIndex = 0;
            while ((m = BARE_DOMAIN_RE.exec(text)) !== null) {
                const start = m.index;
                const prev = start > 0 ? text[start - 1] : '';
                if (isWordLikeChar(prev)) continue;

                const cleaned = trimTrailingPunctuation(m[0]);
                if (cleaned.length < 4) continue;

                const end = start + cleaned.length;
                const next = end < text.length ? text[end] : '';
                if (next && /[A-Za-z0-9@_]/.test(next)) continue;

                const hostPart = cleaned.split(/[/?#:]/, 1)[0].toLowerCase();
                if (!hostPart || hostPart.startsWith('www.')) continue;
                if (!/[a-z]/.test(hostPart)) continue;

                const labels = hostPart.split('.');
                if (labels.length < 2) continue;

                let tldMatched = false;
                let tld = labels[labels.length - 1];
                if (labels.length >= 3) {
                    const lastTwo = `${labels[labels.length - 2]}.${labels[labels.length - 1]}`;
                    if (ALLOWED_SECOND_LEVEL_TLDS.has(lastTwo)) {
                        tldMatched = true;
                        tld = lastTwo;
                    }
                }
                if (!tldMatched) {
                    if (!ALLOWED_TLDS.has(tld)) continue;
                }

                // 排除如 logo.ai / main.app 这类常见两段式文件名误判
                const hasExtraTail = cleaned.length > hostPart.length;
                if (!hasExtraTail && labels.length === 2 && AMBIGUOUS_FILE_TLDS.has(tld)) {
                    if (COMMON_FILE_BASENAMES.has(labels[0])) continue;
                }

                const href = `https://${cleaned}`;
                if (!isSafeHref(href)) continue;
                candidates.push({
                    start,
                    end,
                    text: cleaned,
                    href,
                    kind: 'url',
                    priority: 5,
                });
            }
        }

        if (candidates.length === 0) return [];

        candidates.sort((a, b) => a.priority - b.priority || a.start - b.start || (b.end - b.start) - (a.end - a.start));

        const accepted = [];
        for (let i = 0; i < candidates.length; i++) {
            const c = candidates[i];
            if (hasOverlap(c.start, c.end, excludedRanges)) continue;
            if (hasOverlap(c.start, c.end, accepted)) continue;
            accepted.push(c);
        }

        accepted.sort((a, b) => a.start - b.start);
        return accepted;
    }

    // ============================================================================
    // 3. 安全 DOM 扫描与无痕还原
    // ============================================================================
    const SKIP_TAGS = new Set([
        'A', 'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT', 'OPTION',
        'BUTTON', 'CODE', 'PRE', 'KBD', 'SAMP', 'SVG', 'CANVAS', 'IFRAME', 'OBJECT',
        'EMBED', 'HEAD', 'TITLE', 'META', 'LINK', 'AUDIO', 'VIDEO', 'IMG', 'MAP',
        'AREA', 'TEMPLATE',
    ]);

    const SKIP_ANCESTOR_SELECTOR = [
        'a', 'code', 'pre', 'textarea', 'input', 'select', 'button',
        '[contenteditable="true"]', '[contenteditable=""]',
        '.CodeMirror', '.cm-editor', '.monaco-editor', '.ace_editor', '.ProseMirror',
        // 避开网页隐私打码助手（Page-privacy-mask）的所有节点
        '[data-ppm-wrapper]', '[data-ppm-masked]', '.ppm-wrapper', '.ppm-text', '.ppm-eye', '.ppm-config-backdrop',
        // 避开本脚本自身节点
        '[data-ttl-link]', '.ttl-config-backdrop', '.ttl-toast',
    ].join(',');

    function shouldSkipElement(el) {
        if (!el || el.nodeType !== 1) return false;
        if (SKIP_TAGS.has(el.tagName)) return true;
        if (el.isContentEditable) return true;
        if (typeof el.closest === 'function' && el.closest(SKIP_ANCESTOR_SELECTOR)) {
            return true;
        }
        return false;
    }

    function shouldSkipTextNode(textNode) {
        if (!textNode || textNode.nodeType !== 3) return true;
        const val = textNode.nodeValue;
        if (!val || val.length < 4) return true;
        const parent = textNode.parentNode;
        if (!parent || parent.nodeType !== 1) return true;
        return shouldSkipElement(parent);
    }

    let isApplying = false;

    function createLinkElement(match, cfg) {
        const a = document.createElement('a');
        a.setAttribute('data-ttl-link', '1');
        a.setAttribute('data-ttl-kind', match.kind);
        a.setAttribute('href', match.href);
        a.textContent = match.text;
        if (match.kind === 'url' && cfg.openInNewTab) {
            a.setAttribute('target', '_blank');
            a.setAttribute('rel', 'noopener noreferrer');
        }
        return a;
    }

    function processTextNode(textNode, cfg = config) {
        if (shouldSkipTextNode(textNode)) return 0;
        const text = textNode.nodeValue;
        const matches = findLinkMatches(text, cfg);
        if (matches.length === 0) return 0;

        const parent = textNode.parentNode;
        if (!parent) return 0;

        const frag = document.createDocumentFragment();
        let cursor = 0;
        for (let i = 0; i < matches.length; i++) {
            const match = matches[i];
            if (match.start > cursor) {
                frag.appendChild(document.createTextNode(text.slice(cursor, match.start)));
            }
            frag.appendChild(createLinkElement(match, cfg));
            cursor = match.end;
        }
        if (cursor < text.length) {
            frag.appendChild(document.createTextNode(text.slice(cursor)));
        }

        parent.replaceChild(frag, textNode);
        return matches.length;
    }

    function collectTextNodes(root) {
        const nodes = [];
        if (!root) return nodes;
        if (root.nodeType === 3) {
            if (!shouldSkipTextNode(root)) nodes.push(root);
            return nodes;
        }
        if (root.nodeType !== 1 || shouldSkipElement(root)) return nodes;

        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
            acceptNode(node) {
                return shouldSkipTextNode(node) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
            },
        });

        let current;
        while ((current = walker.nextNode())) {
            nodes.push(current);
        }
        return nodes;
    }

    function scanRoot(root = document.body, cfg = config) {
        if (!root || isHostPaused(cfg)) return 0;
        const nodes = collectTextNodes(root);
        if (nodes.length === 0) return 0;

        let count = 0;
        isApplying = true;
        try {
            for (let i = 0; i < nodes.length; i++) {
                const node = nodes[i];
                if (node.parentNode) {
                    count += processTextNode(node, cfg);
                }
            }
        } finally {
            isApplying = false;
        }
        return count;
    }

    function unwrapAllLinks(root = document.body) {
        if (!root || typeof root.querySelectorAll !== 'function') return 0;
        const links = root.querySelectorAll('a[data-ttl-link="1"]');
        if (links.length === 0) return 0;

        const parentsToNormalize = new Set();
        isApplying = true;
        try {
            for (let i = 0; i < links.length; i++) {
                const a = links[i];
                const parent = a.parentNode;
                if (!parent) continue;
                parent.replaceChild(document.createTextNode(a.textContent || ''), a);
                parentsToNormalize.add(parent);
            }
            parentsToNormalize.forEach((p) => {
                if (typeof p.normalize === 'function') {
                    p.normalize();
                }
            });
        } finally {
            isApplying = false;
        }
        return links.length;
    }

    // ============================================================================
    // 4. 样式注入与主题切换
    // ============================================================================
    function applyStyleMode(mode = config.styleMode) {
        if (document.documentElement) {
            document.documentElement.setAttribute('data-ttl-style', VALID_STYLES.has(mode) ? mode : 'subtle');
        }
    }

    function injectStyles() {
        const css = `
            /* 三种链接外观风格 */
            html[data-ttl-style="subtle"] a[data-ttl-link="1"] {
                color: inherit;
                text-decoration: underline dotted rgba(59, 130, 246, 0.55);
                text-underline-offset: 3px;
                text-decoration-thickness: 1.5px;
                transition: color 0.15s ease, text-decoration-color 0.15s ease;
                cursor: pointer;
            }
            html[data-ttl-style="subtle"] a[data-ttl-link="1"]:hover {
                color: #2563eb;
                text-decoration: underline solid #2563eb;
            }
            html[data-ttl-style="subtle"] a[data-ttl-link="1"]:hover::after {
                content: " ↗";
                font-size: 0.78em;
                opacity: 0.78;
                display: inline-block;
                text-decoration: none;
            }

            html[data-ttl-style="classic"] a[data-ttl-link="1"] {
                color: #2563eb;
                text-decoration: underline;
                text-underline-offset: 2px;
                cursor: pointer;
            }
            html[data-ttl-style="classic"] a[data-ttl-link="1"]:hover {
                color: #1d4ed8;
            }

            html[data-ttl-style="minimal"] a[data-ttl-link="1"] {
                color: inherit;
                text-decoration: none;
                cursor: pointer;
            }
            html[data-ttl-style="minimal"] a[data-ttl-link="1"]:hover {
                text-decoration: underline dotted rgba(59, 130, 246, 0.75);
                text-underline-offset: 3px;
            }

            @media (prefers-color-scheme: dark) {
                html[data-ttl-style="subtle"] a[data-ttl-link="1"] {
                    text-decoration-color: rgba(96, 165, 250, 0.6);
                }
                html[data-ttl-style="subtle"] a[data-ttl-link="1"]:hover {
                    color: #60a5fa;
                    text-decoration-color: #60a5fa;
                }
                html[data-ttl-style="classic"] a[data-ttl-link="1"] {
                    color: #60a5fa;
                }
                html[data-ttl-style="classic"] a[data-ttl-link="1"]:hover {
                    color: #93c5fd;
                }
            }

            /* 设置弹窗与轻提示 */
            .ttl-config-backdrop {
                position: fixed;
                inset: 0;
                z-index: 2147483646;
                background: rgba(15, 23, 42, 0.45);
                backdrop-filter: blur(4px);
                display: flex;
                align-items: center;
                justify-content: center;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            }
            .ttl-config-panel {
                width: min(440px, calc(100vw - 32px));
                background: #ffffff;
                color: #0f172a;
                border-radius: 14px;
                box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
                padding: 20px 22px;
                font-size: 14px;
                line-height: 1.5;
                box-sizing: border-box;
            }
            .ttl-config-panel h3 {
                margin: 0 0 4px;
                font-size: 17px;
                font-weight: 600;
            }
            .ttl-site-note {
                margin: 0 0 14px;
                font-size: 12px;
                color: #64748b;
            }
            .ttl-section-title {
                margin: 14px 0 8px;
                font-size: 12px;
                font-weight: 600;
                color: #475569;
                letter-spacing: 0.02em;
            }
            .ttl-option-list {
                display: flex;
                flex-direction: column;
                gap: 8px;
            }
            .ttl-option-row {
                display: flex;
                align-items: flex-start;
                gap: 10px;
                padding: 9px 11px;
                border: 1px solid #e2e8f0;
                border-radius: 10px;
                cursor: pointer;
                transition: border-color 0.15s ease, background 0.15s ease;
            }
            .ttl-option-row:hover {
                border-color: #93c5fd;
                background: #f8fafc;
            }
            .ttl-option-row input {
                margin: 3px 0 0;
                accent-color: #2563eb;
                cursor: pointer;
            }
            .ttl-option-main {
                flex: 1;
                min-width: 0;
            }
            .ttl-option-label {
                font-weight: 500;
                display: block;
            }
            .ttl-option-desc {
                font-size: 12px;
                color: #64748b;
                display: block;
                margin-top: 2px;
            }
            .ttl-preview-subtle {
                text-decoration: underline dotted rgba(59, 130, 246, 0.65);
                text-underline-offset: 3px;
            }
            .ttl-preview-classic {
                color: #2563eb;
                text-decoration: underline;
            }
            .ttl-preview-minimal {
                color: inherit;
                text-decoration: none;
            }
            .ttl-actions {
                display: flex;
                justify-content: flex-end;
                gap: 10px;
                margin-top: 18px;
            }
            .ttl-btn {
                border: none;
                border-radius: 8px;
                padding: 8px 15px;
                font-size: 13px;
                font-weight: 500;
                cursor: pointer;
            }
            .ttl-btn-secondary {
                background: #f1f5f9;
                color: #334155;
            }
            .ttl-btn-secondary:hover {
                background: #e2e8f0;
            }
            .ttl-btn-primary {
                background: #2563eb;
                color: #ffffff;
            }
            .ttl-btn-primary:hover {
                background: #1d4ed8;
            }
            .ttl-toast {
                position: fixed;
                right: 20px;
                bottom: 20px;
                z-index: 2147483647;
                background: rgba(15, 23, 42, 0.92);
                color: #f8fafc;
                padding: 9px 14px;
                border-radius: 9px;
                font-size: 13px;
                font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
                box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25);
                pointer-events: none;
            }

            @media (prefers-color-scheme: dark) {
                .ttl-config-panel {
                    background: #1e293b;
                    color: #f1f5f9;
                    border: 1px solid #334155;
                }
                .ttl-site-note, .ttl-option-desc {
                    color: #94a3b8;
                }
                .ttl-section-title {
                    color: #cbd5e1;
                }
                .ttl-option-row {
                    border-color: #334155;
                }
                .ttl-option-row:hover {
                    border-color: #60a5fa;
                    background: #0f172a;
                }
                .ttl-preview-classic {
                    color: #60a5fa;
                }
                .ttl-btn-secondary {
                    background: #334155;
                    color: #e2e8f0;
                }
                .ttl-btn-secondary:hover {
                    background: #475569;
                }
            }
        `;
        if (typeof GM_addStyle === 'function') {
            GM_addStyle(css);
        } else if (document.head) {
            const style = document.createElement('style');
            style.textContent = css;
            document.head.appendChild(style);
        }
    }

    function showToast(message) {
        if (!document.body) return;
        const existing = document.querySelector('.ttl-toast');
        if (existing) existing.remove();
        const toast = document.createElement('div');
        toast.className = 'ttl-toast';
        toast.textContent = message;
        document.body.appendChild(toast);
        setTimeout(() => {
            toast.remove();
        }, 2200);
    }

    // ============================================================================
    // 5. 动态页面监听与菜单管理
    // ============================================================================
    const pendingRoots = new Set();
    let flushTimer = null;
    let observerStarted = false;

    function scheduleFlush() {
        if (flushTimer) return;
        flushTimer = setTimeout(() => {
            flushTimer = null;
            if (isHostPaused()) {
                pendingRoots.clear();
                return;
            }
            const roots = Array.from(pendingRoots);
            pendingRoots.clear();
            for (let i = 0; i < roots.length; i++) {
                scanRoot(roots[i], config);
            }
        }, 120);
    }

    const observer = new MutationObserver((mutations) => {
        if (isApplying || isHostPaused()) return;
        let hasWork = false;
        for (let i = 0; i < mutations.length; i++) {
            const m = mutations[i];
            if (m.type === 'childList' && m.addedNodes && m.addedNodes.length) {
                for (let j = 0; j < m.addedNodes.length; j++) {
                    const n = m.addedNodes[j];
                    if (n.nodeType === 1 && shouldSkipElement(n)) continue;
                    pendingRoots.add(n);
                    hasWork = true;
                }
            }
        }
        if (hasWork) scheduleFlush();
    });

    function startObserver() {
        if (observerStarted || !document.body) return;
        observer.observe(document.body, { childList: true, subtree: true });
        observerStarted = true;
    }

    function stopObserver() {
        if (!observerStarted) return;
        observer.disconnect();
        pendingRoots.clear();
        if (flushTimer) {
            clearTimeout(flushTimer);
            flushTimer = null;
        }
        observerStarted = false;
    }

    let menuIds = [];

    function registerMenus() {
        if (typeof GM_registerMenuCommand !== 'function') return;
        if (typeof GM_unregisterMenuCommand === 'function') {
            for (let i = 0; i < menuIds.length; i++) {
                try {
                    GM_unregisterMenuCommand(menuIds[i]);
                } catch {
                    // 忽略注销失败
                }
            }
        }
        menuIds = [];

        const paused = isHostPaused();
        const addMenu = (label, fn) => {
            const id = GM_registerMenuCommand(label, fn);
            if (id !== undefined) menuIds.push(id);
        };

        addMenu('🔄 重新扫描当前页', () => {
            if (isHostPaused()) {
                showToast('当前网站已暂停转换，请先恢复后再扫描');
                return;
            }
            const count = scanRoot(document.body, config);
            showToast(count > 0 ? `已转换 ${count} 处纯文本链接` : '当前页没有新增可转换的链接');
        });

        addMenu('🧹 临时还原当前页链接', () => {
            const count = unwrapAllLinks(document.body);
            showToast(count > 0 ? `已还原 ${count} 处链接` : '当前页暂无已转换的链接');
        });

        addMenu(paused ? '▶️ 恢复本站转换' : '⏸️ 暂停本站转换', () => {
            togglePauseCurrentHost();
        });

        addMenu('⚙️ 设置与样式', () => {
            openConfigModal();
        });
    }

    function togglePauseCurrentHost() {
        const host = getCurrentHost();
        if (!host) return;
        const paused = isHostPaused();
        if (paused) {
            config.pausedHosts = config.pausedHosts.filter((h) => h !== host);
            saveConfig(config);
            startObserver();
            const count = scanRoot(document.body, config);
            showToast(`已恢复本站转换（新增 ${count} 处）`);
        } else {
            config.pausedHosts = Array.from(new Set([...config.pausedHosts, host]));
            saveConfig(config);
            stopObserver();
            unwrapAllLinks(document.body);
            showToast('已暂停本站纯文本转链接');
        }
        registerMenus();
    }

    // ============================================================================
    // 6. 设置弹窗（纯 DOM API 构建，零 innerHTML）
    // ============================================================================
    function createCheckboxRow(checked, title, desc, onChange) {
        const row = document.createElement('label');
        row.className = 'ttl-option-row';

        const input = document.createElement('input');
        input.type = 'checkbox';
        input.checked = Boolean(checked);
        input.addEventListener('change', () => onChange(input.checked));

        const main = document.createElement('span');
        main.className = 'ttl-option-main';

        const titleEl = document.createElement('span');
        titleEl.className = 'ttl-option-label';
        titleEl.textContent = title;

        const descEl = document.createElement('span');
        descEl.className = 'ttl-option-desc';
        descEl.textContent = desc;

        main.appendChild(titleEl);
        main.appendChild(descEl);
        row.appendChild(input);
        row.appendChild(main);
        return row;
    }

    function createStyleRadioRow(value, currentVal, title, previewClass, desc, onSelect) {
        const row = document.createElement('label');
        row.className = 'ttl-option-row';

        const input = document.createElement('input');
        input.type = 'radio';
        input.name = 'ttl-style-mode';
        input.value = value;
        input.checked = currentVal === value;
        input.addEventListener('change', () => {
            if (input.checked) onSelect(value);
        });

        const main = document.createElement('span');
        main.className = 'ttl-option-main';

        const titleEl = document.createElement('span');
        titleEl.className = 'ttl-option-label';
        titleEl.textContent = `${title}  `;

        const preview = document.createElement('span');
        preview.className = previewClass;
        preview.textContent = 'example.com';
        titleEl.appendChild(preview);

        const descEl = document.createElement('span');
        descEl.className = 'ttl-option-desc';
        descEl.textContent = desc;

        main.appendChild(titleEl);
        main.appendChild(descEl);
        row.appendChild(input);
        row.appendChild(main);
        return row;
    }

    function openConfigModal() {
        if (!document.body) return;
        const existing = document.querySelector('.ttl-config-backdrop');
        if (existing) existing.remove();

        const draft = sanitizeConfig(config);

        const backdrop = document.createElement('div');
        backdrop.className = 'ttl-config-backdrop';

        const panel = document.createElement('div');
        panel.className = 'ttl-config-panel';

        const h3 = document.createElement('h3');
        h3.textContent = '网页纯文本转链接 · 设置';
        panel.appendChild(h3);

        const note = document.createElement('p');
        note.className = 'ttl-site-note';
        const host = getCurrentHost();
        note.textContent = host
            ? `当前网站：${host}${isHostPaused() ? '（已暂停）' : ''}`
            : '当前页面设置（纯本地保存，不联网）';
        panel.appendChild(note);

        // 识别范围
        const sec1 = document.createElement('div');
        sec1.className = 'ttl-section-title';
        sec1.textContent = '识别内容';
        panel.appendChild(sec1);

        const list1 = document.createElement('div');
        list1.className = 'ttl-option-list';
        list1.appendChild(createCheckboxRow(
            draft.enableUrl,
            '纯文本网址（推荐开启）',
            '自动转换 http://、https://、www. 以及常见后缀裸域名',
            (v) => { draft.enableUrl = v; }
        ));
        list1.appendChild(createCheckboxRow(
            draft.enableEmail,
            '邮箱地址',
            '默认关闭，避免误点唤起邮件客户端或暴露打码中的邮箱',
            (v) => { draft.enableEmail = v; }
        ));
        list1.appendChild(createCheckboxRow(
            draft.enableDownload,
            '磁力与下载链接',
            '支持 magnet:、ed2k://、thunder://',
            (v) => { draft.enableDownload = v; }
        ));
        list1.appendChild(createCheckboxRow(
            draft.openInNewTab,
            '新标签页打开网页链接',
            '点击转换后的网页链接时在新标签页安全打开',
            (v) => { draft.openInNewTab = v; }
        ));
        panel.appendChild(list1);

        // 外观风格
        const sec2 = document.createElement('div');
        sec2.className = 'ttl-section-title';
        sec2.textContent = '链接外观风格';
        panel.appendChild(sec2);

        const list2 = document.createElement('div');
        list2.className = 'ttl-option-list';
        list2.appendChild(createStyleRadioRow(
            'subtle', draft.styleMode, '低调精致（推荐）', 'ttl-preview-subtle',
            '保留原字色 + 淡虚线下划线，悬停变蓝并显示小箭头',
            (v) => { draft.styleMode = v; }
        ));
        list2.appendChild(createStyleRadioRow(
            'classic', draft.styleMode, '明显醒目', 'ttl-preview-classic',
            '经典蓝色文字加下划线，一眼看出可点击',
            (v) => { draft.styleMode = v; }
        ));
        list2.appendChild(createStyleRadioRow(
            'minimal', draft.styleMode, '极简无感', 'ttl-preview-minimal',
            '平时与普通文字一致，鼠标移上去才出现下划线',
            (v) => { draft.styleMode = v; }
        ));
        panel.appendChild(list2);

        // 操作按钮
        const actions = document.createElement('div');
        actions.className = 'ttl-actions';

        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'ttl-btn ttl-btn-secondary';
        cancelBtn.textContent = '取消';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'ttl-btn ttl-btn-primary';
        saveBtn.textContent = '保存并生效';

        const closeModal = () => {
            document.removeEventListener('keydown', onKeyDown);
            backdrop.remove();
        };

        const onKeyDown = (e) => {
            if (e.key === 'Escape') closeModal();
        };

        cancelBtn.addEventListener('click', closeModal);
        backdrop.addEventListener('click', (e) => {
            if (e.target === backdrop) closeModal();
        });

        saveBtn.addEventListener('click', () => {
            config = sanitizeConfig(draft);
            saveConfig(config);
            applyStyleMode(config.styleMode);
            unwrapAllLinks(document.body);
            if (!isHostPaused()) {
                scanRoot(document.body, config);
            }
            registerMenus();
            closeModal();
            showToast('设置已保存并生效');
        });

        actions.appendChild(cancelBtn);
        actions.appendChild(saveBtn);
        panel.appendChild(actions);

        backdrop.appendChild(panel);
        document.body.appendChild(backdrop);
        document.addEventListener('keydown', onKeyDown);
    }

    // ============================================================================
    // 7. 启动入口
    // ============================================================================
    function init() {
        applyStyleMode(config.styleMode);
        injectStyles();
        registerMenus();

        if (!isHostPaused() && document.body) {
            scanRoot(document.body, config);
            startObserver();
        }
    }

    if (typeof window !== 'undefined' && window.__TTL_TEST_HOOK__) {
        window.__TTL_TEST_HOOK__({
            DEFAULT_CONFIG,
            sanitizeConfig,
            trimTrailingPunctuation,
            findLinkMatches,
            isSafeHref,
            shouldSkipElement,
            processTextNode,
            scanRoot,
            unwrapAllLinks,
            applyStyleMode,
            togglePauseCurrentHost,
            getConfig: () => config,
            setConfig: (next) => { config = sanitizeConfig(next); },
        });
    } else {
        init();
    }
})();
