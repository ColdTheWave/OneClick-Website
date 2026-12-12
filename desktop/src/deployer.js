'use strict';

const crypto = require('node:crypto');
const path = require('node:path');
const { Client } = require('ssh2');
const sitepackage = require('./sitepackage');

const STEPS = [
  { id: 'connect', title: '连接服务器' },
  { id: 'inspect', title: '检测系统环境' },
  { id: 'node', title: '安装 Node.js' },
  { id: 'upload', title: '上传网站包' },
  { id: 'config', title: '生成站点配置' },
  { id: 'service', title: '配置开机自启' },
  { id: 'verify', title: '启动并验证' },
];

const UNINSTALL_STEPS = [
  { id: 'connect', title: '连接服务器' },
  { id: 'service', title: '停止并移除服务' },
  { id: 'files', title: '删除网站文件' },
  { id: 'verify', title: '清理验证' },
];

const UPDATE_STEPS = [
  { id: 'connect', title: '连接服务器' },
  { id: 'inspect', title: '检测现有网站' },
  { id: 'upload', title: '上传新版本' },
  { id: 'service', title: '重启服务' },
  { id: 'verify', title: '启动并验证' },
];

const REMOTE_APP_DIR = '/opt/webby';
const REMOTE_DATA_DIR = '/var/lib/webby';
const REMOTE_PACKAGE_PATH = '/tmp/webby-site.tar.gz';
const SERVICE_NAME = 'webby';
const RUN_USER = 'webby';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 64).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function generatePassword(length = 12) {
  const alphabet = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < length; i += 1) out += alphabet[crypto.randomInt(alphabet.length)];
  return out;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeOptions(input) {
  const options = input || {};
  const host = String(options.host || '')
    .trim()
    .replace(/^https?:\/\//i, '')
    .replace(/\/.*$/, '');
  if (!host) throw new Error('请填写服务器 IP 或域名');

  const port = Number(options.port) || 22;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('SSH 端口不合法');

  const username = String(options.username || 'root').trim() || 'root';
  const password = String(options.password || '');
  if (!password) throw new Error('请填写服务器密码');

  let sitePort = 0;
  const rawSitePort = String(options.sitePort == null ? '' : options.sitePort).trim();
  if (rawSitePort) {
    sitePort = Number(rawSitePort);
    if (!Number.isInteger(sitePort) || sitePort < 1 || sitePort > 65535) {
      throw new Error('网站端口需为 1–65535 之间的整数，或留空自动选择');
    }
  }

  return {
    host,
    port,
    username,
    password,
    siteTitle: String(options.siteTitle || '').trim(),
    sitePort,
    sitePackagePath: String(options.sitePackagePath || '').trim(),
    adminPassword: String(options.adminPassword || ''),
  };
}

function translateSshError(error, options) {
  const message = String((error && error.message) || error);
  if (/authentication|All configured/i.test(message)) {
    return new Error(`密码或账号不正确，无法登录 ${options.username}@${options.host}`);
  }
  if (/ECONNREFUSED/i.test(message)) {
    return new Error(`服务器拒绝连接（${options.host}:${options.port}），请确认 IP 正确、SSH 服务已开启`);
  }
  if (/ENOTFOUND|EAI_AGAIN/i.test(message)) {
    return new Error(`域名解析失败：${options.host}，请检查地址是否写对`);
  }
  if (/ETIMEDOUT|timed out|timeout/i.test(message)) {
    return new Error('连接服务器超时，请检查服务器是否开机、网络与防火墙设置');
  }
  return new Error(`连接服务器失败：${message}`);
}

function connectRemote(options) {
  return new Promise((resolve, reject) => {
    const conn = new Client();
    let settled = false;

    const fail = (error) => {
      if (settled) return;
      settled = true;
      conn.end();
      reject(translateSshError(error, options));
    };

    conn.on('ready', () => {
      if (settled) return;
      settled = true;
      resolve(conn);
    });
    conn.on('error', fail);
    conn.on('keyboard-interactive', (name, instructions, lang, prompts, finish) => {
      finish(prompts.map(() => options.password));
    });

    conn.connect({
      host: options.host,
      port: options.port,
      username: options.username,
      password: options.password,
      tryKeyboard: true,
      readyTimeout: 20000,
      keepaliveInterval: 15000,
    });
  });
}

function makeLineEmitter(onLine) {
  let buffer = '';
  return {
    push(chunk) {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop();
      for (const line of lines) onLine(line.replace(/\r$/, ''));
    },
    flush() {
      if (buffer.trim()) onLine(buffer.replace(/\r$/, ''));
      buffer = '';
    },
  };
}

function execRemote(conn, command, { onLine, timeoutMs = 10 * 60 * 1000 } = {}) {
  return new Promise((resolve, reject) => {
    conn.exec(command, (error, stream) => {
      if (error) return reject(error);

      let stdout = '';
      let stderr = '';
      let settled = false;
      const outEmitter = makeLineEmitter((line) => onLine && onLine(line, 'out'));
      const errEmitter = makeLineEmitter((line) => onLine && onLine(line, 'err'));

      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try {
          stream.close();
        } catch {
          /* 忽略关闭失败 */
        }
        reject(new Error('命令执行超时，请检查服务器网络后重试'));
      }, timeoutMs);

      stream.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (stdout.length < 200000) stdout += text;
        outEmitter.push(text);
      });
      stream.stderr.on('data', (chunk) => {
        const text = chunk.toString('utf8');
        if (stderr.length < 200000) stderr += text;
        errEmitter.push(text);
      });
      stream.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        outEmitter.flush();
        errEmitter.flush();
        resolve({ code: code == null ? 0 : code, stdout, stderr });
      });
    });
  });
}

