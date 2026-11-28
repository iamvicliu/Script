let currentUrl = '';
let currentHost = '';
let allCookies = [];
let confirmClear = false;

const $ = id => document.getElementById(id);

function setToast(msg, isErr = false) {
  const el = $('toast');
  el.textContent = msg;
  el.style.color = isErr ? 'var(--danger)' : 'var(--primary)';
}

function cookieUrl(c) {
  const proto = c.secure ? 'https://' : 'http://';
  const domain = (c.domain || currentHost).replace(/^\./, '');
  return proto + domain + (c.path || '/');
}

async function loadCookies() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !tab.url || !/^https?:\/\//.test(tab.url)) {
    $('host').textContent = '当前页面不支持 Cookie';
    $('count').textContent = '0 条';
    $('list').innerHTML = '<div class="empty">请在普通 http/https 网页中打开本面板</div>';
    return;
  }
  currentUrl = tab.url;
  const u = new URL(tab.url);
  currentHost = u.hostname;
  $('host').textContent = currentHost;
  allCookies = await chrome.cookies.getAll({ url: currentUrl });
  allCookies.sort((a, b) => a.name.localeCompare(b.name));
  renderList();
}

function renderList() {
  const kw = $('search').value.trim().toLowerCase();
  const filtered = allCookies.filter(c =>
    !kw ||
    c.name.toLowerCase().includes(kw) ||
    c.value.toLowerCase().includes(kw) ||
    c.domain.toLowerCase().includes(kw)
  );
  $('count').textContent = `${filtered.length} / ${allCookies.length} 条`;

  const list = $('list');
  list.innerHTML = '';
  if (!filtered.length) {
    list.innerHTML = '<div class="empty">没有匹配的 Cookie</div>';
    return;
  }

  filtered.forEach(c => {
    const det = document.createElement('details');
    const sum = document.createElement('summary');
    const nameSpan = document.createElement('span');
    nameSpan.className = 'cname';
    nameSpan.textContent = c.name;

    const tags = document.createElement('span');
    tags.className = 'tags';
    if (c.httpOnly) tags.innerHTML += '<span class="tag http" title="HttpOnly：网页脚本读不到，通常是核心登录凭证">登录保护</span>';
    if (c.secure) tags.innerHTML += '<span class="tag" title="Secure：仅在 HTTPS 网站下生效">仅HTTPS</span>';
    if (c.session) tags.innerHTML += '<span class="tag" title="Session：关闭浏览器后自动失效">临时</span>';

    sum.appendChild(nameSpan);
    sum.appendChild(tags);
    det.appendChild(sum);

    const form = document.createElement('div');
    form.className = 'form';

    const valInput = document.createElement('textarea');
    valInput.rows = 2;
    valInput.value = c.value;

    const grid = document.createElement('div');
    grid.className = 'grid2';
    const domIn = document.createElement('input');
    domIn.type = 'text';
    domIn.value = c.domain;
    domIn.title = 'Domain';
    const pathIn = document.createElement('input');
    pathIn.type = 'text';
    pathIn.value = c.path;
    pathIn.title = 'Path';
    grid.appendChild(domIn);
    grid.appendChild(pathIn);

    const checks = document.createElement('div');
    checks.className = 'checks';
    checks.innerHTML = `
      <label><input type="checkbox" class="cb-http" ${c.httpOnly ? 'checked' : ''} /> 登录保护 (HttpOnly)</label>
      <label><input type="checkbox" class="cb-sec" ${c.secure ? 'checked' : ''} /> 仅 HTTPS</label>
    `;

    const btns = document.createElement('div');
    btns.className = 'row-btns';
    const btnCopy = document.createElement('button');
    btnCopy.className = 'ghost';
    btnCopy.textContent = '复制值';
    btnCopy.onclick = async () => {
      await navigator.clipboard.writeText(valInput.value);
      setToast(`已复制 ${c.name} 的值`);
    };

    const btnDel = document.createElement('button');
    btnDel.className = 'danger';
    btnDel.textContent = '删除';
    btnDel.onclick = async () => {
      await chrome.cookies.remove({ url: cookieUrl(c), name: c.name, storeId: c.storeId });
      setToast(`已删除 ${c.name}`);
      await loadCookies();
    };

    const btnSave = document.createElement('button');
    btnSave.textContent = '保存修改';
    btnSave.onclick = async () => {
      try {
        const payload = {
          url: cookieUrl(c),
          name: c.name,
          value: valInput.value,
          path: pathIn.value || '/',
          httpOnly: checks.querySelector('.cb-http').checked,
          secure: checks.querySelector('.cb-sec').checked,
          sameSite: c.sameSite || 'unspecified',
          storeId: c.storeId
        };
        if (!c.hostOnly && domIn.value) payload.domain = domIn.value;
        if (!c.session && c.expirationDate) payload.expirationDate = c.expirationDate;
        await chrome.cookies.set(payload);
        setToast(`已保存 ${c.name}`);
        await loadCookies();
      } catch (e) {
        setToast(`保存失败：${e.message}`, true);
      }
    };

    btns.appendChild(btnCopy);
    btns.appendChild(btnDel);
    btns.appendChild(btnSave);

    form.appendChild(valInput);
    form.appendChild(grid);
    form.appendChild(checks);
    form.appendChild(btns);
    det.appendChild(form);
    list.appendChild(det);
  });
}

