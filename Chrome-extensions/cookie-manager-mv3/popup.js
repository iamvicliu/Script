let currentUrl = '';
let currentHost = '';
let currentProtocol = 'https:';
let currentStoreId = undefined;
let isSupportedPage = false;
let allCookies = [];

const openKeys = new Set();
let toastTimer = null;
let clearConfirmTimer = null;
let confirmClear = false;

const $ = (id) => document.getElementById(id);

function showToast(msg, type = 'info') {
  const el = $('toast');
  el.textContent = msg;
  el.className = 'toast show' + (type === 'error' ? ' error' : type === 'warn' ? ' warn' : '');
  clearTimeout(toastTimer);
  const delay = type === 'info' ? 2600 : 4800;
  toastTimer = setTimeout(() => {
    el.classList.remove('show');
  }, delay);
}

$('toast').addEventListener('click', () => {
  clearTimeout(toastTimer);
  $('toast').classList.remove('show');
});

function cookieKey(c) {
  return `${c.storeId || ''}|${c.domain || ''}|${c.path || '/'}|${c.name || ''}`;
}

function buildTargetUrl({ secure, domain, path }) {
  const proto = secure ? 'https://' : 'http://';
  const host = (domain || currentHost || '').replace(/^\./, '');
  const normPath = path ? (path.startsWith('/') ? path : `/${path}`) : '/';
  return proto + host + normPath;
}

const MULTI_LABEL_PUBLIC_SUFFIXES = new Set([
  'com.cn', 'net.cn', 'org.cn', 'gov.cn', 'edu.cn', 'ac.cn',
  'co.uk', 'org.uk', 'ac.uk', 'gov.uk',
  'co.jp', 'ne.jp', 'or.jp', 'ac.jp', 'go.jp',
  'com.hk', 'org.hk', 'edu.hk', 'gov.hk',
  'com.tw', 'org.tw', 'edu.tw', 'gov.tw',
  'com.au', 'net.au', 'org.au', 'edu.au', 'gov.au',
  'co.kr', 'or.kr', 'go.kr',
  'com.sg', 'org.sg', 'edu.sg', 'gov.sg',
  'com.br', 'com.mx', 'co.in', 'co.nz', 'co.za'
]);

function isIpOrLocalhost(host) {
  const h = String(host || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (!h || h === 'localhost' || h.endsWith('.localhost')) return true;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(h)) return true;
  return h.includes(':');
}

