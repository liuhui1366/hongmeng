import { readFile } from 'node:fs/promises';

function requireObject(value, name) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(name + ' 必须是对象');
  }
}

function integer(value, name, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new Error(name + ' 必须是 ' + min + ' 至 ' + max + ' 的整数');
  }
}

export function validateConcurrency(value) {
  integer(value, 'concurrency', 1, 4);
}

export function validateConfig(input) {
  requireObject(input, '配置');
  const { defaults = {}, scenarios, config = {}, concurrency = 1 } = input;
  validateConcurrency(concurrency);
  requireObject(defaults, 'defaults');
  requireObject(config, 'config');
  for (const [id, options] of Object.entries(config)) {
    requireObject(options, id);
    if ('enabled' in options && typeof options.enabled !== 'boolean') throw new Error(id + '.enabled 应为布尔值');
  }
  if (!Array.isArray(scenarios) || !scenarios.length) throw new Error('请至少配置一个场景');
  const ids = new Set();
  const normalized = scenarios.map((item, index) => {
    requireObject(item, 'scenarios[' + index + ']');
    const { id } = item;
    // IDs are also filenames on Windows.
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id)
      || /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(id) || ids.has(id.toLowerCase())) {
      throw new Error('场景 id 缺失、重复或不能用于文件名，第 ' + (index + 1) + ' 项');
    }
    ids.add(id.toLowerCase());
    if (!(item.selectors ?? defaults.selectors ?? item.waitFor ?? defaults.waitFor)) {
      throw new Error(id + ' 至少要指定 selectors 或 waitFor');
    }
    const scene = {
      waitFor: 'body', timeoutMs: 10000, stableMs: 180,
      scroll: { x: 0, y: 0 }, deviceScaleFactor: 1, ...defaults, ...item
    };
    scene.selectors ??= scene.waitFor;
    const { url, viewport, scroll, deviceScaleFactor, timeoutMs, stableMs } = scene;
    for (const key of ['url', 'waitFor', 'selectors']) {
      if (typeof scene[key] !== 'string' || !scene[key].trim()) throw new Error(id + '.' + key + ' 不能为空');
    }
    if (url !== url.trim() || /[\r\n\t]/.test(url) ||
      (/^(?:[a-z][\w+.-]*:|[\\/])/i.test(url) && !/^https?:\/\//i.test(url))) {
      throw new Error(id + ' 的 url 仅支持相对路径和 HTTP(S) 地址');
    }
    if (/^https?:/i.test(url)) {
      const parsed = new URL(url);
      if (parsed.username || parsed.password) throw new Error(id + ' 的 url 不应包含账号或密码');
    }
    requireObject(viewport, id + '.viewport');
    requireObject(scroll, id + '.scroll');
    for (const key of ['width', 'height']) integer(viewport[key], id + '.' + key, 1, 8192);
    for (const axis of ['x', 'y']) integer(scroll[axis], id + '.scroll.' + axis, 0, 10000000);
    integer(timeoutMs, id + '.timeoutMs', 1, 300000);
    integer(stableMs, id + '.stableMs', 1, timeoutMs - 1);
    if (!Number.isFinite(deviceScaleFactor) || deviceScaleFactor < 0.5 || deviceScaleFactor > 4) {
      throw new Error(id + '.deviceScaleFactor 应在 0.5 到 4 之间');
    }
    return scene;
  });
  return { scenarios: normalized, config, concurrency };
}

export async function loadConfig(configPath) {
  const json = (await readFile(configPath, 'utf8')).replace(/^\uFEFF/, '');
  return validateConfig(JSON.parse(json));
}