function getSftp(conn) {
  return new Promise((resolve, reject) => {
    conn.sftp((error, sftp) => (error ? reject(error) : resolve(sftp)));
  });
}

function sftpMkdirp(sftp, dir) {
  const parts = dir.split('/').filter(Boolean);
  return parts.reduce(
    (promise, part, index) =>
      promise.then(
        () =>
          new Promise((resolve) => {
            const current = `/${parts.slice(0, index + 1).join('/')}`;
            sftp.mkdir(current, { mode: 0o755 }, () => resolve());
          })
      ),
    Promise.resolve()
  );
}

function sftpFastPut(sftp, localPath, remotePath) {
  return new Promise((resolve, reject) => {
    sftp.fastPut(localPath, remotePath, { mode: 0o644 }, (error) => (error ? reject(error) : resolve()));
  });
}

function sftpWriteFile(sftp, remotePath, content, mode = 0o644) {
  return new Promise((resolve, reject) => {
    const stream = sftp.createWriteStream(remotePath, { mode });
    stream.on('error', reject);
    stream.on('close', resolve);
    stream.end(content);
  });
}

/**
 * 真实服务器的会话：SSH 命令执行 + SFTP 上传 / 写文件。
 */
async function createRemoteSession(options) {
  const conn = await connectRemote(options);
  let sftpPromise = null;
  const sftp = () => {
    if (!sftpPromise) sftpPromise = getSftp(conn);
    return sftpPromise;
  };

  return {
    exec: (command, opts) => execRemote(conn, command, opts),
    async upload(localPath, remotePath) {
      const client = await sftp();
      await sftpMkdirp(client, path.posix.dirname(remotePath));
      await sftpFastPut(client, localPath, remotePath);
    },
    async writeFile(remotePath, content, mode = 0o644) {
      const client = await sftp();
      await sftpMkdirp(client, path.posix.dirname(remotePath));
      await sftpWriteFile(client, remotePath, content, mode);
    },
    close() {
      conn.end();
    },
  };
}

