// ==UserScript==
// @name         POE2 WeGameBD增强
// @namespace    local.codex.wegame.poe2
// @version      1.2.1
// @updated      2026-12-20 12:35:00
// @description  在 WeGame 流放之路2 BD 分享页底部展示可复制的文字版 BD 信息，并在原生天赋树上四色高亮显示公共与三套武器天赋、珠宝槽与项链涂油
// @author       维克牛
// @license      MIT
// @homepageURL  https://github.com/iamvicliu/Script/tree/main/Tampermonkey/POE2-WeGameBD-enhancer
// @updateURL    https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2-WeGameBD-enhancer/POE2-WeGameBD-enhancer.user.js
// @downloadURL  https://raw.githubusercontent.com/iamvicliu/Script/main/Tampermonkey/POE2-WeGameBD-enhancer/POE2-WeGameBD-enhancer.user.js
// @match        https://www.wegame.com.cn/helper/poe2/*
// @run-at       document-idle
// @grant        GM_setClipboard
// @grant        GM_xmlhttpRequest
// @grant        GM.xmlHttpRequest
// @grant        unsafeWindow
// @connect      poe2db.tw
// @connect      cdn.poe2db.tw
// @connect      wegame.gtimg.com
// @noframes
// ==/UserScript==

(function () {
  "use strict";

  const API_BASE = "https://www.wegame.com.cn/api/v1/wegame.pallas.poe2.Profile";
  const BASE_INFO_API = "https://www.wegame.com.cn/api/v1/wegame.pallas.poe2.Poe2BaseInfo/BtGetBase";
  const PANEL_ID = "codex-poe2-skill-text-panel";
  const STYLE_ID = "codex-poe2-skill-text-style";
  const SCRIPT_UPDATED_AT = "2026-12-20 12:08:00";
  const COLLAPSE_STORAGE_KEY = "codex-poe2-wegamebd-collapse-v1";
  const PREFS_STORAGE_KEY = "codex-poe2-wegamebd-prefs-v1";
  function readUserPrefs() {
    try {
      const raw = localStorage.getItem(PREFS_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  function saveUserPrefs(patch) {
    try {
      const next = { ...readUserPrefs(), ...patch };
      localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
    } catch {}
  }
  const initialUserPrefs = readUserPrefs();
  const NAME_LANGS = ["cn", "tw", "us"];
  const NAME_LANG_LABELS = { cn: "简体", tw: "繁体", us: "EN" };

  let lastShareCode = "";
  let lastText = "";
  let lastRows = [];
  let lastEquipment = [];
  let lastJewels = [];
  let lastTalent = null;
  let lastBuildInfo = null;
  let lastPanelAttr = null;
  let lastSkillsDps = [];
  let mountWatcherStarted = false;
  let currentFilter = ["all", "active", "passive", "spirit"].includes(initialUserPrefs.filter) ? initialUserPrefs.filter : "all";
  let currentSort = ["original", "type"].includes(initialUserPrefs.sort) ? initialUserPrefs.sort : "original";
  let currentNameLang = NAME_LANGS.includes(initialUserPrefs.nameLang) ? initialUserPrefs.nameLang : "cn";
  let poe2dbNameMapsPromise = null;
  let poe2dbNameMaps = null;
  let nameLangState = "ready";
  let nameLangMessage = "";
  let panelEventGuardStarted = false;
  let lastPanelScrollSnapshot = null;
  let collapsedSections = readCollapsedSections();

  function cleanText(value) {
    return String(value ?? "")
      .replace(/\[([^|\]]+)\|([^\]]+)\]/g, "$2")
      .replace(/\s+/g, " ")
      .trim();
  }

  function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      "\"": "&quot;",
      "'": "&#39;",
    })[char]);
  }

  function readCollapsedSections() {
    try {
      const raw = localStorage.getItem(COLLAPSE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }

  function writeCollapsedSections() {
    try {
      localStorage.setItem(COLLAPSE_STORAGE_KEY, JSON.stringify(collapsedSections));
    } catch {
      // localStorage may be blocked by browser privacy settings.
    }
  }

  function isSectionCollapsed(key) {
    return Boolean(key && collapsedSections[key]);
  }

  function setSectionCollapsed(key, collapsed) {
    if (!key) return;
    collapsedSections = { ...collapsedSections, [key]: Boolean(collapsed) };
    writeCollapsedSections();
  }

  function applySectionCollapsed(section, key) {
    const collapsed = isSectionCollapsed(key);
    section.classList.toggle("codex-collapsed", collapsed);
    const button = section.querySelector("[data-collapse-section]");
    if (button) button.textContent = collapsed ? "展开" : "折叠";
  }

  function sectionTitleHtml(title, detail, collapseKey = "") {
    const count = detail ? `<span class="codex-section-title-count">${escapeHtml(detail)}</span>` : "";
    const action = collapseKey
      ? `<button type="button" class="codex-collapse-button" data-collapse-section="${escapeHtml(collapseKey)}">${isSectionCollapsed(collapseKey) ? "展开" : "折叠"}</button>`
      : "";
    return `
      <div class="codex-item-section-title">
        <div class="codex-section-title-main">
          <span class="codex-section-title-text">${escapeHtml(title)}</span>
          ${count}
          ${action}
        </div>
      </div>
    `;
  }

  function normalizeNameKey(value) {
    return cleanText(value)
      .replace(/\s+/g, " ")
      .replace(/[（）]/g, (char) => (char === "（" ? "(" : ")"))
      .trim()
      .toLowerCase();
  }

  function cleanPoe2dbLabel(value) {
    return cleanText(value)
      .replace(/<[^>]+>/g, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function simplifiedToTraditionalFallback(value) {
    const map = {
      "战":"戰","飞":"飛","级":"級","灵":"靈","体":"體","击":"擊","发":"發","触":"觸","电":"電","冰":"冰","霜":"霜","净":"淨","化":"化","虚":"虛","空":"空","冲":"衝","击":"擊","践":"踐","踏":"踏","守":"守","护":"護","野":"野","性":"性","报":"報","复":"復","从":"從","军":"軍","扩":"擴","范":"範","围":"圍","过":"過","载":"載","以":"以","己":"己","度":"度","人":"人","罗":"羅","米":"米","拉":"拉","阿":"阿","曼":"曼","娜":"娜","奉":"奉","纳":"納","持":"持","久":"久","地":"地","面":"面","狙":"狙","印":"印","记":"記","正":"正","义":"義","天":"天","降":"降","火":"火","焰":"焰","惧":"懼","赠":"贈","猎":"獵","鹿":"鹿","寒":"寒","捷":"捷","弹":"彈","幕":"幕","回":"迴","旋":"旋","斩":"斬","能":"能","量":"量","球":"球","增":"增","益":"益","效":"效","区":"區","域":"域","间":"間","间":"間","鱼":"魚","鸟":"鳥","龙":"龍","风":"風","云":"雲","会":"會","转":"轉","伤":"傷","害":"害","强":"強","袭":"襲","双":"雙","释":"釋","放":"放","压":"壓","制":"制","绝":"絕","对":"對","应":"應","导":"導","弹":"彈","连":"連","锁":"鎖","链":"鏈","击":"擊","扫":"掃","荡":"盪","圣":"聖","锤":"錘","锻":"鍛","炼":"煉","术":"術","师":"師","药":"藥","剂":"劑","药":"藥","药":"藥","药":"藥","药":"藥","药":"藥" };
    return cleanText(value).replace(/[\u4e00-\u9fff]/g, (char) => map[char] || char);
  }

  function requestText(url) {
    const gmRequest = typeof GM_xmlhttpRequest === "function"
      ? GM_xmlhttpRequest
      : (typeof GM === "object" && typeof GM.xmlHttpRequest === "function" ? GM.xmlHttpRequest : null);
    if (gmRequest) {
      return new Promise((resolve, reject) => {
        gmRequest({
          method: "GET",
          url,
          headers: {
            "User-Agent": "Mozilla/5.0",
            "Referer": "https://poe2db.tw/cn/",
          },
          onload: (response) => {
            if (response.status >= 200 && response.status < 300) resolve(response.responseText);
            else reject(new Error(`${url} HTTP ${response.status}`));
          },
          onerror: () => reject(new Error(`请求失败：${url}`)),
        });
      });
    }
    return fetch(url, { credentials: "omit" }).then((response) => {
      if (!response.ok) throw new Error(`${url} HTTP ${response.status}`);
      return response.text();
    });
  }

  async function loadPoe2dbNameMaps(force = false) {
    if (!force && poe2dbNameMaps) return poe2dbNameMaps;
    if (!force && poe2dbNameMapsPromise) return poe2dbNameMapsPromise;
    if (force) poe2dbNameMapsPromise = null;

    poe2dbNameMapsPromise = (async () => {
      const html = await requestText("https://poe2db.tw/cn/");
      const headerMatch = html.match(/https:\/\/cdn\.poe2db\.tw\/js\/poedb_header\.[a-f0-9]+\.js/);
      if (!headerMatch) throw new Error("未找到 POE2DB header 脚本");

      const headerJs = await requestText(headerMatch[0]);
      const files = {};
      for (const lang of NAME_LANGS) {
        const match = headerJs.match(new RegExp(`autocompletecb_${lang}\\.[a-z0-9]+\\.json`, "i"));
        if (match) files[lang] = `https://cdn.poe2db.tw/json/${match[0]}`;
      }

      const byValue = { ...(poe2dbNameMaps?.byValue || {}) };
      const byCnName = new Map(poe2dbNameMaps?.byCnName || []);
      await Promise.allSettled(NAME_LANGS.map(async (lang) => {
        if (!files[lang]) return;
        try {
          const list = JSON.parse(await requestText(files[lang]));
          byValue[lang] = new Map();
          for (const item of Array.isArray(list) ? list : []) {
            const value = cleanText(item.value || "");
            const label = cleanPoe2dbLabel(item.label || "");
            if (!value || !label) continue;
            byValue[lang].set(value, label);
            if (lang === "cn") {
              byCnName.set(label, value);
              byCnName.set(normalizeNameKey(label), value);
            }
          }
        } catch (error) {
          console.warn(`POE2DB ${lang} 名称数据加载失败`, error);
        }
      }));

      poe2dbNameMaps = { byValue, byCnName };
      return poe2dbNameMaps;
    })();

    return poe2dbNameMapsPromise;
  }

  function localizedName(name) {
    const cleanName = cleanText(name);
    if (!cleanName || currentNameLang === "cn" || !poe2dbNameMaps) return cleanName;
    const value = poe2dbNameMaps.byCnName.get(cleanName) || poe2dbNameMaps.byCnName.get(normalizeNameKey(cleanName));
    if (!value) return currentNameLang === "tw" ? simplifiedToTraditionalFallback(cleanName) : cleanName;
    return poe2dbNameMaps.byValue[currentNameLang]?.get(value) || (currentNameLang === "tw" ? simplifiedToTraditionalFallback(cleanName) : cleanName);
  }

  async function ensureNameLanguageLoaded() {
    if (currentNameLang === "cn") {
      nameLangState = "ready";
      nameLangMessage = "";
      updateRenderedLanguage();
      return true;
    }
    if (poe2dbNameMaps?.byValue?.[currentNameLang]) {
      nameLangState = "ready";
      nameLangMessage = "";
      updateRenderedLanguage();
      return true;
    }
    nameLangState = "loading";
    nameLangMessage = `${NAME_LANG_LABELS[currentNameLang]} 名称加载中`;
    updateRenderedLanguage();
    try {
      await loadPoe2dbNameMaps(Boolean(poe2dbNameMaps));
      nameLangState = "ready";
      nameLangMessage = "";
      updateRenderedLanguage();
      return true;
    } catch (error) {
      nameLangState = "error";
      nameLangMessage = "POE2DB 名称加载失败";
      console.warn("POE2DB 技能名称加载失败", error);
      updateRenderedLanguage();
      return false;
    }
  }

  function localizedSupportText(support) {
    const name = localizedName(support.name || "-");
    const suffix = [
      support.level && support.level !== "-" ? `Lv${support.level}` : "",
      support.quality && support.quality !== "-" ? support.quality : "",
      support.details?.length ? support.details.join(" / ") : "",
    ].filter(Boolean).join(" ");
    return suffix ? `${name}(${suffix})` : name;
  }

  function insertedRows(row) {
    if (Array.isArray(row?.inserted)) return row.inserted;
    return [
      ...(row?.supports || []).map((support) => ({ ...support, rowType: support.rowType || "被动" })),
      ...(row?.nestedActives || []).map((active) => ({ ...active, rowType: active.rowType || "主动" })),
    ];
  }

  function localizedRowText(row, index) {
    const lines = [];
    lines.push(`${index + 1}. ${localizedName(row.name)} | Lv${row.level} | ${row.quality} | ${row.sockets || "-"}孔`);
    lines.push(`   类型: ${row.skillType || "-"}`);
    if (row.tags) lines.push(`   标签: ${row.tags}`);
    if (row.requirements) lines.push(`   需求: ${row.requirements}`);
    if (row.details?.length) lines.push(`   属性: ${row.details.join(" / ")}`);
    const tableRows = insertedRows(row);
    lines.push(`   已插入技能: ${tableRows.length ? tableRows.map((item) => `${item.rowType}:${localizedSupportText(item)}`).join(" / ") : "-"}`);
    return lines.join("\n");
  }

  function currentCopyText() {
    if (!lastBuildInfo && !lastPanelAttr && !lastSkillsDps.length && !lastTalent && !lastEquipment.length && !lastJewels.length && (!lastRows.length || currentNameLang === "cn")) return lastText;
    const parts = [];
    if (lastBuildInfo) parts.push("【BD信息】\n" + formatBuildInfoText(lastBuildInfo));
    if (lastPanelAttr) parts.push("【角色面板】\n" + formatPanelAttrText(lastPanelAttr));
    if (lastSkillsDps.length) parts.push("【技能DPS】\n" + formatSkillsDpsText(lastSkillsDps));
    if (lastEquipment.length) parts.push("【装备/药剂/护符】\n" + lastEquipment.map(formatItemText).join("\n\n"));
    if (lastJewels.length) parts.push("【珠宝】\n" + lastJewels.map(formatItemText).join("\n\n"));
    if (lastTalent) parts.push("【天赋/任务奖励】\n" + formatTalentText(lastTalent));
    if (lastRows.length) parts.push("【技能】\n" + lastRows.map((row, index) => localizedRowText(row, index)).join("\n\n"));
    return parts.filter(Boolean).join("\n\n");
  }

  function extractShareCode() {
    const href = location.href;
    if (href.includes("#/share/")) {
      return href.split("#/share/")[1].split("?")[0].split("&")[0].replace(/^\/+|\/+$/g, "");
    }
    const hash = location.hash || "";
    if (hash.startsWith("#/share/")) {
      return hash.slice("#/share/".length).split("?")[0].replace(/^\/+|\/+$/g, "");
    }
    return "";
  }

  function roleBody(shareCode, role) {
    const r = role || {};
    return {
      area: r.area || 0,
      openid: r.openid || "",
      role_id: String(r.role_id || ""),
      share_code: shareCode,
      from_src: "poe2_helper",
    };
  }

  async function postJson(endpoint, body) {
    const response = await fetch(`${API_BASE}/${endpoint}`, {
      method: "POST",
      credentials: "include",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      throw new Error(`${endpoint} HTTP ${response.status}`);
    }
    return response.json();
  }

  async function fetchActiveSkillNameMap(skillIds) {
    const uniqueIds = [...new Set((skillIds || []).map(cleanText).filter(Boolean))];
    if (!uniqueIds.length) return new Map();
    const idList = uniqueIds.map((id) => (id.startsWith("ActiveSkills.") ? id : `ActiveSkills.${id}`));
    try {
      const response = await fetch(BASE_INFO_API, {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from_src: "poe2-helper",
          id_list: idList,
        }),
      });
      if (!response.ok) return new Map();
      const data = await response.json();
      const map = new Map();
      for (const item of data?.base_list || []) {
        const rawId = cleanText(item?.id || "");
        const name = cleanText(item?.name || "");
        if (!rawId || !name) continue;
        map.set(rawId, name);
        map.set(rawId.replace(/^ActiveSkills\./, ""), name);
      }
      return map;
    } catch (error) {
      console.warn("WeGame 技能基础名称查询失败", error);
      return new Map();
    }
  }

  function propValue(item, names) {
    const wanted = new Set(names);
    for (const prop of item?.properties || []) {
      if (!wanted.has(cleanText(prop.name))) continue;
      const first = prop.values?.[0]?.[0];
      return cleanText(first);
    }
    return "";
  }

  function fieldValueText(field) {
    if (typeof field === "string") return cleanText(field);
    const values = field?.values;
    if (Array.isArray(values)) {
      const parts = values
        .map((value) => Array.isArray(value) ? value[0] : value)
        .map((value) => cleanText(value))
        .filter(Boolean);
      if (parts.length) return parts.join(" ");
    }
    return cleanText(field?.description ?? field?.value ?? field?.displayValue ?? field?.text ?? "");
  }

  function fieldText(field) {
    if (typeof field === "string") return cleanText(field);
    const name = cleanText(field?.name || field?.type || field?.id || "");
    const value = fieldValueText(field);
    return cleanText(name && value ? `${name} ${value}` : (name || value));
  }

  function isSpiritRequirementText(text) {
    return /(精魂|Spirit).{0,24}(消耗|保留|reservation|reserve|cost)|(?:消耗|保留|reservation|reserve|cost).{0,24}(精魂|Spirit)/i.test(text);
  }

  function isSkillDetailText(text) {
    if (isSpiritRequirementText(text)) return false;
    return /(消耗|Cost|保留|Reservation|Reserve|冷却|Cooldown|施放时间|Cast Time|攻击速度|Attack Time|攻击伤害|Attack Damage|暴击|Critical|加成|Multiplier|额外保留|Additional Reservation)/i.test(text);
  }

  function spiritRequirementParts(item) {
    const fields = [
      ...(item?.properties || []),
      ...(item?.requirements || []),
      ...(item?.explicitMods || []),
      ...(item?.implicitMods || []),
    ];
    return fields
      .map(fieldText)
      .filter((text) => text && isSpiritRequirementText(text));
  }

  function skillDetailParts(item) {
    return (item?.properties || [])
      .map(fieldText)
      .filter((text) => text && isSkillDetailText(text));
  }

  function formatRequirements(item) {
    const requirements = Array.isArray(item?.requirements) ? item.requirements : [];
    const parts = requirements.map((requirement) => {
      if (typeof requirement === "string") return cleanText(requirement);
      const name = cleanText(requirement?.name || requirement?.type || requirement?.id || "");
      const value = fieldValueText(requirement);
      if (name && value) return `${name} ${value}`;
      return name || value;
    }).filter(Boolean);
    for (const spiritPart of spiritRequirementParts(item)) {
      if (!parts.includes(spiritPart)) parts.push(spiritPart);
    }
    return parts.join(" / ");
  }

  function gemName(item) {
    return cleanText(item?.typeLine || item?.baseType || item?.name || "");
  }

  function formatQuality(value) {
    const text = cleanText(value).replace(/^Q/i, "").replace(/^\+/, "").replace(/%$/, "").trim();
    if (!text || text === "-") return "品质0%";
    return `品质${text}%`;
  }

  function formatLevel(value) {
    const text = cleanText(value);
    if (!text || text === "-") return "-";
    if (text.includes("最高等级")) return text;
    const match = text.match(/\d+/);
    if (match && Number(match[0]) >= 20) return `${text}(最高等级)`;
    return text;
  }

  function isSupport(item) {
    if (Boolean(item?.support) || item?.frameTypeId === "SupportGem") return true;
    const tabs = Array.isArray(item?.gemTabs) ? item.gemTabs : [];
    return tabs.some((tab) => /辅助|輔助|Support/i.test(cleanText(tab?.name || "")));
  }

  function isLineageSupport(item) {
    const fields = [
      item?.typeLine,
      item?.baseType,
      item?.name,
      ...(item?.properties || []),
      ...(item?.requirements || []),
      ...(item?.explicitMods || []),
      ...(item?.implicitMods || []),
    ];
    return fields.some((field) => /LineageSupports|Lineage|血脉|血脈|血统|血統/i.test(fieldText(field)));
  }

  function hasExplicitSpiritCost(skill) {
    const fields = [
      ...(skill?.properties || []),
      ...(skill?.requirements || []),
      ...(skill?.explicitMods || []),
      ...(skill?.implicitMods || []),
    ];
    return fields.some((field) => {
      const text = fieldText(field);
      return isSpiritRequirementText(text);
    });
  }

  function skillType(skill, tags) {
    const inventoryId = cleanText(skill?.inventoryId || "");
    if (inventoryId && !["SkillSlots", "AscendancySkills"].includes(inventoryId)) {
      return { label: "装备赋予", className: "codex-type-granted" };
    }
    if (hasExplicitSpiritCost(skill)) {
      return { label: "精魂技能", className: "codex-type-spirit" };
    }
    if (/\b(Persistent|Aura|Herald)\b|永久性|光环|捷/.test(tags)) {
      return { label: "被动技能", className: "codex-type-passive" };
    }
    return { label: "主动技能", className: "codex-type-active" };
  }

  function formatSkill(skill, index) {
    const name = gemName(skill) || `技能${index + 1}`;
    const level = propValue(skill, ["等级"]) || "-";
    const quality = propValue(skill, ["品质"]) || "-";
    const sockets = Array.isArray(skill.gemSockets) ? skill.gemSockets.length : "";
    const tags = cleanText(skill.properties?.[0]?.name || "");
    const requirements = formatRequirements(skill);
    const type = skillType(skill, tags);

    const supports = [];
    const nestedActives = [];
    const inserted = [];
    for (const child of skill.socketedItems || []) {
      const childName = gemName(child);
      if (!childName) continue;
      if (isSupport(child)) {
        const childLevel = propValue(child, ["等级"]);
        const childQuality = propValue(child, ["品质"]);
        const childDetails = skillDetailParts(child);
        const suffix = [
          childLevel ? `Lv${formatLevel(childLevel)}` : "",
          childQuality && childQuality !== "-" ? formatQuality(childQuality) : "",
          childDetails.length ? childDetails.join(" / ") : "",
        ].filter(Boolean).join(" ");
        const supportRow = {
          name: childName,
          rowType: isLineageSupport(child) ? "血脉" : "被动",
          level: childLevel ? formatLevel(childLevel) : "-",
          quality: childQuality && childQuality !== "-" ? formatQuality(childQuality) : "-",
          details: childDetails,
          text: suffix ? `${childName}(${suffix})` : childName,
        };
        supports.push(supportRow);
        inserted.push(supportRow);
      } else {
        const childLevel = propValue(child, ["等级"]);
        const childQuality = propValue(child, ["品质"]);
        const childSockets = Array.isArray(child.gemSockets) ? child.gemSockets.length : "";
        const childRequirements = formatRequirements(child);
        const childDetails = skillDetailParts(child);
        const childRow = {
          name: childName,
          rowType: "主动",
          level: childLevel ? formatLevel(childLevel) : "-",
          quality: childQuality && childQuality !== "-" ? formatQuality(childQuality) : "品质0%",
          sockets: childSockets || "-",
          requirements: childRequirements || "-",
          details: childDetails,
        };
        childRow.text = `${childName}${childRow.level !== "-" ? ` Lv${childRow.level}` : ""} ${childRow.quality}${childSockets ? ` ${childSockets}孔` : ""}${childDetails.length ? ` 属性:${childDetails.join(" / ")}` : ""}${childRow.requirements !== "-" ? ` 需求:${childRow.requirements}` : ""}`;
        nestedActives.push(childRow);
        inserted.push(childRow);
      }
    }

    const displayLevel = formatLevel(level);
    const lines = [];
    lines.push(`${index + 1}. ${name} | Lv${displayLevel} | ${formatQuality(quality)} | ${sockets || "-"}孔`);
    lines.push(`   类型: ${type.label}`);
    if (tags) lines.push(`   标签: ${tags}`);
    if (requirements) lines.push(`   需求: ${requirements}`);
    const details = skillDetailParts(skill);
    if (details.length) lines.push(`   属性: ${details.join(" / ")}`);
    const tableRows = inserted;
    lines.push(`   已插入技能: ${tableRows.length ? tableRows.map((item) => `${item.rowType}:${item.text || item.name}`).join(" / ") : "-"}`);
    return {
      name,
      originalIndex: index,
      level: displayLevel,
      quality: formatQuality(quality),
      sockets: sockets || "-",
      tags,
      requirements,
      details,
      skillType: type.label,
      skillTypeClass: type.className,
      supports,
      nestedActives,
      inserted,
      text: lines.join("\n"),
    };
  }

  function formatSkills(payload, role) {
    const skills = payload?.skills || [];
    const roleTitle = [
      cleanText(role?.name),
      role?.level ? `Lv${role.level}` : "",
      translateAscendancyName(role?.class_name || role?.class),
    ].filter(Boolean).join(" ");

    const lines = [];
    lines.push("WeGame POE2 BD 技能信息");
    if (roleTitle) lines.push(`角色: ${roleTitle}`);
    lines.push(`链接: ${location.href}`);
    lines.push(`生成时间: ${new Date().toLocaleString()}`);
    lines.push("");

    if (!skills.length) {
      lines.push("未读取到接口技能数据。");
      return { text: lines.join("\n"), rows: [] };
    }

    const rows = [];
    skills.forEach((skill, index) => {
      const row = formatSkill(skill, index);
      rows.push(row);
      lines.push(row.text);
      lines.push("");
    });
    return { text: lines.join("\n").trim(), rows };
  }

  function itemData(entry) {
    return entry?.itemData || entry || {};
  }

  function itemName(entry) {
    const item = itemData(entry);
    return cleanText([item.name, item.typeLine || item.baseType].filter(Boolean).join(" ")) || cleanText(item.display_name || item.typeLine || item.baseType || item.name || "-");
  }

  function itemBaseType(entry) {
    const item = itemData(entry);
    return cleanText(item.typeLine || item.baseType || item.name || "");
  }

  function itemRarity(entry) {
    const item = itemData(entry);
    const map = {
      0: "普通",
      1: "魔法",
      2: "稀有",
      3: "传奇",
      4: "宝石",
      5: "通货",
      9: "遗物",
      Normal: "普通",
      Magic: "魔法",
      Rare: "稀有",
      Unique: "传奇",
      Gem: "宝石",
      Currency: "通货",
      Relic: "遗物",
    };
    const raw = item.rarity || item.frameTypeId || item.frameType;
    return cleanText(map[raw] || raw || "-");
  }

  function rarityClass(rarity) {
    const label = cleanText(rarity);
    if (/传奇|Unique/i.test(label)) return "codex-rarity-unique";
    if (/稀有|Rare/i.test(label)) return "codex-rarity-rare";
    if (/魔法|Magic/i.test(label)) return "codex-rarity-magic";
    return "codex-rarity-normal";
  }

  function itemCategory(entry) {
    const item = itemData(entry);
    const raw = cleanText(item.inventoryId || entry?.inventoryId || entry?.itemSlot || entry?.socket_name || "");
    const label = cleanText([item.name, item.typeLine, item.baseType, item.display_name].filter(Boolean).join(" "));
    const propText = (item.properties || []).map((field) => cleanText(field?.name || fieldText(field))).filter(Boolean).join(" ");
    if (/^Amulet$/i.test(raw)) return "项链";
    if (/^Charm/i.test(raw) || (/^Flask$/i.test(raw) && /(^|\s)(护符|咒符)(\s|$)|\bCharm\b(?!\s*Slots)/i.test(propText))) return "护符";
    if (/^LifeFlask$/i.test(raw) || /生命|Life/i.test([label, propText].join(" "))) return "生命药剂";
    if (/^ManaFlask$/i.test(raw) || /魔力|Mana/i.test([label, propText].join(" "))) return "魔力药剂";
    if (/Flask/i.test(raw) || /药剂|\bFlask\b/i.test([label, propText].join(" "))) return "药剂";
    if (!/^Amulet$/i.test(raw) && /(^|\s)(护符|咒符)(\s|$)|\bCharm\b/i.test(label)) return "护符";
    return "";
  }

  function itemSlot(entry, index) {
    const item = itemData(entry);
    const raw = cleanText(item.inventoryId || entry?.inventoryId || entry?.itemSlot || entry?.socket_name || "");
    const category = itemCategory(entry);
    const map = {
      BodyArmour: "胸甲",
      Helm: "头盔",
      Gloves: "手套",
      Boots: "鞋子",
      Belt: "腰带",
      Amulet: "项链",
      Ring: "戒指",
      Ring2: "戒指2",
      Ring3: "戒指3",
      Weapon: "武器",
      Weapon2: "武器2",
      Weapon3: "武器3",
      Offhand: "副手",
      Offhand2: "副手2",
      Offhand3: "副手3",
      LifeFlask: "生命药剂",
      ManaFlask: "魔力药剂",
      Flask: "药剂",
      Charm: "护符",
      Charms: "护符",
      PassiveJewels: "珠宝",
    };
    if (/^(Flask|LifeFlask|ManaFlask|Charm|Charms)$/i.test(raw) && category) return category;
    if (map[raw]) return map[raw];
    if (category) return category;
    return raw || `#${index + 1}`;
  }

  function itemKind(entry, fallbackKind) {
    const item = itemData(entry);
    const raw = cleanText(item.inventoryId || entry?.inventoryId || entry?.itemSlot || "");
    const category = itemCategory(entry);
    if (category && !/^Amulet$/i.test(raw)) return category;
    return fallbackKind;
  }

  function itemProperties(entry) {
    const item = itemData(entry);
    return (item.properties || [])
      .map((field) => {
        const name = cleanText(field?.name || "");
        const value = fieldValueText(field);
        return name && value ? `${name} ${value}` : name || value;
      })
      .filter(Boolean)
      .filter((text) => !/Stack Size|堆叠数量|Limited to/i.test(text))
      .join(" / ");
  }

  function cleanModText(value) {
    return cleanText(value).replace(/<[^>]+>/g, "").replace(/\{|\}/g, "").trim();
  }

  function cleanQuestStatText(value) {
    const text = cleanModText(value);
    const brokenFaceMatch = text.match(/^(\d+)\s*(?:个?\s*毁面首领|Broken\s*Boss\s*Faces)$/i);
    if (brokenFaceMatch) return `击杀${brokenFaceMatch[1]}个boss`;
    const cleaned = text;
    return cleaned.replace(/^(\d+)\s*Broken Boss Faces$/i, "已击碎首领面具 ×text");
  }

  function itemMods(entry) {
    const item = itemData(entry);
    const groups = [
      ["底材词缀", item.implicitMods],
      ["附魔/涂油", item.enchantMods],
      ["装备词缀", item.explicitMods],
      ["破裂", item.fracturedMods],
      ["工艺", item.craftedMods],
      ["符文/镶嵌", item.runeMods],
      ["特殊词缀", item.desecratedMods],
      ["羁绊", item.bondedMods],
      ["授予技能", item.grantedSkills],
    ];
    return groups.map(([label, mods]) => ({
      label,
      lines: (mods || []).map((mod) => {
        if (typeof mod === "string") return cleanModText(mod);
        if (mod?.description) return cleanModText(mod.description);
        const name = cleanText(mod?.name || mod?.type || "");
        const value = fieldValueText(mod);
        return cleanModText([name, value].filter(Boolean).join(" "));
      }).filter(Boolean),
    })).filter((group) => group.lines.length);
  }

  function equipmentSortValue(row) {
    if (row.kind === "护符" || row.slot === "护符") return 92;
    if (row.kind === "生命药剂" || row.slot === "生命药剂") return 120;
    if (row.kind === "魔力药剂" || row.slot === "魔力药剂") return 121;
    if (row.kind === "药剂" || /药剂/.test(row.slot || "")) return 122;
    const order = {
      Weapon: 10,
      Offhand: 11,
      Weapon2: 20,
      Offhand2: 21,
      Weapon3: 25,
      Offhand3: 26,
      Helm: 30,
      BodyArmour: 40,
      Gloves: 50,
      Boots: 60,
      Amulet: 70,
      Ring: 80,
      Ring2: 81,
      Ring3: 82,
      Belt: 90,
      Charm: 92,
      Charms: 92,
      LifeFlask: 120,
      ManaFlask: 121,
      Flask: 122,
    };
    if (order[row.inventoryId] != null) return order[row.inventoryId];
    return order[row.inventoryId] ?? 999;
  }

  function socketedItemNames(entry) {
    const item = itemData(entry);
    return (item.socketedItems || []).map((socketed) => cleanText(socketed.typeLine || socketed.baseType || socketed.name || "")).filter(Boolean);
  }

  function normalizeEquipmentItem(entry, index, kind) {
    const item = itemData(entry);
    const properties = itemProperties(entry);
    const requirements = formatRequirements(item);
    return {
      originalIndex: index,
      kind,
      slot: itemSlot(entry, index),
      inventoryId: cleanText(item.inventoryId || entry?.inventoryId || ""),
      name: itemName(entry),
      baseType: itemBaseType(entry),
      rarity: itemRarity(entry),
      properties: [properties, requirements ? `需求 ${requirements}` : ""].filter(Boolean).join(" / ") || "-",
      mods: itemMods(entry),
      socketed: socketedItemNames(entry),
      corrupted: Boolean(item.corrupted),
      ilvl: item.ilvl || "",
      position: [item.x != null ? `x${item.x}` : "", item.y != null ? `y${item.y}` : ""].filter(Boolean).join(" / "),
    };
  }

  function normalizeEquipments(payload) {
    return (payload?.equipments || [])
      .map((entry, index) => normalizeEquipmentItem(entry, index, itemKind(entry, "装备")))
      .filter((item) => item.name && item.name !== "-")
      .sort((a, b) => equipmentSortValue(a) - equipmentSortValue(b) || a.originalIndex - b.originalIndex);
  }

  function parseJewelData(payload) {
    const raw = payload?.jewel_data;
    if (Array.isArray(raw)) return raw;
    if (typeof raw !== "string" || !raw.trim()) return [];
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.warn("WeGame 珠宝数据解析失败", error);
      return [];
    }
  }

  function jewelRarity(value) {
    const map = { 0: "普通", 1: "魔法", 2: "稀有", 3: "传奇", Normal: "普通", Magic: "魔法", Rare: "稀有", Unique: "传奇" };
    return map[value] || cleanText(value || "-");
  }

  function jewelSlotName(entry, index) {
    const socketName = cleanText(entry?.socket_name || "");
    const socketId = cleanText(entry?.socket_id || "");
    if (socketName && !/^jewel_slot\d+$/i.test(socketName)) return socketName;
    return `珠宝槽 ${index + 1}`;
  }

  function normalizeJewels(payload) {
    return parseJewelData(payload).map((entry, index) => {
      const jewel = entry?.jewel || {};
      const mods = (jewel.mod_descriptions || []).map((group) => ({
        label: Number(group?.type) === 2 ? "特殊词缀" : "装备词缀",
        lines: (group?.values_formats || group?.values || []).map((value) => cleanModText(value?.des || value)).filter(Boolean),
      })).filter((group) => group.lines.length);
      return {
        originalIndex: index,
        kind: "珠宝",
        slot: jewelSlotName(entry, index),
        inventoryId: cleanText(entry?.socket_id || ""),
        name: cleanText([jewel.display_name, jewel.name].filter(Boolean).join(" ")) || "-",
        baseType: cleanText(jewel.name || ""),
        rarity: jewelRarity(jewel.rarity),
        properties: "-",
        mods,
        socketed: [],
        corrupted: Boolean(jewel.corrupted || entry?.corrupted),
        ilvl: "",
        position: jewelSlotName(entry, index),
      };
    }).filter((item) => item.name && item.name !== "-");
  }

  function splitListText(text) {
    const clean = cleanText(text);
    if (!clean || clean === "-") return [];
    return clean.split(/\s+\/\s+/).map((part) => cleanText(part)).filter(Boolean);
  }

  function itemStatusText(row) {
    const parts = [];
    if (row.corrupted) parts.push("已腐化");
    if (row.ilvl) parts.push(`物品等级 ${row.ilvl}`);
    return parts.join(" / ");
  }

  function formatItemText(row, index) {
    const lines = [];
    const status = itemStatusText(row);
    lines.push(`${index + 1}. [${row.kind}] ${row.slot} | ${localizedName(row.name)} | ${row.rarity}${status ? ` | ${status}` : ""}`);
    const props = splitListText(row.properties);
    if (props.length) {
      lines.push("   属性/需求:");
      props.forEach((prop) => lines.push(`     - ${prop}`));
    }
    if (row.socketed.length) {
      lines.push("   插槽:");
      row.socketed.forEach((name) => lines.push(`     - ${localizedName(name)}`));
    }
    for (const group of row.mods) {
      lines.push(`   ${group.label}:`);
      group.lines.forEach((mod, modIndex) => lines.push(`     ${modIndex + 1}. ${mod}`));
    }
    return lines.join("\n");
  }

  function formatDurationHours(seconds) {
    const value = Number(seconds);
    if (!Number.isFinite(value) || value <= 0) return "";
    return `${(value / 3600).toFixed(1)} 小时`;
  }

  function formatPercentValue(value) {
    if (value == null || value === "") return "";
    const text = cleanText(value);
    if (!text) return "";
    return text.endsWith("%") ? text : `${text}%`;
  }

  function formatNumberValue(value) {
    if (value == null || value === "") return "";
    const num = Number(value);
    if (Number.isFinite(num)) return Math.round(num).toLocaleString();
    return cleanText(value);
  }

  const ASCENDANCY_CN_MAP = {
    "Master at Arms": "武器大师", "Gladiator": "卫士", "Champion": "冠军", "Slayer": "处刑者", "Duelist": "决斗者",
    "Titan": "泰坦", "Warbringer": "战争使者", "Smith of Kitava": "奇塔弗的铁匠", "Warrior": "战士", "Marauder": "野蛮人",
    "Deadeye": "锐眼", "Pathfinder": "追猎者", "Ranger": "游侠", "Amazon": "亚马逊", "Ritualist": "仪式师", "Huntress": "女猎手",
    "Invoker": "祈求者", "Acolyte of Chayula": "夏乌拉侍僧", "Monk": "行者",
    "Stormweaver": "风暴编织者", "Chronomancer": "时空幻术师", "Sorceress": "魔巫",
    "Infernalist": "狱火师", "Blood Mage": "血法师", "Lich": "巫妖", "Witch": "女巫",
    "Witchhunter": "猎巫人", "Gemling Legionnaire": "宝石林军团", "Tactician": "战术家", "Mercenary": "佣兵",
    "Shaman": "萨满", "Oracle": "先知", "Druid": "德鲁伊", "Shadow": "暗影", "Templar": "圣堂武僧",
  };
  function translateAscendancyName(name) {
    const raw = cleanText(name);
    return raw ? (ASCENDANCY_CN_MAP[raw] || raw) : "";
  }

  function normalizeBuildInfo(summaryPayload, role, evaluationPayload, playSummaryPayload) {
    const title = cleanText(summaryPayload?.summary_title || "");
    const timeBd = cleanText(summaryPayload?.time_bd || "");
    const roleTitle = [
      cleanText(role?.name),
      role?.level ? `Lv${role.level}` : "",
      cleanText(role?.class_name || role?.class),
    ].filter(Boolean).join(" ");
    const accountName = cleanText(role?.account_name || "");
    const phrase = cleanText(role?.phrase || "");
    const playTime = formatDurationHours(role?.total_game_duration);
    const evalParts = [];
    if (evaluationPayload?.score != null && evaluationPayload.score !== "") evalParts.push(`总评 ${evaluationPayload.score}`);
    if (evaluationPayload?.survival != null && evaluationPayload.survival !== "") evalParts.push(`生存 ${evaluationPayload.survival}`);
    if (evaluationPayload?.clear != null && evaluationPayload.clear !== "") evalParts.push(`刷图 ${evaluationPayload.clear}`);
    if (evaluationPayload?.beat != null && evaluationPayload.beat !== "") evalParts.push(`攻坚 ${evaluationPayload.beat}`);
    if (evaluationPayload?.treasure != null && evaluationPayload.treasure !== "") evalParts.push(`打宝 ${evaluationPayload.treasure}`);
    const evaluation = evalParts.join(" | ");
    const bossProgress = playSummaryPayload?.total_boss_count
      ? `Boss ${playSummaryPayload.killed_boss_count ?? 0}/${playSummaryPayload.total_boss_count}`
      : "";
    const levelProgress = playSummaryPayload?.total_level_count
      ? `关卡 ${playSummaryPayload.finished_level_count ?? 0}/${playSummaryPayload.total_level_count}`
      : "";
    const progress = [phrase, bossProgress, levelProgress].filter(Boolean).join(" | ");
    if (!title && !timeBd && !roleTitle && !evaluation && !progress && !accountName && !playTime) return null;
    return { title, timeBd, roleTitle, accountName, playTime, evaluation, progress };
  }

  function formatBuildInfoText(info) {
    return [
      info.roleTitle ? `角色: ${info.roleTitle}` : "",
      info.accountName ? `账号: ${info.accountName}` : "",
      info.title ? `BD标题: ${info.title}` : "",
      info.evaluation ? `AI评分: ${info.evaluation}` : "",
      info.progress ? `进度: ${info.progress}` : "",
      info.playTime ? `游戏时长: ${info.playTime}` : "",
      info.timeBd ? `BD时间: ${info.timeBd}` : "",
      `链接: ${location.href}`,
    ].filter(Boolean).join("\n");
  }

  function normalizePanelAttr(attrPayload) {
    if (!attrPayload || typeof attrPayload !== "object") return null;
    const hasData = [
      attrPayload.life,
      attrPayload.mana,
      attrPayload.strength,
      attrPayload.dexterity,
      attrPayload.intelligence,
      attrPayload.fire_resistance,
    ].some((value) => value != null && value !== "");
    if (!hasData) return null;
    return {
      life: formatNumberValue(attrPayload.life),
      mana: formatNumberValue(attrPayload.mana),
      energyShield: formatNumberValue(attrPayload.energy_shield),
      spirit: formatNumberValue(attrPayload.spirit),
      strength: formatNumberValue(attrPayload.strength),
      dexterity: formatNumberValue(attrPayload.dexterity),
      intelligence: formatNumberValue(attrPayload.intelligence),
      moveSpeed: formatPercentValue(attrPayload.movement_velocity),
      armour: formatNumberValue(attrPayload.armour),
      physDr: formatPercentValue(attrPayload.estimated_physical_damage_reduction),
      evasion: formatNumberValue(attrPayload.evasion_rating),
      evasionChance: formatPercentValue(attrPayload.estimated_evasion_chance),
      blockChance: formatPercentValue(attrPayload.block_chance),
      fireRes: formatPercentValue(attrPayload.fire_resistance),
      coldRes: formatPercentValue(attrPayload.cold_resistance),
      lightningRes: formatPercentValue(attrPayload.lightning_resistance),
      chaosRes: formatPercentValue(attrPayload.chaos_resistance),
      fireResNum: Number(attrPayload.fire_resistance),
      coldResNum: Number(attrPayload.cold_resistance),
      lightningResNum: Number(attrPayload.lightning_resistance),
      chaosResNum: Number(attrPayload.chaos_resistance),
      charges: [
        attrPayload.maximum_power_charges != null ? `暴击球 ${attrPayload.maximum_power_charges}` : "",
        attrPayload.maximum_frenzy_charges != null ? `狂怒球 ${attrPayload.maximum_frenzy_charges}` : "",
        attrPayload.maximum_endurance_charges != null ? `耐力球 ${attrPayload.maximum_endurance_charges}` : "",
      ].filter(Boolean).join(" / "),
    };
  }

  function formatPanelAttrText(attr) {
    const lines = [];
    const pools = [
      attr.life ? `生命 ${attr.life}` : "",
      attr.energyShield ? `护盾 ${attr.energyShield}` : "",
      attr.mana ? `魔力 ${attr.mana}` : "",
      attr.spirit ? `精魂 ${attr.spirit}` : "",
    ].filter(Boolean);
    if (pools.length) lines.push(`资源: ${pools.join(" | ")}`);
    const stats = [
      attr.strength ? `力量 ${attr.strength}` : "",
      attr.dexterity ? `敏捷 ${attr.dexterity}` : "",
      attr.intelligence ? `智慧 ${attr.intelligence}` : "",
      attr.moveSpeed ? `移速 ${attr.moveSpeed}` : "",
    ].filter(Boolean);
    if (stats.length) lines.push(`属性: ${stats.join(" | ")}`);
    const defenses = [
      attr.armour ? `护甲 ${attr.armour}${attr.physDr ? `(${attr.physDr})` : ""}` : "",
      attr.evasion ? `闪避 ${attr.evasion}${attr.evasionChance ? `(${attr.evasionChance})` : ""}` : "",
      attr.blockChance ? `格挡 ${attr.blockChance}` : "",
    ].filter(Boolean);
    if (defenses.length) lines.push(`防御: ${defenses.join(" | ")}`);
    const resists = [
      attr.fireRes ? `火抗 ${attr.fireRes}` : "",
      attr.coldRes ? `冰抗 ${attr.coldRes}` : "",
      attr.lightningRes ? `电抗 ${attr.lightningRes}` : "",
      attr.chaosRes ? `混沌抗 ${attr.chaosRes}` : "",
    ].filter(Boolean);
    if (resists.length) lines.push(`抗性: ${resists.join(" | ")}`);
    if (attr.charges) lines.push(`球上限: ${attr.charges}`);
    return lines.join("\n");
  }

  function formatDpsDisplay(actualDps) {
    const rounded = Math.round(actualDps);
    const exact = rounded.toLocaleString();
    if (actualDps >= 1000) {
      return `${exact} (${(actualDps / 1000).toFixed(1)}K)`;
    }
    return exact;
  }

  function extractSkillDpsIds(dpsPayload) {
    const raw = dpsPayload?.skills_dps;
    const ids = [];
    if (Array.isArray(raw)) {
      for (const item of raw) {
        const id = cleanText(item?.id || item?.skill_id || "");
        const dps = Number(item?.dps ?? item?.value ?? item?.damage ?? 0);
        if (id && Number.isFinite(dps) && dps > 0) ids.push(id);
      }
    } else if (raw && typeof raw === "object") {
      for (const [key, value] of Object.entries(raw)) {
        const dps = typeof value === "object" && value !== null ? Number(value.dps ?? value.value ?? 0) : Number(value);
        if (key && Number.isFinite(dps) && dps > 0) ids.push(cleanText(key));
      }
    }
    return [...new Set(ids)];
  }

  function normalizeSkillsDps(dpsPayload, skillNameMap = null) {
    const raw = dpsPayload?.skills_dps;
    const rows = [];
    const resolveName = (rawId, fallbackName = "") => {
      const id = cleanText(rawId);
      const mapped = skillNameMap?.get(id) || skillNameMap?.get(id.replace(/^ActiveSkills\./, "")) || "";
      return cleanText(mapped || fallbackName || id);
    };
    if (Array.isArray(raw)) {
      for (const item of raw) {
        if (!item || typeof item !== "object") continue;
        const rawId = cleanText(item.id || item.skill_id || "");
        const name = resolveName(rawId, item.skill_name || item.display_name || item.name || "");
        const rawDps = Number(item.dps ?? item.value ?? item.damage ?? 0);
        if (!name || !Number.isFinite(rawDps) || rawDps <= 0) continue;
        const dps = rawDps / 100;
        rows.push({ id: rawId, name, dps, dpsText: formatDpsDisplay(dps) });
      }
    } else if (raw && typeof raw === "object") {
      for (const [key, value] of Object.entries(raw)) {
        const rawDps = typeof value === "object" && value !== null ? Number(value.dps ?? value.value ?? 0) : Number(value);
        const fallbackName = typeof value === "object" && value !== null ? (value.skill_name || value.name || "") : "";
        const name = resolveName(key, fallbackName);
        if (!name || !Number.isFinite(rawDps) || rawDps <= 0) continue;
        const dps = rawDps / 100;
        rows.push({ id: cleanText(key), name, dps, dpsText: formatDpsDisplay(dps) });
      }
    }
    return rows.sort((a, b) => b.dps - a.dps);
  }

  function formatSkillsDpsText(rows) {
    return rows.map((row, index) => `${index + 1}. ${localizedName(row.name)}: ${row.dpsText}`).join("\n");
  }

  function normalizeTalent(talentPayload, profilePayload) {
    const tree = talentPayload?.talent_tree || {};
    const hashes = Array.isArray(tree.hashes) ? tree.hashes.map(Number).filter(Number.isFinite) : [];
    const specialisations = tree.specialisations || {};
    const set1 = Array.isArray(specialisations.set1) ? specialisations.set1.map(Number).filter(Number.isFinite) : [];
    const set2 = Array.isArray(specialisations.set2) ? specialisations.set2.map(Number).filter(Number.isFinite) : [];
    const set3 = Array.isArray(specialisations.set3) ? specialisations.set3.map(Number).filter(Number.isFinite) : [];
    const questStats = Array.isArray(tree.quest_stats) ? tree.quest_stats.map(cleanQuestStatText).filter(Boolean) : [];
    const jewelData = tree.jewel_data && typeof tree.jewel_data === "object" ? Object.keys(tree.jewel_data) : [];
    const assigned = Number(profilePayload?.assigned_talent_count || 0) || hashes.length || 0;
    const total = Number(profilePayload?.total_talent_count || 0) || 0;
    if (!assigned && !total && !questStats.length && !set1.length && !set2.length && !set3.length && !jewelData.length) return null;
    return {
      assigned,
      total,
      hashes,
      set1,
      set2,
      set3,
      set1Count: set1.length,
      set2Count: set2.length,
      set3Count: set3.length,
      jewelSocketCount: jewelData.length,
      questStats,
    };
  }

  function formatTalentText(talent) {
    const lines = [];
    if (talent.assigned || talent.total) {
      const pointText = talent.total ? `${talent.assigned} / ${talent.total}` : `${talent.assigned}`;
      lines.push(`天赋点: ${pointText}`);
    }
    lines.push(`武器1: ${talent.set1Count || 0}`);
    lines.push(`武器2: ${talent.set2Count || 0}`);
    if (talent.set3Count) lines.push(`武器3: ${talent.set3Count}`);
    if (talent.jewelSocketCount) lines.push(`天赋珠宝槽: ${talent.jewelSocketCount}`);
    if (talent.anointName) lines.push(`项链涂油: ${talent.anointName}`);
    if (talent.questStats?.length) {
      lines.push("任务奖励:");
      talent.questStats.forEach((stat, index) => lines.push(`  ${index + 1}. ${stat}`));
    }
    return lines.join("\n");
  }

  function domFallbackText() {
    const pageText = document.body?.innerText || "";
    const marker = pageText.indexOf("技能");
    if (marker < 0) return "";
    const text = pageText.slice(marker).trim();
    const stopMarkers = ["天赋", "装备", "珠宝", "属性"];
    let end = text.length;
    for (const markerText of stopMarkers) {
      const idx = text.indexOf(`\n${markerText}\n`, 10);
      if (idx > 0) end = Math.min(end, idx);
    }
    return text.slice(0, end).trim();
  }

  function ensureStyle() {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent = `
      #${PANEL_ID} {
        box-sizing: border-box;
        display: block !important;
        width: min(900px, 100%);
        max-width: 100%;
        height: auto !important;
        min-height: 0 !important;
        margin: 18px 0 0;
        padding: 0 !important;
        overflow: visible !important;
        overflow-anchor: none;
        background: transparent !important;
        color: #c8d2dc;
        font-family: "Microsoft YaHei UI", "Microsoft YaHei", sans-serif;
        -webkit-user-select: text !important;
        user-select: text !important;
      }
      html,
      body,
      .share-page,
      .bd-content,
      .bd-content-inner,
      .skill-panel {
        overflow-anchor: none !important;
      }
      #${PANEL_ID} *,
      #${PANEL_ID} .codex-skill-body,
      #${PANEL_ID} .codex-skill-card,
      #${PANEL_ID} .codex-skill-line,
      #${PANEL_ID} .codex-skill-name,
      #${PANEL_ID} .codex-skill-meta {
        -webkit-user-select: text !important;
        user-select: text !important;
      }
      #${PANEL_ID}.codex-body-mounted {
        width: min(820px, calc(100vw - 760px));
        min-width: 640px;
        margin: 18px 0 56px max(260px, calc((100vw - 1280px) / 2));
      }
      #${PANEL_ID}.codex-skill-panel-mounted {
        position: relative !important;
        z-index: 1;
        width: 986px;
        max-width: 100%;
        margin: 18px 0 0 96px;
        padding: 0 !important;
        color: #b9aa88;
      }
      #${PANEL_ID} .codex-skill-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        min-height: 54px;
        padding: 0 24px;
        background: #202c37;
        color: #aebcca;
        border-radius: 2px 2px 0 0;
      }
      #${PANEL_ID} .codex-skill-title {
        font-size: 20px;
        font-weight: 400;
        letter-spacing: 0;
      }
      #${PANEL_ID} .codex-skill-updated {
        margin-left: 10px;
        color: rgba(169, 157, 125, 0.72);
        font-size: 12px;
        font-weight: 400;
        white-space: nowrap;
      }
      #${PANEL_ID} .codex-skill-actions {
        display: flex;
        gap: 8px;
      }
      #${PANEL_ID} button {
        -webkit-user-select: none !important;
        user-select: none !important;
        cursor: pointer;
        border: 1px solid rgba(159, 179, 198, 0.22);
        border-radius: 3px;
        background: #263543;
        color: #c8d2dc;
        padding: 5px 10px;
        font-size: 13px;
      }
      #${PANEL_ID} button:hover {
        background: #304252;
      }
      #${PANEL_ID} button.codex-active-control {
        border-color: currentColor;
        color: #f0d99a;
        background: rgba(150, 127, 82, 0.18);
      }
      #${PANEL_ID} button:disabled {
        cursor: default;
        opacity: 0.58;
      }
      #${PANEL_ID} .codex-skill-controls {
        display: grid;
        grid-template-columns: 1fr auto;
        align-items: start;
        gap: 8px 18px;
        padding: 10px 16px;
        border: 1px solid rgba(150, 127, 82, 0.35);
        border-top: 0;
        background: rgba(10, 10, 9, 0.84);
      }
      #${PANEL_ID} .codex-skill-controls.codex-global-controls {
        display: flex;
        align-items: center;
        justify-content: flex-start;
      }
      #${PANEL_ID} .codex-skill-toolbar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        flex-wrap: wrap;
        margin: 0 0 10px;
        padding: 8px 10px;
        border: 1px solid rgba(150, 127, 82, 0.35);
        background: rgba(10, 10, 9, 0.42);
      }
      #${PANEL_ID} .codex-skill-toolbar .codex-skill-controls {
        display: flex;
        align-items: center;
        justify-content: flex-end;
        gap: 6px;
        flex-wrap: wrap;
        padding: 0;
        border: 0;
        background: transparent;
      }
      #${PANEL_ID} .codex-skill-summary {
        color: #d4c79d;
        font-size: 13px;
        line-height: 1.6;
      }
      #${PANEL_ID} .codex-skill-summary {
        grid-column: 1 / -1;
      }
      #${PANEL_ID} .codex-control-group {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      #${PANEL_ID} .codex-control-group.codex-sort-group {
        justify-content: flex-end;
      }
      #${PANEL_ID} .codex-control-group.codex-lang-group {
        grid-column: 1 / -1;
      }
      #${PANEL_ID} .codex-control-label {
        color: #8f846a;
        font-size: 12px;
      }
      #${PANEL_ID} .codex-control-group button {
        padding: 3px 8px;
        font-size: 12px;
      }
      #${PANEL_ID} .codex-skill-body {
        box-sizing: border-box;
        padding: 16px 24px 18px;
        background: #1b2630;
        max-height: none;
        overflow: visible;
      }
      #${PANEL_ID} .codex-skill-card {
        box-sizing: border-box;
        width: 100%;
        margin: 0 0 10px;
        padding: 11px 16px 10px;
        border-radius: 4px;
        border: 1px solid rgba(159, 179, 198, 0.12);
        background: #24313d;
        color: #d9e1e8;
      }
      #${PANEL_ID} .codex-skill-card.codex-type-active {
        box-shadow: inset 0 3px 0 rgba(217, 179, 95, 0.70);
      }
      #${PANEL_ID} .codex-skill-card.codex-type-spirit,
      #${PANEL_ID} .codex-skill-card.codex-type-passive {
        box-shadow: inset 0 3px 0 rgba(117, 197, 142, 0.70);
      }
      #${PANEL_ID} .codex-skill-card.codex-type-granted {
        box-shadow: inset 0 3px 0 rgba(114, 168, 223, 0.70);
      }
      #${PANEL_ID} .codex-skill-top {
        display: flex;
        align-items: center;
        justify-content: flex-start;
        gap: 16px;
        margin-bottom: 4px;
      }
      #${PANEL_ID} .codex-skill-name {
        font-size: 16px;
        font-weight: 600;
        color: #e0e7ed;
      }
      #${PANEL_ID} .codex-skill-name-row {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex-wrap: wrap;
      }
      #${PANEL_ID} .codex-skill-type {
        flex: none;
        border: 1px solid currentColor;
        border-radius: 2px;
        padding: 1px 6px;
        font-size: 12px;
        line-height: 1.4;
        color: #c8d2dc;
        background: rgba(255, 255, 255, 0.04);
      }
      #${PANEL_ID} .codex-skill-type.codex-type-active {
        color: #d9b35f;
      }
      #${PANEL_ID} .codex-skill-type.codex-type-spirit,
      #${PANEL_ID} .codex-skill-type.codex-type-passive {
        color: #75c58e;
      }
      #${PANEL_ID} .codex-skill-type.codex-type-granted {
        color: #72a8df;
      }
      #${PANEL_ID} .codex-skill-meta {
        flex: none;
        color: #aab7c4;
        font-size: 13px;
        padding: 1px 8px;
        border: 1px solid rgba(159, 179, 198, 0.14);
        background: rgba(255, 255, 255, 0.035);
      }
      #${PANEL_ID} .codex-skill-line {
        margin-top: 4px;
        color: #c7d1dc;
        font-size: 13px;
        line-height: 1.45;
        word-break: break-word;
      }
      #${PANEL_ID} .codex-skill-label {
        color: #91a1b0;
        margin-right: 6px;
      }
      #${PANEL_ID} .codex-support-table {
        width: 100%;
        margin-top: 8px;
        border-collapse: collapse;
        table-layout: fixed;
        color: #c7d1dc;
        font-size: 13px;
      }
      #${PANEL_ID} .codex-support-table th,
      #${PANEL_ID} .codex-support-table td {
        border: 1px solid rgba(159, 179, 198, 0.16);
        padding: 5px 8px;
        text-align: left;
        vertical-align: middle;
        word-break: break-word;
      }
      #${PANEL_ID} .codex-support-table th {
        color: #91a1b0;
        font-weight: 400;
        background: rgba(255, 255, 255, 0.035);
      }
      #${PANEL_ID} .codex-item-section {
        margin: 0 0 18px;
        padding: 0 12px 12px;
        border: 1px solid rgba(150, 127, 82, 0.30);
        border-left: 4px solid rgba(217, 179, 95, 0.92);
        background: rgba(8, 8, 7, 0.34);
        box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.025);
      }
      #${PANEL_ID} .codex-item-section-title {
        display: flex;
        align-items: baseline;
        justify-content: flex-start;
        gap: 10px;
        margin: 0 -12px 12px;
        padding: 9px 12px 9px 10px;
        border-bottom: 1px solid rgba(150, 127, 82, 0.28);
        background: rgba(150, 127, 82, 0.14);
        color: #d4c79d;
        font-size: 17px;
        font-weight: 700;
      }
      #${PANEL_ID} .codex-section-title-main {
        display: flex;
        align-items: baseline;
        gap: 10px;
        min-width: 0;
        flex-wrap: wrap;
      }
      #${PANEL_ID} .codex-section-title-text {
        color: #f0d99a;
        font-size: 17px;
        font-weight: 700;
      }
      #${PANEL_ID} .codex-item-section-title span {
        color: #8f9aa5;
        font-size: 12px;
        font-weight: 400;
      }
      #${PANEL_ID} .codex-collapse-button {
        flex: none;
        margin-left: 2px;
        padding: 2px 8px;
        font-size: 12px;
        line-height: 1.5;
        background: rgba(150, 127, 82, 0.18);
        border-color: rgba(217, 179, 95, 0.42);
      }
      #${PANEL_ID} .codex-item-section.codex-collapsed > :not(.codex-item-section-title) {
        display: none !important;
      }
      #${PANEL_ID} .codex-item-section.codex-collapsed {
        padding-bottom: 0;
      }
      #${PANEL_ID} .codex-item-section.codex-collapsed .codex-item-section-title {
        margin-bottom: 0;
        border-bottom: 0;
      }
      #${PANEL_ID} .codex-item-table {
        width: 100%;
        margin: 0;
        border-collapse: collapse;
        table-layout: fixed;
        color: #c7d1dc;
        font-size: 13px;
      }
      #${PANEL_ID} .codex-item-table th,
      #${PANEL_ID} .codex-item-table td {
        border: 1px solid rgba(159, 179, 198, 0.16);
        padding: 6px 8px;
        text-align: left;
        vertical-align: top;
        word-break: break-word;
      }
      #${PANEL_ID} .codex-item-table th {
        color: #91a1b0;
        font-weight: 400;
        background: rgba(255, 255, 255, 0.035);
      }
      #${PANEL_ID} .codex-item-index {
        width: 42px;
        text-align: center !important;
      }
      #${PANEL_ID} .codex-item-slot {
        width: 92px;
      }
      #${PANEL_ID} .codex-item-rarity {
        width: 72px;
      }
      #${PANEL_ID} .codex-rarity-unique {
        color: #af6025;
        font-weight: 700;
      }
      #${PANEL_ID} .codex-rarity-rare {
        color: #d9c75f;
        font-weight: 700;
      }
      #${PANEL_ID} .codex-rarity-magic {
        color: #8888ff;
        font-weight: 700;
      }
      #${PANEL_ID} .codex-rarity-normal {
        color: #c7d1dc;
      }
      #${PANEL_ID} .codex-item-props,
      #${PANEL_ID} .codex-item-socketed {
        width: 180px;
      }
      #${PANEL_ID} .codex-cell-list {
        display: grid;
        gap: 3px;
      }
      #${PANEL_ID} .codex-list-row {
        display: grid;
        grid-template-columns: 28px minmax(0, 1fr);
        gap: 4px;
      }
      #${PANEL_ID} .codex-list-marker,
      #${PANEL_ID} .codex-mod-label {
        color: #d9b35f;
      }
      #${PANEL_ID} .codex-mod-group + .codex-mod-group {
        margin-top: 6px;
        padding-top: 6px;
        border-top: 1px solid rgba(159, 179, 198, 0.12);
      }
      #${PANEL_ID} .codex-support-index {
        width: 46px;
        text-align: center !important;
      }
      #${PANEL_ID} .codex-support-type {
        width: 72px;
        text-align: center !important;
      }
      #${PANEL_ID} td.codex-support-type {
        font-weight: 700;
      }
      #${PANEL_ID} td.codex-support-type-active {
        color: #d9b35f;
      }
      #${PANEL_ID} td.codex-support-type-passive {
        color: #75c58e;
      }
      #${PANEL_ID} td.codex-support-type-lineage {
        color: #c99cff;
      }
      #${PANEL_ID} td.codex-support-type-spirit {
        color: #8fd8a4;
      }
      #${PANEL_ID} .codex-support-level,
      #${PANEL_ID} .codex-support-quality {
        width: 120px;
      }
      #${PANEL_ID} .codex-support-details {
        width: 180px;
      }
      #${PANEL_ID} .codex-support-requirements {
        width: 180px;
      }
      #${PANEL_ID} pre.codex-skill-plain {
        margin: 0;
        white-space: pre-wrap;
        word-break: break-word;
        font: 13px/1.55 ui-monospace, SFMono-Regular, Consolas, "Microsoft YaHei UI", monospace;
        color: #d9e4ef;
      }
      #${PANEL_ID} .codex-skill-status {
        box-sizing: border-box;
        display: none;
        padding: 0;
        color: #9fb3c6;
        font: 12px/1.4 "Microsoft YaHei UI", sans-serif;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-header {
        min-height: 44px;
        padding: 0 16px;
        background: rgba(19, 20, 19, 0.88);
        border: 1px solid rgba(150, 127, 82, 0.35);
        border-bottom: 0;
        border-radius: 0;
        color: #b9aa88;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-title {
        font-size: 18px;
        color: #b9aa88;
      }
      #${PANEL_ID}.codex-skill-panel-mounted button {
        border-color: rgba(150, 127, 82, 0.4);
        background: rgba(32, 30, 24, 0.9);
        color: #b9aa88;
        padding: 3px 9px;
      }
      #${PANEL_ID}.codex-skill-panel-mounted button:hover {
        background: rgba(46, 41, 30, 0.95);
      }
      #${PANEL_ID}.codex-skill-panel-mounted button.codex-active-control {
        border-color: #d9b35f;
        color: #f0d99a;
        background: rgba(150, 127, 82, 0.28);
        box-shadow: inset 0 0 0 1px rgba(240, 217, 154, 0.18);
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-body {
        padding: 10px 12px 2px;
        background: rgba(8, 9, 9, 0.78);
        border: 1px solid rgba(150, 127, 82, 0.35);
        border-top: 0;
        max-height: none;
        overflow: visible;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-card {
        margin-bottom: 8px;
        padding: 9px 12px 8px;
        border: 1px solid rgba(150, 127, 82, 0.22);
        border-radius: 0;
        background: rgba(26, 26, 22, 0.82);
        color: #b9aa88;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-card.codex-type-active {
        box-shadow: inset 0 3px 0 rgba(217, 179, 95, 0.70);
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-card.codex-type-spirit,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-card.codex-type-passive {
        box-shadow: inset 0 3px 0 rgba(117, 197, 142, 0.70);
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-card.codex-type-granted {
        box-shadow: inset 0 3px 0 rgba(114, 168, 223, 0.70);
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-name {
        color: #d4c79d;
        font-size: 15px;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-meta {
        border-color: rgba(150, 127, 82, 0.24);
        background: rgba(150, 127, 82, 0.06);
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-support-table {
        color: #a99d7d;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-item-table {
        color: #a99d7d;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-support-table th,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-support-table td,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-item-table th,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-item-table td {
        border-color: rgba(150, 127, 82, 0.28);
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-support-table th,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-item-table th {
        color: #d4c79d;
        background: rgba(150, 127, 82, 0.08);
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-meta,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-line,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-label,
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-status {
        color: #a99d7d;
      }
      #${PANEL_ID}.codex-skill-panel-mounted .codex-skill-status {
        display: none;
        padding: 0;
        background: rgba(8, 9, 9, 0.78);
      }
    `;
    document.head.appendChild(style);
  }

  function findInlineMountPoint() {
    const skillPanel = document.querySelector(".skill-panel");
    if (skillPanel?.parentElement) return skillPanel;

    const skillContent = document.querySelector(".skill-panel .skill-content, .skill-content");
    if (skillContent) return skillContent;

    const bdSkillBlock = [...document.querySelectorAll(".bd-content-inner, .skill-panel, .bd-section")]
      .find((element) => /(等级|最高等级|技能DPS|技能)/.test(element.innerText || ""));
    if (bdSkillBlock) return bdSkillBlock;

    return document.body;
  }

  function mountPanel(panel) {
    const mount = findInlineMountPoint();
    const isSkillPanelMount = Boolean(mount?.classList?.contains("skill-panel"));
    panel.classList.toggle("codex-skill-panel-mounted", isSkillPanelMount);
    if (!mount || mount === document.body) {
      panel.classList.remove("codex-skill-panel-mounted");
      panel.classList.add("codex-body-mounted");
      document.body.appendChild(panel);
      return;
    }
    panel.classList.remove("codex-body-mounted");
    if (isSkillPanelMount) {
      if (panel.previousElementSibling === mount) return;
      mount.insertAdjacentElement("afterend", panel);
      return;
    }
    if (panel.parentElement === mount && panel === mount.lastElementChild) return;
    mount.appendChild(panel);
  }

  function expandSkillHost(panel) {
    const skillPanel = document.querySelector(".skill-panel");
    if (!panel || !skillPanel || panel.previousElementSibling !== skillPanel) return;

    const hosts = [
      skillPanel.parentElement,
      skillPanel.closest(".bd-content-inner"),
      skillPanel.closest(".bd-content"),
      skillPanel.closest(".bd-section"),
      skillPanel.closest(".share-section"),
    ].filter(Boolean);

    for (const host of [...new Set(hosts)]) {
      if (!host.contains(panel)) continue;
      const hostRect = host.getBoundingClientRect();
      const panelRect = panel.getBoundingClientRect();
      const neededHeight = Math.ceil(panelRect.bottom - hostRect.top + 120);
      host.style.height = "auto";
      host.style.minHeight = `${Math.max(host.offsetHeight, host.scrollHeight, neededHeight)}px`;
      host.style.overflow = "visible";
    }
  }

  async function copyText(value) {
    const text = value || "";
    if (navigator.clipboard?.writeText) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_) {
        // Fall through to userscript/native textarea copy.
      }
    }

    if (typeof GM_setClipboard === "function") {
      try {
        GM_setClipboard(text, "text");
        return true;
      } catch (_) {
        // Fall through to textarea copy.
      }
    }

    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "readonly");
    textarea.style.position = "fixed";
    textarea.style.left = "-9999px";
    textarea.style.top = "0";
    document.body.appendChild(textarea);
    textarea.select();
    textarea.setSelectionRange(0, textarea.value.length);
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  }

  function summarizeRows(rows) {
    return rows.reduce((summary, row) => {
      summary.total += 1;
      if (row.skillType === "主动技能") summary.active += 1;
      if (row.skillType === "被动技能") summary.passive += 1;
      if (row.skillType === "精魂技能") summary.spirit += 1;
      return summary;
    }, { total: 0, active: 0, passive: 0, spirit: 0 });
  }

  function filterRows(rows) {
    if (currentFilter === "active") return rows.filter((row) => row.skillType === "主动技能");
    if (currentFilter === "passive") return rows.filter((row) => row.skillType === "被动技能");
    if (currentFilter === "spirit") return rows.filter((row) => row.skillType === "精魂技能");
    return [...rows];
  }

  function sortedRows(rows) {
    const result = [...rows];
    if (currentSort === "type") {
      const order = { "主动技能": 0, "被动技能": 1, "精魂技能": 2, "装备赋予": 3 };
      result.sort((a, b) => (order[a.skillType] ?? 9) - (order[b.skillType] ?? 9) || a.originalIndex - b.originalIndex);
    }
    return result;
  }

  function visibleRows(rows) {
    if (!["all", "active", "passive", "spirit"].includes(currentFilter)) currentFilter = "all";
    if (!["original", "type"].includes(currentSort)) currentSort = "original";
    return sortedRows(filterRows(rows));
  }

  function scrollSnapshot() {
    const elements = [document.scrollingElement, document.documentElement, document.body, ...document.querySelectorAll("*")]
      .filter((element, index, list) => element && list.indexOf(element) === index)
      .filter((element) => element.scrollTop || element.scrollLeft || element.scrollHeight > element.clientHeight + 2 || element.scrollWidth > element.clientWidth + 2)
      .map((element) => ({ element, top: element.scrollTop, left: element.scrollLeft }));
    return { x: window.scrollX, y: window.scrollY, elements };
  }

  function restoreScrollPosition(snapshot) {
    window.scrollTo(snapshot.x, snapshot.y);
    for (const item of snapshot.elements) {
      if (!item.element?.isConnected && item.element !== document.body && item.element !== document.documentElement) continue;
      item.element.scrollTop = item.top;
      item.element.scrollLeft = item.left;
    }
  }

  function restoreScrollRepeatedly(snapshot) {
    restoreScrollPosition(snapshot);
    requestAnimationFrame(() => restoreScrollPosition(snapshot));
    setTimeout(() => restoreScrollPosition(snapshot), 0);
    setTimeout(() => restoreScrollPosition(snapshot), 80);
    setTimeout(() => restoreScrollPosition(snapshot), 240);
    setTimeout(() => restoreScrollPosition(snapshot), 600);
    setTimeout(() => restoreScrollPosition(snapshot), 1200);
    const startedAt = Date.now();
    const lock = setInterval(() => {
      restoreScrollPosition(snapshot);
      if (Date.now() - startedAt > 1200) clearInterval(lock);
    }, 50);
  }

  async function preserveScroll(callback) {
    const snapshot = lastPanelScrollSnapshot || scrollSnapshot();
    try {
      return await callback();
    } finally {
      restoreScrollRepeatedly(snapshot);
      lastPanelScrollSnapshot = null;
    }
  }

  function panelButtonFromEvent(event) {
    return event.target?.closest?.(`#${PANEL_ID} button`) || null;
  }

  function stopPanelPointerEvent(event) {
    if (!panelButtonFromEvent(event)) return;
    lastPanelScrollSnapshot = scrollSnapshot();
    event.stopPropagation();
    event.stopImmediatePropagation();
    if (event.type === "pointerdown" || event.type === "mousedown") {
      event.preventDefault();
    }
  }

  async function handlePanelButton(button) {
    const panel = document.getElementById(PANEL_ID);
    if (button.dataset.collapseSection) {
      const key = button.dataset.collapseSection;
      setSectionCollapsed(key, !isSectionCollapsed(key));
      button.blur();
      await preserveScroll(() => renderRowsIntoPanel(panel));
      return;
    }
    if (button.dataset.nameLang) {
      currentNameLang = button.dataset.nameLang;
      saveUserPrefs({ nameLang: currentNameLang });
      button.blur();
      await preserveScroll(async () => {
        await ensureNameLanguageLoaded();
        updateRenderedLanguage(panel);
      });
      return;
    }
    if (button.dataset.filter) {
      currentFilter = button.dataset.filter;
      saveUserPrefs({ filter: currentFilter });
      button.blur();
      await preserveScroll(() => renderRowsIntoPanel(panel));
      return;
    }
    if (button.dataset.sort) {
      currentSort = button.dataset.sort;
      saveUserPrefs({ sort: currentSort });
      button.blur();
      await preserveScroll(() => renderRowsIntoPanel(panel));
      return;
    }
    if (button.dataset.action === "refresh") {
      button.blur();
      await preserveScroll(() => refresh());
      return;
    }
    if (button.dataset.action === "copy") {
      const value = currentCopyText();
      const ok = await copyText(value);
      button.textContent = ok ? "已复制" : "复制失败";
      setTimeout(() => {
        button.textContent = "复制";
      }, 1200);
    }
  }

  function startPanelEventGuard() {
    if (panelEventGuardStarted) return;
    panelEventGuardStarted = true;
    ["pointerdown", "mousedown", "mouseup"].forEach((type) => {
      window.addEventListener(type, stopPanelPointerEvent, true);
    });
    window.addEventListener("click", (event) => {
      const button = panelButtonFromEvent(event);
      if (!button) return;
      lastPanelScrollSnapshot = lastPanelScrollSnapshot || scrollSnapshot();
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();
      handlePanelButton(button);
    }, true);
  }

  function updateControls(panel, rows, shownRows) {
    const summary = summarizeRows(rows);
    const summaryEl = panel.querySelector(".codex-skill-summary");
    if (summaryEl) {
      summaryEl.textContent = `总技能 ${summary.total} | 主动 ${summary.active} | 被动 ${summary.passive}${summary.spirit ? ` | 精魂 ${summary.spirit}` : ""}`;
    }
    panel.querySelectorAll("[data-filter]").forEach((button) => {
      button.classList.toggle("codex-active-control", button.dataset.filter === currentFilter);
    });
    panel.querySelectorAll("[data-sort]").forEach((button) => {
      button.classList.toggle("codex-active-control", button.dataset.sort === currentSort);
    });
    panel.querySelectorAll("[data-name-lang]").forEach((button) => {
      button.classList.toggle("codex-active-control", button.dataset.nameLang === currentNameLang);
      button.disabled = nameLangState === "loading";
      const baseLabel = NAME_LANG_LABELS[button.dataset.nameLang] || button.textContent;
      button.textContent = nameLangState === "loading" && button.dataset.nameLang === currentNameLang
        ? `${baseLabel}...`
        : baseLabel;
    });
    const title = panel.querySelector(".codex-skill-title");
    if (title) title.title = nameLangMessage || "";
  }

  function updateRenderedLanguage(panel = document.getElementById(PANEL_ID)) {
    if (!panel) return;
    renderRowsIntoPanel(panel);
  }

  function startMountWatcher() {
    if (mountWatcherStarted) return;
    mountWatcherStarted = true;
    setInterval(() => {
      const panel = document.getElementById(PANEL_ID);
      const skillPanel = document.querySelector(".skill-panel");
      if (panel && skillPanel) {
        mountPanel(panel);
      }
    }, 1500);
  }

  function renderCellList(items) {
    const list = (items || []).map(cleanText).filter(Boolean);
    if (!list.length) return "-";
    return `<div class="codex-cell-list">${list.map((item, index) => `
      <div class="codex-list-row">
        <span class="codex-list-marker">${index + 1}.</span>
        <span>${escapeHtml(item)}</span>
      </div>
    `).join("")}</div>`;
  }

  function renderModGroups(groups) {
    if (!groups?.length) return "-";
    return groups.map((group) => `
      <div class="codex-mod-group">
        <div class="codex-mod-label">${escapeHtml(group.label)}</div>
        ${renderCellList(group.lines)}
      </div>
    `).join("");
  }

  function renderItemSection(body, title, rows, isJewel = false, collapseKey = "") {
    if (!rows.length) return;
    const section = document.createElement("section");
    section.className = "codex-item-section";
    section.innerHTML = sectionTitleHtml(title, `${rows.length} 个`, collapseKey);
    const table = document.createElement("table");
    table.className = "codex-item-table";
    table.innerHTML = `
      <thead>
        <tr>
          <th class="codex-item-index">#</th>
          <th class="codex-item-slot">${isJewel ? "位置" : "部位"}</th>
          <th>名称</th>
          <th class="codex-item-rarity">稀有度</th>
          <th class="codex-item-props">属性/需求</th>
          <th class="codex-item-socketed">插槽物</th>
          <th>词缀</th>
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tbody = table.querySelector("tbody");
    rows.forEach((row, index) => {
      const status = itemStatusText(row);
      const rarityClassName = rarityClass(row.rarity);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td class="codex-item-index">${index + 1}</td>
        <td class="codex-item-slot">${escapeHtml(isJewel ? (row.position || row.slot || "-") : row.slot)}</td>
        <td class="${rarityClassName}">${escapeHtml(`${localizedName(row.name)}${status ? ` (${status})` : ""}`)}</td>
        <td class="codex-item-rarity ${rarityClassName}">${escapeHtml(row.rarity || "-")}</td>
        <td class="codex-item-props">${renderCellList(splitListText(row.properties))}</td>
        <td class="codex-item-socketed">${renderCellList(row.socketed.map(localizedName))}</td>
        <td>${renderModGroups(row.mods)}</td>
      `;
      tbody.appendChild(tr);
    });
    section.appendChild(table);
    applySectionCollapsed(section, collapseKey);
    body.appendChild(section);
  }

  function renderBuildInfoSection(body) {
    if (!lastBuildInfo) return;
    const section = document.createElement("section");
    section.className = "codex-item-section";
    const rows = [
      ["角色", lastBuildInfo.roleTitle],
      ["账号", lastBuildInfo.accountName],
      ["BD标题", lastBuildInfo.title],
      ["AI评分", lastBuildInfo.evaluation],
      ["进度", lastBuildInfo.progress],
      ["游戏时长", lastBuildInfo.playTime],
      ["BD时间", lastBuildInfo.timeBd],
    ].filter(([, value]) => value);
    section.innerHTML = `
      ${sectionTitleHtml("基本信息", `${rows.length} 项`)}
      <table class="codex-item-table">
        <tbody>
          ${rows.map(([label, value]) => `
            <tr>
              <th class="codex-item-slot">${escapeHtml(label)}</th>
              <td>${escapeHtml(value)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
    body.appendChild(section);
  }

  function renderPanelAttrSection(body) {
    if (!lastPanelAttr) return;
    const attr = lastPanelAttr;
    const section = document.createElement("section");
    section.className = "codex-item-section";
    const resWarning = (num) => (Number.isFinite(num) && num < 75 ? ' style="color:#e57373;font-weight:700;"' : "");
    const resHtml = [
      attr.fireRes ? `<span${resWarning(attr.fireResNum)}>火抗 ${escapeHtml(attr.fireRes)}</span>` : "",
      attr.coldRes ? `<span${resWarning(attr.coldResNum)}>冰抗 ${escapeHtml(attr.coldRes)}</span>` : "",
      attr.lightningRes ? `<span${resWarning(attr.lightningResNum)}>电抗 ${escapeHtml(attr.lightningRes)}</span>` : "",
      attr.chaosRes ? `<span>混沌抗 ${escapeHtml(attr.chaosRes)}</span>` : "",
    ].filter(Boolean).join(" | ");
    const rows = [
      ["资源", escapeHtml([
        attr.life ? `生命 ${attr.life}` : "",
        attr.energyShield ? `护盾 ${attr.energyShield}` : "",
        attr.mana ? `魔力 ${attr.mana}` : "",
        attr.spirit ? `精魂 ${attr.spirit}` : "",
      ].filter(Boolean).join(" | "))],
      ["基础属性", escapeHtml([
        attr.strength ? `力量 ${attr.strength}` : "",
        attr.dexterity ? `敏捷 ${attr.dexterity}` : "",
        attr.intelligence ? `智慧 ${attr.intelligence}` : "",
        attr.moveSpeed ? `移速 ${attr.moveSpeed}` : "",
      ].filter(Boolean).join(" | "))],
      ["防御", escapeHtml([
        attr.armour ? `护甲 ${attr.armour}${attr.physDr ? ` (${attr.physDr})` : ""}` : "",
        attr.evasion ? `闪避 ${attr.evasion}${attr.evasionChance ? ` (${attr.evasionChance})` : ""}` : "",
        attr.blockChance ? `格挡 ${attr.blockChance}` : "",
      ].filter(Boolean).join(" | "))],
      ["抗性", resHtml],
      ["球上限", escapeHtml(attr.charges || "")],
    ].filter(([, value]) => value);
    if (!rows.length) return;
    section.innerHTML = `
      ${sectionTitleHtml("角色面板", `${rows.length} 项`, "panelAttr")}
      <table class="codex-item-table">
        <tbody>
          ${rows.map(([label, html]) => `
            <tr>
              <th class="codex-item-slot">${escapeHtml(label)}</th>
              <td>${html}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
    applySectionCollapsed(section, "panelAttr");
    body.appendChild(section);
  }

  function renderSkillsDpsSection(body) {
    if (!lastSkillsDps.length) return;
    const section = document.createElement("section");
    section.className = "codex-item-section";
    section.innerHTML = `
      ${sectionTitleHtml("技能DPS", `${lastSkillsDps.length} 项`, "skillsDps")}
      <table class="codex-item-table">
        <thead>
          <tr>
            <th class="codex-item-index">#</th>
            <th>技能</th>
            <th style="width:160px;">DPS</th>
          </tr>
        </thead>
        <tbody>
          ${lastSkillsDps.map((row, index) => `
            <tr>
              <td class="codex-item-index">${index + 1}</td>
              <td>${escapeHtml(localizedName(row.name))}</td>
              <td>${escapeHtml(row.dpsText)}</td>
            </tr>
          `).join("")}
        </tbody>
      </table>
    `;
    applySectionCollapsed(section, "skillsDps");
    body.appendChild(section);
  }

  function renderTalentSection(body) {
    if (!lastTalent) return;
    const section = document.createElement("section");
    section.className = "codex-item-section";
    const pointSummary = lastTalent.total
      ? `天赋点 ${lastTalent.assigned}/${lastTalent.total}`
      : (lastTalent.assigned ? `天赋点 ${lastTalent.assigned}` : "");
    const summary = [
      pointSummary,
      `武器1 ${lastTalent.set1Count || 0}`,
      `武器2 ${lastTalent.set2Count || 0}`,
      lastTalent.jewelSocketCount ? `天赋珠宝槽 ${lastTalent.jewelSocketCount}` : "",
    ].filter(Boolean).join(" | ");
    section.innerHTML = `
      ${sectionTitleHtml("天赋/任务奖励", summary || "-", "talent")}
      <table class="codex-item-table">
        <tbody>
          <tr>
            <th class="codex-item-slot">天赋</th>
            <td>${escapeHtml(summary || "-")}</td>
          </tr>
          <tr>
            <th class="codex-item-slot">任务奖励</th>
            <td>${renderCellList(lastTalent.questStats || [])}</td>
          </tr>
        </tbody>
      </table>
    `;
    applySectionCollapsed(section, "talent");
    body.appendChild(section);
  }

  function renderSkillSection(body, rowsToRender) {
    const section = document.createElement("section");
    section.className = "codex-item-section codex-skill-section";
    const summary = summarizeRows(lastRows);
    section.innerHTML = `
      ${sectionTitleHtml("技能", `${rowsToRender.length} 个`, "skills")}
      <div class="codex-skill-toolbar">
        <div class="codex-skill-summary">总技能 ${summary.total} | 主动 ${summary.active} | 被动 ${summary.passive}${summary.spirit ? ` | 精魂 ${summary.spirit}` : ""}</div>
        <div class="codex-skill-controls">
          <span class="codex-control-label">筛选</span>
          <button type="button" data-filter="all">全部</button>
          <button type="button" data-filter="active">主动</button>
          <button type="button" data-filter="passive">被动</button>
          <span class="codex-control-label" style="margin-left:8px;">排序</span>
          <button type="button" data-sort="original">原序</button>
          <button type="button" data-sort="type">类型</button>
        </div>
      </div>
    `;
    body.appendChild(section);
    applySectionCollapsed(section, "skills");
    return section;
  }

  function renderRowsIntoPanel(panel) {
    const body = panel.querySelector(".codex-skill-body");
    if (!body) return;
    body.innerHTML = "";
    const rowsToRender = visibleRows(lastRows);
    renderBuildInfoSection(body);
    renderPanelAttrSection(body);
    renderSkillsDpsSection(body);
    renderItemSection(body, "装备/药剂/护符", lastEquipment, false, "equipment");
    renderItemSection(body, "珠宝", lastJewels, true, "jewels");
    renderTalentSection(body);
    const skillSection = renderSkillSection(body, rowsToRender);
    updateControls(panel, lastRows, rowsToRender);
    if (lastRows.length) {
      if (!rowsToRender.length) {
        const card = document.createElement("div");
        card.className = "codex-skill-card";
        card.textContent = "当前筛选没有匹配技能。";
        skillSection.appendChild(card);
      }
      for (const row of rowsToRender) {
        const card = document.createElement("div");
        card.className = `codex-skill-card ${row.skillTypeClass || ""}`.trim();
        card.dataset.rowIndex = String(row.originalIndex);
        card.innerHTML = `
          <div class="codex-skill-top">
            <div class="codex-skill-name-row">
              <span class="codex-skill-type"></span>
              <div class="codex-skill-name"></div>
            </div>
            <div class="codex-skill-meta"></div>
          </div>
          <div class="codex-skill-line codex-skill-tags"></div>
          <div class="codex-skill-line codex-skill-requirements"></div>
          <div class="codex-skill-line codex-skill-details"></div>
          <div class="codex-skill-line codex-skill-supports"></div>
          <div class="codex-skill-line codex-skill-nested"></div>
        `;
        const typeBadge = card.querySelector(".codex-skill-type");
        typeBadge.textContent = row.skillType || "主动技能";
        if (row.skillTypeClass) typeBadge.classList.add(row.skillTypeClass);
        card.querySelector(".codex-skill-name").textContent = localizedName(row.name);
        const qualStr = String(row.quality || "品质0%");
        const isZeroQual = /^品质?\s*0%?$/.test(qualStr) || qualStr === "0%" || qualStr === "-";
        const sockNum = Number(row.sockets || 0);
        card.querySelector(".codex-skill-meta").innerHTML = `
          <span class="codex-meta-badge codex-meta-lv">Lv${escapeHtml(String(row.level || "").replace(/\(最高等级\)/g, " 满级"))}</span>
          <span class="codex-meta-badge codex-meta-qual ${isZeroQual ? "is-zero" : ""}">${escapeHtml(qualStr)}</span>
          <span class="codex-meta-badge codex-meta-sock ${sockNum >= 5 ? "" : "is-low"}">${escapeHtml(row.sockets)}孔</span>
        `;
        const tags = card.querySelector(".codex-skill-tags");
        tags.innerHTML = `<span class="codex-skill-label">标签</span>${escapeHtml(row.tags || "-")}`;
        const requirements = card.querySelector(".codex-skill-requirements");
        if (row.requirements) {
          requirements.innerHTML = `<span class="codex-skill-label">需求</span>${escapeHtml(row.requirements)}`;
        } else {
          requirements.remove();
        }
        const details = card.querySelector(".codex-skill-details");
        if (row.details?.length) {
          details.innerHTML = `<span class="codex-skill-label">属性</span>${escapeHtml(row.details.join(" / "))}`;
        } else {
          details.remove();
        }
        const supports = card.querySelector(".codex-skill-supports");
        const tableRows = insertedRows(row);
        supports.innerHTML = `<span class="codex-skill-label">已插入技能</span>${tableRows.length} 个`;
        if (tableRows.length) {
          const table = document.createElement("table");
          table.className = "codex-support-table";
          table.innerHTML = `
            <thead>
              <tr>
                <th class="codex-support-index">#</th>
                <th class="codex-support-type">类型</th>
                <th>技能石</th>
                <th class="codex-support-level">等级</th>
                <th class="codex-support-quality">品质</th>
                <th class="codex-support-details">属性</th>
                <th class="codex-support-requirements">需求</th>
              </tr>
            </thead>
            <tbody></tbody>
          `;
          const tbody = table.querySelector("tbody");
          tableRows.forEach((support, supportIndex) => {
            const tr = document.createElement("tr");
            const indexTd = document.createElement("td");
            indexTd.className = "codex-support-index";
            indexTd.textContent = String(supportIndex + 1);
            const typeTd = document.createElement("td");
            const rowType = support.rowType || "被动";
            const typeClass = rowType === "主动" ? "active" : rowType === "血脉" ? "lineage" : rowType === "精魂" ? "spirit" : "passive";
            typeTd.className = `codex-support-type codex-support-type-${typeClass}`;
            typeTd.textContent = rowType;
            const nameTd = document.createElement("td");
            nameTd.className = "codex-support-name";
            nameTd.textContent = localizedName(support.name || "-");
            const levelTd = document.createElement("td");
            levelTd.className = "codex-support-level";
            levelTd.textContent = support.level && support.level !== "-" ? `Lv${support.level}` : "-";
            const qualityTd = document.createElement("td");
            qualityTd.className = "codex-support-quality";
            qualityTd.textContent = support.quality || (rowType === "主动" ? "品质0%" : "-");
            const detailsTd = document.createElement("td");
            detailsTd.className = "codex-support-details";
            detailsTd.textContent = support.details?.length ? support.details.join(" / ") : "-";
            const requirementsTd = document.createElement("td");
            requirementsTd.className = "codex-support-requirements";
            requirementsTd.textContent = support.requirements || "-";
            tr.append(indexTd, typeTd, nameTd, levelTd, qualityTd, detailsTd, requirementsTd);
            tbody.appendChild(tr);
          });
          supports.appendChild(table);
        }
        const nested = card.querySelector(".codex-skill-nested");
        nested.remove();
        skillSection.appendChild(card);
      }
    } else {
      const card = document.createElement("div");
      card.className = "codex-skill-card";
      const pre = document.createElement("pre");
      pre.className = "codex-skill-plain";
      pre.textContent = lastText || "";
      card.appendChild(pre);
      skillSection.appendChild(card);
    }
    panel.querySelector(".codex-skill-status").textContent = "";
  }

  function renderPanel(result, status) {
    ensureStyle();
    ensureTalentOverlayStyle();
    if (typeof result === "string") {
      lastText = result || "";
      lastRows = [];
      lastEquipment = [];
      lastJewels = [];
      lastTalent = null;
      lastBuildInfo = null;
      lastPanelAttr = null;
      lastSkillsDps = [];
    } else {
      lastText = result?.text || "";
      lastRows = result?.rows || [];
      lastEquipment = result?.equipment || [];
      lastJewels = result?.jewels || [];
      lastTalent = result?.talent || null;
      lastBuildInfo = result?.buildInfo || null;
      lastPanelAttr = result?.panelAttr || null;
      lastSkillsDps = result?.skillsDps || [];
    }

    let panel = document.getElementById(PANEL_ID);
    if (!panel) {
      panel = document.createElement("div");
      panel.id = PANEL_ID;
      panel.innerHTML = `
        <div class="codex-skill-header">
          <div class="codex-skill-title">BD信息 <span class="codex-skill-updated">脚本更新：${SCRIPT_UPDATED_AT}</span></div>
          <div class="codex-skill-actions">
            <button type="button" data-action="refresh">刷新</button>
            <button type="button" data-action="copy">复制</button>
          </div>
        </div>
        <div class="codex-skill-controls codex-global-controls">
          <div class="codex-control-group codex-lang-group">
            <span class="codex-control-label">语言</span>
            <button type="button" data-name-lang="cn">简体</button>
            <button type="button" data-name-lang="tw">繁体</button>
            <button type="button" data-name-lang="us">EN</button>
          </div>
        </div>
        <div class="codex-skill-body"></div>
        <div class="codex-skill-status"></div>
      `;
      startPanelEventGuard();
      ["pointerdown", "mousedown", "mouseup"].forEach((type) => {
        panel.addEventListener(type, stopPanelPointerEvent, true);
      });
      panel.addEventListener("click", async (event) => {
        if (!event.isTrusted) return;
        const button = event.target.closest("button");
        if (!button) return;
        event.preventDefault();
        event.stopPropagation();
        event.stopImmediatePropagation();
        await handlePanelButton(button);
      });
    }
    mountPanel(panel);

    renderRowsIntoPanel(panel);
    requestAnimationFrame(() => expandSkillHost(panel));
  }

  async function refresh() {
    const shareCode = extractShareCode();
    lastShareCode = shareCode;
    if (!shareCode) {
      syncTalentTreeOverlay(null, null);
      const fallback = domFallbackText();
      renderPanel(fallback || "未识别到分享码。请确认当前 URL 是 #/share/... 页面。", "未识别分享码，使用页面文本兜底。");
      return;
    }

    renderPanel(lastText || "正在读取 BD 数据...", "读取中");

    try {
      const roleInfo = await postJson("GetRoleInfo", roleBody(shareCode));
      const role = roleInfo?.role || {};
      const body = roleBody(shareCode, role);
      const [
        skillsResult,
        equipmentsResult,
        jewelsResult,
        talentResult,
        profileResult,
        summaryResult,
        panelAttrResult,
        evaluationResult,
        playSummaryResult,
        skillsDpsResult,
      ] = await Promise.allSettled([
        postJson("GetSkills", body),
        postJson("GetEquipments", body),
        postJson("GetJewels", body),
        postJson("GetTalentTree", body),
        postJson("GetRoleProfile", body),
        postJson("GetRoleSummary", body),
        postJson("GetPanelAttr", body),
        postJson("GetDimensionEvaluation", body),
        postJson("GetRolePlaySummary", body),
        postJson("GetSkillsDps", body),
      ]);
      if (skillsResult.status !== "fulfilled") throw skillsResult.reason;
      const formatted = formatSkills(skillsResult.value, role);
      formatted.equipment = equipmentsResult.status === "fulfilled" ? normalizeEquipments(equipmentsResult.value) : [];
      formatted.jewels = jewelsResult.status === "fulfilled" ? normalizeJewels(jewelsResult.value) : [];
      formatted.talent = normalizeTalent(
        talentResult.status === "fulfilled" ? talentResult.value : null,
        profileResult.status === "fulfilled" ? profileResult.value : null
      );
      formatted.buildInfo = normalizeBuildInfo(
        summaryResult.status === "fulfilled" ? summaryResult.value : null,
        role,
        evaluationResult.status === "fulfilled" ? evaluationResult.value : null,
        playSummaryResult.status === "fulfilled" ? playSummaryResult.value : null
      );
      formatted.panelAttr = panelAttrResult.status === "fulfilled" ? normalizePanelAttr(panelAttrResult.value) : null;
      if (skillsDpsResult.status === "fulfilled") {
        const dpsSkillIds = extractSkillDpsIds(skillsDpsResult.value);
        const skillNameMap = await fetchActiveSkillNameMap(dpsSkillIds);
        formatted.skillsDps = normalizeSkillsDps(skillsDpsResult.value, skillNameMap);
      } else {
        formatted.skillsDps = [];
      }
      const anointInfo = extractAnointFromEquipments(equipmentsResult.status === "fulfilled" ? equipmentsResult.value : null);
      if (formatted.talent && anointInfo?.name) formatted.talent.anointName = anointInfo.name;
      syncTalentTreeOverlay(formatted.talent, anointInfo);
      renderPanel(formatted, "BD数据已更新");
    } catch (error) {
      const fallback = domFallbackText();
      renderPanel(
        fallback || `接口读取失败：${error?.message || error}`,
        fallback ? `接口读取失败，已使用页面文本兜底：${error?.message || error}` : "接口读取失败"
      );
    }
  }

  function watchRoute() {
    let lastHref = location.href;
    setInterval(() => {
      if (location.href === lastHref) return;
      lastHref = location.href;
      const currentShareCode = extractShareCode();
      if (currentShareCode && currentShareCode !== lastShareCode) {
        refresh();
      }
    }, 1000);
  }

  // ==================== 原生天赋树四色增强（公共 + 武器1/2/3） ====================
  const TALENT_OVERLAY_ID = "codex-poe2-talent-overlay";
  const TALENT_TOOLBAR_ID = "codex-poe2-talent-toolbar";
  const TALENT_STYLE_ID = "codex-poe2-talent-overlay-style";
  const TALENT_ZOOM_LEVELS = [0.1, 0.1246, 0.15, 0.2109, 0.2972, 0.3835, 0.5];
  const TALENT_GROUPS = [
    { key: "common", label: "公共", color: "#FFD84D", glow: "rgba(255, 216, 77, 0.42)", fill: "rgba(255, 216, 77, 0.14)" },
    { key: "set1", label: "武器1", color: "#FF4D5E", glow: "rgba(255, 77, 94, 0.55)", fill: "rgba(255, 77, 94, 0.22)" },
    { key: "set2", label: "武器2", color: "#00F0A8", glow: "rgba(0, 240, 168, 0.55)", fill: "rgba(0, 240, 168, 0.22)" },
    { key: "set3", label: "武器3", color: "#C76BFF", glow: "rgba(199, 107, 255, 0.65)", fill: "rgba(199, 107, 255, 0.28)" },
  ];

  const savedSolo = ["common", "set1", "set2", "set3"].includes(initialUserPrefs.talentSoloKey) ? initialUserPrefs.talentSoloKey : "";
  const talentOverlayState = {
    enabled: initialUserPrefs.talentEnabled !== false,
    visible: savedSolo
      ? { common: false, set1: false, set2: false, set3: false, [savedSolo]: true }
      : { common: true, set1: true, set2: true, set3: true },
    soloKey: savedSolo,
    talent: null,
    anoint: null,
    treeData: null,
    treePromise: null,
    center: null,
    view: null,
    canvasHooked: false,
    renderScheduled: false,
    frameCaptured: false,
    renderCache: null,
  };

  function ensureTalentOverlayStyle() {
    if (document.getElementById(TALENT_STYLE_ID)) return;
    const style = document.createElement("style");
    style.id = TALENT_STYLE_ID;
    style.textContent = `
      .passive-tree-container { position: relative !important; }
      #${TALENT_OVERLAY_ID} {
        position: absolute;
        left: 0;
        top: 0;
        pointer-events: none;
        z-index: 6;
      }
      #${TALENT_TOOLBAR_ID} {
        position: absolute;
        left: 10px;
        top: 10px;
        z-index: 25;
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        padding: 6px 8px;
        border-radius: 8px;
        background: rgba(12, 15, 22, 0.86);
        border: 1px solid rgba(255, 255, 255, 0.16);
        backdrop-filter: blur(6px);
        color: #eef2f8;
        font-size: 12px;
        line-height: 1.2;
        user-select: none;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.45);
      }
      #${TALENT_TOOLBAR_ID} button {
        appearance: none;
        border: 1px solid rgba(255, 255, 255, 0.18);
        background: rgba(255, 255, 255, 0.06);
        color: #e6ecf5;
        border-radius: 999px;
        padding: 3px 9px;
        font-size: 12px;
        cursor: pointer;
        display: inline-flex;
        align-items: center;
        gap: 5px;
        transition: all 0.15s ease;
      }
      #${TALENT_TOOLBAR_ID} button:hover {
        background: rgba(255, 255, 255, 0.16);
      }
      #${TALENT_TOOLBAR_ID} button.is-off {
        opacity: 0.38;
        
      }
      #${TALENT_TOOLBAR_ID} button.is-solo {
        border-color: #ffffff;
        box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.45);
        background: rgba(255, 255, 255, 0.18);
      }
      #${TALENT_TOOLBAR_ID} .codex-dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        display: inline-block;
        flex-shrink: 0;
      }
      #${TALENT_TOOLBAR_ID} .codex-sep {
        width: 1px;
        height: 16px;
        background: rgba(255, 255, 255, 0.2);
        margin: 0 2px;
      }
      #${TALENT_TOOLBAR_ID} .codex-sub-group {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      #${TALENT_TOOLBAR_ID}.is-hidden-layer .codex-sep,
      #${TALENT_TOOLBAR_ID}.is-hidden-layer .codex-sub-group {
        display: none;
      }
      #${PANEL_ID} .codex-skill-meta {
        display: inline-flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        border: none !important;
        background: transparent !important;
        padding: 0 !important;
      }
      #${PANEL_ID} .codex-meta-badge {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 5px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.2px;
        line-height: 1.35;
      }
      #${PANEL_ID} .codex-meta-lv {
        color: #ffe28a;
        background: rgba(255, 210, 77, 0.14);
        border: 1px solid rgba(255, 210, 77, 0.48);
      }
      #${PANEL_ID} .codex-meta-qual {
        color: #5cf2ff;
        background: rgba(92, 242, 255, 0.14);
        border: 1px solid rgba(92, 242, 255, 0.48);
      }
      #${PANEL_ID} .codex-meta-qual.is-zero {
        color: #9e9684;
        background: rgba(255, 255, 255, 0.04);
        border: 1px solid rgba(255, 255, 255, 0.14);
        font-weight: 500;
      }
      #${PANEL_ID} .codex-meta-sock {
        color: #f0b8ff;
        background: rgba(199, 107, 255, 0.16);
        border: 1px solid rgba(199, 107, 255, 0.5);
      }
      #${PANEL_ID} .codex-meta-sock.is-low {
        color: #d6cbb5;
        background: rgba(255, 255, 255, 0.06);
        border: 1px solid rgba(255, 255, 255, 0.2);
      }
      #${PANEL_ID} .codex-skill-requirements {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
        margin-top: 6px;
      }
      #${PANEL_ID} .codex-req-pill {
        display: inline-flex;
        align-items: center;
        padding: 1px 7px;
        border-radius: 4px;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.4;
      }
      #${PANEL_ID} .codex-req-lv {
        color: #f7f2e4;
        background: rgba(247, 242, 228, 0.12);
        border: 1px solid rgba(247, 242, 228, 0.35);
      }
      #${PANEL_ID} .codex-req-str {
        color: #ff8585;
        background: rgba(255, 92, 92, 0.15);
        border: 1px solid rgba(255, 92, 92, 0.45);
      }
      #${PANEL_ID} .codex-req-dex {
        color: #6effb8;
        background: rgba(0, 230, 118, 0.14);
        border: 1px solid rgba(0, 230, 118, 0.45);
      }
      #${PANEL_ID} .codex-req-int {
        color: #7cc4ff;
        background: rgba(66, 165, 245, 0.16);
        border: 1px solid rgba(66, 165, 245, 0.48);
      }
      #${PANEL_ID} .codex-req-other {
        color: #f3d69c;
        background: rgba(243, 214, 156, 0.12);
        border: 1px solid rgba(243, 214, 156, 0.35);
      }
      #${TALENT_TOOLBAR_ID} .codex-legend-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 999px;
        font-size: 11px;
        font-weight: 700;
        cursor: default;
      }
      #${TALENT_TOOLBAR_ID} .codex-legend-jewel {
        color: #5cf2ff;
        background: rgba(92, 242, 255, 0.12);
        border: 1px solid rgba(92, 242, 255, 0.45);
      }
      #${TALENT_TOOLBAR_ID} .codex-legend-anoint {
        color: #ffd166;
        background: rgba(255, 159, 28, 0.16);
        border: 1px solid rgba(255, 159, 28, 0.55);
      }
      #${PANEL_ID} .codex-overview-meta {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 8px 12px;
        padding-bottom: 7px;
        margin-bottom: 2px;
        border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        font-size: 13px;
      }
      #${PANEL_ID} .codex-overview-role {
        font-weight: 700;
        color: #f5e6c4;
      }
      #${PANEL_ID} .codex-overview-title {
        color: #d8ccb4;
      }
      #${PANEL_ID} .codex-overview-time {
        color: #9e9684;
        font-size: 12px;
        margin-left: auto;
      }
      #${PANEL_ID} .codex-keydata-grid {
        display: flex;
        flex-direction: column;
        gap: 7px;
        padding: 10px 12px;
        background: rgba(255, 255, 255, 0.02);
        border: 1px solid rgba(255, 255, 255, 0.08);
        border-radius: 6px;
      }
      #${PANEL_ID} .codex-kd-row {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        gap: 6px;
      }
      #${PANEL_ID} .codex-kd-label {
        font-size: 12px;
        color: #a99f8c;
        min-width: 32px;
      }
      #${PANEL_ID} .codex-kd-pill {
        display: inline-flex;
        align-items: center;
        padding: 2px 8px;
        border-radius: 4px;
        font-size: 12px;
        font-weight: 700;
        line-height: 1.35;
      }
      #${PANEL_ID} .codex-kd-life { color: #ff8a8a; background: rgba(255, 77, 79, 0.14); border: 1px solid rgba(255, 77, 79, 0.42); }
      #${PANEL_ID} .codex-kd-mana { color: #7cc4ff; background: rgba(66, 165, 245, 0.14); border: 1px solid rgba(66, 165, 245, 0.42); }
      #${PANEL_ID} .codex-kd-def { color: #e8dec8; background: rgba(232, 222, 200, 0.1); border: 1px solid rgba(232, 222, 200, 0.3); }
      #${PANEL_ID} .codex-kd-spirit { color: #ffe28a; background: rgba(255, 210, 77, 0.14); border: 1px solid rgba(255, 210, 77, 0.45); }
      #${PANEL_ID} .codex-kd-ms { color: #6effb8; background: rgba(0, 230, 118, 0.12); border: 1px solid rgba(0, 230, 118, 0.4); }
      #${PANEL_ID} .codex-kd-other { color: #f0d7a3; background: rgba(240, 215, 163, 0.1); border: 1px solid rgba(240, 215, 163, 0.3); }
      #${PANEL_ID} .codex-kd-fire { color: #ff8a65; background: rgba(255, 112, 67, 0.14); border: 1px solid rgba(255, 112, 67, 0.42); }
      #${PANEL_ID} .codex-kd-cold { color: #64e4ff; background: rgba(56, 217, 255, 0.14); border: 1px solid rgba(56, 217, 255, 0.42); }
      #${PANEL_ID} .codex-kd-light { color: #ffe57f; background: rgba(255, 215, 64, 0.14); border: 1px solid rgba(255, 215, 64, 0.42); }
      #${PANEL_ID} .codex-kd-chaos { color: #e091ff; background: rgba(199, 107, 255, 0.16); border: 1px solid rgba(199, 107, 255, 0.45); }
      #${PANEL_ID} .codex-kd-pill.is-warn { box-shadow: 0 0 0 1px #ff5252; border-color: #ff5252; color: #ffb3b3; }
      #${PANEL_ID} .codex-anoint-pill {
        display: inline-flex;
        padding: 2px 8px;
        border-radius: 4px;
        font-weight: 700;
        color: #ffd166;
        background: rgba(255, 159, 28, 0.16);
        border: 1px solid rgba(255, 159, 28, 0.5);
      }
      #${PANEL_ID} .codex-support-type-lineage {
        color: #ff9ef5 !important;
        font-weight: 700 !important;
      }
      #${TALENT_TOOLBAR_ID} .codex-hint {
        color: rgba(220, 228, 242, 0.65);
        font-size: 11px;
        margin-left: 2px;
      }
    `;
    document.head.appendChild(style);
  }

  function calcCircumcenter(a, b, c) {
    const mid1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const mid2 = { x: (b.x + c.x) / 2, y: (b.y + c.y) / 2 };
    const s1 = (b.y - a.y) / (b.x - a.x);
    const s2 = (c.y - b.y) / (c.x - b.x);
    if (!Number.isFinite(s1) || !Number.isFinite(s2) || Math.abs(s1 - s2) < 1e-10) return { x: 0, y: 0 };
    const p1 = -1 / s1;
    const p2 = -1 / s2;
    const x = (p1 * mid1.x - p2 * mid2.x + mid2.y - mid1.y) / (p1 - p2);
    const y = p1 * (x - mid1.x) + mid1.y;
    return { x, y };
  }

  function snapZoomLevel(rawZoom) {
    let best = rawZoom;
    let bestDiff = Infinity;
    for (const z of TALENT_ZOOM_LEVELS) {
      const diff = Math.abs(rawZoom - z);
      if (diff < bestDiff) {
        bestDiff = diff;
        best = z;
      }
    }
    return bestDiff < 0.015 ? best : rawZoom;
  }

  function findWeGameTreeModuleUrl() {
    const pattern = /https:\/\/wegame\.gtimg\.com\/[^"'()\s]+\/assets\/tree-[^"'()\s]+\.js/;
    if (typeof performance !== "undefined" && performance.getEntriesByType) {
      const resources = performance.getEntriesByType("resource");
      for (let i = resources.length - 1; i >= 0; i--) {
        const name = resources[i]?.name || "";
        if (pattern.test(name)) return name;
      }
    }
    const els = document.querySelectorAll("script[src], link[href]");
    for (const el of els) {
      const url = el.getAttribute("src") || el.getAttribute("href") || "";
      if (pattern.test(url)) return url;
    }
    return "";
  }

  async function ensureWeGameTreeData() {
    if (talentOverlayState.treeData) return talentOverlayState.treeData;
    if (talentOverlayState.treePromise) return talentOverlayState.treePromise;
    talentOverlayState.treePromise = (async () => {
      let url = "";
      for (let attempt = 0; attempt < 25; attempt++) {
        url = findWeGameTreeModuleUrl();
        if (url) break;
        await new Promise((r) => setTimeout(r, 300));
      }
      if (!url) return null;
      const mod = await import(/* @vite-ignore */ url);
      const data = mod?.default && mod.default.nodes ? mod.default : mod;
      if (!data?.nodes) return null;
      const starts = Object.values(data.nodes).filter((n) => n && n.classStartIndex !== undefined && Number.isFinite(n.x) && Number.isFinite(n.y)).sort((a, b) => Number(a.classStartIndex) - Number(b.classStartIndex));
      talentOverlayState.center = starts.length >= 3 ? calcCircumcenter(starts[0], starts[1], starts[2]) : { x: 0, y: 0 };
      talentOverlayState.treeData = data;
      return data;
    })().catch((err) => {
      talentOverlayState.treePromise = null;
      console.warn("[POE2-WeGameBD增强] 加载天赋树拓扑失败:", err);
      return null;
    });
    return talentOverlayState.treePromise;
  }

  function isNativeWeaponCoverColor(styleValue) {
    if (typeof styleValue !== "string") return false;
    const normalized = styleValue.replace(/\s+/g, "").toLowerCase();
    return (
      normalized === "#be4335" ||
      normalized === "#007d00" ||
      normalized === "rgb(190,67,53)" ||
      normalized === "rgb(0,125,0)"
    );
  }

  function installPassiveTreeCanvasHook() {
    if (talentOverlayState.canvasHooked) return;
    talentOverlayState.canvasHooked = true;
    const pageWin = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    const proto = pageWin?.CanvasRenderingContext2D?.prototype || CanvasRenderingContext2D.prototype;
    const origClearRect = proto.clearRect;
    const origDrawImage = proto.drawImage;
    const origFillRect = proto.fillRect;
    const origFill = proto.fill;
    const origStroke = proto.stroke;

    proto.clearRect = function (...args) {
      if (this.canvas && this.canvas.id === "passive-tree") {
        talentOverlayState.frameCaptured = false;
        scheduleTalentOverlayDraw();
      }
      return origClearRect.apply(this, args);
    };

    proto.drawImage = function (...args) {
      if (
        this.canvas &&
        this.canvas.id === "passive-tree" &&
        !talentOverlayState.frameCaptured &&
        args.length === 9 &&
        talentOverlayState.center
      ) {
        const sw = Number(args[3]);
        const sh = Number(args[4]);
        const dx = Number(args[5]);
        const dy = Number(args[6]);
        const dw = Number(args[7]);
        const dh = Number(args[8]);
        // 严格捕获未旋转的中心圆 MainCircle（排除带旋转矩阵的 MainCircleActive）
        if (sw >= 400 && Math.abs(sw - sh) <= 2 && dw > 20 && Math.abs(dw - dh) <= 2) {
          const m = this.getTransform ? this.getTransform() : null;
          const isUnrotated = !m || (Math.abs(m.b) < 1e-6 && Math.abs(m.c) < 1e-6);
          if (isUnrotated) {
            const zoom = snapZoomLevel(dw / (sw * 2));
            if (zoom > 0.02 && zoom < 2) {
              const cx = dx + dw / 2;
              const cy = dy + dh / 2;
              talentOverlayState.view = {
                zoom,
                posX: cx / zoom - talentOverlayState.center.x,
                posY: cy / zoom - talentOverlayState.center.y,
              };
              talentOverlayState.frameCaptured = true;
              drawTalentOverlayNow();
            }
          }
        }
      }
      return origDrawImage.apply(this, args);
    };

    // 四色增强开启时，屏蔽原生暗淡的红/绿遮罩，改由高清四色覆盖层统一绘制
    proto.fillRect = function (...args) {
      if (this.canvas && this.canvas.id === "passive-tree" && talentOverlayState.enabled && isNativeWeaponCoverColor(this.fillStyle)) {
        return;
      }
      return origFillRect.apply(this, args);
    };

    proto.fill = function (...args) {
      if (this.canvas && this.canvas.id === "passive-tree" && talentOverlayState.enabled && isNativeWeaponCoverColor(this.fillStyle)) {
        return;
      }
      return origFill.apply(this, args);
    };

    proto.stroke = function (...args) {
      if (this.canvas && this.canvas.id === "passive-tree" && talentOverlayState.enabled && isNativeWeaponCoverColor(this.strokeStyle)) {
        return;
      }
      return origStroke.apply(this, args);
    };
  }

  function extractAnointFromEquipments(equipmentsPayload) {
    const items = equipmentsPayload?.equipments || equipmentsPayload?.data?.equipments || equipmentsPayload?.items || [];
    for (const entry of items) {
      const item = entry?.item || entry || {};
      const slot = String(item.inventoryId || entry?.inventoryId || entry?.itemSlot || "");
      const mods = [...(item.enchantMods || []), ...(item.implicitMods || [])];
      for (const m of mods) {
        const raw = typeof m === "string" ? m : (m?.description || "");
        const matchTag = raw.match(/配置\s*\[([^|\]]+)\|([^\]]+)\]/);
        if (matchTag) {
          return { id: matchTag[1].trim(), name: matchTag[2].trim(), slot };
        }
        const matchPlain = raw.match(/配置\s+([^\s,，。]+)/);
        if (matchPlain && /Amulet|项链/i.test(slot + (item.typeLine || ""))) {
          return { id: "", name: matchPlain[1].trim(), slot };
        }
      }
    }
    return null;
  }

  function buildTalentRenderCache(talent, treeData) {
    if (!talent || !treeData) return null;
    const set1 = new Set(talent.set1 || []);
    const set2 = new Set(talent.set2 || []);
    const set3 = new Set(talent.set3 || []);
    const common = new Set();
    const allActive = new Set();
    for (const id of talent.hashes || []) {
      const node = treeData.nodes[id];
      if (!node || node.ascendancyName || node.isAscendancyStartNode || node.isMastery) continue;
      allActive.add(id);
      if (!set1.has(id) && !set2.has(id) && !set3.has(id)) common.add(id);
    }
    for (const s of [set1, set2, set3]) {
      for (const id of s) {
        const node = treeData.nodes[id];
        if (!node || node.ascendancyName || node.isAscendancyStartNode || node.isMastery) continue;
        allActive.add(id);
      }
    }

    const groupSets = { common, set1, set2, set3 };
    const edgesByGroup = { common: [], set1: [], set2: [], set3: [] };
    const nodesByGroup = { common: [], set1: [], set2: [], set3: [] };
    const jewelNodes = [];
    const jewelSlotSet = new Set(Array.isArray(treeData.jewelSlots) ? treeData.jewelSlots.map(Number) : []);

    for (const key of ["common", "set1", "set2", "set3"]) {
      for (const id of groupSets[key]) {
        const node = treeData.nodes[id];
        if (!node) continue;
        const isJewel = Boolean(node.isJewelSocket || jewelSlotSet.has(Number(id)) || (node.name && node.name.includes("珠宝插槽")));
        const baseR = node.isKeystone ? 112 : (node.isNotable || isJewel ? 82 : 56);
        nodesByGroup[key].push({ x: node.x, y: node.y, baseR });
        if (isJewel) {
          jewelNodes.push({ x: node.x, y: node.y, baseR: 96, group: key });
        }
      }
    }

    const edgesList = Array.isArray(treeData.edges) ? treeData.edges : Object.values(treeData.edges || {});
    for (const edge of edgesList) {
      if (!edge) continue;
      const fromId = Number(edge.from);
      const toId = Number(edge.to);
      if (!allActive.has(fromId) || !allActive.has(toId)) continue;
      const n1 = treeData.nodes[fromId];
      const n2 = treeData.nodes[toId];
      if (!n1 || !n2) continue;

      let item;
      if (edge.orbit && edge.orbit !== 0) {
        const rWorld = Math.hypot(n1.x - edge.orbitX, n1.y - edge.orbitY);
        let startAngle = calcAngleBetween({ x: edge.orbitX, y: edge.orbitY }, { x: edge.orbitX + rWorld, y: edge.orbitY }, n1);
        let endAngle = calcAngleBetween({ x: edge.orbitX, y: edge.orbitY }, { x: edge.orbitX + rWorld, y: edge.orbitY }, n2);
        let diff = endAngle - startAngle;
        while (diff <= -Math.PI) diff += Math.PI * 2;
        while (diff > Math.PI) diff -= Math.PI * 2;
        if (diff < 0) {
          const tmp = startAngle;
          startAngle = endAngle;
          endAngle = tmp;
        }
        item = { isArc: true, ox: edge.orbitX, oy: edge.orbitY, rWorld, startAngle, endAngle };
      } else {
        item = { isArc: false, x1: n1.x, y1: n1.y, x2: n2.x, y2: n2.y };
      }

      if (common.has(fromId) && common.has(toId)) {
        edgesByGroup.common.push(item);
      }
      for (const key of ["set1", "set2", "set3"]) {
        const s = groupSets[key];
        if ((s.has(fromId) && (s.has(toId) || common.has(toId))) || (s.has(toId) && (s.has(fromId) || common.has(fromId)))) {
          edgesByGroup[key].push(item);
        }
      }
    }

    // 匹配项链涂油大点
    let anointNode = null;
    const anoint = talentOverlayState.anoint;
    if (anoint && (anoint.id || anoint.name)) {
      for (const node of Object.values(treeData.nodes)) {
        if (!node || !Number.isFinite(node.x) || !Number.isFinite(node.y)) continue;
        if ((anoint.id && node.id === anoint.id) || (anoint.name && node.name === anoint.name)) {
          anointNode = { x: node.x, y: node.y, baseR: 108, name: anoint.name || node.name };
          break;
        }
      }
    }

    return {
      counts: { common: common.size, set1: set1.size, set2: set2.size, set3: set3.size },
      edgesByGroup,
      nodesByGroup,
      jewelNodes,
      anointNode,
    };
  }

  function getTalentRenderCache() {
    if (talentOverlayState.renderCache) return talentOverlayState.renderCache;
    if (!talentOverlayState.talent || !talentOverlayState.treeData) return null;
    talentOverlayState.renderCache = buildTalentRenderCache(talentOverlayState.talent, talentOverlayState.treeData);
    return talentOverlayState.renderCache;
  }

  function calcAngleBetween(origin, p1, p2) {
    const x1 = p1.x - origin.x;
    const y1 = p1.y - origin.y;
    const x2 = p2.x - origin.x;
    const y2 = p2.y - origin.y;
    return Math.atan2(x1 * y2 - y1 * x2, x1 * x2 + y1 * y2);
  }

  function ensureTalentOverlayElements(baseCanvas) {
    const container = baseCanvas.parentElement;
    if (!container) return null;
    ensureTalentOverlayStyle();
    let overlay = container.querySelector(`#${TALENT_OVERLAY_ID}`);
    if (!overlay) {
      overlay = document.createElement("canvas");
      overlay.id = TALENT_OVERLAY_ID;
      container.appendChild(overlay);
    }
    if (overlay.width !== baseCanvas.width || overlay.height !== baseCanvas.height) {
      overlay.width = baseCanvas.width;
      overlay.height = baseCanvas.height;
    }
    overlay.style.width = `${baseCanvas.clientWidth || baseCanvas.width}px`;
    overlay.style.height = `${baseCanvas.clientHeight || baseCanvas.height}px`;
    ensureTalentToolbar(container);
    return overlay;
  }

  function updateTalentToolbarUI() {
    const toolbar = document.getElementById(TALENT_TOOLBAR_ID);
    if (!toolbar) return;
    const talent = talentOverlayState.talent;
    const cache = getTalentRenderCache();
    const counts = cache ? cache.counts : {
      common: talent?.hashes?.length || 0,
      set1: talent?.set1Count || 0,
      set2: talent?.set2Count || 0,
      set3: talent?.set3Count || 0,
    };
    toolbar.classList.toggle("is-hidden-layer", !talentOverlayState.enabled);
    const toggleBtn = toolbar.querySelector("[data-talent-toggle]");
    if (toggleBtn) {
      toggleBtn.textContent = talentOverlayState.enabled ? "关闭高亮" : "开启高亮";
      toggleBtn.classList.toggle("is-solo", false);
      toggleBtn.classList.toggle("is-off", false);
    }
    const allBtn = toolbar.querySelector("[data-talent-all]");
    if (allBtn) {
      allBtn.classList.toggle("is-solo", talentOverlayState.enabled && !talentOverlayState.soloKey);
      allBtn.classList.toggle("is-off", Boolean(talentOverlayState.soloKey));
    }
    if (talentOverlayState.soloKey && (counts[talentOverlayState.soloKey] || 0) === 0 && (counts.common || counts.set1 || counts.set2)) {
      talentOverlayState.soloKey = "";
      talentOverlayState.visible = { common: true, set1: true, set2: true, set3: true };
    }
    for (const g of TALENT_GROUPS) {
      const btn = toolbar.querySelector(`[data-talent-group="${g.key}"]`);
      if (!btn) continue;
      const cnt = counts[g.key] || 0;
      const countEl = btn.querySelector(".codex-count");
      if (countEl) countEl.textContent = String(cnt);
      if (g.key === "set3") {
        btn.style.display = cnt > 0 ? "inline-flex" : "none";
      }
      const isSelected = talentOverlayState.enabled && talentOverlayState.soloKey === g.key;
      const isDimmed = Boolean(talentOverlayState.soloKey) && talentOverlayState.soloKey !== g.key;
      btn.classList.toggle("is-solo", isSelected);
      btn.classList.toggle("is-off", isDimmed);
    }
    const jewelLegend = toolbar.querySelector("[data-talent-jewel-legend]");
    if (jewelLegend) {
      const jCount = cache?.jewelNodes?.length ?? (talent?.jewelSocketCount || 0);
      jewelLegend.textContent = `◇ 珠宝 ${jCount}`;
      jewelLegend.style.display = jCount > 0 ? "inline-flex" : "none";
    }
    const anointLegend = toolbar.querySelector("[data-talent-anoint-legend]");
    if (anointLegend) {
      const aName = cache?.anointNode?.name || talentOverlayState.anoint?.name || "";
      anointLegend.textContent = aName ? `◎ 涂油·${aName}` : "";
      anointLegend.style.display = aName ? "inline-flex" : "none";
    }
  }

  function ensureTalentToolbar(container) {
    let toolbar = container.querySelector(`#${TALENT_TOOLBAR_ID}`);
    if (toolbar) {
      updateTalentToolbarUI();
      return toolbar;
    }
    toolbar = document.createElement("div");
    toolbar.id = TALENT_TOOLBAR_ID;
    toolbar.innerHTML = `
      <button type="button" data-talent-toggle="1">关闭高亮</button>
      <span class="codex-sep"></span>
      <span class="codex-sub-group">
        <button type="button" data-talent-all="1">全部</button>
        ${TALENT_GROUPS.map(
          (g) => `
          <button type="button" data-talent-group="${g.key}">
            <span class="codex-dot" style="background:${g.color};box-shadow:0 0 6px ${g.color};"></span>
            <span>${g.label}</span>
            <span class="codex-count">0</span>
          </button>`
        ).join("")}
        <span class="codex-sep"></span>
        <span class="codex-legend-pill codex-legend-jewel" data-talent-jewel-legend="1">◇ 珠宝 0</span>
        <span class="codex-legend-pill codex-legend-anoint" data-talent-anoint-legend="1" style="display:none;">◎ 涂油</span>
      </span>
    `;
    ["mousedown", "pointerdown", "mouseup", "wheel", "dblclick", "click"].forEach((evt) => {
      toolbar.addEventListener(evt, (e) => e.stopPropagation());
    });
    toolbar.addEventListener("click", (e) => {
      const btn = e.target.closest("button");
      if (!btn) return;
      if (btn.hasAttribute("data-talent-toggle")) {
        talentOverlayState.enabled = !talentOverlayState.enabled;
        saveUserPrefs({ talentEnabled: talentOverlayState.enabled });
        updateTalentToolbarUI();
        drawTalentOverlayNow();
        return;
      }
      if (btn.hasAttribute("data-talent-all")) {
        talentOverlayState.enabled = true;
        talentOverlayState.soloKey = "";
        talentOverlayState.visible = { common: true, set1: true, set2: true, set3: true };
        saveUserPrefs({ talentEnabled: true, talentSoloKey: "" });
        updateTalentToolbarUI();
        drawTalentOverlayNow();
        return;
      }
      const key = btn.getAttribute("data-talent-group");
      if (key) {
        talentOverlayState.enabled = true;
        if (talentOverlayState.soloKey === key) {
          talentOverlayState.soloKey = "";
          talentOverlayState.visible = { common: true, set1: true, set2: true, set3: true };
        } else {
          talentOverlayState.soloKey = key;
          talentOverlayState.visible = { common: false, set1: false, set2: false, set3: false, [key]: true };
        }
        saveUserPrefs({ talentEnabled: true, talentSoloKey: talentOverlayState.soloKey });
        updateTalentToolbarUI();
        drawTalentOverlayNow();
      }
    });
    container.appendChild(toolbar);
    updateTalentToolbarUI();
    return toolbar;
  }

  function drawTalentOverlayNow() {
    talentOverlayState.renderScheduled = false;
    const baseCanvas = document.getElementById("passive-tree");
    if (!baseCanvas) return;
    const overlay = ensureTalentOverlayElements(baseCanvas);
    if (!overlay) return;
    const ctx = overlay.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, overlay.width, overlay.height);

    if (!talentOverlayState.enabled) return;
    const cache = getTalentRenderCache();
    if (!cache) return;

    const view = talentOverlayState.view || (talentOverlayState.center
      ? {
          zoom: 0.1,
          posX: talentOverlayState.center.x + baseCanvas.width / 0.1 / 2,
          posY: talentOverlayState.center.y + baseCanvas.height / 0.1 / 2,
        }
      : null);
    if (!view) return;

    const { zoom, posX, posY } = view;
    const ow = overlay.width;
    const oh = overlay.height;
    const drawOrder = ["common", "set1", "set2", "set3"];

    // 1. 极速绘制四色连线（无 shadowBlur，采用双层描边实现清晰发光，耗时 < 0.3ms）
    ctx.save();
    ctx.lineCap = "round";
    for (const key of drawOrder) {
      if (!talentOverlayState.visible[key]) continue;
      const g = TALENT_GROUPS.find((item) => item.key === key);
      const edges = cache.edgesByGroup[key];
      if (!edges || !edges.length) continue;

      const coreW = Math.max(2.2, (key === "common" ? 24 : 32) * zoom);
      const haloW = coreW * 2.1;

      const traceEdges = () => {
        ctx.beginPath();
        for (let i = 0; i < edges.length; i++) {
          const e = edges[i];
          if (e.isArc) {
            const cx = (e.ox + posX) * zoom;
            const cy = (e.oy + posY) * zoom;
            const rs = e.rWorld * zoom;
            if (cx + rs < 0 || cx - rs > ow || cy + rs < 0 || cy - rs > oh) continue;
            ctx.moveTo(cx + Math.cos(e.startAngle) * rs, cy + Math.sin(e.startAngle) * rs);
            ctx.arc(cx, cy, rs, e.startAngle, e.endAngle, false);
          } else {
            const x1 = (e.x1 + posX) * zoom;
            const y1 = (e.y1 + posY) * zoom;
            const x2 = (e.x2 + posX) * zoom;
            const y2 = (e.y2 + posY) * zoom;
            if ((x1 < 0 && x2 < 0) || (x1 > ow && x2 > ow) || (y1 < 0 && y2 < 0) || (y1 > oh && y2 > oh)) continue;
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
          }
        }
      };

      traceEdges();
      ctx.strokeStyle = g.glow;
      ctx.lineWidth = haloW;
      ctx.globalAlpha = key === "common" ? 0.35 : 0.48;
      ctx.stroke();

      ctx.strokeStyle = g.color;
      ctx.lineWidth = coreW;
      ctx.globalAlpha = key === "common" ? 0.82 : 0.98;
      ctx.stroke();
    }
    ctx.restore();

    // 1.5 精准镂空所有激活节点圆心内部，防止连线戳进节点图标内部
    ctx.save();
    ctx.globalCompositeOperation = "destination-out";
    ctx.beginPath();
    for (const key of drawOrder) {
      const nodes = cache.nodesByGroup[key];
      if (!nodes || !nodes.length) continue;
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const px = (n.x + posX) * zoom;
        const py = (n.y + posY) * zoom;
        const r = Math.max(3.5, n.baseR * zoom * 0.92);
        if (px + r < 0 || px - r > ow || py + r < 0 || py - r > oh) continue;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, Math.PI * 2);
      }
    }
    ctx.fillStyle = "#000000";
    ctx.fill();
    ctx.restore();

    // 2. 极速绘制四色节点外环（批量路径渲染，0 卡顿）
    ctx.save();
    for (const key of drawOrder) {
      if (!talentOverlayState.visible[key]) continue;
      const g = TALENT_GROUPS.find((item) => item.key === key);
      const nodes = cache.nodesByGroup[key];
      if (!nodes || !nodes.length) continue;

      const ringW = Math.max(2, (key === "common" ? 16 : 22) * zoom);
      ctx.beginPath();
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const px = (n.x + posX) * zoom;
        const py = (n.y + posY) * zoom;
        const r = Math.max(4, n.baseR * zoom);
        if (px + r < 0 || px - r > ow || py + r < 0 || py - r > oh) continue;
        ctx.moveTo(px + r, py);
        ctx.arc(px, py, r, 0, Math.PI * 2);
      }

      ctx.fillStyle = g.fill;
      ctx.globalAlpha = key === "set3" ? 0.45 : 0.22;
      ctx.fill();

      ctx.strokeStyle = g.color;
      ctx.lineWidth = ringW;
      ctx.globalAlpha = key === "common" ? 0.88 : 1;
      ctx.stroke();
    }
    ctx.restore();

    // 3. 醒目标记已激活珠宝槽（亮青白双层菱形钻石框）
    if (cache.jewelNodes && cache.jewelNodes.length) {
      ctx.save();
      for (let i = 0; i < cache.jewelNodes.length; i++) {
        const jn = cache.jewelNodes[i];
        if (!talentOverlayState.visible[jn.group]) continue;
        const px = (jn.x + posX) * zoom;
        const py = (jn.y + posY) * zoom;
        const r = Math.max(10, jn.baseR * zoom * 1.25);
        if (px + r < 0 || px - r > ow || py + r < 0 || py - r > oh) continue;

        ctx.beginPath();
        ctx.moveTo(px, py - r);
        ctx.lineTo(px + r, py);
        ctx.lineTo(px, py + r);
        ctx.lineTo(px - r, py);
        ctx.closePath();
        ctx.fillStyle = "rgba(56, 232, 255, 0.22)";
        ctx.fill();
        ctx.strokeStyle = "rgba(56, 232, 255, 0.5)";
        ctx.lineWidth = Math.max(4, 34 * zoom);
        ctx.stroke();
        ctx.strokeStyle = "#5CF2FF";
        ctx.lineWidth = Math.max(2, 16 * zoom);
        ctx.stroke();

        // 内层白亮细菱形增强辨识度
        const r2 = r * 0.72;
        ctx.beginPath();
        ctx.moveTo(px, py - r2);
        ctx.lineTo(px + r2, py);
        ctx.lineTo(px, py + r2);
        ctx.lineTo(px - r2, py);
        ctx.closePath();
        ctx.strokeStyle = "#FFFFFF";
        ctx.lineWidth = Math.max(1.2, 8 * zoom);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 4. 醒目标记项链涂油大点（亮橙金虚线外环 + 实线内环 + 悬浮文字标签）
    if (cache.anointNode) {
      const an = cache.anointNode;
      const px = (an.x + posX) * zoom;
      const py = (an.y + posY) * zoom;
      const r = Math.max(11, an.baseR * zoom * 1.15);
      if (px + r * 3 >= 0 && px - r * 3 <= ow && py + r * 3 >= 0 && py - r * 3 <= oh) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 159, 28, 0.28)";
        ctx.fill();
        ctx.strokeStyle = "#FF9F1C";
        ctx.lineWidth = Math.max(2.5, 22 * zoom);
        ctx.stroke();

        ctx.beginPath();
        ctx.setLineDash([Math.max(4, 24 * zoom), Math.max(3, 16 * zoom)]);
        ctx.arc(px, py, r * 1.38, 0, Math.PI * 2);
        ctx.strokeStyle = "#FFE066";
        ctx.lineWidth = Math.max(2, 14 * zoom);
        ctx.stroke();
        ctx.setLineDash([]);

        // 清晰标签：涂油 · XXX
        const label = `涂油 · ${an.name}`;
        ctx.font = "bold 12px -apple-system, BlinkMacSystemFont, sans-serif";
        const tw = ctx.measureText(label).width;
        const padX = 7;
        const boxW = tw + padX * 2;
        const boxH = 20;
        const bx = px - boxW / 2;
        const by = py - r * 1.45 - boxH - 4;
        ctx.fillStyle = "rgba(20, 14, 6, 0.9)";
        ctx.strokeStyle = "#FF9F1C";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(bx, by, boxW, boxH, 5) : ctx.rect(bx, by, boxW, boxH);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = "#FFD166";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(label, px, by + boxH / 2 + 0.5);
        ctx.restore();
      }
    }
  }

  function scheduleTalentOverlayDraw() {
    if (talentOverlayState.renderScheduled) return;
    talentOverlayState.renderScheduled = true;
    requestAnimationFrame(drawTalentOverlayNow);
  }

  function syncTalentTreeOverlay(talent, anoint) {
    talentOverlayState.talent = talent || null;
    talentOverlayState.anoint = anoint || null;
    talentOverlayState.renderCache = null;
    ensureWeGameTreeData().then(() => {
      talentOverlayState.renderCache = null;
      updateTalentToolbarUI();
      drawTalentOverlayNow();
      window.dispatchEvent(new Event("resize"));
    });
  }

  installPassiveTreeCanvasHook();
  // ==================== 原生天赋树四色增强 END ====================

  if (currentNameLang !== "cn") { ensureNameLanguageLoaded(currentNameLang).then(() => { const p = document.getElementById(PANEL_ID); if (p) renderRowsIntoPanel(p); }).catch(() => {}); }
  refresh();
  startMountWatcher();
  watchRoute();
})();
