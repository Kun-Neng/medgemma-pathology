// 以 analyze-tiles.ts 相同的請求重送一張 tile，印出原始輸出
import { readFile } from 'node:fs/promises';
const src = await readFile('analyze-tiles.ts', 'utf-8');
const [file, temp = '0', maxTokens = '512'] = process.argv.slice(2);
const SYSTEM = src.match(/const SYSTEM = '([^']+)'/)![1];
const PROMPT = src.match(/const PROMPT = `([\s\S]+?)`;/)![1];
const ASSESSMENTS = ['tumor present', 'suspicious for tumor', 'no tumor seen', 'non-diagnostic'];
const SCHEMA = { type: 'object', properties: { tissue: { type: 'string' }, assessment: { type: 'string', enum: ASSESSMENTS }, findings: { type: 'string' } }, required: ['tissue', 'assessment', 'findings'], additionalProperties: false };
const image = (await readFile(file)).toString('base64');
const res = await fetch('http://127.0.0.1:8080/v1/chat/completions', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
  messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content: [{ type: 'image_url', image_url: { url: `data:image/png;base64,${image}` } }, { type: 'text', text: PROMPT }] }],
  temperature: Number(temp), max_tokens: Number(maxTokens),
  response_format: { type: 'json_schema', json_schema: { name: 'tile_result', schema: SCHEMA, strict: true } },
  chat_template_kwargs: { enable_thinking: false } }) });
const j = await res.json();

const m = j.choices[0].message; console.log(file.split("/").pop(), j.choices[0].finish_reason, j.usage.completion_tokens, "reasoning", (m.reasoning_content ?? "").length, "content", (m.content ?? "").length, JSON.stringify((m.content ?? "").slice(-60)));
