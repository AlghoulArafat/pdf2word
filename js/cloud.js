// الوضع السحابي: قراءة الصفحات المصوّرة بموديل رؤية من Gemini بمفتاح المستخدم.
// مقفول افتراضيًا. لا يُرسل أي شيء إلا عندما يفتح المستخدم المفتاح ويضع مفتاحه.

const BASE = 'https://generativelanguage.googleapis.com/v1beta';

const PROMPT = 'استخرج كل النص العربي الظاهر في هذه الصفحة كما هو، سطرًا بسطر، مع الحفاظ على ترتيب الفقرات والأسطر. ' +
  'لا تترجم ولا تشرح ولا تضف أي تعليق. إن لم يوجد نص فاترك الرد فارغًا.';

async function readError(res) {
  let msg = '';
  try {
    const j = await res.json();
    msg = (j.error && (j.error.message || j.error.status)) || '';
  } catch (e) { /* ليس JSON */ }
  return msg || ('HTTP ' + res.status);
}

export async function visionPage(dataUrl, { key, model = 'gemini-2.5-flash', timeoutMs = 60000 } = {}) {
  if (!key) throw new Error('لا يوجد مفتاح Gemini');
  const m = /^data:(image\/(?:jpeg|png));base64,(.*)$/.exec(dataUrl || '');
  if (!m) throw new Error('صورة الصفحة غير صالحة');
  const url = `${BASE}/models/${encodeURIComponent(model)}:generateContent`;
  const body = {
    contents: [{ role: 'user', parts: [{ text: PROMPT }, { inline_data: { mime_type: m[1], data: m[2] } }] }],
    generationConfig: { temperature: 0, maxOutputTokens: 8192 },
  };
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  let res;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: ctrl ? ctrl.signal : undefined,
    });
  } finally { if (timer) clearTimeout(timer); }

  if (!res.ok) throw new Error('تعذّر الاتصال بالنموذج: ' + await readError(res));
  const data = await res.json();
  const cand = (data.candidates || [])[0];
  if (!cand) {
    const block = data.promptFeedback && data.promptFeedback.blockReason;
    throw new Error(block ? 'رفض النموذج قراءة الصفحة: ' + block : 'لم يُرجع النموذج نتيجة');
  }
  const parts = (cand.content && cand.content.parts) || [];
  return parts.map(p => p.text || '').join('\n').trim();
}

/** قائمة الموديلات المتاحة للمفتاح — تُستخدم في زرار «اختبار الاتصال» */
export async function listModels(key) {
  if (!key) throw new Error('لا يوجد مفتاح Gemini');
  const res = await fetch(`${BASE}/models?pageSize=100`, { headers: { 'x-goog-api-key': key } });
  if (!res.ok) throw new Error('تعذّر قراءة قائمة الموديلات: ' + await readError(res));
  const data = await res.json();
  const models = (data.models || []).map(m => ({
    name: String(m.name || '').replace(/^models\//, ''),
    methods: m.supportedGenerationMethods || [],
    display: m.displayName || '',
  })).filter(m => m.methods.includes('generateContent'));
  return models;
}

/** يختار موديل رؤية مناسبًا من القائمة (يفضّل flash) */
export function pickVisionModel(models) {
  const names = models.map(m => m.name);
  const prefs = [/^gemini-2\.5-flash$/, /^gemini-2\.0-flash$/, /flash$/, /pro$/];
  for (const p of prefs) {
    const hit = names.find(n => p.test(n));
    if (hit) return hit;
  }
  return names[0] || null;
}
