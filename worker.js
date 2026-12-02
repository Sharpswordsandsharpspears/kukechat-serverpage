/**
 * Cloudflare Worker：静态页面 + 数据接口
 *
 * 部署形态：Workers（静态资源模式），wrangler.jsonc 里 main 指向本文件，
 * assets.directory 指向仓库根目录（也就是本文件所在目录）。
 *
 * 路由：
 *   /api/status  → 去 GitHub 取机器人写上去的最新快照，边缘缓存 60 秒
 *                  （访客在国内直连 raw.githubusercontent.com 常常打不开，
 *                    走这里就是「访客 → Cloudflare 边缘 → GitHub」，国内可正常访问）
 *   其余路径     → 交给静态资源（index.html / data/server.json 等）
 *
 * 注意：/api/status 没有对应的静态文件，所以必然会落到本 Worker 处理。
 */
const RAW_URL =
  'https://raw.githubusercontent.com/Sharpswordsandsharpspears/kukechat-serverpage/main/data/server.json';

/** 每 60 秒换一个 cache key，避免 Fastly 把旧快照缓存太久 */
function bust() {
  return Math.floor(Date.now() / 60000);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/status') {
      const headers = {
        'content-type': 'application/json; charset=utf-8',
        'access-control-allow-origin': '*',
        'cache-control': 'public, max-age=30',
      };
      try {
        const res = await fetch(`${RAW_URL}?v=${bust()}`, {
          cf: { cacheTtl: 60, cacheEverything: true },
          headers: { 'user-agent': 'kukechat-serverpage-worker' },
        });
        if (!res.ok) throw new Error(`raw ${res.status}`);
        return new Response(res.body, { headers });
      } catch (err) {
        // 拉不到就退回仓库里上一次构建留下的副本，至少页面不是空白
        try {
          const fallback = await env.ASSETS.fetch(new URL('/data/server.json', url));
          const body = await fallback.text();
          return new Response(body, {
            headers: { ...headers, 'x-data-source': 'fallback', 'cache-control': 'public, max-age=10' },
          });
        } catch {
          return new Response(JSON.stringify({ error: String((err && err.message) || err) }), {
            status: 502,
            headers: { ...headers, 'cache-control': 'no-store' },
          });
        }
      }
    }

    return env.ASSETS.fetch(request);
  },
};
