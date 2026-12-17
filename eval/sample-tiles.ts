// 依 CAMELYON16 的 ASAP 標註，從 tile-wsi.ts 的輸出中抽樣腫瘤與正常 tile
// 用法：npx tsx eval/sample-tiles.ts <標註 XML> <tile 資料夾> <輸出資料夾> <每類張數> <tile 在第 0 層的邊長>
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const [xmlPath, tileDir, outDir, perClassArg, sizeArg] = process.argv.slice(2);
const perClass = Number(perClassArg);
const size = Number(sizeArg);

type Point = [number, number];
const xml = await readFile(xmlPath, 'utf-8');

// 每個多邊形的群組：腫瘤區域，或腫瘤內的非腫瘤區域（排除）
const polygons: { group: string; points: Point[] }[] = [];
for (const m of xml.matchAll(/<Annotation\b[^>]*PartOfGroup="([^"]+)"[^>]*>([\s\S]*?)<\/Annotation>/g)) {
  const points = [...m[2].matchAll(/X="([\d.eE+-]+)"\s+Y="([\d.eE+-]+)"/g)].map(
    (p) => [Number(p[1]), Number(p[2])] as Point,
  );
  polygons.push({ group: m[1], points });
}
// 群組名稱依標註版本而異：Tumor / Exclusion，或 _0、_1 / _2
const isExclusion = (g: string) => g === '_2' || g === 'Exclusion';
const tumor = polygons.filter((p) => !isExclusion(p.group));
const excluded = polygons.filter((p) => isExclusion(p.group));

function inside([x, y]: Point, poly: Point[]): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}
const inTumor = (p: Point) => tumor.some((t) => inside(p, t.points)) && !excluded.some((e) => inside(p, e.points));

// 9 個取樣點（四角、四邊中點、中心）
function samplePoints(x: number, y: number): Point[] {
  const pts: Point[] = [];
  for (const fx of [0.05, 0.5, 0.95]) for (const fy of [0.05, 0.5, 0.95]) pts.push([x + fx * size, y + fy * size]);
  return pts;
}

// 正常 tile 要離所有腫瘤多邊形的外框夠遠，避免標註邊界不精確
const MARGIN = size * 4;
const boxes = tumor.map((t) => {
  const xs = t.points.map((p) => p[0]);
  const ys = t.points.map((p) => p[1]);
  return { x0: Math.min(...xs) - MARGIN, x1: Math.max(...xs) + MARGIN, y0: Math.min(...ys) - MARGIN, y1: Math.max(...ys) + MARGIN };
});
const nearTumor = (x: number, y: number) =>
  boxes.some((b) => x + size > b.x0 && x < b.x1 && y + size > b.y0 && y < b.y1);

const tumorTiles: string[] = [];
const normalTiles: string[] = [];
for (const file of (await readdir(tileDir)).filter((f) => f.endsWith('.png'))) {
  const m = file.match(/tile_x(\d+)_y(\d+)\.png/);
  if (!m) continue;
  const x = Number(m[1]);
  const y = Number(m[2]);
  if (samplePoints(x, y).every(inTumor)) tumorTiles.push(file);
  else if (!nearTumor(x, y)) normalTiles.push(file);
}

// 固定亂數種子，讓抽樣可重現
let seed = 42;
const random = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const pick = (list: string[]) =>
  list
    .map((f) => ({ f, r: random() }))
    .sort((a, b) => a.r - b.r)
    .slice(0, perClass)
    .map((x) => x.f);

await mkdir(outDir, { recursive: true });
const labels: Record<string, 'tumor' | 'normal'> = {};
for (const f of pick(tumorTiles)) labels[f] = 'tumor';
for (const f of pick(normalTiles)) labels[f] = 'normal';
for (const f of Object.keys(labels)) await copyFile(path.join(tileDir, f), path.join(outDir, f));
await writeFile(path.join(outDir, 'labels.json'), JSON.stringify(labels, null, 2));

console.log(`多邊形：腫瘤 ${tumor.length}、排除 ${excluded.length}`);
console.log(`候選：腫瘤 ${tumorTiles.length}、正常 ${normalTiles.length}；抽樣 ${Object.keys(labels).length} 張`);
