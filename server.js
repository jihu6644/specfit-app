'use strict';

// 로컬 실행용 서버. 배포(Vercel)에서는 api/ 폴더의 함수를 사용한다.
// 실행: $env:PICKLE_API_KEY="..."; npm start  ->  http://localhost:3000

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const analyzeHandler = require('./api/analyze');
const githubHandler = require('./api/github-import');

const PORT = Number(process.env.PORT) || 3000;

// Node 기본 응답 객체를 서버리스 스타일 핸들러가 쓸 수 있도록 헬퍼를 붙인다.
function adapt(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch (err) {
      if (!res.headersSent) {
        res.statusCode = 500;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ error: err.message }));
      }
    }
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && url.pathname === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    return res.end(html);
  }

  if (url.pathname === '/api/analyze') return adapt(analyzeHandler)(req, res);
  if (url.pathname === '/api/github-import') return adapt(githubHandler)(req, res);

  res.statusCode = 404;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify({ error: 'Not found' }));
});

server.listen(PORT, () => {
  console.log(`SpecFit running at http://localhost:${PORT}`);
});