function isDomainAllowedForHost(domain, host) {
  const h = String(host || '').trim().toLowerCase().replace(/^\.+|\.+$/g, '');
  const rawD = String(domain || '').trim().toLowerCase();
  if (!h || !rawD) return false;
  if (/[\s/\\:?#@]/.test(rawD) || /[\u0000-\u001f\u007f]/.test(rawD)) return false;
  const d = rawD.replace(/^\.+|\.+$/g, '');
  if (!d) return false;
  if (isIpOrLocalhost(h)) return d === h;
  if (d === h) return true;
  if (!h.endsWith('.' + d)) return false;
  if (!d.includes('.')) return false;
  if (MULTI_LABEL_PUBLIC_SUFFIXES.has(d)) return false;
  return true;
}

function normalizeSameSite(raw) {
  if (!raw || typeof raw !== 'string') return 'unspecified';
  const s = raw.trim().toLowerCase();
  if (s === 'none' || s === 'no_restriction') return 'no_restriction';
  if (s === 'lax') return 'lax';
  if (s === 'strict') return 'strict';
  if (s === 'unspecified') return 'unspecified';
  return 'unspecified';
}

function formatSameSite(val) {
  const map = {
    no_restriction: '允许跨站（None）',
    lax: '常规防护（Lax）',
    strict: '严格同站（Strict）',
    unspecified: '浏览器默认'
  };
  return map[normalizeSameSite(val)] || '浏览器默认';
}

function formatExpiry(c) {
  if (c.session || !c.expirationDate) return '关闭浏览器后失效';
  const d = new Date(c.expirationDate * 1000);
  if (Number.isNaN(d.getTime())) return '已设置有效期';
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function formatFriendlyError(err, actionName, itemName = '') {
  const raw = String(err && err.message ? err.message : err || '');
  const lower = raw.toLowerCase();
  const safeNotice = '原有数据完好未改动，';

  if (lower.includes('samesite=none') || (lower.includes('samesite') && lower.includes('secure'))) {
    return `${actionName}失败：这条 Cookie 允许跨站发送，浏览器要求必须同时勾选“仅 HTTPS”。${safeNotice}请勾选后重试。`;
  }
  if (lower.includes('__host-') || lower.includes('__secure-')) {
    return `${actionName}失败：以 __Host- 或 __Secure- 开头的保护型名称要求必须勾选“仅 HTTPS”（__Host- 还要求路径为 / 且不可改域名）。${safeNotice}请核对设置后重试。`;
  }
  if (lower.includes('secure') && currentProtocol !== 'https:') {
    return `${actionName}失败：当前是普通未加密（HTTP）网页，不能勾选“仅 HTTPS”。${safeNotice}请取消勾选后重试。`;
  }
  if (lower.includes('domain') || lower.includes('host')) {
    return `${actionName}失败：填写的生效域名与当前网站不匹配，浏览器出于安全限制拦截了写入。${safeNotice}请改回当前网站域名或留空重试。`;
  }
  if (lower.includes('url') || lower.includes('path')) {
    return `${actionName}失败：生效路径格式不正确（应以 / 开头）。${safeNotice}请修改路径后重试。`;
  }
  const target = itemName ? `「${itemName}」` : '';
  return `${actionName}${target}失败：设置或内容不符合浏览器安全要求。${safeNotice}请核对域名、路径与安全选项后重试。`;
}

async function copyToClipboard(text, successMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(successMsg);
    return true;
  } catch (_) {
    showToast('复制失败：浏览器暂时拒绝了剪贴板权限。数据完好无损，请保持弹窗打开再点一次，或展开条目手动复制。', 'error');
    return false;
  }
}

function createSvgIcon(paths, size = 14, className = '') {
  const svgNS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(svgNS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (className) svg.setAttribute('class', className);
  for (const spec of paths) {
    const el = document.createElementNS(svgNS, spec.tag);
    for (const [k, v] of Object.entries(spec.attrs)) {
      el.setAttribute(k, String(v));
    }
    svg.appendChild(el);
  }
  return svg;
}

function closeMenu() {
  $('export-menu').classList.remove('open');
  $('btn-more-menu').setAttribute('aria-expanded', 'false');
}

function resetClearConfirm() {
  clearTimeout(clearConfirmTimer);
  confirmClear = false;
  const btn = $('btn-clear');
  btn.classList.remove('danger-solid');
  btn.classList.add('danger-soft');
  $('btn-clear-label').textContent = '清空当前网站';
}

function setControlsEnabled(enabled) {
  const hasCookies = enabled && allCookies.length > 0;
  $('btn-copy-primary').disabled = !hasCookies;
  $('btn-more-menu').disabled = !enabled;
  $('btn-add').disabled = !enabled;
  $('btn-clear').disabled = !hasCookies;
  $('search').disabled = !enabled;
  $('menu-copy-header').disabled = !hasCookies;
  $('menu-copy-json').disabled = !hasCookies;
  $('menu-copy-netscape').disabled = !hasCookies;
  $('menu-import').disabled = !enabled;
}

function getFilteredCookies() {
  const kw = $('search').value.trim().toLowerCase();
  if (!kw) return allCookies;
  return allCookies.filter((c) =>
    c.name.toLowerCase().includes(kw) ||
    (c.value || '').toLowerCase().includes(kw) ||
    (c.domain || '').toLowerCase().includes(kw)
  );
}

function updateToolbarLabels(filtered) {
  const kw = $('search').value.trim();
  const total = allCookies.length;
  const shown = filtered.length;

  $('btn-search-clear').classList.toggle('visible', Boolean(kw));

  if (!isSupportedPage) {
    $('count').textContent = '';
    $('btn-copy-label').textContent = '复制全部';
    return;
  }

  if (kw) {
    $('count').textContent = `找到 ${shown} / 共 ${total} 条`;
    $('btn-copy-label').textContent = shown > 0 ? `复制当前 ${shown} 条` : '复制全部';
    $('btn-copy-primary').disabled = shown === 0;
  } else {
    $('count').textContent = `共 ${total} 条`;
    $('btn-copy-label').textContent = '复制全部';
    $('btn-copy-primary').disabled = total === 0;
  }

  $('menu-copy-header-title').textContent = `复制单行文本（${total} 条，a=1; b=2）`;
  $('menu-copy-json-title').textContent = `复制完整备份（${total} 条，JSON 格式）`;
  $('menu-copy-netscape-title').textContent = `复制下载器格式（${total} 条，cookies.txt）`;
}

function renderEmptyState({ iconPaths, title, desc, actions = [] }) {
  const wrap = document.createElement('div');
  wrap.className = 'empty-state';

  const iconBox = document.createElement('div');
  iconBox.className = 'empty-icon';
  iconBox.appendChild(createSvgIcon(iconPaths, 20));
  wrap.appendChild(iconBox);

  const titleEl = document.createElement('div');
  titleEl.className = 'empty-title';
  titleEl.textContent = title;
  wrap.appendChild(titleEl);

  const descEl = document.createElement('div');
  descEl.className = 'empty-desc';
  descEl.textContent = desc;
  wrap.appendChild(descEl);

  if (actions.length > 0) {
    const actWrap = document.createElement('div');
    actWrap.className = 'empty-actions';
    for (const act of actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = act.primary ? 'btn primary' : 'btn';
      btn.textContent = act.label;
      btn.onclick = act.onClick;
      actWrap.appendChild(btn);
    }
    wrap.appendChild(actWrap);
  }

  return wrap;
}

function createField(labelText, inputEl, note = '') {
  const wrap = document.createElement('div');
  wrap.className = 'field';
  const lbl = document.createElement('label');
  const id = `f_${Math.random().toString(36).slice(2, 9)}`;
  inputEl.id = id;
  lbl.htmlFor = id;
  lbl.textContent = note ? `${labelText}（${note}）` : labelText;
  wrap.appendChild(lbl);
  wrap.appendChild(inputEl);
  return wrap;
}

function createCookieCard(c) {
  const key = cookieKey(c);
  const det = document.createElement('details');
  det.className = 'cookie-card';
  det.open = openKeys.has(key);
  det.addEventListener('toggle', () => {
    if (det.open) openKeys.add(key);
    else openKeys.delete(key);
  });

  // 折叠头
  const sum = document.createElement('summary');
  sum.className = 'cookie-sum';

  const sumTop = document.createElement('div');
  sumTop.className = 'sum-top';

  const chevron = createSvgIcon([{ tag: 'polyline', attrs: { points: '9 18 15 12 9 6' } }], 14, 'chevron');
  sumTop.appendChild(chevron);

  const nameSpan = document.createElement('span');
  nameSpan.className = 'cname';
  nameSpan.textContent = c.name;
  nameSpan.title = c.name;
  sumTop.appendChild(nameSpan);

  const tags = document.createElement('span');
  tags.className = 'tags';
  if (c.httpOnly) {
    const t = document.createElement('span');
    t.className = 'tag http';
    t.title = '网页脚本无法读取，通常是核心登录凭证';
    t.textContent = '登录保护';
    tags.appendChild(t);
  }
  if (c.secure) {
    const t = document.createElement('span');
    t.className = 'tag sec';
    t.title = '仅在 HTTPS 加密网站下发送';
    t.textContent = '仅 HTTPS';
    tags.appendChild(t);
  }
  if (c.session) {
    const t = document.createElement('span');
    t.className = 'tag sess';
    t.title = '关闭浏览器后自动失效';
    t.textContent = '临时';
    tags.appendChild(t);
  }
  sumTop.appendChild(tags);

  const quickCopy = document.createElement('button');
  quickCopy.type = 'button';
  quickCopy.className = 'quick-copy';
  quickCopy.title = '快速复制这条 Cookie 的值';
  quickCopy.setAttribute('aria-label', `复制 ${c.name} 的值`);
  quickCopy.appendChild(createSvgIcon([
    { tag: 'rect', attrs: { x: 9, y: 9, width: 13, height: 13, rx: 2 } },
    { tag: 'path', attrs: { d: 'M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1' } }
  ], 13));
  quickCopy.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const val = c.value || '';
    const msg = val === ''
      ? `「${c.name}」当前为空值，已复制空内容`
      : `已复制「${c.name}」的值`;
    copyToClipboard(val, msg);
  });
  sumTop.appendChild(quickCopy);

  sum.appendChild(sumTop);

  const preview = document.createElement('div');
  preview.className = 'sum-preview';
  preview.textContent = c.value
    ? `••••••••（共 ${c.value.length} 字符，点击展开查看）`
    : '（空值）';
  sum.appendChild(preview);

  det.appendChild(sum);

  // 展开编辑表单
  const form = document.createElement('div');
  form.className = 'form';

  const valInput = document.createElement('textarea');
  valInput.rows = 2;
  valInput.value = c.value || '';
  valInput.placeholder = '输入或粘贴新的值';
  form.appendChild(createField('内容（值）', valInput));

  const grid = document.createElement('div');
  grid.className = 'grid2';

  const domIn = document.createElement('input');
  domIn.type = 'text';
  domIn.value = c.domain || '';
  if (c.hostOnly) {
    domIn.disabled = true;
    domIn.title = '此条仅对当前完整域名生效，浏览器不允许修改域名';
  }
  grid.appendChild(createField(
    '生效域名',
    domIn,
    c.hostOnly ? '仅本站，不可改' : ''
  ));

  const pathIn = document.createElement('input');
  pathIn.type = 'text';
  pathIn.value = c.path || '/';
  pathIn.placeholder = '/';
  grid.appendChild(createField('生效路径', pathIn));

  form.appendChild(grid);

  const metaStrip = document.createElement('div');
  metaStrip.className = 'meta-strip';
  const expSpan = document.createElement('span');
  expSpan.textContent = `有效期：${formatExpiry(c)}`;
  const ssSpan = document.createElement('span');
  ssSpan.textContent = `跨站策略：${formatSameSite(c.sameSite)}`;
  metaStrip.appendChild(expSpan);
  metaStrip.appendChild(ssSpan);
  form.appendChild(metaStrip);

  const checks = document.createElement('div');
  checks.className = 'checks';

  const httpLabel = document.createElement('label');
  httpLabel.className = 'check-label';
  httpLabel.title = '开启后网页脚本无法读取，更安全';
  const httpCb = document.createElement('input');
  httpCb.type = 'checkbox';
  httpCb.checked = Boolean(c.httpOnly);
  const httpTxt = document.createElement('span');
  httpTxt.textContent = '登录保护（HttpOnly）';
  httpLabel.appendChild(httpCb);
  httpLabel.appendChild(httpTxt);

  const secLabel = document.createElement('label');
  secLabel.className = 'check-label';
  secLabel.title = '仅在 HTTPS 加密网站下发送';
  const secCb = document.createElement('input');
  secCb.type = 'checkbox';
  secCb.checked = Boolean(c.secure);
  const secTxt = document.createElement('span');
  secTxt.textContent = '仅 HTTPS';
  secLabel.appendChild(secCb);
  secLabel.appendChild(secTxt);

  checks.appendChild(httpLabel);
  checks.appendChild(secLabel);
  form.appendChild(checks);

  // 底部按钮行：左删右保存（拉开安全距离）
  const btns = document.createElement('div');
  btns.className = 'row-btns';

  const btnDel = document.createElement('button');
  btnDel.type = 'button';
  btnDel.className = 'btn danger-soft';
  btnDel.textContent = '删除';
  let delConfirm = false;
  let delTimer = null;

  btnDel.onclick = async () => {
    if (!delConfirm) {
      delConfirm = true;
      btnDel.textContent = '确认删除';
      btnDel.classList.remove('danger-soft');
      btnDel.classList.add('danger-solid');
      const warnExtra = c.httpOnly ? '（受登录保护，删除后可能导致退出登录）' : '';
      showToast(`再点一次“确认删除”将移除「${c.name}」${warnExtra}，此操作无法撤销。`, 'warn');
      clearTimeout(delTimer);
      delTimer = setTimeout(() => {
        delConfirm = false;
        btnDel.textContent = '删除';
        btnDel.classList.remove('danger-solid');
        btnDel.classList.add('danger-soft');
      }, 4000);
      return;
    }

    clearTimeout(delTimer);
    delConfirm = false;
    try {
      const removed = await chrome.cookies.remove({
        url: buildTargetUrl({ secure: c.secure, domain: c.domain, path: c.path }),
        name: c.name,
        storeId: c.storeId || currentStoreId
      });
      if (!removed) {
        showToast(`删除「${c.name}」失败：浏览器未找到或拒绝移除这条 Cookie。原有列表未改动，请点击右上角刷新重试。`, 'error');
        return;
      }
      openKeys.delete(key);
      showToast(`已删除「${c.name}」，刷新网页后生效`);
      await loadCookies({ preserveScroll: true });
    } catch (err) {
      showToast(formatFriendlyError(err, '删除', c.name), 'error');
    }
  };

  const rightBtns = document.createElement('div');
  rightBtns.className = 'row-btns-right';

  const btnCopy = document.createElement('button');
  btnCopy.type = 'button';
  btnCopy.className = 'btn';
  btnCopy.textContent = '复制值';
  btnCopy.onclick = () => {
    const val = valInput.value;
    const msg = val === ''
      ? `「${c.name}」当前为空值，已复制空内容`
      : `已复制「${c.name}」的值`;
    copyToClipboard(val, msg);
  };

  const btnSave = document.createElement('button');
  btnSave.type = 'button';
  btnSave.className = 'btn primary';
  btnSave.textContent = '保存修改';
  btnSave.onclick = async () => {
    const rawPath = pathIn.value.trim() || '/';
    const newPath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
    const newDomain = c.hostOnly ? '' : domIn.value.trim();
    const newSecure = secCb.checked;
    const newHttpOnly = httpCb.checked;
    const sameSite = normalizeSameSite(c.sameSite);

    if (!c.hostOnly && newDomain && !isDomainAllowedForHost(newDomain, currentHost)) {
      showToast('保存失败：不允许写入不属于当前网站的域名。原有数据完好未改动。', 'error');
      return;
    }
    if (sameSite === 'no_restriction' && !newSecure) {
      showToast('保存失败：这条 Cookie 允许跨站发送，必须同时勾选“仅 HTTPS”。原有数据完好未改动，请勾选后重试。', 'error');
      return;
    }

    const oldUrl = buildTargetUrl({ secure: c.secure, domain: c.domain, path: c.path });
    const newUrl = buildTargetUrl({
      secure: newSecure,
      domain: c.hostOnly ? currentHost : (newDomain || c.domain),
      path: newPath
    });

    const payload = {
      url: newUrl,
      name: c.name,
      value: valInput.value,
      path: newPath,
      httpOnly: newHttpOnly,
      secure: newSecure,
      sameSite,
      storeId: c.storeId || currentStoreId
    };
    if (!c.hostOnly && newDomain) payload.domain = newDomain;
    if (!c.session && c.expirationDate) payload.expirationDate = c.expirationDate;

    try {
      const saved = await chrome.cookies.set(payload);
      if (!saved) {
        showToast(`保存「${c.name}」未生效：浏览器拒绝写入当前设置。原有数据完好未改动，请检查域名和“仅 HTTPS”设置。`, 'error');
        return;
      }

      const keyChanged = (!c.hostOnly && newDomain && newDomain !== c.domain) || newPath !== c.path;
      if (keyChanged) {
        try {
          await chrome.cookies.remove({
            url: oldUrl,
            name: c.name,
            storeId: c.storeId || currentStoreId
          });
        } catch (_) {}
      }

      openKeys.delete(key);
      openKeys.add(cookieKey(saved));
      showToast(`已保存「${c.name}」的修改`);
      await loadCookies({ preserveScroll: true });
    } catch (err) {
      showToast(formatFriendlyError(err, '保存', c.name), 'error');
    }
  };

  rightBtns.appendChild(btnCopy);
  rightBtns.appendChild(btnSave);
  btns.appendChild(btnDel);
  btns.appendChild(rightBtns);
  form.appendChild(btns);
  det.appendChild(form);
  return det;
}

function renderList({ preserveScroll = false } = {}) {
  const list = $('list');
  const prevScroll = preserveScroll ? list.scrollTop : 0;
  list.innerHTML = '';

  const filtered = getFilteredCookies();
  updateToolbarLabels(filtered);

  if (!isSupportedPage) {
    list.appendChild(renderEmptyState({
      iconPaths: [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 10 } },
        { tag: 'line', attrs: { x1: 12, y1: 8, x2: 12, y2: 12 } },
        { tag: 'line', attrs: { x1: 12, y1: 16, x2: '12.01', y2: 16 } }
      ],
      title: '当前页面暂不支持查看 Cookie',
      desc: '浏览器内置设置页或扩展管理页不会存放网站 Cookie，请切换到普通网页后再打开本扩展。'
    }));
    return;
  }

  if (allCookies.length === 0) {
    list.appendChild(renderEmptyState({
      iconPaths: [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 9 } },
        { tag: 'circle', attrs: { cx: 9, cy: 10, r: 1 } },
        { tag: 'circle', attrs: { cx: 15, cy: 13, r: 1 } },
        { tag: 'circle', attrs: { cx: 10, cy: 15, r: 1 } }
      ],
      title: '当前网站还没有保存任何 Cookie',
      desc: '登录账号或刷新网页后这里会出现相应记录；你也可以手动新增一条，或从备份恢复登录状态。',
      actions: [
        { label: '+ 新增 Cookie', primary: true, onClick: openAddDialog },
        { label: '从备份恢复', onClick: openImportDialog }
      ]
    }));
    return;
  }

  if (filtered.length === 0) {
    const kw = $('search').value.trim();
    list.appendChild(renderEmptyState({
      iconPaths: [
        { tag: 'circle', attrs: { cx: 11, cy: 11, r: 8 } },
        { tag: 'line', attrs: { x1: 21, y1: 21, x2: '16.65', y2: '16.65' } }
      ],
      title: `没有找到包含“${kw}”的 Cookie`,
      desc: '可以换个关键词试试，或清空搜索查看当前网站全部条目。',
      actions: [
        {
          label: '清空搜索',
          primary: true,
          onClick: () => {
            $('search').value = '';
            renderList();
            $('search').focus();
          }
        }
      ]
    }));
    return;
  }

  const frag = document.createDocumentFragment();
  for (const c of filtered) {
    frag.appendChild(createCookieCard(c));
  }
  list.appendChild(frag);
  if (preserveScroll) {
    list.scrollTop = prevScroll;
  }
}

