// 比對 analyze-tiles.ts 的 report.json 與 labels.json
// 用法：npx tsx eval/score.ts <tile 資料夾>
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const dir = process.argv[2];
const labels: Record<string, 'tumor' | 'normal'> = JSON.parse(await readFile(path.join(dir, 'labels.json'), 'utf-8'));
const report: { tiles: { tile: string; assessment: string }[]; failed: string[] } = JSON.parse(
  await readFile(path.join(dir, 'report.json'), 'utf-8'),
);

const table: Record<string, Record<string, number>> = { tumor: {}, normal: {} };
for (const { tile, assessment } of report.tiles) {
  const truth = labels[tile];
  table[truth][assessment] = (table[truth][assessment] ?? 0) + 1;
}
console.table(table);

// 「tumor present」與「suspicious for tumor」都算陽性
const positive = (a: string) => a === 'tumor present' || a === 'suspicious for tumor';
const t = report.tiles.filter((r) => labels[r.tile] === 'tumor');
const n = report.tiles.filter((r) => labels[r.tile] === 'normal');
const tp = t.filter((r) => positive(r.assessment)).length;
const tn = n.filter((r) => !positive(r.assessment)).length;
console.log(`敏感度 ${tp}/${t.length} = ${((tp / t.length) * 100).toFixed(1)}%`);
console.log(`特異度 ${tn}/${n.length} = ${((tn / n.length) * 100).toFixed(1)}%`);
console.log(`失敗 ${report.failed.length} 張`);
