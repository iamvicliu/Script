const SELF_ID = chrome.runtime.id;
const STORAGE_KEY = 'ext_mgr_sync_v1';

let allExtensions = [];
let currentFilter = 'enabled'; // 'enabled' | 'disabled' | 'all' | 'dev'
let searchQuery = '';
let sortMode = 'default';
let batchMode = false;
let selectedIds = new Set();
let isApplyingScene = false;

const MAX_IMPORT_BYTES = 100 * 1024;
const MAX_PINNED_ITEMS = 200;
const MAX_SCENES_COUNT = 50;

let syncState = {
  pinned: [],   // string[]
  scenes: []    // { id: string, name: string, enabledIds: string[] }[]
};

const $ = (id) => document.getElementById(id);

function showToast(msg) {
  const el = $('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove('show'), 2200);
}

function sanitizeSyncState(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('无效配置对象');
  }
  const pinnedRaw = Array.isArray(raw.pinned) ? raw.pinned : [];
  const pinned = [];
  const seenPinned = new Set();
  for (const item of pinnedRaw) {
    if (typeof item !== 'string') continue;
    const id = item.trim();
    if (!id || seenPinned.has(id)) continue;
    seenPinned.add(id);
    pinned.push(id);
    if (pinned.length >= MAX_PINNED_ITEMS) break;
  }

  const scenesRaw = Array.isArray(raw.scenes) ? raw.scenes : [];
  const scenes = [];
  const seenSceneIds = new Set();
  for (const s of scenesRaw) {
    if (!s || typeof s !== 'object' || Array.isArray(s)) continue;
    if (typeof s.id !== 'string' || typeof s.name !== 'string' || !Array.isArray(s.enabledIds)) continue;
    const id = s.id.trim().slice(0, 80);
    const name = s.name.trim().slice(0, 50);
    if (!id || !name || seenSceneIds.has(id)) continue;
    seenSceneIds.add(id);
    const enabledIds = Array.from(new Set(
      s.enabledIds.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim())
    )).slice(0, MAX_PINNED_ITEMS);
    scenes.push({ id, name, enabledIds });
    if (scenes.length >= MAX_SCENES_COUNT) break;
  }

  return { pinned, scenes };
}

async function loadSyncState() {
  try {
    const res = await chrome.storage.sync.get(STORAGE_KEY);
    if (res && res[STORAGE_KEY]) {
      syncState = sanitizeSyncState(res[STORAGE_KEY]);
    }
  } catch (err) {
    console.warn('读取同步数据失败，降级使用本地状态', err);
  }
}

async function saveSyncState() {
  try {
    await chrome.storage.sync.set({ [STORAGE_KEY]: syncState });
    return true;
  } catch (err) {
    showToast('云同步保存失败（可能超出容量）');
    return false;
  }
}

async function loadExtensions() {
  const items = await chrome.management.getAll();
  // 只保留普通扩展，过滤掉主题和旧式打包 App
  allExtensions = items.filter((item) => item.type === 'extension');
  updateCounts();
  renderScenes();
  renderList();
}

function updateCounts() {
  const enabledCount = allExtensions.filter((e) => e.enabled).length;
  const disabledCount = allExtensions.filter((e) => !e.enabled).length;
  const devCount = allExtensions.filter((e) => e.installType === 'development').length;

  $('cnt-enabled').textContent = enabledCount;
  $('cnt-disabled').textContent = disabledCount;
  $('cnt-all').textContent = allExtensions.length;
  $('cnt-dev').textContent = devCount;
  $('status-text').textContent = `共 ${allExtensions.length} 个扩展 · 开启 ${enabledCount} / 关闭 ${disabledCount}`;
}