async function loadCookies({ preserveScroll = false } = {}) {
  resetClearConfirm();
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.url || !/^https?:\/\//i.test(tab.url)) {
      isSupportedPage = false;
      currentUrl = '';
      currentHost = '';
      currentStoreId = undefined;
      allCookies = [];
      $('host').textContent = '暂不支持当前页面';
      $('host').title = '';
      $('proto-badge').classList.add('hidden');
      setControlsEnabled(false);
      renderList();
      return;
    }

    isSupportedPage = true;
    currentUrl = tab.url;
    const u = new URL(tab.url);
    currentHost = u.hostname;
    currentProtocol = u.protocol;

    $('host').textContent = currentHost;
    $('host').title = currentUrl;

    const badge = $('proto-badge');
    badge.classList.remove('hidden', 'http');
    if (currentProtocol === 'https:') {
      badge.textContent = 'HTTPS';
      badge.title = '当前为加密连接网页';
    } else {
      badge.textContent = 'HTTP';
      badge.classList.add('http');
      badge.title = '当前为普通未加密网页';
    }

    currentStoreId = undefined;
    try {
      const stores = await chrome.cookies.getAllCookieStores();
      const matched = stores.find((s) => Array.isArray(s.tabIds) && s.tabIds.includes(tab.id));
      if (matched) currentStoreId = matched.id;
    } catch (_) {}

    const query = { url: currentUrl };
    if (currentStoreId) query.storeId = currentStoreId;
    allCookies = await chrome.cookies.getAll(query);
    allCookies.sort((a, b) => a.name.localeCompare(b.name));

    setControlsEnabled(true);
    renderList({ preserveScroll });
  } catch (_) {
    isSupportedPage = false;
    allCookies = [];
    $('host').textContent = '读取当前网页失败';
    $('proto-badge').classList.add('hidden');
    setControlsEnabled(false);
    const list = $('list');
    list.innerHTML = '';
    list.appendChild(renderEmptyState({
      iconPaths: [
        { tag: 'circle', attrs: { cx: 12, cy: 12, r: 10 } },
        { tag: 'line', attrs: { x1: 12, y1: 8, x2: 12, y2: 12 } },
        { tag: 'line', attrs: { x1: 12, y1: 16, x2: '12.01', y2: 16 } }
      ],
      title: '暂时无法读取当前网页的 Cookie',
      desc: '页面可能正在加载或权限暂时受限。当前网站数据完好，请刷新网页后点下面按钮重试。',
      actions: [
        { label: '重新读取', primary: true, onClick: () => loadCookies() }
      ]
    }));
  }
}

