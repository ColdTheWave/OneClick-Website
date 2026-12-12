'use strict';

const bridge = window.api;

const form = document.getElementById('deploy-form');
const deployBtn = document.getElementById('deploy-btn');
const logEl = document.getElementById('log');
const stepsEl = document.getElementById('steps');
const statusEl = document.getElementById('run-status');
const resultPanel = document.getElementById('result');
const updatePanel = document.getElementById('update-result');
const uninstallPanel = document.getElementById('uninstall-result');
const siteSection = document.getElementById('site-section');
const modeHint = document.getElementById('mode-hint');
const modeWarning = document.getElementById('mode-warning');
const formHint = document.getElementById('form-hint');
const runTitle = document.getElementById('run-title');
const modeButtons = Array.from(document.querySelectorAll('.mode-option'));
const packageName = document.getElementById('package-name');
const packageMeta = document.getElementById('package-meta');
const pickPackageBtn = document.getElementById('pick-package');
const resetPackageBtn = document.getElementById('reset-package');

const fieldIds = ['host', 'port', 'username', 'password', 'siteTitle', 'sitePort', 'adminPassword'];
const fields = fieldIds.map((id) => document.getElementById(id));

let officialPackage = null;
let selectedPackage = null;

const MODE_TEXT = {
  deploy: {
    hint: '填写服务器信息后自动部署并设置开机自启。',
    formHint: '首次部署约需 1–3 分钟，期间请勿关闭窗口。',
    title: '部署进度',
    button: '开始部署',
    running: '部署中…',
    failed: '部署失败',
  },
  update: {
    hint: '仅更新内置网站包，保留全部内容，适合 1.2 → 1.8 这类跨版本升级。',
    formHint: '更新只支持内置网站包部署的站点；第三方网站包请用它的新包重新部署。建议先导出备份。',
    title: '更新进度',
    button: '开始更新',
    running: '更新中…',
    failed: '更新失败',
  },
  uninstall: {
    hint: '会停止服务并删除服务器上的网站程序与数据，适合彻底清理。',
    formHint: '卸载会移除开机自启服务和 /opt/webby、/var/lib/webby 目录，执行后不可恢复。',
    title: '卸载进度',
    button: '开始卸载',
    running: '卸载中…',
    failed: '卸载失败',
  },
};

const WARNING_TEXT = {
  update:
    '更新会替换服务器上的网站程序文件，文章、图片、文件与站点配置会保留。仍建议先在后台导出全站数据备份；因更新造成的数据问题需自行承担。',
  uninstall: '卸载会停止服务，并删除服务器上的网站程序与全部内容（文章、图片、音频、文件），不可恢复。',
};

let mode = 'deploy';
let deploySteps = [];
let updateSteps = [];
let uninstallSteps = [];
let busy = false;
let armed = false;
let armTimer = null;
let placeholder = null;
let lastResult = null;
let lastUpdate = null;

function stepsForMode() {
  if (mode === 'update') return updateSteps;
  if (mode === 'uninstall') return uninstallSteps;
  return deploySteps;
}

function appendLog(line, level = 'info') {
  if (placeholder) {
    placeholder.remove();
    placeholder = null;
  }
  const el = document.createElement('span');
  el.className = `log-line log-${level}`;
  el.textContent = line;
  logEl.appendChild(el);
  while (logEl.childElementCount > 1200) logEl.removeChild(logEl.firstChild);
  logEl.scrollTop = logEl.scrollHeight;
}

function resetLog() {
  logEl.textContent = '';
  placeholder = document.createElement('span');
  placeholder.className = 'log-line log-muted';
  placeholder.textContent = '等待开始…';
  logEl.appendChild(placeholder);
}

function renderSteps(steps) {
  stepsEl.textContent = '';
  for (const step of steps) {
    const li = document.createElement('li');
    li.className = 'step';
    li.id = `step-${step.id}`;
    li.dataset.status = 'pending';

    const dot = document.createElement('span');
    dot.className = 'step-dot';
    const label = document.createElement('span');
    label.className = 'step-label';
    label.textContent = step.title;
    const mark = document.createElement('span');
    mark.className = 'step-mark';

    li.append(dot, label, mark);
    stepsEl.appendChild(li);
  }
}

function resetSteps() {
  for (const li of stepsEl.children) {
    li.dataset.status = 'pending';
    li.querySelector('.step-mark').textContent = '';
  }
}

function setStep(id, status) {
  const li = document.getElementById(`step-${id}`);
  if (!li) return;
  li.dataset.status = status;
  li.querySelector('.step-mark').textContent = { running: '进行中', done: '完成', error: '失败' }[status] || '';
}