async function installSitePackage(remote, sitePackage, run, log) {
  const { manifest } = sitePackage;
  const sizeMb = (sitePackage.bytes / 1024 / 1024).toFixed(2);
  log(`网站包：${sitepackage.displayName(manifest)} v${manifest.version}（${manifest.id}，${sizeMb} MB）`);
  log(`正在上传网站包到服务器 …`);
  await remote.upload(sitePackage.path, REMOTE_PACKAGE_PATH);
  await run(
    `rm -rf ${REMOTE_APP_DIR} && mkdir -p ${REMOTE_APP_DIR} && tar -xzf ${REMOTE_PACKAGE_PATH} -C ${REMOTE_APP_DIR} --no-same-owner && rm -f ${REMOTE_PACKAGE_PATH}`,
    { label: `解压网站包到 ${REMOTE_APP_DIR}`, timeoutMs: 5 * 60 * 1000 }
  );
  log(`✓ 网站包已解压到 ${REMOTE_APP_DIR}`, 'success');
}

function isHealthy(output) {
  return /"ok"\s*:\s*true/i.test(String(output || ''));
}

async function deploy(inputOptions, hooks = {}, sessionFactory = createRemoteSession) {
  const options = normalizeOptions(inputOptions);
  const sitePackage = sitepackage.resolvePackage(options.sitePackagePath);
  const log = (line, level = 'info') => hooks.log && hooks.log(line, level);
  const setStep = (id, status) => hooks.step && hooks.step(id, status);

  let remote = null;
  let currentStep = 'connect';
  const enter = (id) => {
    currentStep = id;
    setStep(id, 'running');
  };
  const done = (id) => setStep(id, 'done');

  async function run(command, { label, silent = false, timeoutMs, allowFailure = false } = {}) {
    if (!silent && label) log(`$ ${label}`, 'cmd');
    const result = await remote.exec(command, {
      timeoutMs,
      onLine: silent
        ? undefined
        : (line, level) => {
            if (!line.trim()) return;
            log(line, level === 'err' ? 'warn' : 'out');
          },
    });

    if (result.code !== 0 && !allowFailure) {
      const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-4).join('\n');
      throw new Error(`${label || '服务器命令'} 执行失败（退出码 ${result.code}）${detail ? `：\n${detail}` : ''}`);
    }
    return result;
  }

  try {
    enter('connect');
    log(`正在连接 ${options.username}@${options.host}:${options.port} …`);
    remote = await sessionFactory(options);
    log('✓ 已连接服务器', 'success');
    done('connect');

    enter('inspect');
    const osRelease = await run('cat /etc/os-release', { silent: true });
    const osId = ((osRelease.stdout.match(/^ID="?([a-z0-9]+)"?/m) || [])[1] || '').toLowerCase();
    const prettyName = ((osRelease.stdout.match(/^PRETTY_NAME="?([^"\n]+)"?/m) || [])[1] || osId).trim();
    if (!['ubuntu', 'debian'].includes(osId)) {
      throw new Error(`暂时只支持 Ubuntu / Debian，当前系统是 ${prettyName || '未知系统'}。建议安装 Ubuntu 22.04 / 24.04 后重试`);
    }
    const uid = (await run('id -u', { silent: true })).stdout.trim();
    if (uid !== '0') throw new Error('请使用 root 账号部署（当前登录的用户不是 root）');
    const archRaw = (await run('uname -m', { silent: true })).stdout.trim();
    const nodeArch = /^(aarch64|arm64)$/.test(archRaw) ? 'linux-arm64' : 'linux-x64';
    log(`✓ 服务器系统：${prettyName}（${archRaw}）`, 'success');
    log(`✓ 将部署网站包：${sitepackage.displayName(sitePackage.manifest)} v${sitePackage.manifest.version}`, 'success');
    done('inspect');

    enter('node');
    await run(
      'if ! command -v curl >/dev/null 2>&1; then export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq curl ca-certificates; fi',
      { label: '确保 curl 可用', timeoutMs: 5 * 60 * 1000 }
    );

    const nodeCheck = await run('command -v node >/dev/null 2>&1 && node -v || echo none', { silent: true });
    const nodeVersion = nodeCheck.stdout.trim();
    const nodeMajor = Number((nodeVersion.match(/^v(\d+)/) || [])[1] || 0);

    if (nodeMajor >= 18) {
      log(`✓ 服务器已有 Node.js ${nodeVersion}，跳过安装`, 'success');
    } else {
      await run(
        'export DEBIAN_FRONTEND=noninteractive; apt-get update -qq && apt-get install -y -qq curl ca-certificates xz-utils libcap2-bin',
        { label: '安装基础工具（curl / xz / libcap2-bin）', timeoutMs: 8 * 60 * 1000 }
      );

      const script = `set -e
cd /tmp
rm -rf webby-node && mkdir webby-node && cd webby-node
curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt -o SHASUMS256.txt
FILE=$(grep -o "node-v[0-9.]*-${nodeArch}.tar.xz" SHASUMS256.txt | head -n 1)
if [ -z "$FILE" ]; then echo "无法确定 Node.js 安装包" >&2; exit 1; fi
curl -fsSL "https://nodejs.org/dist/latest-v22.x/$FILE" -o node.tar.xz
tar -xJf node.tar.xz -C /usr/local --strip-components=1
cd /tmp && rm -rf webby-node
node -v`;

      const installed = await run(script, {
        label: '下载并安装 Node.js 22 LTS',
        timeoutMs: 10 * 60 * 1000,
      });
      const installedVersion = installed.stdout.trim().split('\n').pop();
      log(`✓ 已安装 Node.js ${installedVersion}`, 'success');
    }
    done('node');

    enter('upload');
    await run(
      `id -u ${RUN_USER} >/dev/null 2>&1 || useradd --system --shell /usr/sbin/nologin --home-dir ${REMOTE_APP_DIR} ${RUN_USER}`,
      { silent: true }
    );
    await run(`mkdir -p ${REMOTE_DATA_DIR}/data`, { silent: true });

    await installSitePackage(remote, sitePackage, run, log);
    await run(`chown -R ${RUN_USER}:${RUN_USER} ${REMOTE_APP_DIR} ${REMOTE_DATA_DIR}`, { silent: true });
    log('✓ 网站程序已就绪', 'success');
    done('upload');

    enter('config');
    const configPath = `${REMOTE_DATA_DIR}/config.json`;
    const existingRaw = await run(`if [ -f ${configPath} ]; then cat ${configPath}; fi`, { silent: true });
    let existing = null;
    try {
      existing = existingRaw.stdout.trim() ? JSON.parse(existingRaw.stdout) : null;
    } catch {
      existing = null;
    }

    const portSelection = await (async () => {
      const probe = (candidate) =>
        `node -e "const s=require('net').createServer();s.once('error',()=>process.exit(1));s.listen(${candidate},()=>s.close(()=>process.exit(0)))"`;

      if (options.sitePort) {
        const result = await run(probe(options.sitePort), { silent: true, allowFailure: true });
        if (result.code !== 0) {
          throw new Error(`服务器的 ${options.sitePort} 端口已被占用，请换一个端口，或把「网站端口」留空自动选择`);
        }
        return { port: options.sitePort, reused: false };
      }

      const previousPort = existing ? Number(existing.port) : 0;
      if (previousPort > 0) {
        const result = await run(probe(previousPort), { silent: true, allowFailure: true });
        if (result.code === 0) return { port: previousPort, reused: true };
        log(`⚠ 原端口 ${previousPort} 已被占用，将重新选择一个空闲端口`, 'warn');
      }

      for (const candidate of [80, 8080, 8081]) {
        if (candidate === previousPort) continue;
        const result = await run(probe(candidate), { silent: true, allowFailure: true });
        if (result.code === 0) return { port: candidate, reused: false };
      }
      throw new Error('服务器的 80 / 8080 / 8081 端口都被占用了，请指定一个空闲端口或先释放其中一个');
    })();
    const port = portSelection.port;
    if (options.sitePort) log(`网站将使用指定端口 ${port}`, 'info');
    else if (portSelection.reused) log(`网站将沿用已部署端口 ${port}`, 'info');
    else log(`网站将监听端口 ${port}（自动选择）`, 'info');

    const keepPassword = Boolean(existing && existing.admin && existing.admin.passwordHash);
    const adminPassword = options.adminPassword || (keepPassword ? '' : generatePassword());

    const site = { ...((existing && existing.site) || {}) };
    if (options.siteTitle) site.title = options.siteTitle;

    const config = {
      port,
      sessionSecret: (existing && existing.sessionSecret) || crypto.randomBytes(32).toString('hex'),
      admin: {
        username: 'admin',
        passwordHash: adminPassword ? hashPassword(adminPassword) : existing.admin.passwordHash,
      },
      site,
    };

    await remote.writeFile(`${configPath}.tmp`, JSON.stringify(config, null, 2), 0o600);
    await run(`mv ${configPath}.tmp ${configPath} && chown ${RUN_USER}:${RUN_USER} ${configPath} && chmod 600 ${configPath}`, {
      silent: true,
    });
    log('✓ 站点配置已写入（管理员账号 admin）', 'success');
    done('config');

    enter('service');
    const nodePath = (await run('readlink -f "$(command -v node)"', { silent: true })).stdout.trim();
    if (!nodePath) throw new Error('服务器上找不到 node 可执行文件');

    let serviceUser = RUN_USER;
    if (port < 1024) {
      const capResult = await run(`setcap 'cap_net_bind_service=+ep' '${nodePath}'`, {
        silent: true,
        allowFailure: true,
      });
      if (capResult.code !== 0) {
        serviceUser = 'root';
        log('⚠ 无法为 node 授予绑定低端口的权限，服务将使用 root 运行', 'warn');
      }
    }

    const unit = `[Unit]
Description=Webby Personal Site
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=${serviceUser}
WorkingDirectory=${REMOTE_APP_DIR}
ExecStart=${nodePath} ${REMOTE_APP_DIR}/${sitePackage.manifest.entry}
Environment=NODE_ENV=production
Environment=WEBAPP_CONFIG=${REMOTE_DATA_DIR}/config.json
Environment=WEBAPP_DATA=${REMOTE_DATA_DIR}/data
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
`;

    await remote.writeFile(`/etc/systemd/system/${SERVICE_NAME}.service`, unit, 0o644);
    await run(
      `systemctl daemon-reload && systemctl enable ${SERVICE_NAME} >/dev/null 2>&1 && systemctl restart ${SERVICE_NAME}`,
      { label: `systemctl enable --now ${SERVICE_NAME}` }
    );
    log('✓ 已设置为开机自启', 'success');
    done('service');

    enter('verify');
    let healthy = false;
    let lastOutput = '';
    const healthPath = sitePackage.manifest.healthPath;
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const res = await run(`curl -fsS --max-time 3 http://127.0.0.1:${port}${healthPath}`, {
        silent: true,
        allowFailure: true,
      });
      lastOutput = (res.stdout || '').trim();
      if (res.code === 0 && isHealthy(lastOutput)) {
        healthy = true;
        break;
      }
      await sleep(800);
    }

    if (!healthy) {
      const logs = await run(
        `systemctl status ${SERVICE_NAME} --no-pager -l | tail -n 15; echo '--- journal ---'; journalctl -u ${SERVICE_NAME} -n 30 --no-pager`,
        { silent: true, allowFailure: true }
      );
      if (logs.stdout.trim()) log(logs.stdout.trim(), 'warn');
      throw new Error(`网站启动失败（健康检查返回 ${lastOutput || '无响应'}），请查看上方的服务器日志`);
    }

    const ufw = await run('ufw status 2>/dev/null', { silent: true, allowFailure: true });
    if (/Status:\s*active/i.test(ufw.stdout)) {
      const allowed = new RegExp(`(^|\\n)${port}/tcp`, 'i').test(ufw.stdout);
      if (!allowed) {
        await run(`ufw allow ${port}/tcp`, { silent: true, allowFailure: true });
        log(`✓ 已在防火墙（ufw）放行 ${port}/tcp`, 'success');
      }
    }

    log('✓ 网站已成功启动', 'success');
    done('verify');

    const baseUrl = port === 80 ? `http://${options.host}` : `http://${options.host}:${port}`;
    log('', 'info');
    log(`🎉 部署完成，网站地址：${baseUrl}`, 'success');
    log(`后台地址：${baseUrl}/admin（账号 admin）`, 'success');
    if (adminPassword) log(`管理员密码：${adminPassword}`, 'success');
    else log('管理员密码：沿用上次设置的密码', 'success');
    if (port !== 80) {
      log(`⚠ 请确认云服务器控制台安全组已放行 ${port} 端口，否则外网可能访问不了`, 'warn');
    }

    return {
      url: baseUrl,
      adminUrl: `${baseUrl}${sitePackage.manifest.adminPath}`,
      username: 'admin',
      password: adminPassword,
      port,
      host: options.host,
      package: {
        id: sitePackage.manifest.id,
        name: sitePackage.manifest.name,
        label: sitepackage.displayName(sitePackage.manifest),
        version: sitePackage.manifest.version,
      },
    };
  } catch (error) {
    setStep(currentStep, 'error');
    throw error;
  } finally {
    if (remote) remote.close();
  }
}

