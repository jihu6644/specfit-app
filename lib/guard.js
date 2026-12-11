'use strict';

// 서버리스 공통 가드: 접근 코드, IP별 요청 제한, JSON 본문 읽기, 응답 헬퍼
const crypto = require('node:crypto');

const MAX_BODY = 200 * 1024;
const WINDOW_MS = 60 * 60 * 1000;
const hits = new Map();

// 주의: 메모리 기반이라 서버리스 인스턴스마다 따로 세며, 인스턴스가 재시작되면 초기화된다.
// 엄격한 제한이 필요하면 Vercel KV/Upstash 같은 공유 저장소로 바꿔야 한다.
function limitPerHour() {
  return Number(process.env.RATE_LIMIT_PER_HOUR) || 20;
}

function clientIp(req) {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket?.remoteAddress || 'unknown';
}

function checkRate(req) {
  const ip = clientIp(req);
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limitPerHour()) {
    hits.set(ip, recent);
    return false;
  }
  recent.push(now);
  hits.set(ip, recent);
  if (hits.size > 10000) hits.clear();
  return true;
}

// ACCESS_CODE가 설정되지 않았으면 모든 요청을 거부한다 (안전한 기본값)
function checkAccess(req) {
  const expected = process.env.ACCESS_CODE || '';
  const given = String(req.headers['x-access-code'] || '');
  if (!expected) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function readJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new Error('요청이 너무 큽니다.');
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

function send(res, status, body) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(body));
}

module.exports = { checkRate, checkAccess, readJson, send };
