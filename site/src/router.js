'use strict';

/**
 * 极简路由：支持 /posts/:id 这样的参数，按注册顺序匹配。
 */
function createRouter() {
  const routes = [];

  function add(method, pattern, handler) {
    const keys = [];
    const source = pattern
      .replace(/[.+*?^${}()|[\]\\]/g, '\\$&')
      .replace(/\\?:([A-Za-z0-9_]+)/g, (_, key) => {
        keys.push(key);
        return '([^/]+)';
      });
    routes.push({ method, regex: new RegExp(`^${source}$`), keys, handler });
  }

  return {
    get(pattern, handler) {
      add('GET', pattern, handler);
    },
    post(pattern, handler) {
      add('POST', pattern, handler);
    },
    match(method, pathname) {
      for (const route of routes) {
        if (route.method !== method) continue;
        const result = route.regex.exec(pathname);
        if (!result) continue;
        const params = {};
        route.keys.forEach((key, index) => {
          params[key] = decodeURIComponent(result[index + 1]);
        });
        return { handler: route.handler, params };
      }
      return null;
    },
  };
}

module.exports = { createRouter };
