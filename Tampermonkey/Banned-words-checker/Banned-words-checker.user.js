// ==UserScript==
// @name         违禁词检查助手（纯本地无限次）
// @namespace    https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Banned-words-checker
// @version      0.3.2
// @description  按 Option+Shift+W (Alt+Shift+W) 或通过篡改猴菜单呼出：纯本地离线检测广告法极限词、功效夸大词、平台引流词，支持一键下载缓存开源扩展词库、按上游提交时间检查更新与输入框无损扫描，永久离线不限次
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/Banned-words-checker
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Banned-words-checker/Banned-words-checker.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/Banned-words-checker/Banned-words-checker.user.js
// @match        *://*/*
// @grant        GM_registerMenuCommand
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_xmlhttpRequest
// @connect      raw.githubusercontent.com
// @connect      fastly.jsdelivr.net
// @connect      api.github.com
// @run-at       document-idle
// @noframes
// ==/UserScript==

(() => {
  'use strict';

  const HOST_ID = '__ag_banned_words_host__';
  const HIGHLIGHT_CLASS = '__ag_bw_mark__';
  const INPUT_FLAG_CLASS = '__ag_bw_input_hit__';
  const STYLE_ID = '__ag_bw_page_style__';
  const STORAGE_CUSTOM_KEY = 'custom_words_text';
  const STORAGE_CATS_KEY = 'enabled_categories';
  const STORAGE_REMOTE_CACHE_KEY = 'remote_lexicon_cache_v1';
  const STORAGE_CUSTOM_URLS_KEY = 'remote_custom_urls_v1';

  const CATEGORIES = [
    {
      id: 'extreme',
      name: '广告法极限词',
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
      color: '#ea580c',
      bg: '#ffedd5',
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
      color: '#a16207',
      bg: '#fef9c3',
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
      color: '#0f766e',
      bg: '#ccfbf1',
      words: [
        '加微信', '加V', '加微', '微信号', '加我微信', '私信我', '私聊领', '私信领', 'VX', 'vx',
        '点击下方链接', '私下交易', '站外交易', '好评返现', '返现', '刷单', '兼职日结', '日入过万',
        '月入过万', '躺赚', '暴力引流', '薅羊毛', '白嫖', '免费领', '戳主页', '看置顶', '看简介',
        '进群', '拉群', '二维码', '扫码领', '企微', '扣扣', 'QQ群', '微商', '代理加盟', '招代理'
      ]
    }
  ];

  // 公开 GitHub 词库订阅预设（高区分度语义色板，支持按上游提交时间检查更新）
  const REMOTE_PRESETS = [
    {
      id: 'remote_politics_konsheng',
      name: '时政合规（主库）',
      color: '#1d4ed8',
      bg: '#dbeafe',
      repo: 'Konsheng/Sensitive-lexicon',
      filePath: 'Vocabulary/政治类型.txt',
      url: 'https://raw.githubusercontent.com/Konsheng/Sensitive-lexicon/main/Vocabulary/%E6%94%BF%E6%B2%BB%E7%B1%BB%E5%9E%8B.txt',
      fallbackUrl: 'https://fastly.jsdelivr.net/gh/Konsheng/Sensitive-lexicon@main/Vocabulary/%E6%94%BF%E6%B2%BB%E7%B1%BB%E5%9E%8B.txt'
    },
    {
      id: 'remote_politics_fwwdn',
      name: '时政合规（补充）',
      color: '#0369a1',
      bg: '#e0f2fe',
      repo: 'fwwdn/sensitive-stop-words',
      filePath: '政治类.txt',
      url: 'https://raw.githubusercontent.com/fwwdn/sensitive-stop-words/master/%E6%94%BF%E6%B2%BB%E7%B1%BB.txt',
      fallbackUrl: 'https://fastly.jsdelivr.net/gh/fwwdn/sensitive-stop-words@master/%E6%94%BF%E6%B2%BB%E7%B1%BB.txt'
    },
    {
      id: 'remote_violence_konsheng',
      name: '暴恐违禁',
      color: '#334155',
      bg: '#e2e8f0',
      repo: 'Konsheng/Sensitive-lexicon',
      filePath: 'Vocabulary/暴恐词库.txt',
      url: 'https://raw.githubusercontent.com/Konsheng/Sensitive-lexicon/main/Vocabulary/%E6%9A%B4%E6%81%90%E8%AF%8D%E5%BA%93.txt',
      fallbackUrl: 'https://fastly.jsdelivr.net/gh/Konsheng/Sensitive-lexicon@main/Vocabulary/%E6%9A%B4%E6%81%90%E8%AF%8D%E5%BA%93.txt'
    },
    {
      id: 'remote_corruption_konsheng',
      name: '反腐廉政',
      color: '#92400e',
      bg: '#fde68a',
      repo: 'Konsheng/Sensitive-lexicon',
      filePath: 'Vocabulary/贪腐词库.txt',
      url: 'https://raw.githubusercontent.com/Konsheng/Sensitive-lexicon/main/Vocabulary/%E8%B4%AA%E8%85%90%E8%AF%8D%E5%BA%93.txt',
      fallbackUrl: 'https://fastly.jsdelivr.net/gh/Konsheng/Sensitive-lexicon@main/Vocabulary/%E8%B4%AA%E8%85%90%E8%AF%8D%E5%BA%93.txt'
    },
    {
      id: 'remote_porn_konsheng',
      name: '色情低俗',
      color: '#db2777',
      bg: '#fce7f3',
      repo: 'Konsheng/Sensitive-lexicon',
      filePath: 'Vocabulary/色情类型.txt',
      url: 'https://raw.githubusercontent.com/Konsheng/Sensitive-lexicon/main/Vocabulary/%E8%89%B2%E6%83%85%E7%B1%BB%E5%9E%8B.txt',
      fallbackUrl: 'https://fastly.jsdelivr.net/gh/Konsheng/Sensitive-lexicon@main/Vocabulary/%E8%89%B2%E6%83%85%E7%B1%BB%E5%9E%8B.txt'
    },
    {
      id: 'remote_ad_konsheng',
      name: '广告营销扩展',
      color: '#15803d',
      bg: '#dcfce7',
      repo: 'Konsheng/Sensitive-lexicon',
      filePath: 'Vocabulary/广告类型.txt',
      url: 'https://raw.githubusercontent.com/Konsheng/Sensitive-lexicon/main/Vocabulary/%E5%B9%BF%E5%91%8A%E7%B1%BB%E5%9E%8B.txt',
      fallbackUrl: 'https://fastly.jsdelivr.net/gh/Konsheng/Sensitive-lexicon@main/Vocabulary/%E5%B9%BF%E5%91%8A%E7%B1%BB%E5%9E%8B.txt'
    }
  ];

  let shadowRoot = null;
  let activeTab = 'page'; // 'page' | 'text' | 'remote' | 'custom'
  let enabledCats = loadEnabledCategories();
  let customWordsText = loadCustomWordsText();
  let remoteCache = loadRemoteCache(); // { [id]: { words, updatedAt, syncedTs, remoteDate, remoteTs, hasUpdate } }
  let customRemoteUrls = loadCustomRemoteUrls(); // { id, name, url }[]
  let pageMatches = [];
  let cachedTrie = null;
  let trieDirty = true;
  let panelPos = { top: 20, right: 20, left: null };

  function loadEnabledCategories() {
    try {
      const saved = GM_getValue(STORAGE_CATS_KEY, null);
      if (Array.isArray(saved) && saved.length > 0) return new Set(saved);
    } catch (_) {}
    return new Set(CATEGORIES.map((c) => c.id).concat(['custom']));
  }

  function saveEnabledCategories() {
    trieDirty = true;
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
    trieDirty = true;
    try {
      GM_setValue(STORAGE_CUSTOM_KEY, text);
    } catch (_) {}
  }

  function loadRemoteCache() {
    try {
      const saved = GM_getValue(STORAGE_REMOTE_CACHE_KEY, null);
      if (saved && typeof saved === 'object') return saved;
    } catch (_) {}
    return {};
  }

  function saveRemoteCache() {
    trieDirty = true;
    try {
      GM_setValue(STORAGE_REMOTE_CACHE_KEY, remoteCache);
    } catch (_) {}
  }

  function loadCustomRemoteUrls() {
    try {
      const saved = GM_getValue(STORAGE_CUSTOM_URLS_KEY, null);
      if (Array.isArray(saved)) return saved;
    } catch (_) {}
    return [];
  }

  function saveCustomRemoteUrls() {
    trieDirty = true;
    try {
      GM_setValue(STORAGE_CUSTOM_URLS_KEY, customRemoteUrls);
    } catch (_) {}
  }

  function getAllRemoteSources() {
    return [
      ...REMOTE_PRESETS,
      ...customRemoteUrls.map((u) => ({
        id: u.id,
        name: u.name,
        color: '#4338ca',
        bg: '#e0e7ff',
        url: u.url,
        isCustomUrl: true
      }))
    ];
  }

  const MAX_WORD_LENGTH = 64;
  const MAX_SOURCE_WORDS = 20000;
  const MAX_TOTAL_TRIE_WORDS = 80000;
  const MAX_CUSTOM_REMOTE_URLS = 20;
  const MAX_REMOTE_BYTES = 2 * 1024 * 1024;

  function parseCustomWords(text) {
    const out = [];
    const seen = new Set();
    for (const raw of String(text || '').split(/[\n,，、;；]+/)) {
      const w = raw.trim();
      if (w.length < 2 || w.length > MAX_WORD_LENGTH) continue;
      const key = w.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(w);
      if (out.length >= MAX_SOURCE_WORDS) break;
    }
    return out;
  }

  function parseRemoteTxt(rawText) {
    const out = [];
    const seen = new Set();
    const lines = String(rawText || '').split(/\r?\n/);
    for (const line of lines) {
      const w = line.trim().replace(/,$/, '').trim();
      // 过滤空行、注释行、单字及超长异常词条
      if (!w || w.length < 2 || w.length > MAX_WORD_LENGTH || w.startsWith('#') || w.startsWith('//')) continue;
      const key = w.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        out.push(w);
        if (out.length >= MAX_SOURCE_WORDS) break;
      }
    }
    return out;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function safeCssColor(val, fallback) {
    const s = String(val || '').trim();
    return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
  }

  function isBlockedIpOrHost(hostname) {
    const raw = String(hostname || '').trim().toLowerCase().replace(/^\[|\]$/g, '');
    if (!raw) return true;
    const host = raw.split('%')[0];
    if (
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.endsWith('.lan') ||
      host.endsWith('.home.arpa') ||
      !host.includes('.')
    ) {
      return true;
    }
    // 拦截纯数字、八进制、十六进制编码 IP（例如 2130706433 / 0x7f000001 / 0177.0.0.1）
    if (/^\d+$/.test(host) || /^0x[0-9a-f]+$/i.test(host)) return true;
    if (/^0\d+\./.test(host) || /\.0\d+/.test(host)) return true;
    const ipv4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4) {
      const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
      if (ipv4.slice(1).some((p) => Number(p) > 255)) return true;
      if (
        a === 0 ||
        a === 10 ||
        a === 127 ||
        (a === 100 && b >= 64 && b <= 127) ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168) ||
        (a === 198 && (b === 18 || b === 19)) ||
        a >= 224
      ) {
        return true;
      }
    }
    if (host.includes(':')) {
      if (
        host === '::' ||
        host === '::1' ||
        host.startsWith('fe80:') ||
        host.startsWith('fc') ||
        host.startsWith('fd') ||
        host.startsWith('::ffff:')
      ) {
        return true;
      }
    }
    return false;
  }

  function validateRemoteUrl(raw) {
    try {
      const parsed = new URL(String(raw || '').trim());
      if (parsed.protocol !== 'https:') {
        return { ok: false, reason: '仅支持公网 HTTPS 协议的词库链接' };
      }
      if (parsed.username || parsed.password) {
        return { ok: false, reason: '链接不得包含用户名或密码' };
      }
      if (isBlockedIpOrHost(parsed.hostname)) {
        return { ok: false, reason: '不允许添加本地、局域网或内网地址' };
      }
      return { ok: true, url: parsed.href };
    } catch (_) {
      return { ok: false, reason: '请输入有效的公网 HTTPS 词库链接' };
    }
  }

  function fetchRequest(url, method = 'GET') {
    const check = validateRemoteUrl(url);
    if (!check.ok) {
      return Promise.reject(new Error(check.reason));
    }
    return new Promise((resolve, reject) => {
      GM_xmlhttpRequest({
        method,
        url: check.url,
        anonymous: true,
        timeout: 15000,
        onload(resp) {
          if (resp.status >= 200 && resp.status < 300) {
            if ((resp.responseText || '').length > MAX_REMOTE_BYTES) {
              reject(new Error('词库文件超过 2MB 限制，已中止加载'));
              return;
            }
            resolve(resp);
          } else {
            reject(new Error(`HTTP ${resp.status}`));
          }
        },
        onerror: () => reject(new Error('网络请求失败')),
        ontimeout: () => reject(new Error('请求超时'))
      });
    });
  }

  function formatShortDate(isoOrTs) {
    if (!isoOrTs) return '';
    const d = new Date(isoOrTs);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }

  function formatLocalTime(ts) {
    if (!ts) return '';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '';
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  async function fetchUpstreamTimestamp(source) {
    // GitHub 预设词库：通过 GitHub Commits API 查该文件最近一次提交时间
    if (source.repo && source.filePath) {
      const apiUrl = `https://api.github.com/repos/${source.repo}/commits?path=${encodeURIComponent(source.filePath)}&per_page=1`;
      const resp = await fetchRequest(apiUrl, 'GET');
      const data = JSON.parse(resp.responseText || '[]');
      const iso = data?.[0]?.commit?.committer?.date || data?.[0]?.commit?.author?.date;
      if (iso) {
        return { remoteTs: new Date(iso).getTime(), remoteDate: formatShortDate(iso) };
      }
      return null;
    }
    // 自定义链接：用 HEAD 查 Last-Modified 响应头
    try {
      const resp = await fetchRequest(source.url, 'HEAD');
      const m = (resp.responseHeaders || '').match(/last-modified:\s*([^\r\n]+)/i);
      if (m && m[1]) {
        const ts = new Date(m[1].trim()).getTime();
        if (!Number.isNaN(ts)) {
          return { remoteTs: ts, remoteDate: formatShortDate(ts) };
        }
      }
    } catch (_) {}
    return null;
  }

  async function checkSourceUpdate(source) {
    const info = await fetchUpstreamTimestamp(source);
    if (!info) return { checked: false, hasUpdate: false };
    const entry = remoteCache[source.id];
    const hasUpdate = Boolean(entry && entry.syncedTs && info.remoteTs > entry.syncedTs);
    if (entry) {
      entry.remoteTs = info.remoteTs;
      entry.remoteDate = info.remoteDate;
      entry.hasUpdate = hasUpdate;
    } else {
      remoteCache[source.id] = {
        words: [],
        updatedAt: '',
        syncedTs: 0,
        remoteTs: info.remoteTs,
        remoteDate: info.remoteDate,
        hasUpdate: false
      };
    }
    saveRemoteCache();
    return { checked: true, hasUpdate, remoteDate: info.remoteDate };
  }

  async function syncRemoteSource(source) {
    let raw = '';
    try {
      raw = (await fetchRequest(source.url, 'GET')).responseText;
    } catch (err) {
      if (source.fallbackUrl) {
        raw = (await fetchRequest(source.fallbackUrl, 'GET')).responseText;
      } else {
        throw err;
      }
    }
    const words = parseRemoteTxt(raw);
    const now = Date.now();
    const prev = remoteCache[source.id] || {};
    let remoteMeta = { remoteTs: prev.remoteTs || 0, remoteDate: prev.remoteDate || '' };
    if (!remoteMeta.remoteDate) {
      try {
        const fetched = await fetchUpstreamTimestamp(source);
        if (fetched) remoteMeta = fetched;
      } catch (_) {}
    }
    remoteCache[source.id] = {
      words,
      updatedAt: formatLocalTime(now),
      syncedTs: now,
      remoteTs: remoteMeta.remoteTs,
      remoteDate: remoteMeta.remoteDate,
      hasUpdate: false
    };
    enabledCats.add(source.id);
    saveRemoteCache();
    saveEnabledCategories();
    return words.length;
  }

  // 构建 Trie 前缀树，支持数万级词库毫秒级前向最长匹配
  function getTrie() {
    if (!trieDirty && cachedTrie) return cachedTrie;
    const root = Object.create(null);
    let count = 0;

    const insert = (word, meta) => {
      if (count >= MAX_TOTAL_TRIE_WORDS) return;
      const w = String(word || '').trim();
      if (w.length < 2 || w.length > MAX_WORD_LENGTH) return;
      const lower = w.toLowerCase();
      let node = root;
      for (let i = 0; i < lower.length; i++) {
        const ch = lower[i];
        if (!node[ch]) node[ch] = Object.create(null);
        node = node[ch];
      }
      if (!node.$meta) {
        node.$meta = meta;
        count += 1;
      }
    };

    for (const cat of CATEGORIES) {
      if (!enabledCats.has(cat.id)) continue;
      for (const w of cat.words) {
        insert(w, { word: w, catId: cat.id, catName: cat.name, color: cat.color, bg: cat.bg });
      }
    }

    if (enabledCats.has('custom')) {
      for (const w of parseCustomWords(customWordsText)) {
        insert(w, { word: w, catId: 'custom', catName: '自定义词库', color: '#7c3aed', bg: '#ede9fe' });
      }
    }

    for (const src of getAllRemoteSources()) {
      if (!enabledCats.has(src.id)) continue;
      const entry = remoteCache[src.id];
      if (!entry || !Array.isArray(entry.words)) continue;
      for (const w of entry.words) {
        insert(w, { word: w, catId: src.id, catName: src.name, color: src.color, bg: src.bg });
      }
    }

    cachedTrie = { root, count };
    trieDirty = false;
    return cachedTrie;
  }

  function findMatchesInText(text) {
    const { root, count } = getTrie();
    if (!count || !text) return [];
    const lower = text.toLowerCase();
    const len = lower.length;
    const matches = [];

    let i = 0;
    while (i < len) {
      let node = root[lower[i]];
      if (!node) {
        i += 1;
        continue;
      }
      let bestEnd = -1;
      let bestMeta = null;
      let j = i;
      while (node) {
        if (node.$meta) {
          bestEnd = j + 1;
          bestMeta = node.$meta;
        }
        j += 1;
        if (j >= len) break;
        node = node[lower[j]];
      }
      if (bestMeta) {
        matches.push({ start: i, end: bestEnd, text: text.slice(i, bestEnd), meta: bestMeta });
        i = bestEnd;
      } else {
        i += 1;
      }
    }
    return matches;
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
      .${INPUT_FLAG_CLASS} {
        outline: 2px dashed #dc2626 !important;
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
    document.querySelectorAll(`.${INPUT_FLAG_CLASS}`).forEach((el) => {
      el.classList.remove(INPUT_FLAG_CLASS);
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

    const { count } = getTrie();
    if (!count) return [];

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
      const matches = findMatchesInText(text);
      if (matches.length === 0) continue;

      const frag = document.createDocumentFragment();
      let lastIdx = 0;

      for (const m of matches) {
        if (m.start > lastIdx) {
          frag.appendChild(document.createTextNode(text.slice(lastIdx, m.start)));
        }
        const meta = m.meta;
        const mark = document.createElement('mark');
        mark.className = HIGHLIGHT_CLASS;
        mark.textContent = m.text;
        mark.style.backgroundColor = meta.bg;
        mark.style.color = meta.color;
        mark.title = `[${meta.catName}] 敏感/违禁词：${m.text}`;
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
        statMap.get(statKey).elements.push({ type: 'mark', el: mark });
        lastIdx = m.end;
      }

      if (lastIdx < text.length) {
        frag.appendChild(document.createTextNode(text.slice(lastIdx)));
      }

      if (node.parentNode) {
        node.parentNode.replaceChild(frag, node);
      }
    }

    // 同步扫描页面可见的输入框（textarea / input）与富文本编辑框（contenteditable），不篡改其内部 DOM
    const editableNodes = collectVisibleEditableElements();
    for (const el of editableNodes) {
      const isField = el.tagName === 'TEXTAREA' || el.tagName === 'INPUT';
      const val = isField ? (el.value || '') : (el.innerText || '');
      if (!val.trim()) continue;
      const matches = findMatchesInText(val);
      if (matches.length === 0) continue;

      el.classList.add(INPUT_FLAG_CLASS);
      for (const m of matches) {
        const meta = m.meta;
        const statKey = meta.word.toLowerCase();
        if (!statMap.has(statKey)) {
          statMap.set(statKey, {
            word: meta.word,
            catId: meta.catId,
            catName: meta.catName,
            color: meta.color,
            bg: meta.bg,
            elements: [],
            cursor: 0,
            inInput: false
          });
        }
        const entry = statMap.get(statKey);
        entry.inInput = true;
        entry.elements.push({
          type: isField ? 'field' : 'editable',
          el,
          start: m.start,
          end: m.end
        });
      }
    }

    pageMatches = Array.from(statMap.values()).sort((a, b) => b.elements.length - a.elements.length);
    return pageMatches;
  }

  function collectVisibleEditableElements() {
    const candidates = Array.from(
      document.querySelectorAll('textarea, input[type="text"], input[type="search"], input:not([type]), [contenteditable="true"], [contenteditable=""]')
    );
    const result = [];
    for (const el of candidates) {
      if (el.id === HOST_ID || el.closest(`#${HOST_ID}`)) continue;
      // 跳过嵌套在其他 contenteditable 内部的子节点，避免重复统计
      if (el.parentElement && el.parentElement.closest('[contenteditable="true"], [contenteditable=""]')) continue;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) continue;
      result.push(el);
    }
    return result;
  }

  function analyzePlainText(text) {
    if (!text) return { html: '', hits: [], total: 0, cleaned: '' };
    const matches = findMatchesInText(text);
    if (matches.length === 0) {
      return { html: escapeHtml(text), hits: [], total: 0, cleaned: text };
    }

    const statMap = new Map();
    let html = '';
    let cleaned = '';
    let lastIdx = 0;

    for (const m of matches) {
      if (m.start > lastIdx) {
        const plain = text.slice(lastIdx, m.start);
        html += escapeHtml(plain);
        cleaned += plain;
      }
      const meta = m.meta;
      html += `<mark style="background:${meta.bg};color:${meta.color};padding:1px 3px;border-radius:3px;font-weight:600;" title="${escapeHtml(meta.catName)}">${escapeHtml(m.text)}</mark>`;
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
      lastIdx = m.end;
    }

    if (lastIdx < text.length) {
      const tail = text.slice(lastIdx);
      html += escapeHtml(tail);
      cleaned += tail;
    }

    const hits = Array.from(statMap.values()).sort((a, b) => b.count - a.count);
    return { html, hits, total: matches.length, cleaned };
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
    const remoteSources = getAllRemoteSources();
    const cachedRemoteSources = remoteSources.filter((s) => remoteCache[s.id]?.words?.length > 0);
    const activeTotalWords = getTrie().count;

    const renderPill = (id, name, count, color, bg) => {
      const checked = enabledCats.has(id);
      const safeId = escapeHtml(id);
      const safeColor = safeCssColor(color, '#374151');
      const safeBg = safeCssColor(bg, '#f3f4f6');
      const style = checked
        ? `background:${safeBg};border-color:${safeColor}55;color:${safeColor};font-weight:600;`
        : `background:#f3f4f6;border-color:#e5e7eb;color:#6b7280;`;
      return `
        <label class="cat-pill" style="${style}">
          <input type="checkbox" data-cat="${safeId}" ${checked ? 'checked' : ''} />
          <span class="dot" style="background:${safeColor}"></span>
          <span>${escapeHtml(name)} (${count})</span>
        </label>
      `;
    };

    const catPillsHtml = CATEGORIES.map((cat) => renderPill(cat.id, cat.name, cat.words.length, cat.color, cat.bg)).join('')
      + cachedRemoteSources.map((src) => renderPill(src.id, src.name, remoteCache[src.id]?.words?.length || 0, src.color, src.bg)).join('')
      + renderPill('custom', '自定义', customCount, '#7c3aed', '#ede9fe');

    let bodyHtml = '';
    if (activeTab === 'page') {
      const listHtml = pageMatches.length === 0
        ? `<div class="empty">当前网页未发现已勾选分类的违禁/敏感词 ✅<br><span class="sub">当前已启用 ${activeTotalWords.toLocaleString()} 词 · 可在「扩展词库」按需下载更多分类</span></div>`
        : pageMatches.map((item, idx) => {
            const safeColor = safeCssColor(item.color, '#374151');
            const safeBg = safeCssColor(item.bg, '#f3f4f6');
            return `
            <div class="hit-row" data-idx="${idx}" style="border-left:3px solid ${safeColor}">
              <div class="hit-left">
                <span class="word-chip" style="background:${safeBg};color:${safeColor}">${escapeHtml(item.word)}</span>
                <span class="cat-tag">${escapeHtml(item.catName)}${item.inInput ? ' · 含输入框' : ''}</span>
              </div>
              <div class="hit-right">
                <span class="count-badge">${item.elements.length} 处</span>
                <button class="mini-btn" data-jump="${idx}">定位</button>
              </div>
            </div>
          `;
          }).join('');

      bodyHtml = `
        <div class="toolbar">
          <button class="btn primary" id="btn-rescan">重新扫描</button>
          <button class="btn" id="btn-clear-hl">清除标红</button>
          <span class="summary">共命中 <b>${totalPageHits}</b> 处（${pageMatches.length} 个词）</span>
        </div>
        <div class="list">${listHtml}</div>
      `;
    } else if (activeTab === 'text') {
      bodyHtml = `
        <textarea id="input-text" class="textarea" placeholder="把公众号、小红书、抖音或商品文案粘贴到这里，实时标红敏感词（纯本地检测，不上传网络、不限次数）..."></textarea>
        <div class="toolbar">
          <button class="btn primary" id="btn-copy-clean">复制清理后文案</button>
          <button class="btn" id="btn-grab-editor">读取页面输入框</button>
          <button class="btn" id="btn-clear-text">清空</button>
          <span class="summary" id="text-summary">等待输入文案</span>
        </div>
        <div id="text-preview" class="preview">检测结果会显示在这里...</div>
        <div id="text-hits" class="hits-wrap"></div>
      `;
    } else if (activeTab === 'remote') {
      const rowsHtml = remoteSources.map((src) => {
        const entry = remoteCache[src.id];
        const hasWords = Boolean(entry && entry.words?.length > 0);
        const parts = [];
        if (hasWords) {
          parts.push(`已缓存 ${entry.words.length.toLocaleString()} 词`);
          if (entry.updatedAt) parts.push(`同步于 ${entry.updatedAt}`);
        } else {
          parts.push('未下载');
        }
        if (entry?.remoteDate) {
          parts.push(`词库更新 ${entry.remoteDate}`);
        }
        const updateTag = entry?.hasUpdate
          ? `<span class="update-pill">有新内容</span>`
          : '';
        const safeId = escapeHtml(src.id);
        const safeColor = safeCssColor(src.color, '#374151');
        const delCustomBtn = src.isCustomUrl
          ? `<button class="mini-btn danger" data-del-url="${safeId}">删</button>`
          : '';
        return `
          <div class="remote-row" style="border-left:3px solid ${safeColor}">
            <div class="remote-meta">
              <div class="remote-title">
                <span class="dot" style="background:${safeColor}"></span>
                <span>${escapeHtml(src.name)}</span>
                ${updateTag}
              </div>
              <div class="remote-sub">${escapeHtml(parts.join(' · '))}</div>
            </div>
            <div class="remote-ops">
              <button class="mini-btn ${entry?.hasUpdate ? 'highlight' : ''}" data-sync-one="${safeId}">${hasWords ? '更新' : '下载'}</button>
              ${hasWords ? `<button class="mini-btn" data-clear-one="${safeId}">移除</button>` : ''}
              ${delCustomBtn}
            </div>
          </div>
        `;
      }).join('');

      bodyHtml = `
        <div class="tip">点一次「下载」就会存到你电脑本地，以后断网也能秒查；点「检查更新」可按上游提交时间判断词库是否有新内容。</div>
        <div class="toolbar">
          <button class="btn primary" id="btn-sync-all">一键下载全部</button>
          <button class="btn" id="btn-check-updates">检查词库更新</button>
          <button class="btn" id="btn-clear-all-remote" ${cachedRemoteSources.length === 0 ? 'disabled' : ''}>清空缓存</button>
          <span class="summary" id="remote-status">共 ${activeTotalWords.toLocaleString()} 词</span>
        </div>
        <div class="list">${rowsHtml}</div>
        <div class="add-url-box">
          <input id="new-url-name" class="input" placeholder="词库名称" style="width:100px" />
          <input id="new-url-href" class="input" placeholder="粘贴 .txt 词库链接（每行一个词）" style="flex:1" />
          <button class="btn" id="btn-add-url">添加</button>
        </div>
      `;
    } else {
      bodyHtml = `
        <div class="tip">每行一个词，或用逗号、顿号分隔。保存后自动跨网站生效，只存在你本地浏览器里。</div>
        <textarea id="custom-words-input" class="textarea" placeholder="例如：\n内部价\n独家秘制\n限时特惠">${escapeHtml(customWordsText)}</textarea>
        <div class="toolbar">
          <button class="btn primary" id="btn-save-custom">保存自定义词</button>
          <span class="summary" id="custom-status">当前共 ${customCount} 个词</span>
        </div>
      `;
    }

    const safeTop = Number.isFinite(Number(panelPos.top)) ? Number(panelPos.top) : 16;
    const safeLeft = Number.isFinite(Number(panelPos.left)) ? Number(panelPos.left) : null;
    const safeRight = Number.isFinite(Number(panelPos.right)) ? Number(panelPos.right) : 16;

    shadowRoot.innerHTML = `
      <style>
        :host { all: initial; }
        .panel {
          position: fixed;
          top: ${safeTop}px;
          ${safeLeft !== null ? `left: ${safeLeft}px;` : `right: ${safeRight}px;`}
          width: 486px;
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
          cursor: move;
          user-select: none;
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
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          border-bottom: 1px solid #e5e7eb;
          background: #f9fafb;
        }
        .tab {
          padding: 9px 4px;
          border: none;
          background: transparent;
          font-size: 12px;
          font-weight: 500;
          color: #4b5563;
          cursor: pointer;
          border-bottom: 2px solid transparent;
        }
        .tab.active {
          color: #2563eb;
          border-bottom-color: #2563eb;
          background: #fff;
          font-weight: 600;
        }
        .cats {
          display: flex;
          flex-wrap: wrap;
          gap: 5px;
          padding: 9px 12px;
          border-bottom: 1px solid #f3f4f6;
          background: #fcfcfd;
          max-height: 92px;
          overflow-y: auto;
        }
        .cat-pill {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          padding: 4px 8px;
          border-radius: 999px;
          background: #f3f4f6;
          border: 1px solid #e5e7eb;
          font-size: 12px;
          cursor: pointer;
          user-select: none;
          transition: background 0.15s, border-color 0.15s;
        }
        .cat-pill:hover { background: #e5e7eb; }
        .cat-pill input { margin: 0; }
        .btn:disabled { opacity: 0.45; cursor: not-allowed; }
        .dot { width: 7px; height: 7px; border-radius: 50%; display: inline-block; flex-shrink: 0; }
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
          gap: 7px;
          flex-wrap: wrap;
        }
        .btn {
          padding: 6px 10px;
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
          max-height: 310px;
          overflow-y: auto;
        }
        .hit-row, .remote-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 7px 10px;
          border: 1px solid #f3f4f6;
          border-radius: 8px;
          background: #f9fafb;
        }
        .hit-left { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
        .hit-right, .remote-ops { display: flex; align-items: center; gap: 5px; flex-shrink: 0; }
        .remote-meta { min-width: 0; flex: 1; }
        .remote-title { display: flex; align-items: center; gap: 6px; font-weight: 600; font-size: 12px; }
        .remote-sub { font-size: 11px; color: #6b7280; margin-top: 2px; }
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
        .mini-btn.highlight { background: #2563eb; border-color: #2563eb; color: #fff; }
        .mini-btn.highlight:hover { background: #1d4ed8; color: #fff; }
        .mini-btn.danger:hover { background: #fef2f2; border-color: #fecaca; color: #dc2626; }
        .update-pill {
          font-size: 10px;
          padding: 1px 6px;
          border-radius: 999px;
          background: #dcfce7;
          color: #15803d;
          font-weight: 600;
        }
        .empty {
          text-align: center;
          padding: 26px 12px;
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
        .input {
          padding: 6px 8px;
          border: 1px solid #d1d5db;
          border-radius: 7px;
          font-size: 12px;
          outline: none;
        }
        .input:focus { border-color: #2563eb; }
        .add-url-box {
          display: flex;
          gap: 6px;
          align-items: center;
        }
        .preview {
          padding: 10px;
          border-radius: 8px;
          background: #f9fafb;
          border: 1px solid #e5e7eb;
          max-height: 170px;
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
            <span class="badge">本地离线 · 无限次</span>
          </div>
          <button class="close-btn" id="btn-close" title="关闭面板">×</button>
        </div>
        <div class="tabs">
          <button class="tab ${activeTab === 'page' ? 'active' : ''}" data-tab="page">查当前页</button>
          <button class="tab ${activeTab === 'text' ? 'active' : ''}" data-tab="text">贴文案查</button>
          <button class="tab ${activeTab === 'remote' ? 'active' : ''}" data-tab="remote">扩展词库</button>
          <button class="tab ${activeTab === 'custom' ? 'active' : ''}" data-tab="custom">自己加词</button>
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

    // 标题栏支持拖拽移动，避免遮挡页面右上角
    const headerEl = shadowRoot.querySelector('.header');
    const panelEl = shadowRoot.querySelector('.panel');
    if (headerEl && panelEl) {
      headerEl.addEventListener('mousedown', (ev) => {
        if (ev.target.closest('button')) return;
        const rect = panelEl.getBoundingClientRect();
        const startX = ev.clientX;
        const startY = ev.clientY;
        const origLeft = rect.left;
        const origTop = rect.top;
        const onMove = (mEv) => {
          const nextLeft = Math.max(8, Math.min(window.innerWidth - rect.width - 8, origLeft + (mEv.clientX - startX)));
          const nextTop = Math.max(8, Math.min(window.innerHeight - 60, origTop + (mEv.clientY - startY)));
          panelPos = { top: nextTop, left: nextLeft, right: null };
          panelEl.style.left = `${nextLeft}px`;
          panelEl.style.top = `${nextTop}px`;
          panelEl.style.right = 'auto';
        };
        const onUp = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onUp);
        };
        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onUp);
      });
    }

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
          const target = item.elements[item.cursor % item.elements.length];
          item.cursor = (item.cursor + 1) % item.elements.length;
          if (!target || !target.el) return;
          target.el.scrollIntoView({ behavior: 'smooth', block: 'center' });
          if (target.type === 'mark') {
            target.el.classList.add('__ag_bw_focus__');
          } else if (target.type === 'field') {
            target.el.focus();
            try { target.el.setSelectionRange(target.start, target.end); } catch (_) {}
          } else if (target.type === 'editable') {
            target.el.focus();
          }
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
      shadowRoot.getElementById('btn-grab-editor')?.addEventListener('click', () => {
        const editors = collectVisibleEditableElements();
        const texts = editors
          .map((el) => (el.tagName === 'TEXTAREA' || el.tagName === 'INPUT' ? el.value : el.innerText) || '')
          .map((t) => t.trim())
          .filter(Boolean);
        if (texts.length === 0) {
          const sum = shadowRoot.getElementById('text-summary');
          if (sum) sum.textContent = '当前页面没有检测到有内容的输入框';
          return;
        }
        if (textarea) {
          textarea.value = texts.join('\n\n');
          updateTextCheck();
        }
      });
      shadowRoot.getElementById('btn-copy-clean')?.addEventListener('click', async (e) => {
        if (!e.isTrusted) return;
        const raw = textarea?.value || '';
        const { cleaned } = analyzePlainText(raw);
        try {
          await navigator.clipboard.writeText(cleaned);
          const sum = shadowRoot.getElementById('text-summary');
          if (sum) sum.textContent = '已复制清理后的文案 ✅';
        } catch (_) {}
      });
    } else if (activeTab === 'remote') {
      const statusEl = shadowRoot.getElementById('remote-status');
      const setStatus = (msg) => { if (statusEl) statusEl.textContent = msg; };
      const allSources = getAllRemoteSources();

      shadowRoot.querySelectorAll('button[data-sync-one]').forEach((btn) => {
        btn.addEventListener('click', async (e) => {
          if (!e.isTrusted) return;
          const src = allSources.find((s) => s.id === btn.dataset.syncOne);
          if (!src) return;
          btn.disabled = true;
          btn.textContent = '拉取中...';
          setStatus(`正在拉取「${src.name}」...`);
          try {
            const cnt = await syncRemoteSource(src);
            renderPanel();
            const s = shadowRoot.getElementById('remote-status');
            if (s) s.textContent = `已缓存 ${cnt.toLocaleString()} 词 ✅`;
          } catch (err) {
            btn.disabled = false;
            btn.textContent = '重试';
            setStatus(`拉取失败：${err.message}`);
          }
        });
      });

      shadowRoot.querySelectorAll('button[data-clear-one]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          if (!e.isTrusted) return;
          const id = btn.dataset.clearOne;
          delete remoteCache[id];
          enabledCats.delete(id);
          saveRemoteCache();
          saveEnabledCategories();
          renderPanel();
        });
      });

      shadowRoot.querySelectorAll('button[data-del-url]').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          if (!e.isTrusted) return;
          const id = btn.dataset.delUrl;
          customRemoteUrls = customRemoteUrls.filter((u) => u.id !== id);
          delete remoteCache[id];
          enabledCats.delete(id);
          saveCustomRemoteUrls();
          saveRemoteCache();
          saveEnabledCategories();
          renderPanel();
        });
      });

      const batchSync = async (list) => {
        let ok = 0;
        let totalWords = 0;
        for (const src of list) {
          setStatus(`正在拉取（${ok + 1}/${list.length}）：${src.name}...`);
          try {
            totalWords += await syncRemoteSource(src);
            ok += 1;
          } catch (_) {}
        }
        renderPanel();
        const s = shadowRoot.getElementById('remote-status');
        if (s) s.textContent = `成功拉取 ${ok}/${list.length} 个词库（共 ${totalWords.toLocaleString()} 词）✅`;
      };

      shadowRoot.getElementById('btn-sync-all')?.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
        batchSync(allSources);
      });

      shadowRoot.getElementById('btn-check-updates')?.addEventListener('click', async (e) => {
        if (!e.isTrusted) return;
        const btn = shadowRoot.getElementById('btn-check-updates');
        if (btn) { btn.disabled = true; btn.textContent = '检查中...'; }
        let updatedCount = 0;
        let checkedCount = 0;
        for (const src of allSources) {
          setStatus(`正在检查（${checkedCount + 1}/${allSources.length}）：${src.name}...`);
          try {
            const res = await checkSourceUpdate(src);
            if (res.checked) checkedCount += 1;
            if (res.hasUpdate) updatedCount += 1;
          } catch (_) {}
        }
        renderPanel();
        const s = shadowRoot.getElementById('remote-status');
        if (s) {
          s.textContent = updatedCount > 0
            ? `发现 ${updatedCount} 个词库有新内容 🔔`
            : `已检查 ${checkedCount} 个词库，均为最新 ✅`;
        }
      });

      shadowRoot.getElementById('btn-clear-all-remote')?.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
        for (const src of allSources) {
          delete remoteCache[src.id];
          enabledCats.delete(src.id);
        }
        saveRemoteCache();
        saveEnabledCategories();
        renderPanel();
      });

      shadowRoot.getElementById('btn-add-url')?.addEventListener('click', async (e) => {
        if (!e.isTrusted) return;
        const nameInput = shadowRoot.getElementById('new-url-name');
        const hrefInput = shadowRoot.getElementById('new-url-href');
        const name = (nameInput?.value || '').trim().slice(0, 40) || '自定义远程词库';
        const rawUrl = (hrefInput?.value || '').trim();
        const check = validateRemoteUrl(rawUrl);
        if (!check.ok) {
          setStatus(check.reason);
          return;
        }
        if (customRemoteUrls.some((item) => item.url === check.url)) {
          setStatus('该词库链接已存在');
          return;
        }
        if (customRemoteUrls.length >= MAX_CUSTOM_REMOTE_URLS) {
          setStatus(`最多只可添加 ${MAX_CUSTOM_REMOTE_URLS} 个自定义词库`);
          return;
        }
        const id = `remote_custom_${Date.now()}`;
        customRemoteUrls.push({ id, name, url: check.url });
        saveCustomRemoteUrls();
        renderPanel();
      });
    } else if (activeTab === 'custom') {
      shadowRoot.getElementById('btn-save-custom')?.addEventListener('click', (e) => {
        if (!e.isTrusted) return;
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
      ? '未发现敏感/违禁词 ✅'
      : `命中 <b>${total}</b> 处（${hits.length} 个词）`;
    hitsEl.innerHTML = hits.map((h) => (
      `<span class="word-chip" style="background:${safeCssColor(h.bg, '#f3f4f6')};color:${safeCssColor(h.color, '#374151')}">${escapeHtml(h.word)} ×${h.count}</span>`
    )).join('');
  }

  function openPanel(defaultTab = 'page') {
    activeTab = defaultTab;
    let host = document.getElementById(HOST_ID);
    if (!host) {
      host = document.createElement('div');
      host.id = HOST_ID;
      document.documentElement.appendChild(host);
      shadowRoot = host.attachShadow({ mode: 'closed' });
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
    if (!e.isTrusted || e.isComposing || e.keyCode === 229) return;
    if (e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyW') {
      e.preventDefault();
      togglePanel();
    }
  }, true);

  GM_registerMenuCommand('🔍 违禁词检查（查网页 / 贴文案）', () => openPanel('page'));
  GM_registerMenuCommand('📚 管理扩展词库（离线缓存）', () => openPanel('remote'));
  GM_registerMenuCommand('🧹 清除当前网页标红', clearPageHighlights);
})();
