// 測試「病理報告結構化」範例：以虛構的病理報告驗證
import OpenAI from 'openai';
const client = new OpenAI({ baseURL: 'http://localhost:8080/v1', apiKey: 'llama.cpp' });
// 虛構報告，僅供測試
const reportText = `SURGICAL PATHOLOGY REPORT (synthetic example)
Specimen: Right breast, modified radical mastectomy with axillary lymph node dissection.
Diagnosis: Invasive ductal carcinoma, no special type, Nottingham grade 2 (tubules 3, nuclei 2, mitoses 1).
Tumor size: 2.4 cm in greatest dimension.
Margins: All margins negative; closest margin (deep) 0.6 cm.
Lymph nodes: Metastatic carcinoma in 2 of 14 axillary lymph nodes (2/14); largest deposit 4 mm, no extranodal extension.
Pathologic stage (AJCC 8th): pT2 pN1a.`;
const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    organ: { type: 'string' },
    histologic_type: { type: 'string' },
    grade: { type: ['string', 'null'] },
    margin_status: { type: 'string', enum: ['negative', 'positive', 'not reported'] },
    lymph_nodes_positive: { type: ['integer', 'null'] },
    lymph_nodes_examined: { type: ['integer', 'null'] },
    pT: { type: ['string', 'null'] },
    pN: { type: ['string', 'null'] },
  },
  required: ['organ', 'histologic_type', 'grade', 'margin_status', 'lymph_nodes_positive', 'lymph_nodes_examined', 'pT', 'pN'],
  additionalProperties: false,
};

const completion = await client.chat.completions.create({
  model: 'medgemma-2-E4B-it',
  messages: [
    {
      role: 'system',
      content: 'You extract structured data from pathology reports. Only use information stated in the report. Use null when a field is not reported. pT and pN are AJCC categories such as pT2 or pN1a: copy them only if the report states them, and never derive them from tumor size or lymph node counts.',
    },
    { role: 'user', content: reportText },
  ],
  temperature: 0,
  response_format: {
    type: 'json_schema',
    json_schema: { name: 'pathology_report', schema: REPORT_SCHEMA, strict: true },
  },
  // @ts-expect-error `llama.cpp` 的擴充參數
  chat_template_kwargs: { enable_thinking: false },
});

const result = JSON.parse(completion.choices[0].message.content ?? '');
// 擷取的文字必須逐字出現在報告中，否則視為未記載
for (const key of ['histologic_type', 'grade', 'pT', 'pN']) {
  const value = result[key];
  if (typeof value === 'string' && !reportText.toLowerCase().includes(value.toLowerCase())) result[key] = null;
}
console.log(JSON.stringify(result));