function openAddDialog() {
  if (!isSupportedPage) {
    showToast('当前页面不支持新增 Cookie，请切换到普通网页后再操作。', 'warn');
    return;
  }
  closeMenu();
  $('new-name').value = '';
  $('new-path').value = '/';
  $('new-value').value = '';
  $('new-http').checked = false;
  $('new-secure').checked = currentProtocol === 'https:';
  $('dialog-add').showModal();
  $('new-name').focus();
}

function openImportDialog() {
  if (!isSupportedPage) {
    showToast('当前页面不支持恢复备份，请切换到普通网页后再操作。', 'warn');
    return;
  }
  closeMenu();
  $('import-json').value = '';
  $('dialog-import').showModal();
  $('import-json').focus();
}

function confirmBulkCookieCopy(list, actionDesc) {
  const hasHttpOnly = list.some((c) => c.httpOnly);
  if (list.length <= 1 && !hasHttpOnly) return true;
  const riskHint = hasHttpOnly ? '（包含受保护登录凭证）' : '';
  return window.confirm(`即将把当前网站的 ${list.length} 条 Cookie${riskHint}复制到系统剪贴板（${actionDesc}），确定继续吗？`);
}

function copyHeaderCookies(list, label) {
  if (!list.length) {
    showToast('当前没有可复制的 Cookie');
    return;
  }
  if (!confirmBulkCookieCopy(list, '文本格式')) return;
  const headerStr = list.map((c) => `${c.name}=${c.value}`).join('; ');
  copyToClipboard(headerStr, `已复制${label}共 ${list.length} 条 Cookie，可直接粘贴使用`);
}

