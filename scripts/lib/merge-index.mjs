/* 최신 목록(briefings/index.json)에 이번 실행이 새로 만들거나 바꾼 항목만 옮겨 넣는다.
   목록을 통째로 덮거나 git 으로 합치면, 같은 때 올라온 다른 브리핑과 충돌한다.
   실행: node scripts/lib/merge-index.mjs <시작할 때 목록> <내가 만든 목록> */
import { readFileSync, writeFileSync } from "node:fs";

const PATH = "briefings/index.json";
const read = p => JSON.parse(readFileSync(p, "utf-8"));
const id = b => `${b.date}|${b.kind || ""}|${b.edition || ""}`;
const before = new Map(read(process.argv[2]).map(b => [id(b), JSON.stringify(b)]));
let list = read(PATH);
for (const b of read(process.argv[3]).filter(b => before.get(id(b)) !== JSON.stringify(b)).reverse()) {
  const at = list.findIndex(x => id(x) === id(b));
  if (at >= 0) list[at] = b; else list.unshift(b);
}
writeFileSync(PATH, JSON.stringify(list.slice(0, 240), null, 1));