/**
 * 一键卸载：停止并移除 systemd 服务，删除代码与数据目录。
 */
async function uninstall(inputOptions, hooks = {}, sessionFactory = createRemoteSession) {
  const options = normalizeOptions(inputOptions);
  const log = (line, level = 'info') => hooks.log && hooks.log(line, level);
  const setStep = (id, status) => hooks.step && hooks.step(id, status);

  let remote = null;
  let currentStep = 'connect';
  const enter = (id) => {
    currentStep = id;
    setStep(id, 'running');
  };
  const done = (id) => setStep(id, 'done');

  async function run(command, { label, silent = false, timeoutMs = 120000, allowFailure = false } = {}) {
    if (!silent && label) log(`$ ${label}`, 'cmd');
    const result = await remote.exec(command, {
      timeoutMs,
      onLine: silent
        ? undefined
        : (line, level) => {
            if (line.trim()) log(line, level === 'err' ? 'warn' : 'out');
          },
    });
    if (result.code !== 0 && !allowFailure) {
      const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-3).join('\n');
      throw new Error(`${label || '服务器命令'} 执行失败（退出码 ${result.code}）${detail ? `：\n${detail}` : ''}`);
    }
    return result;
  }

  try {
    enter('connect');
    log(`正在连接 ${options.username}@${options.host}:${options.port} …`);
    remote = await sessionFactory(options);
    const uid = (await run('id -u', { silent: true })).stdout.trim();
    if (uid !== '0') throw new Error('请使用 root 账号卸载（当前登录的用户不是 root）');
    log('✓ 已连接服务器', 'success');
    done('connect');

    enter('service');
    await run(
      'systemctl stop webby 2>/dev/null; systemctl disable webby 2>/dev/null; rm -f /etc/systemd/system/webby.service; systemctl daemon-reload; echo service-removed',
      { label: '停止并移除 webby 服务', allowFailure: true }
    );
    log('✓ 已停止服务并移除开机自启', 'success');
    done('service');

    enter('files');
    const exists = await run('if [ -e /opt/webby ] || [ -e /var/lib/webby ]; then echo FOUND; else echo NONE; fi', {
      silent: true,
    });
    if (exists.stdout.trim() === 'NONE') {
      log('⚠ 服务器上没有发现已部署的网站，继续执行清理', 'warn');
    }
    await run(
      'rm -rf /opt/webby /var/lib/webby; if id -u webby >/dev/null 2>&1; then userdel webby >/dev/null 2>&1 || true; fi; echo files-removed',
      { label: '删除网站文件与数据', timeoutMs: 300000 }
    );
    log('✓ 已删除 /opt/webby 与 /var/lib/webby', 'success');
    done('files');

    enter('verify');
    const check = await run('if [ -e /opt/webby ] || [ -e /var/lib/webby ]; then echo EXISTS; else echo CLEAN; fi', {
      silent: true,
    });
    const active = await run('systemctl is-active webby 2>/dev/null || true', { silent: true, allowFailure: true });
    if (check.stdout.trim() !== 'CLEAN') {
      throw new Error('网站文件仍然存在，请登录服务器检查 /opt/webby 与 /var/lib/webby');
    }
    if (active.stdout.trim() === 'active') {
      throw new Error('webby 服务仍在运行，请登录服务器执行 systemctl status webby 检查');
    }
    log('✓ 已确认服务停止、文件清理完成', 'success');
    done('verify');

    log('', 'info');
    log(`🎉 已从 ${options.host} 卸载网站`, 'success');
    log('如需重新部署，切换回「一键部署」再执行即可。', 'info');

    return { host: options.host, removed: true };
  } catch (error) {
    setStep(currentStep, 'error');
    throw error;
  } finally {
    if (remote) remote.close();
  }
}