$('search').addEventListener('input', renderList);

$('btn-add').onclick = () => {
  $('import-panel').classList.remove('open');
  $('add-panel').classList.toggle('open');
};
$('btn-add-cancel').onclick = () => $('add-panel').classList.remove('open');
$('btn-add-save').onclick = async () => {
  const name = $('new-name').value.trim();
  if (!name || !currentUrl) return setToast('请输入 Cookie 名称', true);
  try {
    await chrome.cookies.set({
      url: currentUrl,
      name,
      value: $('new-value').value,
      path: $('new-path').value.trim() || '/',
      httpOnly: $('new-http').checked,
      secure: $('new-secure').checked
    });
    $('new-name').value = '';
    $('new-value').value = '';
    $('add-panel').classList.remove('open');
    setToast(`已新增 ${name}`);
    await loadCookies();
  } catch (e) {
    setToast(`新增失败：${e.message}`, true);
  }
};

$('btn-copy-header').onclick = async () => {
  if (!allCookies.length) return setToast('当前网站没有 Cookie', true);
  const headerStr = allCookies.map(c => `${c.name}=${c.value}`).join('; ');
  await navigator.clipboard.writeText(headerStr);
  setToast(`已复制全部 ${allCookies.length} 条 Cookie，可直接粘贴使用`);
};

$('btn-export').onclick = async () => {
  if (!allCookies.length) return setToast('当前网站没有 Cookie', true);
  await navigator.clipboard.writeText(JSON.stringify(allCookies, null, 2));
  setToast(`已复制全部 ${allCookies.length} 条备份数据（JSON 格式）`);
};

$('btn-copy-netscape').onclick = async () => {
  if (!allCookies.length) return setToast('当前网站没有 Cookie', true);
  const lines = ['# Netscape HTTP Cookie File'];
  for (const c of allCookies) {
    const includeSub = c.domain.startsWith('.') ? 'TRUE' : 'FALSE';
    const secure = c.secure ? 'TRUE' : 'FALSE';
    const exp = c.expirationDate ? Math.floor(c.expirationDate) : 0;
    lines.push([c.domain, includeSub, c.path || '/', secure, exp, c.name, c.value].join('\t'));
  }
  await navigator.clipboard.writeText(lines.join('\n'));
  setToast(`已复制全部 ${allCookies.length} 条（下载器 cookies.txt 格式）`);
};

$('btn-import').onclick = () => {
  $('add-panel').classList.remove('open');
  $('import-panel').classList.toggle('open');
};
$('btn-import-cancel').onclick = () => $('import-panel').classList.remove('open');
$('btn-import-run').onclick = async () => {
  if (!currentUrl) return;
  try {
    const arr = JSON.parse($('import-json').value.trim());
    if (!Array.isArray(arr)) throw new Error('顶层必须是 JSON 数组');
    let ok = 0;
    for (const item of arr) {
      if (!item || !item.name) continue;
      const payload = {
        url: item.domain ? ((item.secure ? 'https://' : 'http://') + item.domain.replace(/^\./, '') + (item.path || '/')) : currentUrl,
        name: String(item.name),
        value: String(item.value ?? ''),
        path: item.path || '/',
        httpOnly: Boolean(item.httpOnly),
        secure: Boolean(item.secure)
      };
      if (item.domain && !item.hostOnly) payload.domain = item.domain;
      if (item.expirationDate) payload.expirationDate = Number(item.expirationDate);
      if (['no_restriction', 'lax', 'strict', 'unspecified'].includes(item.sameSite)) {
        payload.sameSite = item.sameSite;
      }
      await chrome.cookies.set(payload);
      ok++;
    }
    $('import-panel').classList.remove('open');
    $('import-json').value = '';
    setToast(`导入成功：${ok} 条 Cookie`);
    await loadCookies();
  } catch (e) {
    setToast(`导入失败：${e.message}`, true);
  }
};

$('btn-clear').onclick = async () => {
  if (!allCookies.length) return setToast('当前站点没有 Cookie');
  if (!confirmClear) {
    confirmClear = true;
    $('btn-clear').textContent = '确认清空？';
    setToast('再点一次“确认清空？”以删除本站全部 Cookie', true);
    setTimeout(() => {
      confirmClear = false;
      $('btn-clear').textContent = '清空本站';
    }, 4000);
    return;
  }
  confirmClear = false;
  $('btn-clear').textContent = '清空本站';
  let removed = 0;
  for (const c of allCookies) {
    await chrome.cookies.remove({ url: cookieUrl(c), name: c.name, storeId: c.storeId });
    removed++;
  }
  setToast(`已清空 ${removed} 条 Cookie`);
  await loadCookies();
};

loadCookies();
