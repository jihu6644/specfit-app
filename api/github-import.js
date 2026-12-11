'use strict';

const { GithubImportError, parseRepoUrl, fetchRepoSummary, buildProfileText } = require('../github');
const { checkRate, checkAccess, readJson, send } = require('../lib/guard');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return send(res, 405, { error: 'Method not allowed' });
  if (!checkAccess(req)) return send(res, 401, { error: '접근 코드가 올바르지 않습니다.' });
  if (!checkRate(req)) return send(res, 429, { error: '요청 횟수 한도를 초과했습니다. 잠시 후 다시 시도하세요.' });

  let body;
  try {
    body = await readJson(req);
  } catch {
    return send(res, 400, { error: '요청 형식이 올바르지 않습니다 (JSON 필요).' });
  }

  const parsed = parseRepoUrl(body.url);
  if (!parsed) {
    return send(res, 400, { error: 'GitHub 공개 저장소 주소만 가능합니다. 예: https://github.com/owner/repo' });
  }

  try {
    const summary = await fetchRepoSummary(parsed);
    return send(res, 200, { text: buildProfileText(summary), name: summary.name, htmlUrl: summary.htmlUrl });
  } catch (err) {
    const status = err instanceof GithubImportError ? err.status : 500;
    return send(res, status, { error: err.message });
  }
};