function getFilteredExtensions() {
  const q = searchQuery.trim().toLowerCase();
  const pinnedSet = new Set(syncState.pinned);

  let list = allExtensions.filter((ext) => {
    if (currentFilter === 'enabled' && !ext.enabled) return false;
    if (currentFilter === 'disabled' && ext.enabled) return false;
    if (currentFilter === 'dev' && ext.installType !== 'development') return false;
    if (q) {
      const hay = `${ext.name} ${ext.description || ''} ${ext.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  list.sort((a, b) => {
    const aPin = pinnedSet.has(a.id) ? 1 : 0;
    const bPin = pinnedSet.has(b.id) ? 1 : 0;
    if (aPin !== bPin) return bPin - aPin;

    if (sortMode === 'default') {
      if (a.enabled !== b.enabled) return a.enabled ? -1 : 1;
    } else if (sortMode === 'disabled-first') {
      if (a.enabled !== b.enabled) return a.enabled ? 1 : -1;
    }
    return a.name.localeCompare(b.name, 'zh-CN');
  });

  return list;
}

function pickBestIcon(icons) {
  if (!Array.isArray(icons) || icons.length === 0) return null;
  const sorted = [...icons].sort((a, b) => Math.abs(a.size - 48) - Math.abs(b.size - 48));
  return sorted[0].url;
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeOptionsUrl(url) {
  if (!url || typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'chrome-extension:' || parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch (_) {
    return false;
  }
}

function renderList() {
  const container = $('list');
  const list = getFilteredExtensions();
  const pinnedSet = new Set(syncState.pinned);

  if (list.length === 0) {
    container.innerHTML = `<div class="empty">当前筛选条件下没有匹配的扩展</div>`;
    updateBatchInfo();
    return;
  }

  container.innerHTML = list.map((ext) => {
    const safeId = escapeHtml(ext.id);
    const isSelf = ext.id === SELF_ID;
    const isPinned = pinnedSet.has(ext.id);
    const isDev = ext.installType === 'development';
    const iconUrl = pickBestIcon(ext.icons);
    const iconHtml = iconUrl
      ? `<img class="ext-icon" src="${escapeHtml(iconUrl)}" alt="" />`
      : `<div class="ext-fallback">${escapeHtml(ext.name.slice(0, 1).toUpperCase())}</div>`;

    const checkedAttr = selectedIds.has(ext.id) ? 'checked' : '';
    const batchCheckbox = batchMode
      ? `<input type="checkbox" class="batch-check" data-id="${safeId}" ${checkedAttr} ${isSelf ? 'disabled' : ''} />`
      : '';

    const tags = [
      isSelf ? `<span class="tag self">本扩展</span>` : '',
      isDev ? `<span class="tag dev">本地开发</span>` : ''
    ].join('');

    const optBtn = ext.optionsUrl && isSafeOptionsUrl(ext.optionsUrl)
      ? `<button class="mini-icon" data-action="options" data-url="${escapeHtml(ext.optionsUrl)}" title="打开扩展设置">⚙</button>`
      : '';

    const delBtn = !isSelf && ext.mayDisable
      ? `<button class="mini-icon del" data-action="uninstall" data-id="${safeId}" title="卸载扩展">🗑</button>`
      : '';

    return `
      <div class="card ${ext.enabled ? '' : 'disabled'}" data-id="${safeId}">
        ${batchCheckbox}
        ${iconHtml}
        <div class="meta">
          <div class="name-row">
            <span class="name" title="${escapeHtml(ext.name)}">${escapeHtml(ext.name)}</span>
            ${tags}
          </div>
          <div class="sub" title="${escapeHtml(ext.description || ext.id)}">v${escapeHtml(ext.version)} · ${escapeHtml(ext.description || ext.id)}</div>
        </div>
        <div class="actions">
          <button class="mini-icon ${isPinned ? 'pinned' : ''}" data-action="pin" data-id="${safeId}" title="${isPinned ? '取消置顶' : '置顶常用'}">★</button>
          ${optBtn}
          ${delBtn}
          <label class="switch" title="${isSelf ? '不能关闭自身' : (ext.enabled ? '点击关闭' : '点击开启')}">
            <input type="checkbox" data-action="toggle" data-id="${safeId}" ${ext.enabled ? 'checked' : ''} ${(isSelf || !ext.mayDisable) ? 'disabled' : ''} />
            <span class="slider"></span>
          </label>
        </div>
      </div>
    `;
  }).join('');

  updateBatchInfo();
}

function updateBatchInfo() {
  $('batch-info').textContent = `已选 ${selectedIds.size} 个`;
}

function renderScenes() {
  const wrap = $('scene-list');
  if (syncState.scenes.length === 0) {
    wrap.innerHTML = `<span style="font-size:11px;color:#64748b;">还没有场景。先把你想要的扩展调好，再点右上角「+ 存当前状态为场景」（会自动跨电脑同步）。</span>`;
    return;
  }
  wrap.innerHTML = syncState.scenes.map((scene) => {
    const count = Array.isArray(scene.enabledIds) ? scene.enabledIds.length : 0;
    return `
      <div class="scene-chip" data-scene-id="${escapeHtml(scene.id)}" title="点击切换到该场景（开启 ${count} 个扩展）">
        <span>⚡ ${escapeHtml(scene.name)} (${count})</span>
        <button class="scene-del" data-del-scene="${escapeHtml(scene.id)}" title="删除场景">×</button>
      </div>
    `;
  }).join('');
}

async function applyScene(sceneId) {
  if (isApplyingScene) return;
  const scene = syncState.scenes.find((s) => s.id === sceneId);
  if (!scene || !Array.isArray(scene.enabledIds)) return;

  const targetSet = new Set(scene.enabledIds);
  const toEnable = [];
  const toDisable = [];
  for (const ext of allExtensions) {
    if (ext.id === SELF_ID || !ext.mayDisable) continue;
    const shouldEnable = targetSet.has(ext.id);
    if (ext.enabled !== shouldEnable) {
      if (shouldEnable) toEnable.push(ext.id);
      else toDisable.push(ext.id);
    }
  }
  if (toEnable.length === 0 && toDisable.length === 0) {
    showToast(`当前已是「${scene.name}」场景状态`);
    return;
  }
  if (!window.confirm(`切换到「${scene.name}」将开启 ${toEnable.length} 个扩展、关闭 ${toDisable.length} 个扩展，确定继续吗？`)) {
    return;
  }

  isApplyingScene = true;
  let changed = 0;
  try {
    for (const id of toEnable) {
      try {
        await chrome.management.setEnabled(id, true);
        changed += 1;
      } catch (_) {}
    }
    for (const id of toDisable) {
      try {
        await chrome.management.setEnabled(id, false);
        changed += 1;
      } catch (_) {}
    }
    await loadExtensions();
    showToast(`已切换到「${scene.name}」（变动 ${changed} 个扩展）`);
  } finally {
    isApplyingScene = false;
  }
}

function bindEvents() {
  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach((t) => t.classList.remove('active'));
      tab.classList.add('active');
      currentFilter = tab.dataset.filter;
      selectedIds.clear();
      renderList();
    });
  });

  $('search').addEventListener('input', (e) => {
    searchQuery = e.target.value;
    renderList();
  });

  $('sort').addEventListener('change', (e) => {
    sortMode = e.target.value;
    renderList();
  });

  $('btn-toggle-scenes').addEventListener('click', () => {
    $('scene-bar').classList.toggle('hidden');
  });

  $('btn-toggle-batch').addEventListener('click', () => {
    batchMode = !batchMode;
    $('batch-bar').classList.toggle('hidden', !batchMode);
    if (!batchMode) selectedIds.clear();
    renderList();
  });

  $('btn-open-chrome-ext').addEventListener('click', () => {
    chrome.tabs.create({ url: 'chrome://extensions/' });
  });

  $('btn-save-scene').addEventListener('click', async () => {
    const name = prompt('给这个场景起个名字（例如：日常精简 / AI全开 / 开发模式）：');
    if (!name || !name.trim()) return;
    const enabledIds = allExtensions
      .filter((e) => e.enabled && e.id !== SELF_ID)
      .map((e) => e.id);
    syncState.scenes.push({
      id: `sc_${Date.now()}`,
      name: name.trim(),
      enabledIds
    });
    await saveSyncState();
    renderScenes();
    showToast(`已保存场景「${name.trim()}」（含 ${enabledIds.length} 个开启扩展）`);
  });

  $('scene-list').addEventListener('click', async (e) => {
    const delBtn = e.target.closest('[data-del-scene]');
    if (delBtn) {
      e.stopPropagation();
      const id = delBtn.dataset.delScene;
      const target = syncState.scenes.find((s) => s.id === id);
      const label = target ? `「${target.name}」` : '该场景';
      if (!window.confirm(`确定删除场景${label}吗？`)) return;
      const prevScenes = syncState.scenes;
      syncState.scenes = prevScenes.filter((s) => s.id !== id);
      if (await saveSyncState()) {
        renderScenes();
        showToast('已删除场景');
      } else {
        syncState.scenes = prevScenes;
      }
      return;
    }
    const chip = e.target.closest('[data-scene-id]');
    if (chip) {
      await applyScene(chip.dataset.sceneId);
    }
  });

  $('btn-export-cfg').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(syncState, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `extension-manager-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('配置已导出');
  });

  $('btn-import-cfg').addEventListener('click', () => $('file-import').click());
  $('file-import').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_IMPORT_BYTES) {
      showToast('配置文件过大（超过 100KB），已中止导入');
      e.target.value = '';
      return;
    }
    const prevState = syncState;
    try {
      const parsed = JSON.parse(await file.text());
      syncState = sanitizeSyncState(parsed);
      if (await saveSyncState()) {
        renderScenes();
        renderList();
        showToast('配置导入成功并已同步');
      } else {
        syncState = prevState;
      }
    } catch (_) {
      syncState = prevState;
      showToast('配置文件格式不正确');
    }
    e.target.value = '';
  });

  $('btn-select-visible').addEventListener('click', () => {
    for (const ext of getFilteredExtensions()) {
      if (ext.id !== SELF_ID && ext.mayDisable) selectedIds.add(ext.id);
    }
    renderList();
  });

  $('btn-clear-select').addEventListener('click', () => {
    selectedIds.clear();
    renderList();
  });

  $('btn-batch-enable').addEventListener('click', async () => {
    if (selectedIds.size === 0) return;
    let ok = 0;
    for (const id of selectedIds) {
      try {
        await chrome.management.setEnabled(id, true);
        ok += 1;
      } catch (_) {}
    }
    selectedIds.clear();
    await loadExtensions();
    showToast(`已批量开启 ${ok} 个扩展`);
  });

  $('btn-batch-disable').addEventListener('click', async () => {
    if (selectedIds.size === 0) return;
    if (!window.confirm(`确定批量关闭已选中的 ${selectedIds.size} 个扩展吗？`)) return;
    let ok = 0;
    for (const id of selectedIds) {
      try {
        await chrome.management.setEnabled(id, false);
        ok += 1;
      } catch (_) {}
    }
    selectedIds.clear();
    await loadExtensions();
    showToast(`已批量关闭 ${ok} 个扩展`);
  });

  $('list').addEventListener('change', async (e) => {
    if (e.target.classList.contains('batch-check')) {
      const id = e.target.dataset.id;
      if (e.target.checked) selectedIds.add(id);
      else selectedIds.delete(id);
      updateBatchInfo();
      return;
    }
    if (e.target.dataset.action === 'toggle') {
      const id = e.target.dataset.id;
      const enabled = e.target.checked;
      try {
        await chrome.management.setEnabled(id, enabled);
        await loadExtensions();
        showToast(enabled ? '已开启扩展' : '已关闭扩展');
      } catch (_) {
        e.target.checked = !enabled;
        showToast('切换状态失败');
      }
    }
  });

  $('list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    const action = btn.dataset.action;
    if (action === 'pin') {
      const id = btn.dataset.id;
      if (syncState.pinned.includes(id)) {
        syncState.pinned = syncState.pinned.filter((x) => x !== id);
      } else {
        syncState.pinned.unshift(id);
      }
      await saveSyncState();
      renderList();
    } else if (action === 'options') {
      const targetUrl = btn.dataset.url;
      if (isSafeOptionsUrl(targetUrl)) {
        try {
          chrome.tabs.create({ url: targetUrl });
        } catch (_) {
          showToast('无法打开该扩展的设置页');
        }
      } else {
        showToast('已拦截无效的设置页地址');
      }
    } else if (action === 'uninstall') {
      const id = btn.dataset.id;
      try {
        await chrome.management.uninstall(id, { showConfirmDialog: true });
        await loadExtensions();
      } catch (_) {}
    }
  });
}

(async function init() {
  bindEvents();
  await loadSyncState();
  await loadExtensions();
})();
