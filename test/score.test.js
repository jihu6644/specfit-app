'use strict';

const test = require('node:test');
const assert = require('node:assert');
const {
  applyEvidenceRule,
  computeScore,
  hasValidEvidence,
  snapMajor,
} = require('../score');

const item = (verdict) => ({ verdict });

test('기획서 계산 예시: 필수 0.875, 우대 0.6, 전공 0.75 -> 77점', () => {
  const requiredItems = [item('met'), item('met'), item('met'), item('partial')];
  const preferredItems = [item('met'), item('met'), item('partial'), item('partial'), item('none')];
  const r = computeScore({ requiredItems, preferredItems, majorFit: 0.75 });
  assert.strictEqual(r.breakdown.required, 0.875);
  assert.strictEqual(r.breakdown.preferred, 0.6);
  assert.strictEqual(r.score, 77);
  assert.strictEqual(r.band, '높음');
});

test('우대사항 없음: 필수와 전공을 0.5:0.2 비율로 재분배', () => {
  const r = computeScore({ requiredItems: [item('met'), item('met')], majorFit: 0.5 });
  // (0.5/0.7)*1 + (0.2/0.7)*0.5 = 0.8571... -> 86
  assert.strictEqual(r.score, 86);
});

test('필수 미충족이 있으면 69점 상한과 플래그', () => {
  const r = computeScore({
    requiredItems: [item('met'), item('none')],
    preferredItems: [item('met')],
    majorFit: 1,
  });
  assert.strictEqual(r.score, 69);
  assert.ok(r.flags.includes('필수 보완 필요'));
  assert.strictEqual(r.band, '보통');
});

test('필수 요건이 없으면 플래그를 붙인다', () => {
  const r = computeScore({ requiredItems: [], preferredItems: [item('met')], majorFit: 1 });
  assert.strictEqual(r.score, 100);
  assert.ok(r.flags.some((f) => f.startsWith('필수 요건 없음')));
});

test('근거 인용이 원문에 없으면 met을 partial로 낮춤', () => {
  const userText = '대학교 3학년 때 데이터 분석 동아리에서 파이썬으로 설문 데이터를 정리했습니다.';
  const items = applyEvidenceRule(
    [
      { id: 'R1', verdict: 'met', evidence: '파이썬으로 설문 데이터를 정리했습니다' },
      { id: 'R2', verdict: 'met', evidence: '해커톤 대상 수상' },
      { id: 'R3', verdict: 'met', evidence: '' },
      { id: 'R4', verdict: 'weird', evidence: '' },
    ],
    userText,
  );
  assert.deepStrictEqual(
    items.map((i) => i.verdict),
    ['met', 'partial', 'partial', 'none'],
  );
});

test('공백 차이는 근거 매칭에서 무시', () => {
  assert.ok(hasValidEvidence('파이썬 으로 정리', '파이썬으로   정리했다'));
});

test('전공 적합도는 5단계 앵커로 스냅', () => {
  assert.strictEqual(snapMajor(0.6), 0.5);
  assert.strictEqual(snapMajor(0.9), 1);
  assert.strictEqual(snapMajor('x'), 0);
});
