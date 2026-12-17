import { readFile } from 'node:fs/promises';
type Point = [number, number];
const xml = await readFile('slides/tumor_091.xml', 'utf-8');
const polys: Point[][] = [];
for (const m of xml.matchAll(/<Annotation\b[^>]*PartOfGroup="Tumor"[^>]*>([\s\S]*?)<\/Annotation>/g))
  polys.push([...m[1].matchAll(/X="([\d.eE+-]+)"\s+Y="([\d.eE+-]+)"/g)].map((q) => [Number(q[1]), Number(q[2])] as Point));
const xs = polys.flat().map((p) => p[0]), ys = polys.flat().map((p) => p[1]);
console.log('tumor bbox', Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys));
const r = JSON.parse(await readFile('tiles/tumor_091/report.json', 'utf-8'));
for (const t of r.tiles.slice(0, 3)) console.log(t.tile);
