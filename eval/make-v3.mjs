// 由 v2 測試檔產生 v3：pT / pN 改用 anyOf + pattern
import { readFileSync, writeFileSync } from 'node:fs';
for (const f of ['eval/report-extract-v2.ts', 'eval/report-extract-nostage-v2.ts']) {
  const s = readFileSync(f, 'utf8');
  const t = s
    .replace(
      "pT: { type: ['string', 'null'] },",
      () => "pT: { anyOf: [{ type: 'string', pattern: '^y?pT[0-4X].*$' }, { type: 'null' }] },",
    )
    .replace(
      "pN: { type: ['string', 'null'] },",
      () => "pN: { anyOf: [{ type: 'string', pattern: '^y?pN[0-3X].*$' }, { type: 'null' }] },",
    );
  if (t === s) throw new Error(`no replace in ${f}`);
  writeFileSync(f.replace('-v2', '-v3'), t);
}
