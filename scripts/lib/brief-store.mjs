/* 브리핑 PDF 보관함 (Supabase 비공개 버킷 briefings)
   저장소가 공개라서 PDF 를 커밋하지 않는다. 열람 자격은 DB 정책(private.can_read_briefing)이 판단한다.
   필요한 비밀값: Actions secret 의 SUPABASE_SERVICE_ROLE_KEY */
import { env } from "node:process";

const API = "https://aggndijeezodnfrnqpwp.supabase.co/storage/v1/object";
const BUCKET = "briefings";
const EDITION = { "아침판": "morning", "저녁판": "evening", "자정판": "midnight" };   /* 보관함 파일명은 영문만 된다 */

export const morningKey = ymd => `${ymd}.pdf`;
export const marketKey = (ymd, edition) => `${ymd}-market-${EDITION[edition]}.pdf`;

async function request(method, path, body, headers = {}) {
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY 미설정");
  const r = await fetch(`${API}/${path}`, {
    method, body, headers: { apikey: key, Authorization: "Bearer " + key, ...headers }, signal: AbortSignal.timeout(60000),
  });
  if (!r.ok) throw new Error(`보관함 ${method} 실패: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r;
}
const call = async (...a) => (await request(...a)).json();

export const savePdf = (name, buf) => call("POST", `${BUCKET}/${name}`, buf, { "Content-Type": "application/pdf", "x-upsert": "true" });

export const loadPdf = async name => Buffer.from(await (await request("GET", `${BUCKET}/${name}`)).arrayBuffer());

/* 목록에서 빠진 PDF 를 지운다. 방금 다른 작업이 올린 파일을 지우지 않도록 이틀 지난 것만 대상으로 한다. */
export async function prunePdfs(keep) {
  const json = { "Content-Type": "application/json" };
  const files = await call("POST", `list/${BUCKET}`, JSON.stringify({ prefix: "", limit: 1000 }), json);
  const old = files.filter(f => !keep.has(f.name) && Date.now() - Date.parse(f.created_at) > 48 * 3600e3).map(f => f.name);
  if (old.length) await call("DELETE", BUCKET, JSON.stringify({ prefixes: old }), json);
  return old;
}
