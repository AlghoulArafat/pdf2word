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

/**
 * يختار موديل رؤية من القائمة التي يرجعها ListModels.
 * يستبعد الموديلات غير المتعددة الوسائط (embedding/aqa/imagen/veo/tts/audio)،
 * ويرتّب: flash ثم flash-lite ثم pro، والأحدث رقمًا أولًا.
 */
export function pickVisionModel(models) {
  const bad = /embedding|aqa|imagen|veo|tts|audio|image-generation|learnlm/i;
  const cands = models
    .filter(m => m.methods.includes('generateContent'))
    .filter(m => /^gemini/i.test(m.name) && !bad.test(m.name));
  if (!cands.length) return null;
  const score = m => {
    const n = m.name;
    const ver = (n.match(/(\d+)\.(\d+)/) || [0, 0, 0]).slice(1).map(Number);
    let s = ver[0] * 100 + ver[1];
    if (/flash-lite/.test(n)) s += 40;
    else if (/flash/.test(n)) s += 60;
    else if (/pro/.test(n)) s += 20;
    if (/preview|exp/.test(n)) s -= 5;
    return s;
  };
  cands.sort((a, b) => score(b) - score(a));
  return cands[0].name;
}

/** يحدّد الموديل: يحتفظ بالمحفوظ إن كان موجودًا فعلًا، وإلا يجلب القائمة ويختار */
export async function resolveModel(key, current) {
  const models = await listModels(key);
  if (!models.length) throw new Error('لا توجد موديلات متاحة لهذا المفتاح');
  if (current && models.some(m => m.name === current)) return current;
  const pick = pickVisionModel(models);
  if (!pick) throw new Error('لا يوجد موديل يدعم قراءة الصور لهذا المفتاح');
  return pick;
}