function copyJsonCookies() {
  if (!allCookies.length) {
    showToast('当前网站暂无 Cookie，无需导出');
    return;
  }
  if (!confirmBulkCookieCopy(allCookies, 'JSON 完整备份')) return;
  copyToClipboard(JSON.stringify(allCookies, null, 2), `已复制全部 ${allCookies.length} 条完整备份（JSON 格式），可随时粘贴恢复`);
}

function cleanNetscapeField(val) {
  return String(val ?? '').replace(/[\t\r\n]+/g, ' ');
}

function copyNetscapeCookies() {
  if (!allCookies.length) {
    showToast('当前网站暂无 Cookie，无需导出');
    return;
  }
  if (!confirmBulkCookieCopy(allCookies, '下载器格式')) return;
  const lines = ['# Netscape HTTP Cookie File'];
  for (const c of allCookies) {
    const includeSub = (c.domain || '').startsWith('.') ? 'TRUE' : 'FALSE';
    const secure = c.secure ? 'TRUE' : 'FALSE';
    const exp = c.expirationDate ? Math.floor(c.expirationDate) : 0;
    lines.push([
      cleanNetscapeField(c.domain),
      includeSub,
      cleanNetscapeField(c.path || '/'),
      secure,
      exp,
      cleanNetscapeField(c.name),
      cleanNetscapeField(c.value)
    ].join('\t'));
  }
  copyToClipboard(lines.join('\n'), `已复制全部 ${allCookies.length} 条下载器格式，粘贴保存为 cookies.txt 即可使用`);
}

