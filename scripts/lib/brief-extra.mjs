/* 아침 브리핑 뒤에 기고 PDF(사진 포함)를 페이지째 이어 붙인다.
   기고 PDF 는 공개 저장소에 두지 않고 초안(draft) 릴리스 brief-extra 에만 둔다 → briefing.yml 이 내려받는다.
   기고 글 때문에 아침 브리핑이 멈추면 안 되므로, 없거나 망가졌으면 원래 브리핑을 그대로 돌려준다. */
import { existsSync, readFileSync } from "node:fs";

export async function appendExtra(base, path) {
  if (!existsSync(path)) return { pdf: base, extra: 0 };
  try {
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(base);
    const add = await PDFDocument.load(readFileSync(path));
    const pages = await doc.copyPages(add, add.getPageIndices());
    for (const p of pages) doc.addPage(p);
    return { pdf: Buffer.from(await doc.save()), extra: pages.length };
  } catch (e) {
    console.error("기고 PDF 를 붙이지 못해 빼고 발행:", e.message);
    return { pdf: base, extra: 0 };
  }
}
