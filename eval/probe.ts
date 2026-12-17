// 送一張 tile，印出 token 數、耗時與回應
import { readFile } from 'node:fs/promises';
const [file, port = '8080', think = 'false'] = process.argv.slice(2);
const image = (await readFile(file)).toString('base64');
const t0 = performance.now();
const res = await fetch(`http://127.0.0.1:${port}/v1/chat/completions`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    messages: [
      { role: 'system', content: 'You are an expert pathologist assisting with research triage of H&E-stained histopathology images.' },
      { role: 'user', content: [
        { type: 'image_url', image_url: { url: `data:image/png;base64,${image}` } },
        { type: 'text', text: 'Describe this H&E-stained lymph node tile at about 20x magnification. Is metastatic tumor present?' },
      ] },
    ],
    temperature: 0, max_tokens: 2048,
    chat_template_kwargs: { enable_thinking: think === 'true' },
  }),
});
const json = await res.json();
console.log(JSON.stringify({ status: res.status, ms: Math.round(performance.now() - t0), usage: json.usage, timings: json.timings, finish: json.choices?.[0]?.finish_reason, error: json.error }, null, 1));
console.log('reasoning:', (json.choices?.[0]?.message?.reasoning_content ?? '').slice(0, 300));
console.log('content:', json.choices?.[0]?.message?.content);