// 事件绑定
$('btn-refresh').onclick = () => loadCookies();

$('search').addEventListener('input', () => renderList());
$('search').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('search').value) {
    e.stopPropagation();
    $('search').value = '';
    renderList();
  }
});
$('btn-search-clear').onclick = () => {
  $('search').value = '';
  renderList();
  $('search').focus();
};

$('btn-copy-primary').onclick = () => {
  const kw = $('search').value.trim();
  const list = getFilteredCookies();
  copyHeaderCookies(list, kw ? '搜索到的' : '当前网站');
};

$('btn-more-menu').onclick = (e) => {
  e.stopPropagation();
  const menu = $('export-menu');
  const nextOpen = !menu.classList.contains('open');
  menu.classList.toggle('open', nextOpen);
  $('btn-more-menu').setAttribute('aria-expanded', String(nextOpen));
};

document.addEventListener('click', (e) => {
  if (!e.target.closest('.split-group')) closeMenu();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeMenu();
});

$('menu-copy-header').onclick = () => {
  closeMenu();
  copyHeaderCookies(allCookies, '当前网站');
};
$('menu-copy-json').onclick = () => {
  closeMenu();
  copyJsonCookies();
};
$('menu-copy-netscape').onclick = () => {
  closeMenu();
  copyNetscapeCookies();
};
$('menu-import').onclick = openImportDialog;

