// analyze-tiles.ts
import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import OpenAI from 'openai';

const client = new OpenAI({
  baseURL: 'http://localhost:8080/v1', // 指向 llama-server
  apiKey: 'llama.cpp',                 // 本機伺服器不驗證金鑰，填任意字串即可
});

const ASSESSMENTS = ['tumor present', 'suspicious for tumor', 'no tumor seen', 'non-diagnostic'] as const;
type Assessment = (typeof ASSESSMENTS)[number];

interface TileResult {
  tissue: string;
  assessment: Assessment;
  findings: string;
}

// #1 用 JSON Schema 限制輸出格式
const SCHEMA = {
  type: 'object',
  properties: {
    tissue: { type: 'string' },
    assessment: { type: 'string', enum: ASSESSMENTS },
    findings: { type: 'string' },
  },
  required: ['tissue', 'assessment', 'findings'],
  additionalProperties: false,
};

// #2 Prompt 用英文，並交代染色、器官與倍率
const SYSTEM = 'You are an expert pathologist assisting with research triage of H&E-stained histopathology images.';
const PROMPT = `This is a 512x512 pixel tile from an H&E-stained lymph node whole slide image at about 20x magnification.
Identify the tissue, state whether metastatic tumor cells are present, and describe the key histologic findings in one or two sentences.
Use "no tumor seen" for benign tissue such as lymphocytes, adipose tissue, or stroma without tumor cells.
Use "non-diagnostic" only if the tile is mostly empty background, out of focus, or dominated by artifacts.`;

async function analyzeTile(file: string): Promise<TileResult> {
  const image = await readFile(file);

  const completion = await client.chat.completions.create({
    model: 'medgemma-2-E4B-it', // 伺服器只載入一個模型時，這個名稱不影響結果
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: [ // #3 影像放在文字前面
          { type: 'image_url', image_url: { url: `data:image/png;base64,${image.toString('base64')}` } },
          { type: 'text', text: PROMPT },
        ],
      },
    ],
    temperature: 0, // #4 盡量讓同一張 tile 得到相同結果
    max_tokens: 512,
    response_format: {
      type: 'json_schema',
      json_schema: { name: 'tile_result', schema: SCHEMA, strict: true },
    },
    // @ts-expect-error `llama.cpp` 的擴充參數，不在 OpenAI SDK 的型別定義中
    chat_template_kwargs: { enable_thinking: false }, // #5 關閉思考模式
  });

  const choice = completion.choices[0];
  if (choice.finish_reason === 'length') {
    throw new Error(`${path.basename(file)} 的輸出達到 max_tokens 上限，JSON 不完整`);
  }

  return JSON.parse(choice.message.content ?? '') as TileResult;
}

const tileDir = process.argv[2];
if (!tileDir) {
  console.error('用法：npx tsx analyze-tiles.ts <tile 資料夾>');
  process.exit(1);
}

const files = (await readdir(tileDir)).filter((file) => file.endsWith('.png')).sort();
const results: Array<TileResult & { tile: string }> = [];
const failed: string[] = [];

for (const [index, file] of files.entries()) {
  try {
    const result = await analyzeTile(path.join(tileDir, file));
    results.push({ tile: file, ...result });
    console.log(`[${index + 1}/${files.length}] ${file} → ${result.assessment}`);
  } catch (error) {
    failed.push(file); // 單張失敗不中斷整批，最後再列出
    console.warn(`[${index + 1}/${files.length}] ${file} 失敗：${(error as Error).message}`);
  }
}

// 依可疑程度排序，方便人工從最需要看的 tile 開始複核
const priority = (assessment: Assessment) => ASSESSMENTS.indexOf(assessment);
results.sort((a, b) => priority(a.assessment) - priority(b.assessment));

const counts = Object.fromEntries(
  ASSESSMENTS.map((assessment) => [assessment, results.filter((r) => r.assessment === assessment).length]),
);
console.table(counts);

await writeFile(
  path.join(tileDir, 'report.json'),
  JSON.stringify({ counts, failed, tiles: results }, null, 2),
  'utf-8',
);
