'use strict';

// 공개 GitHub 저장소의 설명, 언어, README를 가져와 이력 입력용 텍스트로 만든다.
// 인증 토큰을 쓰지 않으므로 비공개 저장소는 404로 처리된다.

const API = 'https://api.github.com';
const README_LIMIT = 6000;
const TIMEOUT_MS = 10000;

class GithubImportError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// https://github.com/owner/repo 형식만 허용 (.git, 끝 슬래시 허용, 하위 경로와 쿼리는 거부)
const REPO_URL = /^(?:https:\/\/)?(?:www\.)?github\.com\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100}?)(?:\.git)?\/?$/i;

function parseRepoUrl(input) {
  const m = REPO_URL.exec(String(input || '').trim());
  if (!m) return null;
  const [, owner, repo] = m;
  if (repo === '.' || repo === '..') return null;
  return { owner, repo };
}

function headers(accept) {
  return {
    Accept: accept,
    'User-Agent': 'SpecFit',
    'X-GitHub-Api-Version': '2022-11-28',
  };
}

function get(fetchImpl, path, accept) {
  return fetchImpl(`${API}${path}`, {
    headers: headers(accept),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

async function fetchRepoSummary({ owner, repo }, fetchImpl = fetch) {
  const base = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  const meta = await get(fetchImpl, base, 'application/vnd.github+json');
  if (meta.status === 404) {
    throw new GithubImportError(404, '공개 저장소를 찾을 수 없습니다. 주소를 확인하세요 (비공개 저장소는 가져올 수 없습니다).');
  }
  if (meta.status === 403 || meta.status === 429) {
    throw new GithubImportError(429, 'GitHub API 요청 한도를 초과했습니다. 잠시 후 다시 시도하세요.');
  }
  if (!meta.ok) {
    throw new GithubImportError(502, `GitHub API 오류 ${meta.status}`);
  }
  const info = await meta.json();
  if (info.private) {
    throw new GithubImportError(400, '비공개 저장소는 가져올 수 없습니다.');
  }

  const readmeRes = await get(fetchImpl, `${base}/readme`, 'application/vnd.github.raw+json');
  const readme = readmeRes.ok ? (await readmeRes.text()).slice(0, README_LIMIT) : '';

  const langRes = await get(fetchImpl, `${base}/languages`, 'application/vnd.github+json');
  const bytes = langRes.ok ? await langRes.json() : {};
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  const languages = Object.entries(bytes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([name, b]) => ({ name, percent: total ? Math.round((b / total) * 100) : 0 }));

  return {
    name: info.name,
    htmlUrl: info.html_url,
    description: info.description || '',
    topics: info.topics || [],
    languages,
    readme,
  };
}

function buildProfileText(s) {
  const lines = [`[GitHub 프로젝트] ${s.name} (${s.htmlUrl})`];
  if (s.description) lines.push(`- 설명: ${s.description}`);
  if (s.languages.length) {
    lines.push(`- 사용 언어: ${s.languages.map((l) => `${l.name} ${l.percent}%`).join(', ')}`);
  }
  if (s.topics.length) lines.push(`- 토픽: ${s.topics.join(', ')}`);
  if (s.readme.trim()) lines.push(`- README 발췌:\n${s.readme.trim()}`);
  return lines.join('\n');
}

module.exports = { GithubImportError, parseRepoUrl, fetchRepoSummary, buildProfileText };
