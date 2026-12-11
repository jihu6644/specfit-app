'use strict';

// 로컬 서버: API 키는 서버 환경변수에만 두고, 브라우저에는 노출하지 않는다.
// 실행: set PICKLE_API_KEY=... && node server.js  ->  http://localhost:3000

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { runNotice, runDiagnose, runDraft } = require('./agents');
const { computeScore, applyEvidenceRule, snapMajor } = require('./score');
const { GithubImportError, parseRepoUrl, fetchRepoSummary, buildProfileText } = require('./github');

const PORT = Number(process.env.PORT) || 3000;
const MAX_BODY = 200 * 1024;

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type });
  res.end(typeof body === 'string' ? body : JSON.stringify(body));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new Error('요청이 너무 큽니다.'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

// 1) 공고 구조화 -> 2) 판정 + 코드 점수 계산 -> 3) 초안 작성
async function analyze({ noticeText, profileText }) {
  const notice = await runNotice(noticeText);

  const diagnosis = await runDiagnose(notice, profileText);
  const requiredItems = applyEvidenceRule(diagnosis.required || [], profileText);
  const preferredItems = applyEvidenceRule(diagnosis.preferred || [], profileText);
  const majorFit = snapMajor(diagnosis.majorFit);
  const report = computeScore({ requiredItems, preferredItems, majorFit });

  const draftResult = await runDraft(notice, { ...diagnosis, requiredItems, preferredItems }, profileText);

  return {
    notice,
    diagnosis: { ...diagnosis, required: requiredItems, preferred: preferredItems, majorFit },
    report,
    drafts: draftResult.drafts || [],
    placeholdersNeeded: draftResult.placeholdersNeeded || [],
  };
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  if (req.method === 'GET' && url.pathname === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
    return send(res, 200, html, 'text/html; charset=utf-8');
  }

  if (req.method === 'POST' && url.pathname === '/api/analyze') {
    let body;
    try {
      body = JSON.parse((await readBody(req)) || '{}');
    } catch {
      return send(res, 400, { error: '요청 형식이 올바르지 않습니다 (JSON 필요).' });
    }
    try {
      const noticeText = String(body.noticeText || '').trim();
      const profileText = String(body.profileText || '').trim();
      if (!noticeText || !profileText) {
        return send(res, 400, { error: '공고 본문과 내 이력을 모두 입력해 주세요.' });
      }
      const result = await analyze({ noticeText, profileText });
      return send(res, 200, result);
    } catch (err) {
      return send(res, 500, { error: err.message });
    }
  }

  if (req.method === 'POST' && url.pathname === '/api/github-import') {
    try {
      let body;
      try {
        body = JSON.parse((await readBody(req)) || '{}');
      } catch {
        return send(res, 400, { error: '요청 형식이 올바르지 않습니다 (JSON 필요).' });
      }
      const parsed = parseRepoUrl(body.url);
      if (!parsed) {
        return send(res, 400, { error: 'GitHub 공개 저장소 주소만 가능합니다. 예: https://github.com/owner/repo' });
      }
      const summary = await fetchRepoSummary(parsed);
      return send(res, 200, { text: buildProfileText(summary), name: summary.name, htmlUrl: summary.htmlUrl });
    } catch (err) {
      const status = err instanceof GithubImportError ? err.status : 500;
      return send(res, status, { error: err.message });
    }
  }

  send(res, 404, { error: 'Not found' });
});

server.listen(PORT, () => {
  console.log(`SpecFit running at http://localhost:${PORT}`);
});
