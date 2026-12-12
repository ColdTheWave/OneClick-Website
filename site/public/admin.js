'use strict';

/* 后台交互：图片压缩上传、音频读取、主题卡片选中 */

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const MAX_VIDEO_BYTES = 80 * 1024 * 1024;
const MAX_IMAGES = 9;

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('读取文件失败'));
    reader.readAsDataURL(file);
  });
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('图片读取失败'));
    image.src = src;
  });
}

async function compressImage(file, maxSide = 1600, quality = 0.85) {
  if (file.type === 'image/gif') return readFileAsDataUrl(file);

  const original = await readFileAsDataUrl(file);
  try {
    const image = await loadImage(original);
    const scale = Math.min(1, maxSide / Math.max(image.width, image.height));
    if (scale >= 1 && file.size < 1.2 * 1024 * 1024) return original;

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } catch {
    return original;
  }
}

function makeHidden(name, value) {
  const input = document.createElement('input');
  input.type = 'hidden';
  input.name = name;
  input.value = value;
  return input;
}

function setupMediaField(field) {
  const fileInput = field.querySelector('input[type="file"]');
  const hidden = field.querySelector('input[type="hidden"]');
  const preview = field.querySelector('[data-preview]');
  if (!fileInput || !preview) return;

  const kind = field.dataset.kind;
  const fieldName = (hidden && hidden.name) || fileInput.dataset.name;
  let selectedCount =
    preview.querySelectorAll('.preview-thumb').length + field.querySelectorAll('.media-existing img').length;

  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files || []);
    if (!files.length) return;
    fileInput.value = '';

    if (kind === 'audio') {
      const file = files[0];
      if (file.size > MAX_AUDIO_BYTES) {
        window.alert('音频文件超过 25MB，请压缩后再上传');
        return;
      }
      if (!hidden) return;
      hidden.value = await readFileAsDataUrl(file);
      preview.textContent = '';
      const audio = document.createElement('audio');
      audio.controls = true;
      audio.preload = 'metadata';
      audio.src = hidden.value;
      preview.appendChild(audio);
      return;
    }

    if (kind === 'video') {
      const file = files[0];
      if (file.size > MAX_VIDEO_BYTES) {
        window.alert('视频超过 80MB，请压缩后再上传');
        return;
      }
      if (!hidden) return;
      hidden.value = await readFileAsDataUrl(file);
      const nameInput = field.querySelector('input[type="hidden"][name$="__filename"]');
      if (nameInput) nameInput.value = file.name;
      preview.textContent = '';
      const video = document.createElement('video');
      video.controls = true;
      video.preload = 'metadata';
      video.src = hidden.value;
      video.className = 'preview-video';
      preview.appendChild(video);
      return;
    }

    if (kind === 'file') {
      const file = files[0];
      if (file.size > 40 * 1024 * 1024) {
        window.alert('文件超过 40MB，请压缩后再上传');
        return;
      }
      if (!hidden) return;
      hidden.value = await readFileAsDataUrl(file);
      const nameInput = field.querySelector('input[type="hidden"][name$="__filename"]');
      if (nameInput) nameInput.value = file.name;
      preview.textContent = '';
      const label = document.createElement('span');
      label.className = 'preview-file';
      label.textContent = `${file.name} · ${(file.size / 1024 / 1024).toFixed(2)} MB`;
      preview.appendChild(label);
      return;
    }

    if (kind === 'image') {
      if (!hidden) return;
      hidden.value = await compressImage(files[0]);
      preview.textContent = '';
      const wrapper = document.createElement('div');
      wrapper.className = 'preview-thumb';
      const image = document.createElement('img');
      image.src = hidden.value;
      image.alt = '';
      wrapper.appendChild(image);
      preview.appendChild(wrapper);
      return;
    }

    if (kind === 'images') {
      if (!fieldName) return;
      for (const file of files) {
        if (selectedCount >= MAX_IMAGES) {
          window.alert(`最多只能放 ${MAX_IMAGES} 张图片`);
          break;
        }
        const dataUrl = await compressImage(file);
        const hiddenInput = makeHidden(fieldName, dataUrl);

        const wrapper = document.createElement('div');
        wrapper.className = 'preview-thumb';
        const image = document.createElement('img');
        image.src = dataUrl;
        image.alt = '';
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.textContent = '×';
        remove.setAttribute('aria-label', '移除这张图');
        remove.addEventListener('click', () => {
          hiddenInput.remove();
          wrapper.remove();
          selectedCount -= 1;
        });

        wrapper.append(image, remove);
        field.appendChild(hiddenInput);
        preview.appendChild(wrapper);
        selectedCount += 1;
      }
    }
  });
}

document.querySelectorAll('[data-media-field]').forEach(setupMediaField);

const themeCards = Array.from(document.querySelectorAll('[data-theme-card]'));
for (const card of themeCards) {
  const input = card.querySelector('input[type="radio"]');
  if (!input) continue;
  input.addEventListener('change', () => {
    for (const item of themeCards) item.classList.toggle('is-active', item === card);
  });
}

const importBox = document.querySelector('[data-import-url]');
if (importBox) {
  const fileInput = document.getElementById('backup-file');
  const button = document.getElementById('backup-import-btn');
  const status = document.getElementById('backup-status');

  button.addEventListener('click', async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) {
      status.textContent = '请先选择一个备份文件（.json）';
      return;
    }
    if (!window.confirm('导入会覆盖当前全部内容、图片、文件与站点设置，且不可撤销。确定继续吗？')) return;

    button.disabled = true;
    status.textContent = '正在导入，请勿关闭页面…';
    try {
      const text = await file.text();
      const response = await fetch(importBox.dataset.importUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: text,
      });
      const result = await response.json().catch(() => ({ ok: false, error: '服务器返回格式错误' }));
      if (!response.ok || !result.ok) throw new Error(result.error || '导入失败');
      const target = importBox.dataset.importUrl.replace(/\/import$/, '');
      window.location.href = `${target}?ok=${encodeURIComponent('备份已导入')}`;
    } catch (error) {
      status.textContent = `导入失败：${error.message}`;
      button.disabled = false;
    }
  });
}
