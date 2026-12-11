'use strict';

const { analyze } = require('../lib/analyze');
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

  const noticeText = String(body.noticeText || '').trim();
  const profileText = String(body.profileText || '').trim();
  if (!noticeText || !profileText) {
    return send(res, 400, { error: '공고 본문과 내 이력을 모두 입력해 주세요.' });
  }

  try {
    return send(res, 200, await analyze({ noticeText, profileText }));
  } catch (err) {
    return send(res, 500, { error: err.message });
  }
};
