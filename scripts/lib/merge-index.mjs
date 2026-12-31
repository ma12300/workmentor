/* 최신 목록(briefings/index.json)에 방금 만든 아침 브리핑 항목 하나만 끼워 넣는다.
   목록을 통째로 덮거나 git 으로 합치면, 같은 때 올라온 투자 브리핑과 충돌한다.
   실행: node scripts/lib/merge-index.mjs <내가 만든 목록 파일> */
import { readFileSync, writeFileSync } from "node:fs";

const PATH = "briefings/index.json";
const read = p => JSON.parse(readFileSync(p, "utf-8"));
const mine = read(process.argv[2]).find(b => b.kind !== "market");
const rest = read(PATH).filter(b => b.kind === "market" || b.date !== mine.date);
writeFileSync(PATH, JSON.stringify([mine, ...rest].slice(0, 240), null, 1));
