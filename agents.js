'use strict';

// 3개 에이전트: 공고 구조화 -> 매칭 판정 -> 초안 작성
// 각 에이전트는 JSON만 출력하도록 지시하고, temperature는 0으로 고정한다.

const PICKLE_BASE_URL = process.env.PICKLE_BASE_URL || 'https://api.pickle.example/v1';
const PICKLE_API_KEY = process.env.PICKLE_API_KEY || '';
const MODEL = process.env.PICKLE_MODEL || 'pickle/anthropic/claude-haiku-5.5';

const COMMON_RULES = `
- 입력에 없는 사실(수치, 기관명, 역할, 성과)을 만들어내지 않는다.
- 근거가 필요한 판단에는 입력 원문에서 그대로 복사한 문장(evidence)을 붙인다.
- 출력은 설명 없이 JSON 객체 하나만 낸다.`;

const PROMPTS = {
  notice: `당신은 공모전·대외활동 공고 분석가다. 공고 본문에서 다음 JSON을 추출한다.
스키마:
{
  "field": "지원 분야 문자열",
  "activities": ["주요 활동 내용"],
  "required": [{"id":"R1","text":"필수 요건"}],
  "preferred": [{"id":"P1","text":"우대 조건"}],
  "questions": [{"id":"Q1","text":"지원서 문항 원문","type":"star 또는 plan"}],
  "deadline": "YYYY-MM-DD 또는 null"
}
- 공고에 명시되지 않은 항목은 빈 배열 또는 null로 둔다.
- 자소서형 문항은 type "star", 기획서/공모전 아이디어형 문항은 type "plan"으로 분류한다.
${COMMON_RULES}`,

  diagnose: `당신은 지원자 역량 판정관이다. 공고의 요구 항목 각각을 사용자 이력과 대조해 판정한다.
판정 값은 met(충족), partial(부분 충족), none(미충족) 중 하나다.
- met: 사용자 이력에서 직접 근거를 찾을 수 있을 때만. 근거 문장을 evidence에 원문 그대로 인용한다.
- partial: 유사하거나 일부만 해당할 때. 근거 인용이 없어도 된다.
- none: 근거가 없거나 관련성이 낮을 때.
전공 적합도(majorFit)는 다음 5단계 중 하나만 고른다: 0, 0.25, 0.5, 0.75, 1.
스키마:
{
  "required": [{"id":"R1","verdict":"met|partial|none","evidence":"원문 인용 또는 빈 문자열"}],
  "preferred": [{"id":"P1","verdict":"met|partial|none","evidence":"원문 인용 또는 빈 문자열"}],
  "majorFit": 0.75,
  "majorFitReason": "근거 한 줄",
  "topExperiences": [{"title":"경험 이름","why":"이 공고와 맞는 이유","evidence":"원문 인용"}],
  "strategy": ["부족한 점을 보완하는 지원 전략 조언 문장"]
}
- topExperiences는 최대 2개다.
- 점수는 계산하지 않는다. 판정과 근거만 낸다.
${COMMON_RULES}`,

  draft: `당신은 지원서 초안 작성가다. 공고 문항별로 초안을 쓴다.
- type "star" 문항: STAR(상황-과제-행동-결과) 구조, 두괄식(첫 문장에 핵심 주장)으로 작성한다.
- type "plan" 문항: 1) 배경/문제 정의 2) 솔루션 제안 3) 기대효과 3단계 뼈대로 작성한다.
- 사용자 이력에 없는 수치나 성과는 쓰지 않고 [수치 입력 필요] 같은 플레이스홀더로 표시한다.
- 진단 결과의 topExperiences를 우선 활용한다.
스키마:
{
  "drafts": [{"questionId":"Q1","type":"star|plan","markdown":"마크다운 본문"}],
  "placeholdersNeeded": ["사용자가 채워야 할 항목 목록"]
}
${COMMON_RULES}`,
};

async function callPickle(systemPrompt, userPayload) {
  if (!PICKLE_API_KEY) {
    throw new Error('PICKLE_API_KEY 환경변수가 설정되지 않았습니다.');
  }
  if (/[^\x20-\x7E]/.test(PICKLE_API_KEY)) {
    throw new Error('PICKLE_API_KEY에 한글 등 영문 외 문자가 포함되어 있습니다. 발급받은 실제 키(영문/숫자)로 다시 설정하세요.');
  }
  const res = await fetch(`${PICKLE_BASE_URL.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${PICKLE_API_KEY}`,
    },
    body: JSON.stringify({
      model: MODEL,
      temperature: 0,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPayload },
      ],
    }),
  });
  if (!res.ok) {
    throw new Error(`Pickle API 오류 ${res.status}: ${(await res.text()).slice(0, 300)}`);
  }
  const data = await res.json();
  const text = data?.choices?.[0]?.message?.content || '';
  return parseJson(text);
}

function parseJson(text) {
  const cleaned = String(text).replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start >= 0 && end > start) return JSON.parse(cleaned.slice(start, end + 1));
    throw new Error('에이전트 응답을 JSON으로 파싱하지 못했습니다.');
  }
}

const runNotice = (noticeText) => callPickle(PROMPTS.notice, `[공고 본문]\n${noticeText}`);

const runDiagnose = (notice, profileText) =>
  callPickle(
    PROMPTS.diagnose,
    `[공고 구조화 결과]\n${JSON.stringify(notice, null, 2)}\n\n[사용자 이력]\n${profileText}`,
  );

const runDraft = (notice, diagnosis, profileText) =>
  callPickle(
    PROMPTS.draft,
    `[문항]\n${JSON.stringify(notice.questions || [], null, 2)}\n\n[진단 결과]\n${JSON.stringify(diagnosis, null, 2)}\n\n[사용자 이력]\n${profileText}`,
  );

module.exports = { PROMPTS, runNotice, runDiagnose, runDraft, parseJson };
