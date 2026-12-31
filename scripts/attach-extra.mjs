/* 오늘 투자 브리핑 아침판 뒤에 기고 PDF(brief-extra.pdf, 사진 포함)를 페이지째 이어 붙인다.
   아침판을 다시 만들지 않고 보관함의 PDF 에 덧붙인다. 이미 붙인 것이면 아무것도 하지 않고,
   다른 PDF 로 바뀌었으면 예전 것을 떼고 새로 붙인다. 붙인 내역은 PDF 안(Keywords)에 적어 둔다. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { PDFDocument } from "pdf-lib";
import { loadPdf, savePdf } from "./lib/brief-store.mjs";

const EXTRA = "brief-extra.pdf", INDEX = "briefings/index.json";

export async function attach(current, extraBuf) {
  const key = createHash("sha256").update(extraBuf).digest("hex").slice(0, 12);
  const cur = await PDFDocument.load(current, { updateMetadata: false });
  const mark = /base=(\d+) extra=(\w+)/.exec(cur.getKeywords() || "");
  const base = mark ? Number(mark[1]) : cur.getPageCount();
  if (mark && mark[2] === key) return { pdf: null, key, extra: cur.getPageCount() - base };
  const add = await PDFDocument.load(extraBuf);
  /* 새 문서에 옮겨 담는다 — 쪽만 떼면 예전 기고 내용이 파일 안에 남는다 */
  const doc = await PDFDocument.create();
  for (const p of await doc.copyPages(cur, [...Array(base).keys()])) doc.addPage(p);
  for (const p of await doc.copyPages(add, add.getPageIndices())) doc.addPage(p);
  doc.setTitle(cur.getTitle() || "워크멘토 투자 브리핑"); doc.setAuthor("워크멘토");
  doc.setKeywords([`base=${base} extra=${key}`]);
  return { pdf: Buffer.from(await doc.save()), key, extra: add.getPageCount() };
}

async function main() {
  if (!existsSync(EXTRA)) return console.log("오늘 기고 PDF 없음");
  const ymd = new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
  const idx = JSON.parse(readFileSync(INDEX, "utf-8"));
  const item = idx.find(b => b.date === ymd && b.kind === "market" && b.edition === "아침판");
  if (!item) return console.log("오늘 아침판이 아직 없음 — 다음 실행에서 붙인다");
  const { pdf, key, extra } = await attach(await loadPdf(item.file), readFileSync(EXTRA));
  if (pdf) await savePdf(item.file, pdf);
  Object.assign(item, { extra, extraKey: key });
  writeFileSync(INDEX, JSON.stringify(idx, null, 1));
  console.log(`아침판 기고 ${extra}쪽 ${pdf ? "붙임" : "이미 붙어 있음"} (${key})`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
