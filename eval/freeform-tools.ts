import { readFile } from 'node:fs/promises';
const [file, think] = process.argv.slice(2);
const image = await readFile(file);
for (let i = 0; i < 4; i++) {
  const res = await fetch('http://localhost:8080/v1/chat/completions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'user', content: [
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${image.toString('base64')}` } },
        { type: 'text', text: 'This is an H&E-stained lymph node tile at about 20x magnification. Are metastatic tumor cells present? Answer in two or three sentences.' },
      ] }],
      max_tokens: 1024, tools: [{type:"function",function:{name:"get_datetime",description:"Returns the current local date and time in ISO 8601 format, with the IANA time zone name",parameters:{type:"object",properties:{},required:[]}}},{type:"function",function:{name:"get_info",description:"Get runtime info (OS name), may call when user asks about local files or shell commands",parameters:{type:"object",properties:{},required:[]}}}],
      ...(think === 'none' ? {} : { chat_template_kwargs: { enable_thinking: false } }),
    }),
  });
  const json = await res.json();
  const m = json.choices[0].message;
  console.log(`--- run ${i} finish=${json.choices[0].finish_reason} tokens=${json.usage.completion_tokens} reasoning_len=${(m.reasoning_content ?? '').length}`);
  console.log('CONTENT:', m.content.slice(0, 400).replace(/\n/g, ' | '));
}