/**
 * 一键更新：只替换 /opt/webby 下的程序文件并重启服务，保留 /var/lib/webby 数据。
 */
async function update(inputOptions, hooks = {}, sessionFactory = createRemoteSession) {
  const options = normalizeOptions(inputOptions);
  const sitePackage = sitepackage.resolvePackage('');
  const log = (line, level = 'info') => hooks.log && hooks.log(line, level);
  const setStep = (id, status) => hooks.step && hooks.step(id, status);

  let remote = null;
  let currentStep = 'connect';
  const enter = (id) => {
    currentStep = id;
    setStep(id, 'running');
  };
  const done = (id) => setStep(id, 'done');

  async function run(command, { label, silent = false, timeoutMs = 180000, allowFailure = false } = {}) {
    if (!silent && label) log(`$ ${label}`, 'cmd');
    const result = await remote.exec(command, {
      timeoutMs,
      onLine: silent
        ? undefined
        : (line, level) => {
            if (line.trim()) log(line, level === 'err' ? 'warn' : 'out');
          },
    });
    if (result.code !== 0 && !allowFailure) {
      const detail = (result.stderr || result.stdout || '').trim().split('\n').slice(-3).join('\n');
      throw new Error(`${label || '服务器命令'} 执行失败（退出码 ${result.code}）${detail ? `：\n${detail}` : ''}`);
    }
    return result;
  }

  try {
    enter('connect');
    log(`正在连接 ${options.username}@${options.host}:${options.port} …`);
    remote = await sessionFactory(options);
    const uid = (await run('id -u', { silent: true })).stdout.trim();
    if (uid !== '0') throw new Error('请使用 root 账号更新（当前登录的用户不是 root）');
    log('✓ 已连接服务器', 'success');
    done('connect');

    enter('inspect');
    const state = await run(
      'if [ -d /opt/webby ] && [ -f /etc/systemd/system/webby.service ]; then echo OK; else echo MISSING; fi',
      { silent: true }
    );
    if (state.stdout.trim() !== 'OK') {
      throw new Error('服务器上没有检测到已部署的网站，请先使用「一键部署」');
    }

    const nodeCheck = await run('command -v node >/dev/null 2>&1 && echo YES || echo NO', { silent: true });
    if (nodeCheck.stdout.trim() !== 'YES') {
      throw new Error('服务器上的 Node.js 不可用，请重新使用「一键部署」');
    }

    const configRaw = await run(`if [ -f ${REMOTE_DATA_DIR}/config.json ]; then cat ${REMOTE_DATA_DIR}/config.json; fi`, {
      silent: true,
    });
    let port = 80;
    let entry = 'admin';
    try {
      const existing = JSON.parse(configRaw.stdout);
      port = Number(existing.port) || 80;
      entry = (existing.admin && existing.admin.entry) || 'admin';
    } catch {
      /* 配置读取失败时使用默认端口 */
    }

    const installedRaw = await run(
      `if [ -f ${REMOTE_APP_DIR}/webby-site.json ]; then cat ${REMOTE_APP_DIR}/webby-site.json; fi`,
      { silent: true, allowFailure: true }
    );
    let installed = null;
    try {
      installed = installedRaw.stdout.trim() ? JSON.parse(installedRaw.stdout) : null;
    } catch {
      installed = null;
    }

    if (installed && installed.id && installed.id !== sitePackage.manifest.id) {
      throw new Error(
        `当前网站来自第三方网站包「${installed.name || installed.id}」，一键更新仅支持官方「网站包」。请用该网站包重新部署，或联系包作者获取更新。`
      );
    }

    let currentVersion = installed && installed.version ? String(installed.version) : '';
    if (!currentVersion) {
      const legacyRaw = await run(`if [ -f ${REMOTE_APP_DIR}/package.json ]; then cat ${REMOTE_APP_DIR}/package.json; fi`, {
        silent: true,
        allowFailure: true,
      });
      try {
        currentVersion = JSON.parse(legacyRaw.stdout).version || '未知';
      } catch {
        currentVersion = '未知';
      }
    }

    if (installed) {
      const installedLabel =
        installed.id === sitePackage.manifest.id
          ? sitepackage.displayName(sitePackage.manifest)
          : installed.name || installed.id;
      log(
        `✓ 检测到网站包 ${installedLabel} v${currentVersion}，将更新到 ${sitepackage.displayName(sitePackage.manifest)} v${sitePackage.manifest.version}`,
        'success'
      );
    } else {
      log(
        `✓ 检测到旧版官方站点（当前 v${currentVersion}，无网站包信息），将按${sitepackage.displayName(sitePackage.manifest)}更新到 v${sitePackage.manifest.version}`,
        'success'
      );
    }
    log(`✓ 现有网站端口 ${port}，文章、图片、视频、文件与配置会保留`, 'success');
    done('inspect');

    enter('upload');
    await installSitePackage(remote, sitePackage, run, log);
    await run(
      `if id -u ${RUN_USER} >/dev/null 2>&1; then chown -R ${RUN_USER}:${RUN_USER} ${REMOTE_APP_DIR}; fi`,
      { silent: true }
    );
    log('✓ 新版本网站包已替换', 'success');
    done('upload');

    enter('service');
    await run(`systemctl restart ${SERVICE_NAME}`, { label: `systemctl restart ${SERVICE_NAME}` });
    log('✓ 服务已重启', 'success');
    done('service');

    enter('verify');
    let healthy = false;
    let lastOutput = '';
    const healthPath = sitePackage.manifest.healthPath;
    for (let attempt = 0; attempt < 15; attempt += 1) {
      const res = await run(`curl -fsS --max-time 3 http://127.0.0.1:${port}${healthPath}`, {
        silent: true,
        allowFailure: true,
      });
      lastOutput = (res.stdout || '').trim();
      if (res.code === 0 && isHealthy(lastOutput)) {
        healthy = true;
        break;
      }
      await sleep(800);
    }

    if (!healthy) {
      const logs = await run(
        `systemctl status ${SERVICE_NAME} --no-pager -l | tail -n 15; echo '--- journal ---'; journalctl -u ${SERVICE_NAME} -n 30 --no-pager`,
        { silent: true, allowFailure: true }
      );
      if (logs.stdout.trim()) log(logs.stdout.trim(), 'warn');
      throw new Error(`更新后网站启动失败（健康检查返回 ${lastOutput || '无响应'}），请查看上方的服务器日志`);
    }

    log('✓ 网站已恢复正常', 'success');
    done('verify');

    const baseUrl = port === 80 ? `http://${options.host}` : `http://${options.host}:${port}`;
    log('', 'info');
    log(`🎉 更新完成：${baseUrl}`, 'success');
    log('文章、图片、音频、文件与站点配置均已保留。', 'success');
    log('如页面没有变化，请强制刷新浏览器缓存（Ctrl/Cmd + Shift + R）。', 'info');

    return {
      url: baseUrl,
      adminUrl: `${baseUrl}/${entry}`,
      port,
      host: options.host,
      package: {
        id: sitePackage.manifest.id,
        name: sitePackage.manifest.name,
        label: sitepackage.displayName(sitePackage.manifest),
        version: sitePackage.manifest.version,
      },
    };
  } catch (error) {
    setStep(currentStep, 'error');
    throw error;
  } finally {
    if (remote) remote.close();
  }
}

module.exports = { STEPS, UNINSTALL_STEPS, UPDATE_STEPS, deploy, uninstall, update };
