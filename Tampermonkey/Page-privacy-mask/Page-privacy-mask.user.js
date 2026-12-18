// ==UserScript==
// @name         网页隐私打码助手
// @namespace    https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Page-privacy-mask
// @version      1.2.0
// @updated      2026-12-18
// @description  截图或录屏前自动给网页中的 IP（IPv4/IPv6）、邮箱、手机号打码，支持按当前网站记住手动选中打码词条（刷新持续生效）、随时点击小眼睛查看或还原原文、单页（当前 URL）与全站永久不打码以及复制局部脱敏。
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Page-privacy-mask
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Page-privacy-mask/Page-privacy-mask.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Page-privacy-mask/Page-privacy-mask.user.js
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
    const STORAGE_KEY = 'ppm_config_v1';
    const MANUAL_KEYWORD_MIN_LEN = 2;
    const MANUAL_KEYWORD_MAX_LEN = 200;
    const MAX_KEYWORDS_PER_SITE = 200;

    const DEFAULT_CONFIG = {
        maskIP: true,
        maskEmail: false,
        maskPhone: false,
        maskOnCopy: false,
        pausedHosts: [],
        pausedUrls: [],
        siteKeywords: {},
    };

    function sanitizeKeywordList(rawList) {
        if (!Array.isArray(rawList)) return [];
        const seen = new Set();
        const cleaned = [];
        for (const item of rawList) {
            const kw = String(item == null ? '' : item).trim();
            if (!kw || kw.includes('\n') || kw.includes('\r')) continue;
            if (kw.length < MANUAL_KEYWORD_MIN_LEN || kw.length > MANUAL_KEYWORD_MAX_LEN) continue;
            if (seen.has(kw)) continue;
            seen.add(kw);
            cleaned.push(kw);
            if (cleaned.length >= MAX_KEYWORDS_PER_SITE) break;
        }
        return cleaned;
    }

    function sanitizeSiteKeywords(raw) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
        const result = {};
        for (const [rawHost, list] of Object.entries(raw)) {
            const host = String(rawHost || '').trim().toLowerCase();
            if (!host) continue;
            const cleaned = sanitizeKeywordList(list);
            if (cleaned.length > 0) {
                result[host] = cleaned;
            }
        }
        return result;
    }

    function sanitizeConfig(raw) {
        const merged = { ...DEFAULT_CONFIG, ...(raw && typeof raw === 'object' ? raw : {}) };
        return {
            maskIP: Boolean(merged.maskIP),
            maskEmail: Boolean(merged.maskEmail),
            maskPhone: Boolean(merged.maskPhone),
            maskOnCopy: Boolean(merged.maskOnCopy),
            pausedHosts: Array.isArray(merged.pausedHosts)
                ? Array.from(new Set(merged.pausedHosts.map((h) => String(h || '').trim().toLowerCase()).filter(Boolean)))
                : [],
            pausedUrls: Array.isArray(merged.pausedUrls)
                ? Array.from(new Set(merged.pausedUrls.map((u) => String(u || '').trim()).filter(Boolean)))
                : [],
            siteKeywords: sanitizeSiteKeywords(merged.siteKeywords),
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
            // 忽略异常回退默认配置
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

    // 规范化当前页面 URL：保留 origin + pathname（去尾斜杠），并兼容 SPA Hash 路由（#/xxx，去掉 hash 内 query）
    function getCurrentPageKey() {
        if (!window.location) return '';
        const origin = (window.location.origin && window.location.origin !== 'null')
            ? window.location.origin.toLowerCase()
            : '';
        let pathname = window.location.pathname || '/';
        if (pathname.length > 1 && pathname.endsWith('/')) {
            pathname = pathname.replace(/\/+$/, '');
        }
        let hashRoute = '';
        const rawHash = window.location.hash || '';
        if (rawHash.startsWith('#/') || rawHash.startsWith('#!/')) {
            hashRoute = rawHash.split('?')[0];
            if (hashRoute.length > 2 && hashRoute.endsWith('/')) {
                hashRoute = hashRoute.replace(/\/+$/, '');
            }
        }
        return `${origin}${pathname}${hashRoute}`;
    }

    function isHostPaused(cfg = config) {
        const host = getCurrentHost();
        if (!host) return false;
        return cfg.pausedHosts.includes(host);
    }

    function isUrlPaused(cfg = config) {
        const pageKey = getCurrentPageKey();
        if (!pageKey) return false;
        return cfg.pausedUrls.includes(pageKey);
    }

    function isCurrentPagePaused(cfg = config) {
        return isHostPaused(cfg) || isUrlPaused(cfg);
    }

    function getSiteKeywords(host = getCurrentHost(), cfg = config) {
        const key = String(host || '').trim().toLowerCase();
        if (!key || !cfg.siteKeywords || !Array.isArray(cfg.siteKeywords[key])) return [];
        return cfg.siteKeywords[key];
    }

    function setSiteKeywords(keywords, host = getCurrentHost()) {
        const key = String(host || '').trim().toLowerCase();
        if (!key) return [];
        const nextSiteKeywords = { ...config.siteKeywords };
        const cleaned = sanitizeKeywordList(keywords);
        if (cleaned.length > 0) {
            nextSiteKeywords[key] = cleaned;
        } else {
            delete nextSiteKeywords[key];
        }
        config = sanitizeConfig({ ...config, siteKeywords: nextSiteKeywords });
        saveConfig(config);
        return getSiteKeywords(key, config);
    }

    function addSiteKeyword(keyword, host = getCurrentHost()) {
        const key = String(host || '').trim().toLowerCase();
        if (!key) return 'no_host';
        const rawStr = String(keyword == null ? '' : keyword);
        if (rawStr.includes('\n') || rawStr.includes('\r')) return 'multiline';
        const kw = rawStr.trim();
        if (kw.length < MANUAL_KEYWORD_MIN_LEN) return 'too_short';
        if (kw.length > MANUAL_KEYWORD_MAX_LEN) return 'too_long';
        const existing = getSiteKeywords(key, config);
        if (existing.includes(kw)) return 'exists';
        if (existing.length >= MAX_KEYWORDS_PER_SITE) return 'limit_reached';
        setSiteKeywords([...existing, kw], key);
        return 'added';
    }

    // ============================================================================
    // 2. 样式注入（ppm- 专属前缀，自适应浅色与深色模式）
    // ============================================================================
    const STYLE_TEXT = `
        .ppm-wrapper {
            display: inline;
        }
        .ppm-text.ppm-hidden {
            color: transparent !important;
            text-shadow: 0 0 5px rgba(100, 116, 139, 0.72) !important;
        }
        .ppm-eye {
            display: inline-block;
            width: 16px;
            height: 16px;
            margin: 0 2px 0 3px;
            padding: 0;
            border: none;
            background: transparent;
            color: #16a34a;
            cursor: pointer;
            vertical-align: -2px;
            line-height: 1;
            border-radius: 3px;
            opacity: 0.85;
            user-select: none;
            -webkit-user-select: none;
            transition: opacity 0.15s ease, transform 0.15s ease;
        }
        .ppm-eye svg {
            display: block;
            width: 14px;
            height: 14px;
        }
        .ppm-eye:hover {
            opacity: 1;
            transform: scale(1.08);
        }
        .ppm-backdrop {
            position: fixed;
            inset: 0;
            background: rgba(15, 23, 42, 0.45);
            backdrop-filter: blur(2px);
            display: flex;
            align-items: center;
            justify-content: center;
            z-index: 2147483646;
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
        }
        #ppm-config-panel {
            width: 380px;
            max-width: calc(100vw - 32px);
            max-height: 85vh;
            overflow-y: auto;
            background: #ffffff;
            color: #0f172a;
            border: 1px solid #e2e8f0;
            border-radius: 12px;
            padding: 20px;
            box-shadow: 0 20px 50px rgba(15, 23, 42, 0.25);
            box-sizing: border-box;
        }
        #ppm-config-panel h3 {
            margin: 0 0 14px 0;
            font-size: 16px;
            font-weight: 600;
            color: #0f172a;
            text-align: center;
        }
        .ppm-config-items {
            display: flex;
            flex-direction: column;
            gap: 10px;
            margin-bottom: 14px;
        }
        .ppm-config-items label {
            display: flex;
            align-items: center;
            gap: 8px;
            font-size: 14px;
            color: #1e293b;
            cursor: pointer;
            line-height: 1.4;
        }
        .ppm-site-note {
            font-size: 12px;
            color: #475569;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            padding: 8px 10px;
            margin-bottom: 14px;
            line-height: 1.5;
        }
        .ppm-section {
            border-top: 1px solid #e2e8f0;
            padding-top: 12px;
            margin-bottom: 14px;
        }
        .ppm-section-head {
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 8px;
            font-size: 13px;
            font-weight: 600;
            color: #334155;
        }
        .ppm-link-btn {
            border: none;
            background: transparent;
            color: #dc2626;
            font-size: 12px;
            cursor: pointer;
            padding: 2px 4px;
        }
        .ppm-link-btn:hover {
            text-decoration: underline;
        }
        .ppm-kw-add-row {
            display: flex;
            gap: 6px;
            margin-bottom: 8px;
        }
        .ppm-kw-input {
            flex: 1;
            min-width: 0;
            padding: 6px 10px;
            border: 1px solid #cbd5e1;
            border-radius: 6px;
            font-size: 13px;
            background: #ffffff;
            color: #0f172a;
            box-sizing: border-box;
        }
        .ppm-kw-add-btn {
            padding: 6px 12px;
            border-radius: 6px;
            border: 1px solid #cbd5e1;
            background: #f1f5f9;
            color: #1e293b;
            font-size: 13px;
            font-weight: 500;
            cursor: pointer;
            white-space: nowrap;
        }
        .ppm-kw-add-btn:hover {
            background: #e2e8f0;
        }
        .ppm-kw-list {
            max-height: 160px;
            overflow-y: auto;
            display: flex;
            flex-direction: column;
            gap: 6px;
        }
        .ppm-kw-item {
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 8px;
            padding: 6px 8px;
            background: #f8fafc;
            border: 1px solid #e2e8f0;
            border-radius: 6px;
            font-size: 12px;
        }
        .ppm-kw-text {
            flex: 1;
            min-width: 0;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            color: #1e293b;
        }
        .ppm-kw-del {
            border: none;
            background: transparent;
            color: #64748b;
            font-size: 12px;
            cursor: pointer;
            padding: 2px 6px;
            border-radius: 4px;
            white-space: nowrap;
        }
        .ppm-kw-del:hover {
            background: #fee2e2;
            color: #dc2626;
        }
        .ppm-kw-empty {
            font-size: 12px;
            color: #64748b;
            padding: 6px 2px;
            line-height: 1.5;
        }
        .ppm-actions {
            display: flex;
            gap: 8px;
        }
        .ppm-btn-primary,
        .ppm-btn-secondary {
            flex: 1;
            padding: 8px 12px;
            border-radius: 8px;
            font-size: 14px;
            font-weight: 500;
            cursor: pointer;
            border: 1px solid transparent;
        }
        .ppm-btn-primary {
            background: #16a34a;
            color: #ffffff;
        }
        .ppm-btn-primary:hover {
            background: #15803d;
        }
        .ppm-btn-secondary {
            background: #f1f5f9;
            color: #334155;
            border-color: #cbd5e1;
        }
        .ppm-btn-secondary:hover {
            background: #e2e8f0;
        }
        #ppm-toast {
            position: fixed;
            bottom: 24px;
            right: 24px;
            background: rgba(15, 23, 42, 0.9);
            color: #f8fafc;
            padding: 10px 16px;
            border-radius: 8px;
            font-size: 13px;
            z-index: 2147483647;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.25);
            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
            pointer-events: none;
        }
        @media (prefers-color-scheme: dark) {
            #ppm-config-panel {
                background: #1e293b;
                color: #f1f5f9;
                border-color: #334155;
            }
            #ppm-config-panel h3 {
                color: #f8fafc;
            }
            .ppm-config-items label {
                color: #e2e8f0;
            }
            .ppm-site-note {
                background: #0f172a;
                border-color: #334155;
                color: #cbd5e1;
            }
            .ppm-section {
                border-top-color: #334155;
            }
            .ppm-section-head {
                color: #e2e8f0;
            }
            .ppm-kw-input {
                background: #0f172a;
                border-color: #475569;
                color: #f1f5f9;
            }
            .ppm-kw-add-btn {
                background: #334155;
                border-color: #475569;
                color: #e2e8f0;
            }
            .ppm-kw-add-btn:hover {
                background: #475569;
            }
            .ppm-kw-item {
                background: #0f172a;
                border-color: #334155;
            }
            .ppm-kw-text {
                color: #e2e8f0;
            }
            .ppm-kw-del {
                color: #94a3b8;
            }
            .ppm-kw-del:hover {
                background: rgba(220, 38, 38, 0.2);
                color: #fca5a5;
            }
            .ppm-kw-empty {
                color: #94a3b8;
            }
            .ppm-link-btn {
                color: #f87171;
            }
            .ppm-btn-secondary {
                background: #334155;
                color: #e2e8f0;
                border-color: #475569;
            }
            .ppm-btn-secondary:hover {
                background: #475569;
            }
        }
    `;

    function injectStyles() {
        if (typeof GM_addStyle === 'function') {
            GM_addStyle(STYLE_TEXT);
            return;
        }
        if (document.head) {
            const style = document.createElement('style');
            style.textContent = STYLE_TEXT;
            document.head.appendChild(style);
        }
    }

    // ============================================================================
    // 3. 精准无状态匹配引擎（IPv4 / RFC 4291 IPv6 / Email / Phone）
    // ============================================================================
    const IPV4_PART = '(?:25[0-5]|2[0-4]\\d|1\\d\\d|[1-9]?\\d)';
    const STRICT_IPV4_RE = new RegExp(`^${IPV4_PART}(?:\\.${IPV4_PART}){3}$`);
    const IPV4_CANDIDATE_RE = new RegExp(`(?<![0-9.])${IPV4_PART}(?:\\.${IPV4_PART}){3}(?![0-9]|\\.[0-9])`, 'g');
    const IPV6_CANDIDATE_RE = /(?<![0-9a-zA-Z_])[0-9a-fA-F:]{2,}(?:[0-9a-fA-F:.]*)(?:%[0-9a-zA-Z._-]+)?(?![0-9a-zA-Z_])/g;
    const IPV6_TRUNCATED_BOTH_RE = /(?<![0-9a-zA-Z_])([0-9a-fA-F:]{2,})([ \t]?(?:\.{2,}|…+|·{2,}|\*{3,})[ \t]?)([0-9a-fA-F:]+(?:(?:\.[0-9]{1,3}){3})?(?:%[0-9a-zA-Z._-]+)?)(?![0-9a-zA-Z_])/g;
    const IPV6_TRUNCATED_TAIL_RE = /(?<![0-9a-zA-Z_])([0-9a-fA-F:]{3,})(\.{3,}|…+)(?![0-9a-zA-Z_:.])/g;
    const EMAIL_RE = /(?<![A-Za-z0-9._%+-])[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,24}(?![A-Za-z0-9_%+-]|\.[A-Za-z0-9])/g;
    const CN_PHONE_RE = /(?<!\d)(?:\+?86[\s-]?)?1[3-9]\d(?:[\s-]?\d{4}){2}(?!\d)/g;
    const INTL_PHONE_RE = /(?<!\d)\+[1-9]\d{0,2}[\s-]\d{2,4}(?:[\s-]\d{3,4}){1,3}(?!\d)/g;

    function isValidIPv6(raw) {
        if (!raw || typeof raw !== 'string') return false;
        let body = raw;
        const pctIdx = body.indexOf('%');
        if (pctIdx !== -1) {
            const zone = body.slice(pctIdx + 1);
            body = body.slice(0, pctIdx);
            if (!zone || !/^[0-9a-zA-Z._-]+$/.test(zone)) return false;
            if (!/^fe80:/i.test(body)) return false;
        }

        if (!body.includes(':') || body === '::' || body.includes(':::')) {
            return false;
        }
        // 单冒号不能出现在开头或结尾（只允许 ::）
        if ((body.startsWith(':') && !body.startsWith('::')) || (body.endsWith(':') && !body.endsWith('::'))) {
            return false;
        }

        const doubleColonParts = body.split('::');
        if (doubleColonParts.length > 2) {
            return false;
        }

        const hasCompression = doubleColonParts.length === 2;
        const leftRaw = doubleColonParts[0];
        const rightRaw = hasCompression ? doubleColonParts[1] : '';

        const leftGroups = leftRaw ? leftRaw.split(':') : [];
        const rightGroups = rightRaw ? rightRaw.split(':') : [];

        if (hasCompression && leftGroups.length === 0 && rightGroups.length === 0) {
            return false;
        }

        const checkHexGroup = (g) => /^[0-9a-fA-F]{1,4}$/.test(g);

        let ipv4Groups = 0;
        let hexGroupCount = 0;

        if (!hasCompression) {
            for (let i = 0; i < leftGroups.length; i++) {
                const g = leftGroups[i];
                if (i === leftGroups.length - 1 && g.includes('.')) {
                    if (!STRICT_IPV4_RE.test(g)) return false;
                    ipv4Groups = 2;
                } else {
                    if (!checkHexGroup(g)) return false;
                    hexGroupCount += 1;
                }
            }
            return hexGroupCount + ipv4Groups === 8;
        }

        for (const g of leftGroups) {
            if (!checkHexGroup(g)) return false;
            hexGroupCount += 1;
        }
        for (let i = 0; i < rightGroups.length; i++) {
            const g = rightGroups[i];
            if (i === rightGroups.length - 1 && g.includes('.')) {
                if (!STRICT_IPV4_RE.test(g)) return false;
                ipv4Groups = 2;
            } else {
                if (!checkHexGroup(g)) return false;
                hexGroupCount += 1;
            }
        }

        const totalExplicit = hexGroupCount + ipv4Groups;
        return totalExplicit >= 1 && totalExplicit <= 7;
    }

    function parseTruncatedIPv6Side(str, side) {
        if (!str || typeof str !== 'string') return null;
        if (str.includes(':::')) return null;
        if (side === 'left' && str.startsWith(':') && !str.startsWith('::')) return null;
        if (side === 'right' && str.endsWith(':') && !str.endsWith('::')) return null;

        const parts = str.split('::');
        if (parts.length > 2) return null;
        const hasDoubleColon = parts.length === 2;

        let leftSeg = parts[0];
        let rightSeg = hasDoubleColon ? parts[1] : '';

        if (side === 'left') {
            if (!hasDoubleColon) {
                if (leftSeg.endsWith(':')) leftSeg = leftSeg.slice(0, -1);
            } else if (rightSeg.endsWith(':')) {
                rightSeg = rightSeg.slice(0, -1);
            }
        } else if (side === 'right') {
            if (!hasDoubleColon) {
                if (leftSeg.startsWith(':')) leftSeg = leftSeg.slice(1);
            } else if (leftSeg.startsWith(':')) {
                leftSeg = leftSeg.slice(1);
            }
        }

        const segments = [];
        if (leftSeg) segments.push(...leftSeg.split(':'));
        if (hasDoubleColon && rightSeg) segments.push(...rightSeg.split(':'));

        const groups = [];
        let groupWeight = 0;
        let hasIPv4 = false;

        for (let i = 0; i < segments.length; i++) {
            const seg = segments[i];
            if (!seg) return null;
            if (side === 'right' && i === segments.length - 1 && seg.includes('.')) {
                if (!STRICT_IPV4_RE.test(seg)) return null;
                hasIPv4 = true;
                groupWeight += 2;
            } else {
                if (!/^[0-9a-fA-F]{1,4}$/.test(seg)) return null;
                groups.push(seg);
                groupWeight += 1;
            }
        }

        return { groups, groupWeight, hasDoubleColon, hasIPv4 };
    }

    function isValidTruncatedIPv6Pair(leftRaw, sep, rightRaw) {
        if (!leftRaw || !sep || !rightRaw) return false;
        let rightBody = rightRaw;
        const pctIdx = rightBody.indexOf('%');
        if (pctIdx !== -1) {
            const zone = rightBody.slice(pctIdx + 1);
            rightBody = rightBody.slice(0, pctIdx);
            if (!zone || !/^[0-9a-zA-Z._-]+$/.test(zone)) return false;
            if (!/^fe80:/i.test(leftRaw)) return false;
        }

        const left = parseTruncatedIPv6Side(leftRaw, 'left');
        const right = parseTruncatedIPv6Side(rightBody, 'right');
        if (!left || !right) return false;

        const doubleColonCount = (left.hasDoubleColon ? 1 : 0) + (right.hasDoubleColon ? 1 : 0);
        if (doubleColonCount > 1) return false;

        const totalColons = ((leftRaw + rightBody).match(/:/g) || []).length;
        if (totalColons < 2) return false;

        if (!(left.groups.length >= 1 || left.hasDoubleColon)) return false;
        if (!(right.groups.length >= 1 || right.hasDoubleColon || right.hasIPv4)) return false;

        const totalWeight = left.groupWeight + right.groupWeight;
        if (totalWeight < 2 || totalWeight > 8) return false;

        if (/[ \t]/.test(sep)) {
            if (!(right.hasDoubleColon || right.hasIPv4 || right.groups.some((g) => g.length >= 3))) {
                return false;
            }
        }

        if (!/[0-9]/.test(leftRaw + rightBody)) return false;

        const hasDoubleColon = doubleColonCount > 0;
        const allGroups = [...left.groups, ...right.groups];
        if (!hasDoubleColon && !right.hasIPv4 && allGroups.every((g) => /^\d{1,2}$/.test(g))) {
            return false;
        }
        if (!hasDoubleColon && !right.hasIPv4 && !allGroups.some((g) => g.length >= 3)) {
            return false;
        }

        return true;
    }

    function isValidTruncatedIPv6Tail(leftRaw) {
        if (!leftRaw || ((leftRaw.match(/:/g) || []).length < 2)) return false;
        const left = parseTruncatedIPv6Side(leftRaw, 'left');
        if (!left) return false;

        if (!((left.groups.length >= 2) || (left.hasDoubleColon && left.groups.length >= 1))) {
            return false;
        }
        if (left.groupWeight > 7) return false;
        if (!/[0-9]/.test(leftRaw)) return false;

        if (!left.hasDoubleColon && left.groups.every((g) => /^\d{1,2}$/.test(g))) {
            return false;
        }
        if (!left.groups.some((g) => g.length >= 3)) {
            return false;
        }

        return true;
    }

    function collectRegexMatches(text, regex, type, out) {
        const localRe = new RegExp(regex.source, regex.flags.includes('g') ? regex.flags : `${regex.flags}g`);
        let m;
        while ((m = localRe.exec(text)) !== null) {
            const matched = m[0];
            if (!matched) {
                localRe.lastIndex += 1;
                continue;
            }
            out.push({
                start: m.index,
                end: m.index + matched.length,
                type,
                match: matched,
            });
        }
    }

    function collectIPv6Matches(text, out) {
        const localRe = new RegExp(IPV6_CANDIDATE_RE.source, 'g');
        let m;
        while ((m = localRe.exec(text)) !== null) {
            let candidate = m[0];
            let end = m.index + candidate.length;
            while (candidate.endsWith('.')) {
                candidate = candidate.slice(0, -1);
                end -= 1;
            }
            if (candidate.length >= 3 && (candidate.match(/:/g) || []).length >= 2 && isValidIPv6(candidate)) {
                out.push({
                    start: m.index,
                    end,
                    type: 'ipv6',
                    match: candidate,
                });
            }
        }
    }

    function collectTruncatedIPv6Matches(text, out) {
        const bothRe = new RegExp(IPV6_TRUNCATED_BOTH_RE.source, 'g');
        let m;
        while ((m = bothRe.exec(text)) !== null) {
            if (isValidTruncatedIPv6Pair(m[1], m[2], m[3])) {
                out.push({
                    start: m.index,
                    end: m.index + m[0].length,
                    type: 'ipv6',
                    match: m[0],
                });
            } else {
                bothRe.lastIndex = m.index + m[1].length + m[2].length;
            }
        }

        const tailRe = new RegExp(IPV6_TRUNCATED_TAIL_RE.source, 'g');
        while ((m = tailRe.exec(text)) !== null) {
            if (isValidTruncatedIPv6Tail(m[1])) {
                out.push({
                    start: m.index,
                    end: m.index + m[0].length,
                    type: 'ipv6',
                    match: m[0],
                });
            }
        }
    }

    function collectCustomKeywordMatches(text, keywords, out) {
        if (!text || !Array.isArray(keywords) || !keywords.length) return;
        const sorted = [...keywords].sort((a, b) => b.length - a.length);
        for (const kw of sorted) {
            if (!kw) continue;
            let pos = 0;
            while (pos < text.length) {
                const idx = text.indexOf(kw, pos);
                if (idx === -1) break;
                out.push({
                    start: idx,
                    end: idx + kw.length,
                    type: 'custom',
                    match: kw,
                });
                pos = idx + kw.length;
            }
        }
    }

    function findSensitiveMatches(text, cfg = config, host = getCurrentHost()) {
        if (!text) return [];
        const raw = [];
        if (cfg.maskIP) {
            collectRegexMatches(text, IPV4_CANDIDATE_RE, 'ipv4', raw);
            collectIPv6Matches(text, raw);
            collectTruncatedIPv6Matches(text, raw);
        }
        if (cfg.maskEmail) {
            collectRegexMatches(text, EMAIL_RE, 'email', raw);
        }
        if (cfg.maskPhone) {
            collectRegexMatches(text, CN_PHONE_RE, 'phone', raw);
            collectRegexMatches(text, INTL_PHONE_RE, 'phone', raw);
        }
        collectCustomKeywordMatches(text, getSiteKeywords(host, cfg), raw);
        if (!raw.length) return [];

        raw.sort((a, b) => (a.start !== b.start ? a.start - b.start : b.end - a.end));
        const selected = [];
        let lastEnd = 0;
        for (const item of raw) {
            if (item.start >= lastEnd) {
                selected.push(item);
                lastEnd = item.end;
            }
        }
        return selected;
    }

    function maskPlainText(text, cfg = config, host = getCurrentHost()) {
        const matches = findSensitiveMatches(text, cfg, host);
        if (!matches.length) return text;
        let out = '';
        let cursor = 0;
        for (const item of matches) {
            out += text.slice(cursor, item.start);
            out += '*'.repeat(item.match.length);
            cursor = item.end;
        }
        out += text.slice(cursor);
        return out;
    }

    // ============================================================================
    // 4. DOM 打码包装与安全还原（无重复眼睛、跳过可编辑区、增量扫描）
    // ============================================================================
    const EYE_OPEN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true"><path d="M10.5 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0"/><path d="M0 8s3-5.5 8-5.5S16 8 16 8s-3 5.5-8 5.5S0 8 0 8m8 3.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7"/></svg>';
    const EYE_SLASH_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" fill="currentColor" viewBox="0 0 16 16" aria-hidden="true"><path d="m10.79 12.912-1.614-1.615a3.5 3.5 0 0 1-4.474-4.474l-2.06-2.06C.938 6.278 0 8 0 8s3 5.5 8 5.5a7 7 0 0 0 2.79-.588M5.21 3.088A7 7 0 0 1 8 2.5c5 0 8 5.5 8 5.5s-.939 1.721-2.641 3.238l-2.062-2.062a3.5 3.5 0 0 0-4.474-4.474z"/><path d="M5.525 7.646a2.5 2.5 0 0 0 2.829 2.829zm4.95.708-2.829-2.83a2.5 2.5 0 0 1 2.829 2.829zm3.171 6-12-12 .708-.708 12 12z"/></svg>';

    const SKIP_TAGS = new Set([
        'SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'INPUT', 'SELECT',
        'OPTION', 'TITLE', 'SVG', 'CANVAS', 'IFRAME', 'HEAD',
    ]);

    let isApplyingMask = false;

    function isEditableElement(el) {
        if (!el || el.nodeType !== 1) return false;
        if (SKIP_TAGS.has(el.tagName)) return true;
        if (el.isContentEditable) return true;
        if (typeof el.getAttribute === 'function') {
            const ce = el.getAttribute('contenteditable');
            if (ce === '' || ce === 'true' || ce === 'plaintext-only') return true;
        }
        if (typeof el.closest === 'function') {
            if (el.closest('[contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"], .CodeMirror, .cm-editor, .monaco-editor')) {
                return true;
            }
        }
        return false;
    }

    function shouldSkipElement(el) {
        if (!el || el.nodeType !== 1) return false;
        if (SKIP_TAGS.has(el.tagName)) return true;
        if (isEditableElement(el)) return true;
        if (el.id === 'ppm-config-panel' || el.id === 'ppm-toast' || el.id === 'ppm-config-backdrop') return true;
        if (typeof el.getAttribute === 'function' && el.getAttribute('data-ppm-wrapper') === 'true') return true;
        if (typeof el.closest === 'function' && el.closest('[data-ppm-wrapper="true"], #ppm-config-panel, #ppm-config-backdrop, #ppm-toast')) {
            return true;
        }
        return false;
    }

    function shouldSkipTextNode(textNode) {
        let cur = textNode ? textNode.parentNode : null;
        while (cur && cur.nodeType === 1) {
            if (shouldSkipElement(cur)) return true;
            cur = cur.parentNode;
        }
        return false;
    }

    function collectTextNodes(root) {
        const nodes = [];
        if (!root) return nodes;

        if (root.nodeType === 3) {
            if (!shouldSkipTextNode(root) && root.textContent && root.textContent.trim()) {
                nodes.push(root);
            }
            return nodes;
        }

        if (root.nodeType !== 1 && root.nodeType !== 9) return nodes;
        if (root.nodeType === 1 && shouldSkipElement(root)) return nodes;

        if (typeof document.createTreeWalker === 'function') {
            const FILTER_SHOW_TEXT = typeof NodeFilter !== 'undefined' ? NodeFilter.SHOW_TEXT : 4;
            const walker = document.createTreeWalker(root, FILTER_SHOW_TEXT);
            let cur;
            while ((cur = walker.nextNode())) {
                if (!shouldSkipTextNode(cur) && cur.textContent && cur.textContent.trim()) {
                    nodes.push(cur);
                }
            }
            return nodes;
        }

        const walk = (node) => {
            if (!node) return;
            if (node.nodeType === 3) {
                if (!shouldSkipTextNode(node) && node.textContent && node.textContent.trim()) {
                    nodes.push(node);
                }
                return;
            }
            if (node.nodeType === 1 && shouldSkipElement(node)) return;
            const children = node.childNodes || node.children || [];
            for (let i = 0; i < children.length; i++) {
                walk(children[i]);
            }
        };
        walk(root);
        return nodes;
    }

    // 用 WeakMap 在闭包内保存原文，不暴露给页面 DOM 属性
    const originalTextStore = new WeakMap();

    function createMaskWrapper(originalText, source = 'auto') {
        const wrapper = document.createElement('span');
        wrapper.className = 'ppm-wrapper';
        wrapper.setAttribute('data-ppm-wrapper', 'true');
        wrapper.setAttribute('data-ppm-source', source);

        const maskedSpan = document.createElement('span');
        maskedSpan.className = 'ppm-text ppm-hidden';
        maskedSpan.setAttribute('data-ppm-masked', 'true');
        originalTextStore.set(maskedSpan, originalText);
        maskedSpan.textContent = '*'.repeat(originalText.length);

        const eyeBtn = document.createElement('button');
        eyeBtn.type = 'button';
        eyeBtn.className = 'ppm-eye';
        eyeBtn.innerHTML = EYE_OPEN_SVG;
        eyeBtn.title = '显示原文';
        eyeBtn.setAttribute('aria-label', '显示原文');

        eyeBtn.addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            e.stopPropagation();
            e.preventDefault();
            const isHidden = maskedSpan.classList.contains('ppm-hidden');
            const orig = originalTextStore.get(maskedSpan) ?? originalText;
            if (isHidden) {
                maskedSpan.classList.remove('ppm-hidden');
                maskedSpan.textContent = orig;
                eyeBtn.innerHTML = EYE_SLASH_SVG;
                eyeBtn.title = '重新打码';
                eyeBtn.setAttribute('aria-label', '重新打码');
            } else {
                maskedSpan.classList.add('ppm-hidden');
                maskedSpan.textContent = '*'.repeat(orig.length);
                eyeBtn.innerHTML = EYE_OPEN_SVG;
                eyeBtn.title = '显示原文';
                eyeBtn.setAttribute('aria-label', '显示原文');
            }
        });

        wrapper.appendChild(maskedSpan);
        wrapper.appendChild(eyeBtn);
        return wrapper;
    }

    function applyMaskToTextNode(textNode, cfg = config) {
        const text = textNode.textContent;
        if (!text || !text.trim()) return false;
        const matches = findSensitiveMatches(text, cfg);
        if (!matches.length) return false;

        const parent = textNode.parentNode;
        if (!parent) return false;

        const frag = typeof document.createDocumentFragment === 'function'
            ? document.createDocumentFragment()
            : document.createElement('span');

        let cursor = 0;
        for (const item of matches) {
            if (item.start > cursor) {
                frag.appendChild(document.createTextNode(text.slice(cursor, item.start)));
            }
            frag.appendChild(createMaskWrapper(item.match, 'auto'));
            cursor = item.end;
        }
        if (cursor < text.length) {
            frag.appendChild(document.createTextNode(text.slice(cursor)));
        }

        if (frag.nodeType === 11) {
            parent.replaceChild(frag, textNode);
        } else {
            const nodes = Array.from(frag.childNodes || frag.children || []);
            for (const child of nodes) {
                parent.insertBefore(child, textNode);
            }
            parent.removeChild(textNode);
        }
        return true;
    }

    function maskRoot(root = document.body, force = false) {
        if (!root) return 0;
        if (!force && isCurrentPagePaused()) return 0;
        const nodes = collectTextNodes(root);
        if (!nodes.length) return 0;

        let count = 0;
        isApplyingMask = true;
        try {
            for (const node of nodes) {
                if (applyMaskToTextNode(node, config)) {
                    count += 1;
                }
            }
        } finally {
            isApplyingMask = false;
        }
        return count;
    }

    function unwrapMasks(sourceFilter = 'all') {
        const selector = sourceFilter === 'auto'
            ? 'span[data-ppm-wrapper="true"][data-ppm-source="auto"]'
            : 'span[data-ppm-wrapper="true"]';
        const wrappers = Array.from(document.querySelectorAll(selector));
        if (!wrappers.length) return 0;

        isApplyingMask = true;
        try {
            const parents = new Set();
            for (const wrapper of wrappers) {
                const span = wrapper.querySelector('[data-ppm-masked="true"]');
                const original = span ? originalTextStore.get(span) : undefined;
                const parent = wrapper.parentNode;
                if (parent && typeof original === 'string') {
                    parent.replaceChild(document.createTextNode(original), wrapper);
                    parents.add(parent);
                }
            }
            for (const parent of parents) {
                if (typeof parent.normalize === 'function') {
                    parent.normalize();
                }
            }
        } finally {
            isApplyingMask = false;
        }
        return wrappers.length;
    }

    function rescanAllAutoMasks() {
        unwrapMasks('auto');
        if (!isCurrentPagePaused()) {
            maskRoot(document.body, false);
        }
    }

    // ============================================================================
    // 5. 手动选中打码 & 轻量 Toast 提示
    // ============================================================================
    let toastTimer = null;

    function showToast(msg) {
        if (!document.body) return;
        const old = document.getElementById('ppm-toast');
        if (old) old.remove();
        const toast = document.createElement('div');
        toast.id = 'ppm-toast';
        toast.textContent = msg;
        document.body.appendChild(toast);
        if (toastTimer) clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            if (toast.parentNode) toast.remove();
        }, 2200);
    }

    function maskSelectedText() {
        const selection = window.getSelection ? window.getSelection() : null;
        if (!selection || !selection.rangeCount) {
            showToast('请先拖动选中需要打码的文字');
            return false;
        }
        const selectedText = selection.toString();
        if (!selectedText || !selectedText.trim()) {
            showToast('请先拖动选中需要打码的文字');
            return false;
        }

        const range = selection.getRangeAt(0);
        const startContainer = range.startContainer;
        const checkEl = startContainer.nodeType === 3 ? startContainer.parentNode : startContainer;
        if (checkEl && checkEl.nodeType === 1 && isEditableElement(checkEl)) {
            showToast('输入框内不支持页面打码');
            return false;
        }
        if (checkEl && typeof checkEl.closest === 'function' && checkEl.closest('[data-ppm-wrapper="true"]')) {
            showToast('该内容已在打码状态中');
            return false;
        }

        isApplyingMask = true;
        try {
            const wrapper = createMaskWrapper(selectedText, 'manual');
            if (
                range.startContainer === range.endContainer &&
                range.startContainer.nodeType === 3 &&
                range.startContainer.parentNode
            ) {
                const textNode = range.startContainer;
                const full = textNode.textContent || '';
                const before = full.slice(0, range.startOffset);
                const after = full.slice(range.endOffset);
                const parent = textNode.parentNode;
                if (before) parent.insertBefore(document.createTextNode(before), textNode);
                parent.insertBefore(wrapper, textNode);
                if (after) parent.insertBefore(document.createTextNode(after), textNode);
                parent.removeChild(textNode);
            } else {
                range.deleteContents();
                range.insertNode(wrapper);
            }
            if (typeof selection.removeAllRanges === 'function') {
                selection.removeAllRanges();
            }
            const host = getCurrentHost();
            const cleanWord = selectedText.trim();
            if (selectedText.includes('\n') || selectedText.includes('\r') || cleanWord.length > MANUAL_KEYWORD_MAX_LEN) {
                showToast('已临时打码（跨行或过长内容仅本次生效）');
            } else if (cleanWord.length < MANUAL_KEYWORD_MIN_LEN) {
                showToast('已临时打码（少于 2 字不写入记忆，避免误伤整页）');
            } else if (!host) {
                showToast('已打码当前选中文字');
            } else {
                const addRes = addSiteKeyword(cleanWord, host);
                if (addRes === 'added' || addRes === 'exists') {
                    // 同步打码本页其余相同词条并刷新菜单条数
                    isApplyingMask = false;
                    maskRoot(document.body, true);
                    registerMenuCommands();
                    showToast(
                        addRes === 'added'
                            ? '已打码并记住，刷新本站仍会自动打码'
                            : '已打码（该词已在当前网站记忆中）'
                    );
                } else {
                    showToast('已临时打码（当前网站记忆条数已达上限）');
                }
            }
            return true;
        } catch {
            showToast('当前选区跨越了复杂元素，请缩小选中范围再试');
            return false;
        } finally {
            isApplyingMask = false;
        }
    }

    // ============================================================================
    // 6. 设置面板（无监听泄漏） & 油猴菜单
    // ============================================================================
    let activePanelCleanup = null;

    function closeConfigPanel() {
        if (typeof activePanelCleanup === 'function') {
            activePanelCleanup();
            activePanelCleanup = null;
        }
        const backdrop = document.getElementById('ppm-config-backdrop');
        if (backdrop) backdrop.remove();
    }

    function showConfigPanel() {
        if (document.getElementById('ppm-config-backdrop')) {
            closeConfigPanel();
            return;
        }
        if (!document.body) return;

        const host = getCurrentHost();
        const hostLabel = host || '当前页面';
        const hostPaused = isHostPaused();
        const urlPaused = isUrlPaused();
        let draftKeywords = host ? [...getSiteKeywords(host)] : [];

        const backdrop = document.createElement('div');
        backdrop.id = 'ppm-config-backdrop';
        backdrop.className = 'ppm-backdrop';

        const panel = document.createElement('div');
        panel.id = 'ppm-config-panel';
        panel.innerHTML = `
            <h3>网页隐私打码设置</h3>
            <div class="ppm-config-items">
                <label>
                    <input type="checkbox" name="maskIP" ${config.maskIP ? 'checked' : ''}> 自动打码 IP（IPv4 / IPv6）
                </label>
                <label>
                    <input type="checkbox" name="maskEmail" ${config.maskEmail ? 'checked' : ''}> 自动打码邮箱
                </label>
                <label>
                    <input type="checkbox" name="maskPhone" ${config.maskPhone ? 'checked' : ''}> 自动打码手机号
                </label>
                <label>
                    <input type="checkbox" name="maskOnCopy" ${config.maskOnCopy ? 'checked' : ''}> 复制文本时仅将敏感词替换为星号
                </label>
            </div>
            <div class="ppm-site-note"></div>
            <div class="ppm-section" id="ppm-kw-section">
                <div class="ppm-section-head">
                    <span id="ppm-kw-title">本站记住的手动打码词</span>
                    <button type="button" class="ppm-link-btn" id="ppm-kw-clear" hidden>清空</button>
                </div>
                <div class="ppm-kw-add-row">
                    <input type="text" class="ppm-kw-input" id="ppm-kw-input" placeholder="输入想在本站长期打码的词（2-200 字）">
                    <button type="button" class="ppm-kw-add-btn" id="ppm-kw-add">添加</button>
                </div>
                <div class="ppm-kw-list" id="ppm-kw-list"></div>
            </div>
            <div class="ppm-actions">
                <button type="button" class="ppm-btn-secondary" id="ppm-cancel-config">取消</button>
                <button type="button" class="ppm-btn-primary" id="ppm-save-config">保存并立即应用</button>
            </div>
        `;
        let siteStatusText = `当前网站（${hostLabel}）：自动打码生效中`;
        if (hostPaused && urlPaused) {
            siteStatusText = `当前状态：已开启「全站」与「此页面」永久不打码（可在油猴菜单恢复）`;
        } else if (hostPaused) {
            siteStatusText = `当前网站（${hostLabel}）：已开启「全站永久不打码」（可在油猴菜单恢复）`;
        } else if (urlPaused) {
            siteStatusText = `当前页面：已开启「此页面永久不打码」（可在油猴菜单恢复）`;
        }
        panel.querySelector('.ppm-site-note').textContent = siteStatusText;

        const kwSection = panel.querySelector('#ppm-kw-section');
        const kwTitle = panel.querySelector('#ppm-kw-title');
        const kwClearBtn = panel.querySelector('#ppm-kw-clear');
        const kwInput = panel.querySelector('#ppm-kw-input');
        const kwAddBtn = panel.querySelector('#ppm-kw-add');
        const kwListEl = panel.querySelector('#ppm-kw-list');

        function renderKeywords() {
            if (!host) {
                kwSection.style.display = 'none';
                return;
            }
            kwTitle.textContent = `本站记住的手动打码词（${draftKeywords.length} 条）`;
            kwClearBtn.hidden = draftKeywords.length === 0;
            kwListEl.textContent = '';
            if (draftKeywords.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'ppm-kw-empty';
                empty.textContent = '暂无记住词条。选中网页文字打码，或在此直接添加后刷新页面都会生效。';
                kwListEl.appendChild(empty);
                return;
            }
            draftKeywords.forEach((kw, idx) => {
                const row = document.createElement('div');
                row.className = 'ppm-kw-item';
                const textEl = document.createElement('span');
                textEl.className = 'ppm-kw-text';
                textEl.textContent = kw;
                textEl.title = kw;
                const delBtn = document.createElement('button');
                delBtn.type = 'button';
                delBtn.className = 'ppm-kw-del';
                delBtn.textContent = '删除';
                delBtn.addEventListener('click', (e) => {
                    if (!e.isTrusted) return;
                    draftKeywords.splice(idx, 1);
                    renderKeywords();
                });
                row.appendChild(textEl);
                row.appendChild(delBtn);
                kwListEl.appendChild(row);
            });
        }

        function handleAddKeyword() {
            const rawVal = kwInput.value || '';
            if (rawVal.includes('\n') || rawVal.includes('\r')) {
                showToast('不支持添加跨行文字');
                return;
            }
            const kw = rawVal.trim();
            if (kw.length < MANUAL_KEYWORD_MIN_LEN) {
                showToast('至少输入 2 个字符');
                return;
            }
            if (kw.length > MANUAL_KEYWORD_MAX_LEN) {
                showToast('最多支持 200 个字符');
                return;
            }
            if (draftKeywords.includes(kw)) {
                showToast('该词条已经在列表中');
                return;
            }
            if (draftKeywords.length >= MAX_KEYWORDS_PER_SITE) {
                showToast('当前网站最多记住 200 条词条');
                return;
            }
            draftKeywords.push(kw);
            kwInput.value = '';
            renderKeywords();
        }

        renderKeywords();

        backdrop.appendChild(panel);
        document.body.appendChild(backdrop);

        const onKeyDown = (e) => {
            if (!e.isTrusted) return;
            if (e.key === 'Escape') {
                closeConfigPanel();
            }
        };
        const onBackdropClick = (e) => {
            if (!e.isTrusted) return;
            if (e.target === backdrop) {
                closeConfigPanel();
            }
        };

        document.addEventListener('keydown', onKeyDown, true);
        backdrop.addEventListener('click', onBackdropClick);

        activePanelCleanup = () => {
            document.removeEventListener('keydown', onKeyDown, true);
            backdrop.removeEventListener('click', onBackdropClick);
        };

        kwAddBtn.addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            handleAddKeyword();
        });
        kwInput.addEventListener('keydown', (e) => {
            if (!e.isTrusted) return;
            if (e.key === 'Enter') {
                e.preventDefault();
                handleAddKeyword();
            }
        });
        kwClearBtn.addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            draftKeywords = [];
            renderKeywords();
        });

        panel.querySelector('#ppm-cancel-config').addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            closeConfigPanel();
        });
        panel.querySelector('#ppm-save-config').addEventListener('click', (e) => {
            if (!e.isTrusted) return;
            config = sanitizeConfig({
                ...config,
                maskIP: panel.querySelector('[name="maskIP"]').checked,
                maskEmail: panel.querySelector('[name="maskEmail"]').checked,
                maskPhone: panel.querySelector('[name="maskPhone"]').checked,
                maskOnCopy: panel.querySelector('[name="maskOnCopy"]').checked,
            });
            if (host) {
                setSiteKeywords(draftKeywords, host);
            } else {
                saveConfig(config);
            }
            closeConfigPanel();
            // 全部先还原再按新规则重扫，确保被删掉的记忆词条立刻恢复原文
            unwrapMasks('all');
            if (!isCurrentPagePaused()) {
                maskRoot(document.body, false);
            }
            registerMenuCommands();
            showToast('打码设置已保存并应用');
        });
    }

    function getShortcutLabel() {
        const plat = (
            (typeof navigator !== 'undefined' && navigator.userAgentData && navigator.userAgentData.platform)
            || (typeof navigator !== 'undefined' && navigator.platform)
            || ''
        ).toLowerCase();
        return plat.includes('mac') ? '⌥⇧M' : 'Alt+Shift+M';
    }

    let menuIds = [];

    function registerMenuCommands() {
        if (typeof GM_registerMenuCommand !== 'function') return;
        if (typeof GM_unregisterMenuCommand === 'function') {
            for (const id of menuIds) {
                try {
                    GM_unregisterMenuCommand(id);
                } catch {
                    // 忽略移除异常
                }
            }
        }
        menuIds = [];

        const host = getCurrentHost();
        const pageKey = getCurrentPageKey();
        const hostPaused = isHostPaused();
        const urlPaused = isUrlPaused();
        const shortcut = getShortcutLabel();
        const kwCount = host ? getSiteKeywords(host).length : 0;

        const items = [
            { label: `✂️ 打码选中文字（${shortcut}）`, handler: maskSelectedText },
            {
                label: '👀 仅本次显示原文（刷新恢复）',
                handler: () => {
                    const count = unwrapMasks('all');
                    showToast(count > 0 ? `已临时显示 ${count} 处原文（刷新后恢复自动打码）` : '当前页没有已打码内容');
                },
            },
            {
                label: '🔄 重新扫描当前页',
                handler: () => {
                    unwrapMasks('auto');
                    const count = maskRoot(document.body, true);
                    showToast(count > 0 ? '已完成当前页敏感信息打码' : '当前页未发现需打码内容');
                },
            },
        ];

        if (pageKey) {
            items.push({
                label: urlPaused ? '✅ 恢复此页面打码' : '🚫 此页面永久不打码',
                handler: () => {
                    const nextUrls = new Set(config.pausedUrls);
                    if (nextUrls.has(pageKey)) {
                        nextUrls.delete(pageKey);
                        config = sanitizeConfig({ ...config, pausedUrls: Array.from(nextUrls) });
                        saveConfig(config);
                        if (isHostPaused()) {
                            showToast('已取消此页面不打码（当前网站仍设置了「全站永久不打码」）');
                        } else {
                            rescanAllAutoMasks();
                            showToast('已恢复此页面自动打码');
                        }
                    } else {
                        nextUrls.add(pageKey);
                        config = sanitizeConfig({ ...config, pausedUrls: Array.from(nextUrls) });
                        saveConfig(config);
                        unwrapMasks('all');
                        showToast('已设置此页面永久不打码（刷新也生效）');
                    }
                    registerMenuCommands();
                },
            });
        }

        if (host) {
            items.push({
                label: hostPaused ? '✅ 恢复全站打码' : '🚫 全站永久不打码',
                handler: () => {
                    const nextHosts = new Set(config.pausedHosts);
                    if (nextHosts.has(host)) {
                        nextHosts.delete(host);
                        config = sanitizeConfig({ ...config, pausedHosts: Array.from(nextHosts) });
                        saveConfig(config);
                        if (isUrlPaused()) {
                            showToast(`已取消 ${host} 全站不打码（当前页面仍设置了「此页面永久不打码」）`);
                        } else {
                            rescanAllAutoMasks();
                            showToast(`已恢复 ${host} 全站自动打码`);
                        }
                    } else {
                        nextHosts.add(host);
                        config = sanitizeConfig({ ...config, pausedHosts: Array.from(nextHosts) });
                        saveConfig(config);
                        unwrapMasks('all');
                        showToast(`已设置 ${host} 全站永久不打码（刷新也生效）`);
                    }
                    registerMenuCommands();
                },
            });
        }

        items.push({
            label: kwCount > 0 ? `⚙️ 设置与记忆管理（本站 ${kwCount} 条）` : '⚙️ 设置与记忆管理',
            handler: showConfigPanel,
        });

        for (const item of items) {
            const id = GM_registerMenuCommand(item.label, item.handler);
            if (id !== undefined) menuIds.push(id);
        }
    }

    // ============================================================================
    // 7. 复制局部脱敏、快捷键 & 增量 DOM 监听
    // ============================================================================
    const BLOCK_COPY_TAGS = new Set([
        'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'DD', 'DIV', 'DL', 'DT',
        'FIELDSET', 'FIGCAPTION', 'FIGURE', 'FOOTER', 'FORM', 'H1', 'H2', 'H3',
        'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P',
        'PRE', 'SECTION', 'TABLE', 'TR', 'UL',
    ]);

    function getClosestElement(node) {
        if (!node) return null;
        return node.nodeType === 1 ? node : node.parentNode;
    }

    function selectionTouchesMask(range, fragmentRoot) {
        if (fragmentRoot && typeof fragmentRoot.querySelector === 'function') {
            if (fragmentRoot.querySelector('[data-ppm-wrapper="true"], [data-ppm-masked="true"]')) {
                return true;
            }
        }
        if (!range) return false;
        const candidates = [range.startContainer, range.endContainer, range.commonAncestorContainer];
        for (const node of candidates) {
            const el = getClosestElement(node);
            if (el && typeof el.closest === 'function' && el.closest('[data-ppm-wrapper="true"], [data-ppm-masked="true"]')) {
                return true;
            }
        }
        return false;
    }

    function serializeContainerForCopy(container) {
        const parts = [];
        const appendText = (s) => {
            if (s) parts.push(s);
        };
        const walk = (node) => {
            if (!node) return;
            if (node.nodeType === 3) {
                appendText(node.textContent || '');
                return;
            }
            if (node.nodeType !== 1) return;
            const tag = node.tagName;
            if (tag === 'SCRIPT' || tag === 'STYLE') return;
            if (node.classList && node.classList.contains('ppm-eye')) return;
            if (tag === 'BR') {
                appendText('\n');
                return;
            }
            const isBlock = BLOCK_COPY_TAGS.has(tag);
            if (isBlock && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
                appendText('\n');
            }
            const children = node.childNodes || [];
            for (let i = 0; i < children.length; i++) {
                walk(children[i]);
            }
            if (isBlock && parts.length > 0 && !parts[parts.length - 1].endsWith('\n')) {
                appendText('\n');
            }
        };
        walk(container);
        return parts.join('').replace(/\n+$/, '');
    }

    function serializeFragmentForCopy(frag, range, shouldMaskAll) {
        const container = document.createElement('div');
        container.appendChild(frag);

        const eyes = container.querySelectorAll('.ppm-eye');
        for (let i = 0; i < eyes.length; i++) {
            eyes[i].remove();
        }

        const getMaskedAncestor = (node) => {
            const el = getClosestElement(node);
            return el && typeof el.closest === 'function'
                ? el.closest('[data-ppm-masked="true"]')
                : null;
        };
        const startMasked = range ? getMaskedAncestor(range.startContainer) : null;
        const endMasked = range ? getMaskedAncestor(range.endContainer) : null;
        const commonMasked = range ? getMaskedAncestor(range.commonAncestorContainer) : null;
        const maskedAncestor = commonMasked || startMasked || endMasked;
        const sameMaskedSpan = Boolean(
            commonMasked || (startMasked && endMasked && startMasked === endMasked)
        );
        const hasNestedMasked = Boolean(container.querySelector('[data-ppm-masked="true"]'));

        if (shouldMaskAll) {
            const maskedEls = container.querySelectorAll('[data-ppm-masked="true"]');
            for (let i = 0; i < maskedEls.length; i++) {
                const el = maskedEls[i];
                el.textContent = '*'.repeat((el.textContent || '').length);
            }
            if (!hasNestedMasked && sameMaskedSpan) {
                return '*'.repeat((container.textContent || '').length);
            }
            if (startMasked && container.firstChild && container.firstChild.nodeType === 3) {
                const t = container.firstChild.textContent || '';
                container.firstChild.textContent = '*'.repeat(t.length);
            }
            if (endMasked && container.lastChild && container.lastChild.nodeType === 3 && container.lastChild !== container.firstChild) {
                const t = container.lastChild.textContent || '';
                container.lastChild.textContent = '*'.repeat(t.length);
            }
            const walkPlainText = (node) => {
                if (!node) return;
                if (node.nodeType === 3) {
                    node.textContent = maskPlainText(node.textContent || '', config);
                    return;
                }
                if (node.nodeType === 1) {
                    if (typeof node.getAttribute === 'function' && (node.getAttribute('data-ppm-wrapper') === 'true' || node.getAttribute('data-ppm-masked') === 'true')) {
                        return;
                    }
                    const children = node.childNodes || [];
                    for (let i = 0; i < children.length; i++) {
                        walkPlainText(children[i]);
                    }
                }
            };
            walkPlainText(container);
        } else if (!hasNestedMasked && sameMaskedSpan && maskedAncestor && maskedAncestor.classList && maskedAncestor.classList.contains('ppm-hidden')) {
            return '*'.repeat((container.textContent || '').length);
        } else if (!hasNestedMasked) {
            if (startMasked && startMasked.classList && startMasked.classList.contains('ppm-hidden') && container.firstChild && container.firstChild.nodeType === 3) {
                container.firstChild.textContent = '*'.repeat((container.firstChild.textContent || '').length);
            }
            if (endMasked && endMasked.classList && endMasked.classList.contains('ppm-hidden') && container.lastChild && container.lastChild.nodeType === 3 && container.lastChild !== container.firstChild) {
                container.lastChild.textContent = '*'.repeat((container.lastChild.textContent || '').length);
            }
        }

        return serializeContainerForCopy(container);
    }

    function handleCopy(e) {
        if (!e.isTrusted) return;
        if (!e.clipboardData || typeof e.clipboardData.setData !== 'function') return;
        if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
        const selection = window.getSelection ? window.getSelection() : null;
        if (!selection || !selection.rangeCount) return;

        const shouldMaskAll = Boolean(config.maskOnCopy && !isCurrentPagePaused());
        const range = typeof selection.getRangeAt === 'function' ? selection.getRangeAt(0) : null;

        if (range && typeof range.cloneContents === 'function') {
            const frag = range.cloneContents();
            const probe = document.createElement('div');
            probe.appendChild(frag);
            if (selectionTouchesMask(range, probe)) {
                const serialized = serializeFragmentForCopy(probe, range, shouldMaskAll);
                e.preventDefault();
                e.clipboardData.setData('text/plain', serialized);
                return;
            }
            if (!shouldMaskAll) return;
            const plain = serializeContainerForCopy(probe);
            const masked = maskPlainText(plain, config);
            if (masked !== plain) {
                e.preventDefault();
                e.clipboardData.setData('text/plain', masked);
            }
            return;
        }

        if (!shouldMaskAll) return;
        const text = selection.toString();
        if (!text) return;
        const masked = maskPlainText(text, config);
        if (masked !== text) {
            e.preventDefault();
            e.clipboardData.setData('text/plain', masked);
        }
    }

    function handleShortcut(e) {
        if (!e.isTrusted || e.isComposing || e.keyCode === 229) return;
        if (!e.altKey || !e.shiftKey || e.ctrlKey || e.metaKey) return;
        if (e.code !== 'KeyM') return;
        if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;
        e.preventDefault();
        maskSelectedText();
    }

    const pendingRoots = new Set();
    let flushTimer = null;

    function scheduleFlushRoots() {
        if (flushTimer) return;
        flushTimer = setTimeout(() => {
            flushTimer = null;
            if (isCurrentPagePaused()) {
                pendingRoots.clear();
                return;
            }
            const roots = Array.from(pendingRoots);
            pendingRoots.clear();
            for (const root of roots) {
                if (root.nodeType === 3) {
                    if (!shouldSkipTextNode(root)) {
                        isApplyingMask = true;
                        try {
                            applyMaskToTextNode(root, config);
                        } finally {
                            isApplyingMask = false;
                        }
                    }
                } else {
                    maskRoot(root, false);
                }
            }
        }, 200);
    }

    const observer = new MutationObserver((mutations) => {
        if (isApplyingMask || isCurrentPagePaused()) return;
        let hasWork = false;
        for (const m of mutations) {
            if (m.type === 'characterData' && m.target) {
                pendingRoots.add(m.target);
                hasWork = true;
            } else if (m.addedNodes && m.addedNodes.length) {
                for (let i = 0; i < m.addedNodes.length; i++) {
                    const n = m.addedNodes[i];
                    if (n.nodeType === 1 && shouldSkipElement(n)) continue;
                    pendingRoots.add(n);
                    hasWork = true;
                }
            }
        }
        if (hasWork) scheduleFlushRoots();
    });

    function init() {
        injectStyles();
        registerMenuCommands();
        document.addEventListener('copy', handleCopy, true);
        document.addEventListener('keydown', handleShortcut, true);

        let lastPageKey = getCurrentPageKey();
        const handleRouteChange = () => {
            const nextPageKey = getCurrentPageKey();
            if (nextPageKey === lastPageKey) return;
            lastPageKey = nextPageKey;
            registerMenuCommands();
            if (isCurrentPagePaused()) {
                unwrapMasks('all');
            } else if (document.body) {
                maskRoot(document.body, false);
            }
        };

        window.addEventListener('hashchange', handleRouteChange);
        window.addEventListener('popstate', handleRouteChange);
        try {
            if (window.history && typeof window.history.pushState === 'function') {
                const origPush = window.history.pushState;
                window.history.pushState = function (...args) {
                    const ret = origPush.apply(this, args);
                    handleRouteChange();
                    return ret;
                };
            }
            if (window.history && typeof window.history.replaceState === 'function') {
                const origReplace = window.history.replaceState;
                window.history.replaceState = function (...args) {
                    const ret = origReplace.apply(this, args);
                    handleRouteChange();
                    return ret;
                };
            }
        } catch {
            // 忽略受限环境下的 history 包装异常
        }

        const startScan = () => {
            if (!document.body) return;
            if (!isCurrentPagePaused()) {
                maskRoot(document.body, false);
            }
            observer.observe(document.body, {
                childList: true,
                subtree: true,
                characterData: true,
            });
        };

        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', startScan, { once: true });
        } else {
            startScan();
        }
    }

    init();
})();
