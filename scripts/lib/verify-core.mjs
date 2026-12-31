/* 검증 브리핑 핵심 계산 — 네트워크·파일 접근 없음(전부 순수 함수).
   원칙: 언론사 2곳 이상이 보도한 사건만 카드로 올리고, 실시간 지표와 확실히 어긋난 숫자는 버린다. */

const HOUR = 3600e3;
const FRESH_H = 24;          /* 이보다 오래된 기사는 근거로 쓰지 않는다 */
const EVENT_GAP_H = 12;      /* 같은 사건으로 볼 수 있는 보도 간격 */
const SIM_LOW = 0.3;         /* 제목 유사도 하한 — 실제 기사 210쌍에서 이 아래는 다른 사건이 섞였다 */
const SIM_COPY = 0.9;        /* 이 이상이면 같은 기사를 옮겨 실은 것 */
const MIN_SHARED = 3;        /* 공통 내용어 최소 개수 */
const MAX_CARDS = 8, MAX_PER_CATEGORY = 2, MAX_SOURCES = 5;

/* ───────── RSS ───────── */
/* &amp; 를 마지막에 풀어야 이중 해제가 생기지 않는다 */
const decode = s => String(s || "").replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">")
  .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();

export function parseRss(xml, topic) {
  const out = [];
  for (const [, b] of String(xml).matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const pick = re => decode((b.match(re) || [])[1]);
    const source = pick(/<source[^>]*>([\s\S]*?)<\/source>/);
    let raw = pick(/<title>([\s\S]*?)<\/title>/);
    if (source && raw.endsWith(" - " + source)) raw = raw.slice(0, -(source.length + 3));
    const url = pick(/<link>([\s\S]*?)<\/link>/);
    const ts = Date.parse(pick(/<pubDate>([\s\S]*?)<\/pubDate>/));
    if (!raw || !source || !/^https:\/\//.test(url) || Number.isNaN(ts)) continue;
    out.push({ title: cleanTitle(raw), raw, source, site: pick(/<source[^>]*url="([^"]*)"/), url, ts, topic });
  }
  return out;
}

export const cleanTitle = t => String(t).replace(/^\s*[\[【(](속보|상보|종합|외환|환율|뉴욕증시|오늘증시|1보|2보)[\]】)]\s*/, "")
  .replace(/\s*[\[(](종합\d?|상보|속보|\d보)[\])]\s*$/, "").replace(/\s+/g, " ").trim();

const NOISE_TITLE = /[?？]|^\s*[\[【<](?!속보|상보|종합|외환|환율|뉴욕증시|오늘증시|1보|2보)|시세\s?브리핑|전망|결산|칼럼|기고|사설|인터뷰|이냐|될까|할까|갈까|다이제스트|자산운용|타임폴리오|ETF.*(상회|수익률|출시|상장)|이벤트|추천|운세|18k|팟캐스트|가격, 차트/;
const NOISE_SOURCE = /^https?:|^www\.|네이버|증권플러스|블로그|유튜브|위키트리|코인리더스|핀포인트뉴스/;
export const isNoise = a => NOISE_TITLE.test(a.raw) || NOISE_SOURCE.test(a.source);

/* ───────── 숫자 대조 ───────── */
const METRICS = {
  "S&P 500": { kw: /S&P\s?500(?:지수)?/g, tol: 0.04 },
  "KOSPI": { kw: /코스피/g, tol: 0.04 },
  "BTC": { kw: /비트코인|BTC/g, tol: 0.07 },
  "ETH": { kw: /이더리움|ETH/g, tol: 0.08 },
  "USD/KRW": { kw: /원\s?[·\/\-]?\s?달러|달러\s?[·\/\-]\s?원|환율/g, tol: 0.025, unless: /엔|위안|유로/ },
  "JPY/KRW": { kw: /원\s?[·\/\-]\s?엔|엔\s?[·\/\-]\s?원|엔화?\s?환율/g, tol: 0.03 },
  "금 (Gold)": { kw: /금값|국제\s?금/g, tol: 0.05 },
  "은 (Silver)": { kw: /은값|국제\s?은/g, tol: 0.08 },
  "유가 (WTI)": { kw: /WTI|서부텍사스산/g, tol: 0.08 },
};
const OTHER_ENTITY = /코스피|코스닥|다우|나스닥|S&P|비트코인|이더리움|환율|금값|은값|유가|WTI|브렌트|채권|삼성전자|하이닉스/;

export function parseMetrics(market) {
  const live = {};
  for (const m of Array.isArray(market) ? market : []) {
    const v = parseFloat(String(m?.value ?? "").replace(/[^\d.]/g, ""));
    if (METRICS[m?.label] && v > 0) live[m.label] = v;
  }
  return live;
}

const NUM = /(\d[\d,]*(?:\.\d+)?)\s?(?:(만)\s?(?:(\d[\d,]*)\s?(천)?)?|(천))?\s*(%|퍼센트|억|조|년|월|일|배|개|명|p|포인트)?/g;
const toNum = s => parseFloat(s.replace(/,/g, ""));

/* 제목에서 "지표 이름 바로 뒤에 나온 수준값"만 뽑는다. 실시간 값의 0.3~3배를 벗어나면
   등락폭·건수 같은 다른 뜻의 숫자로 보고 판단하지 않는다(확신할 때만 버린다). */
export function levelClaims(title, live) {
  const out = {};
  for (const [label, m] of Object.entries(METRICS)) {
    if (!live[label] || m.unless?.test(title)) continue;
    for (const hit of title.matchAll(m.kw)) {
      const start = hit.index + hit[0].length;
      let tail = title.slice(start, start + 28).replace(/^\s?환율/, "");
      const cut = tail.search(OTHER_ENTITY);
      if (cut >= 0) tail = tail.slice(0, cut);
      for (const [, a, man, b, bCheon, cheon, suffix] of tail.matchAll(NUM)) {
        if (suffix) continue;
        let v = toNum(a) * (man ? 1e4 : cheon ? 1e3 : 1);
        if (b) v += toNum(b) * (bCheon ? 1e3 : 1);
        const ratio = v / live[label];
        if (ratio > 0.3 && ratio < 3) (out[label] ||= []).push(v);
      }
    }
  }
  return out;
}

export function numbersOk(title, live) {
  return Object.entries(levelClaims(title, live))
    .every(([label, vs]) => vs.every(v => Math.abs(v / live[label] - 1) <= METRICS[label].tol));
}

/* ───────── 같은 사건 판정 ───────── */
const SYN = [[/美/g, "미국 "], [/韓/g, "한국 "], [/BTC/g, "비트코인"], [/ETH(?![A-Z])/g, "이더리움"],
  [/원\s?[·\/\-]\s?달러|달러\s?[·\/\-]\s?원/g, "원달러"], [/3거래일|3일째|사흘째/g, "사흘 "], [/뉴욕\s?증시|미국\s?증시/g, "뉴욕증시"],
  [/한은/g, "한국은행"], [/(\d),(\d{3})/g, "$1$2"], [/(\d+)만\s?(\d{4})?/g, (_, a, b) => a * 1e4 + (+b || 0) + " "]];
const WEAK = new Set(("마감 하락 상승 급락 급등 연속 전일 오늘 내일 올해 내년 새해 연말 이번 관련 대비 속보 시장 증시 기준 가격 거래 종가 달러 "
  + "우려 영향 최대 최저 최고 이후 가운데 대한 위해 통해 돌파 붕괴 국내 글로벌 투자 기업 경제").split(" "));
const norm = t => SYN.reduce((s, [re, to]) => s.replace(re, to), t);
const words = t => new Set(norm(t).split(/[^0-9A-Za-z가-힣.&]+/)
  .map(w => w.replace(/^(\d+(?:\.\d+)?).*$/, (_, n) => String(Math.trunc(+n)))
    .replace(/(?<=[가-힣]{2})(에서|으로|까지|부터|에도|에는|은|는|이|가|을|를|의|에|도|로|과|와)$/, ""))
  .filter(w => w.length >= 2 && !WEAK.has(w) && !/^20[23]\d$/.test(w)));
const grams = t => {
  const s = norm(t).replace(/[^0-9A-Za-z가-힣]/g, "");
  return new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
};
const overlap = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n; };
export const similarity = (a, b) => {
  const x = grams(a), y = grams(b);
  return x.size + y.size ? 2 * overlap(x, y) / (x.size + y.size) : 0;
};

const UP = /상승|급등|반등|강세|뛰|올라|올랐|돌파|오름|↑/, DOWN = /하락|급락|약세|내려|내린|내렸|붕괴|깨져|아래로|뚝|↓/;
function direction(t) { const u = UP.test(t), d = DOWN.test(t); return u === d ? 0 : u ? 1 : -1; }

export function sameEvent(a, b, live) {
  if (Math.abs(a.ts - b.ts) > EVENT_GAP_H * HOUR) return false;
  if (direction(a.title) * direction(b.title) < 0) return false;
  const ca = levelClaims(a.title, live), cb = levelClaims(b.title, live);
  for (const k of Object.keys(ca)) {
    if (!cb[k]) continue;
    const [x] = ca[k], [y] = cb[k];
    const exact = x % 1 !== 0 && y % 1 !== 0;      /* 소수점까지 적은 종가끼리는 조금만 달라도 다른 날 */
    if (Math.abs(x / y - 1) > (exact ? 0.002 : 0.02)) return false;
  }
  return similarity(a.title, b.title) >= SIM_LOW && overlap(words(a.title), words(b.title)) >= MIN_SHARED;
}

/* ───────── 카드 ───────── */
const p2 = n => String(n).padStart(2, "0");
export function toKst(ms) {
  const k = new Date(ms + 9 * HOUR);
  return `${k.getUTCFullYear()}-${p2(k.getUTCMonth() + 1)}-${p2(k.getUTCDate())} ${p2(k.getUTCHours())}:${p2(k.getUTCMinutes())}:${p2(k.getUTCSeconds())} KST`;
}
const siteKey = a => { try { return new URL(a.site).hostname.replace(/^(www|m|news|biz)\./, ""); } catch { return a.source; } };

/* 이름·사이트가 다르고, 제목을 그대로 옮긴 전재가 아닌 보도만 남긴다 */
function independent(list) {
  const out = [];
  for (const a of list) {
    if (!out.some(o => o.source === a.source || siteKey(o) === siteKey(a) || similarity(o.title, a.title) >= SIM_COPY)) out.push(a);
  }
  return out;
}

export function buildCards(articles, live, now) {
  const counts = { articles: articles.length, droppedSingleSource: 0, droppedNumeric: 0 };
  const seen = new Set();
  const pool = articles.filter(a => {
    const age = now - a.ts, key = a.source + "|" + a.title;
    if (age < -10 * 60e3 || age > FRESH_H * HOUR || isNoise(a) || !a.topic.must.test(a.title) || seen.has(key)) return false;
    return seen.add(key);
  }).sort((a, b) => b.ts - a.ts);

  /* 기준 기사 하나와만 비교한다 — 기사끼리 꼬리를 물어 다른 사건이 붙는 것을 막는다.
     동조 기사가 가장 많은 기사부터 기준으로 삼는다. */
  const links = pool.map(a => pool.filter(b => b !== a && sameEvent(a, b, live)));
  const order = pool.map((_, i) => i).sort((i, j) => links[j].length - links[i].length || pool[j].ts - pool[i].ts);
  const used = new Set(), cards = [];
  for (const i of order) {
    const lead = pool[i];
    if (used.has(lead)) continue;
    const group = [lead, ...links[i].filter(a => !used.has(a))];
    group.forEach(a => used.add(a));
    if (independent(group).length < 2) { counts.droppedSingleSource++; continue; }
    /* 기준 기사와 가장 비슷한 보도를 앞에 세운다 — 화면에 근거로 보이는 순서다 */
    const good = group.filter(a => numbersOk(a.title, live))
      .sort((a, b) => similarity(b.title, lead.title) - similarity(a.title, lead.title));
    const proof = good.includes(lead) ? independent(good) : [];
    if (proof.length < 2) { counts.droppedNumeric++; continue; }
    cards.push({ lead, proof, last: Math.max(...good.map(a => a.ts)), breaking: good.some(a => /속보/.test(a.raw)) });
  }

  cards.sort((a, b) => b.last - a.last);
  const perCat = {}, items = [];
  for (const c of cards) {
    const category = /^.{0,8}(뉴욕|미국|美)\s?증시/.test(c.lead.title) ? "미국 증시" : c.lead.topic.category;
    if (items.length >= MAX_CARDS || (perCat[category] || 0) >= MAX_PER_CATEGORY) continue;
    perCat[category] = (perCat[category] || 0) + 1;
    items.push(toItem(c, category, items.length + 1, now));
  }
  return { items, counts };
}

function toItem({ lead, proof, last, breaking }, category, n, now) {
  const names = proof.slice(0, 3).map(a => a.source).join("·");
  const who = proof.length > 3 ? `${names} 등 ${proof.length}곳` : names;
  return {
    id: "auto-" + n, urgent: breaking && now - last < 6 * HOUR, verified: true, status: "confirmed", category,
    title: lead.title,
    summary: `${who}에서 같은 사건을 보도했습니다. 함께 확인한 보도: "${proof[1].title}"`,
    marketImpact: "", whyImportant: "",
    publishedAtKST: toKst(last), originalTime: "", confirmedAtKST: toKst(now), imageUrl: "",
    sources: proof.slice(0, MAX_SOURCES).map(a => ({ name: a.source, url: a.url, publishedAtKST: toKst(a.ts), originalTime: "", type: "media" })),
  };
}

/* 저장 직전 검사. 문제가 없으면 빈 문자열, 있으면 이유를 돌려준다. */
export function validate(doc, now) {
  if (!doc || !Array.isArray(doc.items) || !doc.items.length) return "카드가 없습니다";
  const m = String(doc.confirmedAtKST).match(/^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d):(\d\d) KST$/);
  if (!m) return "확인 시각 형식이 잘못됐습니다";
  const at = Date.UTC(+m[1], m[2] - 1, +m[3], m[4] - 9, +m[5], +m[6]);
  if (Math.abs(now - at) > HOUR) return "확인 시각이 현재와 1시간 넘게 다릅니다";
  for (const it of doc.items) {
    if (!it.title || !it.summary || !it.category || !it.publishedAtKST) return "빈 칸이 있는 카드: " + it.id;
    if (!Array.isArray(it.sources) || new Set(it.sources.map(s => s.name)).size < 2) return "근거 언론사가 2곳 미만: " + it.id;
    if (!it.sources.every(s => /^https:\/\//.test(s.url))) return "잘못된 링크: " + it.id;
  }
  return "";
}
