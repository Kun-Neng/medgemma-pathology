import { readFile } from 'node:fs/promises';
const ASSESSMENTS = ['tumor present', 'suspicious for tumor', 'no tumor seen', 'non-diagnostic'] as const;
type Assessment = (typeof ASSESSMENTS)[number];
interface TileResult { tissue: string; assessment: Assessment; findings: string }
const results: Array<TileResult & { tile: string }> = JSON.parse(await readFile('tiles/tumor_091/report.json', 'utf-8')).tiles;
const priority = (assessment: Assessment) => ASSESSMENTS.indexOf(assessment);
// 計算每張陽性 tile 周圍 8 格中，有幾張也被判為陽性
const STEP = 1024; // 相鄰 tile 在第 0 層的座標間距（512 × 縮小倍數 2）
const positives = new Set(results.filter((r) => r.assessment === 'tumor present').map((r) => r.tile));
const pad = (n: number) => String(n).padStart(6, '0');

function positiveNeighbors(tile: string): number {
  const [, x, y] = tile.match(/x(\d+)_y(\d+)/)!.map(Number);
  let count = 0;
  for (const dx of [-STEP, 0, STEP]) {
    for (const dy of [-STEP, 0, STEP]) {
      if ((dx || dy) && positives.has(`tile_x${pad(x + dx)}_y${pad(y + dy)}.png`)) {
        count++;
      }
    }
  }
  return count;
}

// 先依類別，同類別再依相鄰的陽性 tile 數由多到少排序
results.sort(
  (a, b) => priority(a.assessment) - priority(b.assessment) || positiveNeighbors(b.tile) - positiveNeighbors(a.tile),
);

// 與標註比對
type Point = [number, number];
const xml = await readFile('slides/tumor_091.xml', 'utf-8');
const polys: Point[][] = [];
for (const m of xml.matchAll(/<Annotation\b[^>]*PartOfGroup="Tumor"[^>]*>([\s\S]*?)<\/Annotation>/g))
  polys.push([...m[1].matchAll(/X="([\d.eE+-]+)"\s+Y="([\d.eE+-]+)"/g)].map((q) => [Number(q[1]), Number(q[2])] as Point));
const inside = ([x, y]: Point, poly: Point[]) => { let h = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, yi] = poly[i], [xj, yj] = poly[j]; if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) h = !h; } return h; };
const hasTumor = (tile: string) => { const [, x, y] = tile.match(/x(\d+)_y(\d+)/)!.map(Number); for (let fx = 0; fx <= 1; fx += 0.125) for (let fy = 0; fy <= 1; fy += 0.125) if (polys.some((p) => inside([x + fx * 1024, y + fy * 1024], p))) return true; return false; };
const pos = results.filter((r) => r.assessment === 'tumor present');
const ranks = pos.map((r, i) => (hasTumor(r.tile) ? i + 1 : 0)).filter(Boolean);
console.log('陽性', pos.length, '含腫瘤', ranks.length, '最後一張含腫瘤 tile 的名次', Math.max(...ranks));
for (const n of [20, 40, 57, 83]) console.log(`前 ${n} 張中含腫瘤`, pos.slice(0, n).filter((r) => hasTumor(r.tile)).length);
