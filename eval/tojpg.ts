import sharp from 'sharp';
import { rm } from 'node:fs/promises';
for (const f of process.argv.slice(2)) { await sharp(f).jpeg({ quality: 88 }).toFile(f.replace(/\.png$/, '.jpg')); await rm(f); }
