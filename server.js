// server.js — Proxy بسيط على Render.com
// يتجاوز حجب jdwel.com لأن Render لا يُكتشف مثل Cloudflare

const https = require('https');
const http = require('http');
const url = require('url');

const PORT = process.env.PORT || 3000;

const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'ar,fr;q=0.9,en;q=0.8',
  'Accept-Encoding': 'identity',
  'Referer': 'https://www.google.com/',
  'Cache-Control': 'no-cache',
  'Upgrade-Insecure-Requests': '1',
  'Connection': 'keep-alive',
};

const server = http.createServer((req, res) => {
  // CORS
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');

  if (req.method === 'OPTIONS') {
    res.writeHead(200);
    res.end();
    return;
  }

  // health check
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200);
    res.end(JSON.stringify({ status: 'ok', service: 'jdwel-proxy' }));
    return;
  }

  const parsed = url.parse(req.url, true);
  const targetUrl = parsed.query.url;

  if (!targetUrl) {
    res.writeHead(400);
    res.end(JSON.stringify({ error: 'missing url param' }));
    return;
  }

  let target;
  try {
    target = new URL(targetUrl);
  } catch {
    res.writeHead(400);
    res.end(JSON.stringify({ error: 'invalid url' }));
    return;
  }

  if (!target.hostname.includes('jdwel.com')) {
    res.writeHead(403);
    res.end(JSON.stringify({ error: 'domain not allowed' }));
    return;
  }

  const options = {
    hostname: target.hostname,
    path: target.pathname + (target.search || ''),
    method: 'GET',
    headers: { ...BROWSER_HEADERS, 'Host': target.hostname },
    timeout: 15000,
  };

  const proto = target.protocol === 'https:' ? https : http;

  const proxyReq = proto.request(options, (proxyRes) => {
    // تتبع redirects يدوياً
    if ([301, 302, 303, 307, 308].includes(proxyRes.statusCode)) {
      const location = proxyRes.headers['location'];
      if (location) {
        // إعادة المحاولة مع الرابط الجديد — بشكل بسيط
        res.writeHead(200);
        res.end(JSON.stringify({ error: `redirect to ${location}` }));
        return;
      }
    }

    if (proxyRes.statusCode !== 200) {
      res.writeHead(proxyRes.statusCode);
      res.end(JSON.stringify({ error: `HTTP ${proxyRes.statusCode}`, status: proxyRes.statusCode }));
      return;
    }

    let data = '';
    proxyRes.setEncoding('utf8');
    proxyRes.on('data', chunk => data += chunk);
    proxyRes.on('end', () => {
      res.writeHead(200);
      res.end(JSON.stringify({ contents: data }));
    });
  });

  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    res.writeHead(504);
    res.end(JSON.stringify({ error: 'timeout' }));
  });

  proxyReq.on('error', (err) => {
    res.writeHead(500);
    res.end(JSON.stringify({ error: err.message }));
  });

  proxyReq.end();
});

server.listen(PORT, () => {
  console.log(`✅ Proxy يعمل على البورت ${PORT}`);
});
