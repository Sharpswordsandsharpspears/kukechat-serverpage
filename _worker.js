/**
 * Cloudflare Pages 边缘函数（高级模式）
 *
 * 作用：
 * 1. /api/status 反向代理 GitHub 上的最新快照，边缘缓存 60 秒
 *    —— 页面本身不用重新构建就能拿到新数据；国内访问 raw.githubusercontent 会被墙，
 *       走这里就是「访客 → Cloudflare 边缘 → GitHub」，国内可以正常访问。
 * 2. 其余请求交给静态资源（index.html / _headers 等）。
 *
 * 注意：仓库根目录（也就是 serverpages/ 的内容）必须作为 Pages 的「输出目录」。
 */
const RAW_URL =
  'https://raw.githubusercontent.com/Sharpswordsandsharpspears/kukechat-serverpage/main/data/server.json';

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/status') {
      const headers = {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
        // 浏览器端再缓存 30 秒，边缘 60 秒：最多约 1.5 分钟延迟
        'cache-control': 'public, max-age=30',
      };
      try {
        const res = await fetch(RAW_URL, {
          cf: { cacheTtl: 60, cacheEverything: true },
          headers: { 'user-agent': 'kukechat-serverpage-worker' },
        });
        if (!res.ok) throw new Error(`raw ${res.status}`);
        return new Response(res.body, { headers });
      } catch (err) {
        // 拉不到就退回仓库里上一次构建时留下的副本，至少页面不是空白
        try {
          const fallback = await env.ASSETS.fetch(new URL('/data/server.json', url));
          return new Response(fallback.body, {
            headers: { ...headers, 'x-data-source': 'fallback', 'cache-control': 'public, max-age=10' },
          });
        } catch {
          return new Response(JSON.stringify({ error: String(err && err.message) }), {
            status: 502,
            headers: { ...headers, 'cache-control': 'no-store' },
          });
        }
      }
    }

    return env.ASSETS.fetch(request);
  },
};
