// 整張切片：比較 report.json 的陽性 tile 與標註的腫瘤區域
import { readFile } from 'node:fs/promises';
type Point = [number, number];
const [xmlPath, reportPath, sizeArg] = process.argv.slice(2);
const size = Number(sizeArg);
const xml = await readFile(xmlPath, 'utf-8');
const polys: { g: string; p: Point[] }[] = [];
for (const m of xml.matchAll(/<Annotation\b[^>]*PartOfGroup="([^"]+)"[^>]*>([\s\S]*?)<\/Annotation>/g))
  polys.push({ g: m[1], p: [...m[2].matchAll(/X="([\d.eE+-]+)"\s+Y="([\d.eE+-]+)"/g)].map((q) => [Number(q[1]), Number(q[2])] as Point) });
const tumor = polys.filter((x) => x.g !== 'Exclusion' && x.g !== '_2');
const inside = ([x, y]: Point, poly: Point[]) => { let h = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) h = !h; } return h; };
const pts = (x: number, y: number) => { const r: Point[] = []; for (let fx = 0; fx <= 1; fx += 0.125) for (let fy = 0; fy <= 1; fy += 0.125) r.push([x + fx * size, y + fy * size]); return r; };
const report = JSON.parse(await readFile(reportPath, 'utf-8'));
const bins: Record<string, Record<string, number>> = {};
for (const t of report.tiles) {
  const [, x, y] = t.tile.match(/x(\d+)_y(\d+)/).map(Number);
  const ratio = pts(x, y).filter((p) => tumor.some((q) => inside(p, q.p))).length / 81;
  const cat = ratio === 0 ? '無腫瘤' : ratio < 0.5 ? '少部分腫瘤' : ratio < 1 ? '大部分腫瘤' : '完全在腫瘤內';
  bins[cat] ??= {};
  bins[cat][t.assessment] = (bins[cat][t.assessment] ?? 0) + 1;
}
console.table(bins);

// 相鄰性：陽性 tile 周圍 8 格中有幾張也是陽性
const pos = new Set<string>();
for (const t of report.tiles) if (t.assessment === 'tumor present') pos.add(t.tile.match(/x\d+_y\d+/)[0]);
const key = (x: number, y: number) => `x${String(x).padStart(6, '0')}_y${String(y).padStart(6, '0')}`;
const nb: Record<string, Record<string, number>> = {};
for (const t of report.tiles.filter((t: any) => t.assessment === 'tumor present')) {
  const [, x, y] = t.tile.match(/x(\d+)_y(\d+)/).map(Number);
  let n = 0;
  for (const dx of [-size, 0, size]) for (const dy of [-size, 0, size]) if ((dx || dy) && pos.has(key(x + dx, y + dy))) n++;
  const ratio = pts(x, y).filter((p) => tumor.some((q) => inside(p, q.p))).length / 81;
  const truth = ratio === 0 ? '無腫瘤' : '含腫瘤';
  const bucket = n >= 2 ? '鄰近陽性 ≥ 2' : '鄰近陽性 0–1';
  nb[bucket] ??= {};
  nb[bucket][truth] = (nb[bucket][truth] ?? 0) + 1;
}
console.table(nb);
