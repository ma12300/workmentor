/* 워크멘토 검증 브리핑 생성기 — 구글뉴스 RSS 8개 주제 → 교차검증·숫자대조 → verified-brief.json
   API 키가 필요 없다. 카드를 한 장도 못 만들면 실패(exit 1)로 끝내 직전 파일을 그대로 둔다.
   실행: node scripts/build-verified-brief.mjs */
import { writeFileSync } from "node:fs";
import { parseRss, parseMetrics, buildCards, toKst, validate } from "./lib/verify-core.mjs";

const OUT = "verified-brief.json";
const MARKET_API = "https://workmentor.dbsghddls123.workers.dev/?api=market";
const TOPICS = [
  { category: "미국 증시", q: "뉴욕증시 나스닥 S&P500", must: /뉴욕|미국|美|나스닥|다우|S&P/ },
  { category: "한국 증시", q: "코스피 코스닥 마감", must: /코스피|코스닥/ },
  { category: "AI·반도체", q: "AI 반도체 엔비디아 삼성전자 SK하이닉스", must: /AI|인공지능|반도체|엔비디아|삼성전자|하이닉스|HBM/ },
  { category: "가상자산", q: "비트코인 이더리움", must: /비트코인|이더리움|BTC|ETH|암호화폐|가상자산/ },
  { category: "가상자산 규제", q: "가상자산 규제 법안 스테이블코인", must: /가상자산|스테이블코인|디지털자산|암호화폐|클래리티|지니어스|GENIUS|CLARITY/i },
  { category: "환율", q: "원달러 환율", must: /환율|달러|외환/ },
  { category: "금리·통화정책", q: "연준 금리 한국은행 기준금리", must: /금리|연준|한은|한국은행|FOMC/ },
  { category: "원자재", q: "국제유가 금값", must: /유가|금값|원유|WTI|구리|은값/ },
];

async function get(url) {
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 workmentor-briefing" }, signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  return r.text();
}

const feeds = await Promise.all(TOPICS.map(async t => {
  try {
    return parseRss(await get(`https://news.google.com/rss/search?q=${encodeURIComponent(t.q + " when:1d")}&hl=ko&gl=KR&ceid=KR:ko`), t);
  } catch (e) { console.warn(`[수집 실패] ${t.category}: ${e.message}`); return []; }
}));

let live = {};
try { live = parseMetrics(JSON.parse(await get(MARKET_API)).market); }
catch (e) { console.warn("[실시간 지표 없음 — 숫자 대조 생략] " + e.message); }

const now = Date.now();
const { items, counts } = buildCards(feeds.flat(), live, now);
const doc = { confirmedAtKST: toKst(now), generatedBy: "verified-brief-v2", counts, items };
const problem = validate(doc, now);
if (problem) {
  console.error(`${problem} (기사 ${counts.articles}건) — 직전 파일을 유지합니다.`);
  process.exit(1);
}
writeFileSync(OUT, JSON.stringify(doc, null, 2) + "\n");
console.log(`카드 ${items.length}장 · 단일보도 폐기 ${counts.droppedSingleSource}건 · 숫자 불일치 폐기 ${counts.droppedNumeric}건 · 대조 지표 ${Object.keys(live).length}개 · 확인 ${doc.confirmedAtKST}`);