$('btn-add').onclick = openAddDialog;

document.querySelectorAll('[data-close-dialog]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.getAttribute('data-close-dialog');
    const dlg = $(id);
    if (dlg && dlg.open) dlg.close();
  });
});

['dialog-add', 'dialog-import'].forEach((id) => {
  const dlg = $(id);
  dlg.addEventListener('click', (e) => {
    if (e.target === dlg) dlg.close();
  });
});

$('btn-add-save').onclick = async () => {
  if (!isSupportedPage || !currentUrl) {
    showToast('当前页面不支持新增 Cookie，请切换到普通网页后再试。', 'warn');
    return;
  }
  const name = $('new-name').value.trim();
  if (!name) {
    showToast('请先填写 Cookie 名称（不能为空），当前网站数据未改动。', 'warn');
    $('new-name').focus();
    return;
  }

  const path = $('new-path').value.trim() || '/';
  const secure = $('new-secure').checked;
  const httpOnly = $('new-http').checked;

  try {
    const payload = {
      url: buildTargetUrl({ secure, domain: currentHost, path }),
      name,
      value: $('new-value').value,
      path,
      httpOnly,
      secure
    };
    if (currentStoreId) payload.storeId = currentStoreId;

    const created = await chrome.cookies.set(payload);
    if (!created) {
      showToast('新增失败：浏览器拒绝写入这条 Cookie，原有数据完好未改动。请检查名称或“仅 HTTPS”设置后重试。', 'error');
      return;
    }

    openKeys.add(cookieKey(created));
    $('dialog-add').close();
    showToast(`已新增「${name}」，刷新网页后生效`);
    await loadCookies({ preserveScroll: true });
  } catch (err) {
    showToast(formatFriendlyError(err, '新增', name), 'error');
  }
};

