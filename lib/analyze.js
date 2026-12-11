'use strict';

// 공고 구조화 -> 판정 + 코드 점수 계산 -> 초안 작성 파이프라인 (로컬 서버와 Vercel 함수가 공유)
const { runNotice, runDiagnose, runDraft } = require('../agents');
const { computeScore, applyEvidenceRule, snapMajor } = require('../score');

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

module.exports = { analyze };
