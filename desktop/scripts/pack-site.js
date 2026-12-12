'use strict';

const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const desktopDir = path.join(__dirname, '..');
const projectRoot = path.join(desktopDir, '..');
const siteDir = path.join(projectRoot, 'site');
const outFile = path.join(desktopDir, 'resources', 'site-package.tar.gz');

function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

const sitePackageJson = readJson(path.join(siteDir, 'package.json'));
const manifestPath = path.join(siteDir, 'webby-site.json');
const manifest = readJson(manifestPath);
manifest.version = sitePackageJson.version;

const staging = fs.mkdtempSync(path.join(os.tmpdir(), 'webby-site-'));
const stagingSite = path.join(staging, 'site');

try {
  fs.cpSync(siteDir, stagingSite, { recursive: true });
  for (const skip of ['data', 'node_modules', '.git', '.DS_Store', 'config.json']) {
    fs.rmSync(path.join(stagingSite, skip), { recursive: true, force: true });
  }
  fs.writeFileSync(path.join(stagingSite, 'webby-site.json'), `${JSON.stringify(manifest, null, 2)}\n`);

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.rmSync(outFile, { force: true });
  execFileSync('tar', ['-czf', outFile, '-C', stagingSite, '.'], { stdio: 'inherit' });

  const size = fs.statSync(outFile).size;
  const label = manifest.id === 'webby-official' ? '内置网站包' : manifest.name;
  console.log(
    `已生成网站包：${path.relative(projectRoot, outFile)}（${label} v${manifest.version}，${(size / 1024 / 1024).toFixed(2)} MB）`
  );
} finally {
  fs.rmSync(staging, { recursive: true, force: true });
}