$('btn-import-run').onclick = async () => {
  if (!isSupportedPage || !currentUrl) {
    showToast('当前页面不支持恢复备份，请切换到普通网页后再试。', 'warn');
    return;
  }
  const rawText = $('import-json').value.trim();
  if (!rawText) {
    showToast('请先粘贴备份内容再点击恢复，当前网站登录状态未改动。', 'warn');
    $('import-json').focus();
    return;
  }

  let arr;
  try {
    arr = JSON.parse(rawText);
  } catch (_) {
    showToast('无法识别粘贴的内容：请确认贴入的是完整的 JSON 备份（以 [ 开头、] 结尾）。原有数据完好未改动，请重新复制后重试。', 'error');
    return;
  }

  if (!Array.isArray(arr)) {
    showToast('这份备份格式不对（需要以 [ 开头、] 结尾的完整列表）。原有数据完好未改动，请重新复制备份后再试。', 'error');
    return;
  }

  const validItems = arr.filter((item) => item && typeof item.name === 'string' && item.name.trim());
  if (!validItems.length) {
    showToast('备份里没有找到可恢复的 Cookie，当前网站登录状态未改动。请核对备份内容是否完整。', 'warn');
    return;
  }

  let ok = 0;
  let skipped = 0;
  for (const item of validItems) {
    try {
      const sameSite = normalizeSameSite(item.sameSite);
      let secure = Boolean(item.secure);
      if (sameSite === 'no_restriction' && !secure) secure = true;
      const domain = item.domain ? String(item.domain).trim() : '';
      if (domain && !isDomainAllowedForHost(domain, currentHost)) {
        skipped++;
        continue;
      }
      const rawPath = item.path ? String(item.path).trim() : '/';
      const path = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;

      const payload = {
        url: buildTargetUrl({ secure, domain: domain || currentHost, path }),
        name: String(item.name).trim(),
        value: String(item.value ?? ''),
        path,
        httpOnly: Boolean(item.httpOnly),
        secure,
        sameSite
      };
      if (currentStoreId) payload.storeId = currentStoreId;
      if (domain && !item.hostOnly && !payload.name.startsWith('__Host-')) {
        payload.domain = domain;
      }
      if (item.expirationDate && !item.session) {
        payload.expirationDate = Number(item.expirationDate);
      }

      const saved = await chrome.cookies.set(payload);
      if (saved) ok++;
      else skipped++;
    } catch (_) {
      skipped++;
    }
  }

  if (ok === 0) {
    showToast(`未能写入任何 Cookie（共跳过 ${skipped} 条，通常是备份域名与当前网站不匹配或缺少 HTTPS）。当前网站数据完好未改动，请确认当前打开的是对应网站后再重试。`, 'error');
    return;
  }

  $('dialog-import').close();
  if (skipped > 0) {
    showToast(`已恢复 ${ok} 条，另有 ${skipped} 条因域名或安全限制跳过。刷新网页后可查看登录状态。`, 'warn');
  } else {
    showToast(`已成功恢复全部 ${ok} 条 Cookie，刷新网页后即可生效`);
  }
  await loadCookies();
};

$('btn-clear').onclick = async () => {
  if (!isSupportedPage || !allCookies.length) {
    showToast('当前网站暂无 Cookie，无需清空');
    return;
  }

  if (!confirmClear) {
    confirmClear = true;
    const btn = $('btn-clear');
    btn.classList.remove('danger-soft');
    btn.classList.add('danger-solid');
    $('btn-clear-label').textContent = '确认全部删除';
    showToast(`将删除当前网站全部 ${allCookies.length} 条 Cookie，会导致退出账号登录且无法撤销。4 秒内再点一次生效。`, 'warn');
    clearTimeout(clearConfirmTimer);
    clearConfirmTimer = setTimeout(resetClearConfirm, 4000);
    return;
  }

  resetClearConfirm();
  let removed = 0;
  let failed = 0;
  for (const c of allCookies) {
    try {
      const res = await chrome.cookies.remove({
        url: buildTargetUrl({ secure: c.secure, domain: c.domain, path: c.path }),
        name: c.name,
        storeId: c.storeId || currentStoreId
      });
      if (res) removed++;
      else failed++;
    } catch (_) {
      failed++;
    }
  }

  openKeys.clear();
  if (failed > 0 && removed === 0) {
    showToast('清空失败：浏览器拒绝移除当前 Cookie，数据未改动，请刷新网页后重试。', 'error');
  } else if (failed > 0) {
    showToast(`已清空 ${removed} 条，另有 ${failed} 条未能移除；刷新网页后生效。`, 'warn');
  } else {
    showToast(`已清空当前网站全部 ${removed} 条 Cookie，刷新网页后将退出登录状态。`);
  }
  await loadCookies();
};

loadCookies();