function setStatus(state, text) {
  statusEl.dataset.state = state;
  statusEl.textContent = text;
}

function hideResults() {
  resultPanel.classList.add('hidden');
  updatePanel.classList.add('hidden');
  uninstallPanel.classList.add('hidden');
}

function disarm() {
  armed = false;
  if (armTimer) {
    clearTimeout(armTimer);
    armTimer = null;
  }
  if (!busy) {
    deployBtn.classList.remove('is-armed');
    deployBtn.textContent = MODE_TEXT[mode].button;
    setStatus('idle', '等待开始');
  }
}

function armUninstall() {
  armed = true;
  deployBtn.classList.add('is-armed');
  deployBtn.textContent = '再次点击确认卸载';
  setStatus('warn', '等待确认');
  appendLog('⚠ 卸载会删除服务器上的网站程序和全部内容，5 秒内再次点击按钮确认。', 'warn');
  armTimer = setTimeout(disarm, 5000);
}

function renderSitePackage() {
  const info = selectedPackage || officialPackage;
  if (!info) {
    packageName.textContent = '内置网站包';
    packageMeta.textContent = '未找到网站包';
    resetPackageBtn.classList.add('hidden');
    return;
  }
  packageName.textContent = info.label || info.name;
  packageMeta.textContent = selectedPackage
    ? `v${info.version} · ${info.id}`
    : `v${info.version} · 随软件更新`;
  resetPackageBtn.classList.toggle('hidden', !selectedPackage);
}

async function loadOfficialPackage() {
  try {
    officialPackage = await bridge.getOfficialPackage();
  } catch (error) {
    officialPackage = null;
  }
  renderSitePackage();
}

pickPackageBtn.addEventListener('click', async () => {
  if (busy) return;
  pickPackageBtn.disabled = true;
  try {
    const picked = await bridge.chooseSitePackage();
    if (!picked) return;
    if (picked.error) {
      appendLog(`✕ ${picked.error}`, 'err');
      return;
    }
    selectedPackage = picked;
    renderSitePackage();
    appendLog(`已选择网站包：${picked.label || picked.name} v${picked.version}`, 'info');
  } finally {
    pickPackageBtn.disabled = false;
  }
});

resetPackageBtn.addEventListener('click', () => {
  if (busy) return;
  selectedPackage = null;
  renderSitePackage();
});

function setBusy(value) {
  busy = value;
  deployBtn.disabled = value;
  pickPackageBtn.disabled = value;
  resetPackageBtn.disabled = value;
  for (const field of fields) field.disabled = value;
  if (value) {
    deployBtn.textContent = MODE_TEXT[mode].running;
  } else {
    deployBtn.classList.remove('is-armed');
    deployBtn.textContent = MODE_TEXT[mode].button;
  }
}

function cleanError(error) {
  return String((error && error.message) || error)
    .replace(/^Error invoking remote method '[^']+':\s*/, '')
    .replace(/^Error:\s*/, '');
}

function showDeployResult(result) {
  document.getElementById('result-url').textContent = result.url;
  document.getElementById('result-admin').textContent = result.adminUrl;
  document.getElementById('result-username').textContent = result.username;
  document.getElementById('result-password').textContent = result.password || '沿用上次设置的密码';
  const packageEl = document.getElementById('result-package');
  packageEl.textContent =
    result.package && (result.package.label || result.package.name)
      ? `网站包：${result.package.label || result.package.name} v${result.package.version}`
      : '';
  packageEl.classList.toggle('hidden', !packageEl.textContent);
  resultPanel.classList.remove('hidden');
}

function showUpdateResult(result) {
  document.getElementById('update-url').textContent = result.url;
  document.getElementById('update-admin').textContent = result.adminUrl;
  const packageEl = document.getElementById('update-package');
  packageEl.textContent =
    result.package && (result.package.label || result.package.name)
      ? `网站包：${result.package.label || result.package.name} v${result.package.version}`
      : '';
  packageEl.classList.toggle('hidden', !packageEl.textContent);
  updatePanel.classList.remove('hidden');
}

function showUninstallResult(result) {
  document.getElementById('uninstall-host').textContent = result.host;
  uninstallPanel.classList.remove('hidden');
}

