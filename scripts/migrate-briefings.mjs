/* 1회용: 저장소의 브리핑 PDF 를 비공개 보관함으로 복사한다(원본은 건드리지 않는다) */
import { readdirSync, readFileSync } from "node:fs";
import { marketKey, savePdf } from "./lib/brief-store.mjs";
let n = 0;
for (const f of readdirSync("briefings").filter(f => f.endsWith(".pdf"))) {
  const m = f.normalize("NFC").match(/^(\d{4}-\d{2}-\d{2})-market-(.+)\.pdf$/);
  await savePdf(m ? marketKey(m[1], m[2]) : f, readFileSync("briefings/" + f));
  n++;
}
console.log(`복사 ${n}개`);
