'use strict';

// 점수 계산은 코드가 담당한다. LLM은 항목별 판정(met/partial/none)과 근거만 낸다.
const DEFAULT_WEIGHTS = { required: 0.5, preferred: 0.3, major: 0.2 };
const MAJOR_ANCHORS = [0, 0.25, 0.5, 0.75, 1];
const VERDICT_VALUE = { met: 1, partial: 0.5, none: 0 };
const REQUIRED_CAP = 69;

function normalize(s) {
  return String(s || '').replace(/\s+/g, '').toLowerCase();
}

// 근거 문장이 사용자 입력 원문에 실제로 존재하는지 확인 (날조 방지)
function hasValidEvidence(evidence, userText) {
  if (!evidence || !String(evidence).trim()) return false;
  return normalize(userText).includes(normalize(evidence));
}

// 판정 항목 정규화: 알 수 없는 값은 none, 근거 없는 met은 partial로 낮춤
function applyEvidenceRule(items, userText) {
  return (items || []).map((it) => {
    let verdict = Object.prototype.hasOwnProperty.call(VERDICT_VALUE, it.verdict)
      ? it.verdict
      : 'none';
    if (verdict === 'met' && !hasValidEvidence(it.evidence, userText)) {
      verdict = 'partial';
    }
    return { ...it, verdict };
  });
}

// 충족률 = (충족 + 0.5 × 부분충족) ÷ 전체. 항목이 없으면 null
function rate(items) {
  if (!items || items.length === 0) return null;
  const sum = items.reduce((acc, it) => acc + VERDICT_VALUE[it.verdict], 0);
  return sum / items.length;
}

// 전공 적합도는 5단계 앵커 중 가장 가까운 값으로 고정
function snapMajor(value) {
  const v = Number(value);
  if (!Number.isFinite(v)) return 0;
  return MAJOR_ANCHORS.reduce((best, a) => (Math.abs(a - v) < Math.abs(best - v) ? a : best));
}

function band(score) {
  if (score >= 85) return '매우 높음';
  if (score >= 70) return '높음';
  if (score >= 50) return '보통';
  return '낮음';
}

// 우대/필수/전공 중 없는 항목의 가중치는 나머지 항목에 비율대로 재분배
function computeScore({ requiredItems = [], preferredItems = [], majorFit = 0 }, weights = DEFAULT_WEIGHTS) {
  const components = {
    required: { rate: rate(requiredItems), weight: weights.required },
    preferred: { rate: rate(preferredItems), weight: weights.preferred },
    major: { rate: snapMajor(majorFit), weight: weights.major },
  };

  const active = Object.entries(components).filter(([, c]) => c.rate !== null);
  const totalWeight = active.reduce((acc, [, c]) => acc + c.weight, 0);

  let raw = 0;
  for (const [, c] of active) {
    raw += (c.weight / totalWeight) * c.rate;
  }

  let score = Math.round(raw * 100);
  const flags = [];

  const hasRequiredMiss = requiredItems.some((it) => it.verdict === 'none');
  if (hasRequiredMiss && score > REQUIRED_CAP) {
    score = REQUIRED_CAP;
    flags.push('필수 보완 필요');
  } else if (hasRequiredMiss) {
    flags.push('필수 보완 필요');
  }

  // 필수 요건이 추출되지 않으면 우대·전공 점수만으로 산정되어 과대 평가될 수 있음
  if (requiredItems.length === 0) {
    flags.push('필수 요건 없음: 우대·전공 기준으로만 산정');
  }

  return {
    score,
    band: band(score),
    flags,
    breakdown: {
      required: components.required.rate,
      preferred: components.preferred.rate,
      major: components.major.rate,
    },
  };
}

module.exports = {
  DEFAULT_WEIGHTS,
  MAJOR_ANCHORS,
  hasValidEvidence,
  applyEvidenceRule,
  rate,
  snapMajor,
  band,
  computeScore,
};