function setMode(next) {
  if (busy || next === mode) return;
  mode = next;
  disarm();

  for (const button of modeButtons) button.classList.toggle('is-active', button.dataset.mode === mode);

  const text = MODE_TEXT[mode];
  siteSection.classList.toggle('hidden', mode !== 'deploy');
  modeWarning.classList.toggle('hidden', mode === 'deploy');
  modeWarning.classList.toggle('is-warn', mode === 'update');
  if (mode !== 'deploy') modeWarning.textContent = WARNING_TEXT[mode];

  deployBtn.classList.toggle('is-danger', mode === 'uninstall');
  modeHint.textContent = text.hint;
  formHint.textContent = text.formHint;
  runTitle.textContent = text.title;
  deployBtn.textContent = text.button;

  setStatus('idle', '等待开始');
  resetLog();
  renderSteps(stepsForMode());
  hideResults();
  lastResult = null;
  lastUpdate = null;
}

for (const button of modeButtons) {
  button.addEventListener('click', () => setMode(button.dataset.mode));
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (busy) return;

  const payload = {
    host: document.getElementById('host').value.trim(),
    port: Number(document.getElementById('port').value) || 22,
    username: document.getElementById('username').value.trim() || 'root',
    password: document.getElementById('password').value,
    siteTitle: document.getElementById('siteTitle').value.trim(),
    sitePort: document.getElementById('sitePort').value.trim(),
    sitePackagePath: selectedPackage ? selectedPackage.path : '',
    adminPassword: document.getElementById('adminPassword').value,
  };

  if (!payload.host) {
    appendLog('请先填写服务器 IP 或域名', 'err');
    document.getElementById('host').focus();
    return;
  }
  if (!payload.password) {
    appendLog('请先填写服务器密码', 'err');
    document.getElementById('password').focus();
    return;
  }
  if (mode === 'deploy' && payload.sitePort) {
    const port = Number(payload.sitePort);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      appendLog('网站端口需为 1–65535 之间的整数，或留空自动选择', 'err');
      document.getElementById('sitePort').focus();
      return;
    }
  }

  if (mode === 'uninstall') {
    if (!armed) {
      armUninstall();
      return;
    }
    disarm();
  }

  hideResults();
  resetLog();
  resetSteps();
  setBusy(true);
  setStatus('running', MODE_TEXT[mode].running);

  try {
    if (mode === 'update') {
      const result = await bridge.startUpdate(payload);
      lastUpdate = result;
      showUpdateResult(result);
      setStatus('ok', '更新完成');
    } else if (mode === 'uninstall') {
      const result = await bridge.startUninstall(payload);
      showUninstallResult(result);
      setStatus('ok', '卸载完成');
    } else {
      const result = await bridge.startDeploy(payload);
      lastResult = result;
      showDeployResult(result);
      setStatus('ok', '部署成功');
    }
  } catch (error) {
    appendLog(`✕ ${cleanError(error)}`, 'err');
    setStatus('error', MODE_TEXT[mode].failed);
  } finally {
    setBusy(false);
  }
});

document.getElementById('open-site').addEventListener('click', () => {
  if (lastResult) bridge.openExternal(lastResult.url).catch(() => {});
});

document.getElementById('open-admin').addEventListener('click', () => {
  if (lastResult) bridge.openExternal(lastResult.adminUrl).catch(() => {});
});

document.getElementById('open-updated-site').addEventListener('click', () => {
  if (lastUpdate) bridge.openExternal(lastUpdate.url).catch(() => {});
});

for (const button of document.querySelectorAll('.copy-btn')) {
  button.addEventListener('click', async () => {
    const target = document.getElementById(button.dataset.copyTarget);
    const text = (target.textContent || '').trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      const original = button.textContent;
      button.textContent = '已复制';
      setTimeout(() => {
        button.textContent = original;
      }, 1200);
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  });
}

for (const modal of document.querySelectorAll('.modal')) {
  for (const closer of modal.querySelectorAll('[data-close-modal]')) {
    closer.addEventListener('click', () => modal.classList.add('hidden'));
  }
}

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') hideResults();
});

bridge.onLog(({ line, level }) => appendLog(line, level));
bridge.onStep(({ id, status }) => setStep(id, status));

(async () => {
  try {
    const [deployList, updateList, uninstallList] = await Promise.all([
      bridge.getSteps(),
      bridge.getUpdateSteps(),
      bridge.getUninstallSteps(),
    ]);
    deploySteps = deployList;
    updateSteps = updateList;
    uninstallSteps = uninstallList;
  } catch {
    deploySteps = [];
    updateSteps = [];
    uninstallSteps = [];
  }
  renderSteps(stepsForMode());
  resetLog();
  await loadOfficialPackage();
})();
