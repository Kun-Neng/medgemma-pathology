// tile-wsi.ts：從金字塔 TIFF 格式的 WSI 切出含組織的 tile
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const TILE = 512;       // 輸出的 tile 邊長（像素）
const TARGET_MPP = 0.5; // 每像素約 0.5 µm，相當於 20 倍物鏡
const MIN_TISSUE = 0.5; // 組織至少要占 tile 的一半

const [source, outDir, mppArg] = process.argv.slice(2);
if (!source || !outDir || !mppArg) {
  console.error('用法：npx tsx tile-wsi.ts <WSI 路徑> <輸出資料夾> <第 0 層的 MPP>');
  process.exit(1);
}

// #1 random access：只解碼需要的區塊，不從頭讀整個檔案
const open = (page: number) => sharp(source, {
  page,
  limitInputPixels: false,
  sequentialRead: false
});

// 讀取每一頁的尺寸
const { pages = 1 } = await open(0).metadata();
const levels = await Promise.all(
  Array.from({ length: pages }, async (_, page) => {
    const { width = 0, height = 0 } = await open(page).metadata();
    return { page, width, height };
  }),
);

// #2 只保留長寬比和第 0 層相近的頁面，排除玻片標籤與全景影像
const base = levels[0];
const pyramid = levels
  .filter((level) => Math.abs(level.width / level.height / (base.width / base.height) - 1) < 0.05)
  .map((level) => ({ ...level, downsample: base.width / level.width }));

// #3 挑選不超過目標倍率、且最接近的層級
const targetDownsample = TARGET_MPP / Number(mppArg);
const level = pyramid
  .filter((l) => l.downsample <= targetDownsample * 1.01)
  .sort((a, b) => b.downsample - a.downsample)[0] ?? pyramid[0];
const readSize = Math.round((TILE * targetDownsample) / level.downsample); // 在該層要讀取的像素數

// #4 HSV 的飽和度 S = (max - min) / max ：組織呈粉紅與紫色，玻片空白處接近白色
function tissueRatio(pixels: Buffer, channels: number): number {
  let tissue = 0;
  for (let i = 0; i < pixels.length; i += channels) {
    const max = Math.max(pixels[i], pixels[i + 1], pixels[i + 2]);
    const min = Math.min(pixels[i], pixels[i + 1], pixels[i + 2]);
    if (max > 0 && ((max - min) * 255) / max > 30) tissue++;
  }
  return tissue / (pixels.length / channels);
}

await mkdir(outDir, { recursive: true });
const pad = (n: number) => String(n).padStart(6, '0');
let count = 0;

for (let top = 0; top + readSize <= level.height; top += readSize) {
  for (let left = 0; left + readSize <= level.width; left += readSize) {
    const { data, info } = await open(level.page)
      .extract({ left, top, width: readSize, height: readSize })
      .removeAlpha()
      .resize(TILE, TILE) // 層級的倍率不剛好時，讀取較大範圍再縮小
      .raw()
      .toBuffer({ resolveWithObject: true });

    if (tissueRatio(data, info.channels) < MIN_TISSUE) {
      continue;
    }

    // #5 檔名記錄第 0 層的座標
    const x = Math.round(left * level.downsample);
    const y = Math.round(top * level.downsample);
    await sharp(data, { raw: { width: info.width, height: info.height, channels: info.channels } })
      .png()
      .toFile(path.join(outDir, `tile_x${pad(x)}_y${pad(y)}.png`));
    count++;
  }
}

console.log(`使用第 ${level.page} 頁（縮小 ${level.downsample.toFixed(1)} 倍），輸出 ${count} 個 tile`);
