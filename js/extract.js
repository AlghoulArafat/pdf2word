// استخراج نص PDF العربي: pdf.js + إصلاحات النص العربية المستخدمة من محرك مسموع + OCR على الجهاز + رؤية سحابية اختيارية.
import { repairArabic, looksReversed } from './textfix.js';
import { buildDoc } from './order.js';
import { repairPdfText, dropRunningHeads } from './pdftext.js';
import { loadLexicon } from './lexicon.js';
import { ocrImage, setOcrLogger } from './ocr.js';
import { visionPage } from './cloud.js';

let pdfjsP = null;
async function pdfjs() {
  if (pdfjsP) return pdfjsP;
  pdfjsP = (async () => {
    const lib = await import('../vendor/pdfjs/pdf.min.mjs');
    lib.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.mjs', import.meta.url).href;
    return lib;
  })();
  return pdfjsP;
}

const MARK_RE = /^[\u064B-\u0652\u0670\u0653-\u0655\u06D6-\u06ED\u0656-\u065F]+$/;
const isMark = s => MARK_RE.test(s);

function canvasFromImageData(img) {
  const { width: w, height: h, kind, data } = img;
  if (!data || !w || !h) return null;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d');
  const out = ctx.createImageData(w, h);
  const d = out.data;
  if (kind === 3 || data.length === w * h * 4) {
    d.set(data.length === w * h * 4 ? data : data.subarray(0, w * h * 4));
  } else if (kind === 2 || data.length === w * h * 3) {
    for (let i = 0, j = 0; i < w * h; i++) {
      d[j++] = data[i * 3]; d[j++] = data[i * 3 + 1]; d[j++] = data[i * 3 + 2]; d[j++] = 255;
    }
  } else if (kind === 1) {
    const rowBytes = (w + 7) >> 3;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const bit = (data[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
      const v = bit ? 255 : 0;
      const j = (y * w + x) * 4;
      d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255;
    }
  } else return null;
  ctx.putImageData(out, 0, 0);
  return c;
}

async function pageImages(page, pdfjsLib, storeImage, pageNo) {
  const out = [];
  try {
    const ops = await page.getOperatorList();
    const OPS = pdfjsLib.OPS;
    for (let i = 0; i < ops.fnArray.length; i++) {
      const fn = ops.fnArray[i];
      let img = null;
      if (fn === OPS.paintImageXObject) {
        const id = ops.argsArray[i][0];
        try { img = page.objs.get(id); } catch (e) { img = null; }
      } else if (fn === OPS.paintInlineImageXObject) {
        img = ops.argsArray[i][0];
      }
      if (!img || !img.width || !img.height) continue;
      if (img.width < 48 || img.height < 48) continue;          // أيقونات وخطوط
      if (img.width * img.height < 6000) continue;
      const c = canvasFromImageData(img);
      if (!c) continue;
      const dataUrl = c.toDataURL('image/png');
      if (dataUrl.length < 1200) continue;
      const imageId = await storeImage(dataUrl);
      out.push({ kind: 'image', imageId, w: img.width, h: img.height, page: pageNo, desc: 'صورة من الصفحة ' + pageNo });
      if (out.length >= 12) break;
    }
  } catch (e) { console.warn('images failed', pageNo, e && e.message); }
  return out;
}

async function renderPage(page, vp, maxSide, dpi = 200) {
  // دقة الرسم: ٢٠٠ نقطة/بوصة هي الأفضل قياسًا (انظر REPORT)؛ maxSide سقف أمان للصفحات الكبيرة
  const scale = Math.min(dpi / 72, maxSide / Math.max(vp.width, vp.height));
  const v2 = page.getViewport({ scale });
  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(v2.width);
  canvas.height = Math.floor(v2.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: ctx, viewport: v2 }).promise;
  return { canvas, scale };
}

function ocrToPage({ ocr, scale }, vp) {
  const items = ocr.lines.map(l => ({
    str: l.text,
    x: l.x / scale,
    y: l.y / scale,
    w: Math.max(8, (l.x1 - l.x) / scale),
    size: Math.max(8, (l.h || 14) / scale),
    bold: false,
  }));
  return { width: vp.width, height: vp.height, items };
}

/** يحوّل فقرات تبدأ برمز نقطة أو رقم إلى كتلة قائمة حقيقية */
export function detectLists(blocks) {
  const BULLET = /^([•▪◦·‣∙●○\-–—*])\s+/;
  const NUM = /^([٠-٩0-9]{1,2}[.)\-]|[٠-٩0-9]{1,2}\s*[-–])\s+/;
  const out = [];
  let i = 0;
  while (i < blocks.length) {
    const b = blocks[i];
    if (b.kind === 'para' && b.indent > 9) {
      const items = [];
      let j = i;
      while (j < blocks.length && blocks[j].kind === 'para' && blocks[j].indent > 9) {
        items.push(String(blocks[j].text).replace(BULLET, '').replace(NUM, '').trim());
        j++;
      }
      if (items.length >= 2) { out.push({ kind: 'list', ordered: false, items }); i = j; continue; }
    }
    if (b.kind === 'para' && (BULLET.test(b.text) || NUM.test(b.text))) {
      const ordered = NUM.test(b.text);
      const items = [];
      let j = i;
      while (j < blocks.length && blocks[j].kind === 'para') {
        const t = blocks[j].text;
        const m = ordered ? NUM.exec(t) : BULLET.exec(t);
        if (!m) break;
        items.push(t.replace(m[0], '').trim());
        j++;
      }
      if (items.length >= 2) {
        out.push({ kind: 'list', ordered, items });
        i = j;
        continue;
      }
    }
    out.push(b);
    i++;
  }
  return out;
}

export function textOf(blocks) {
  const parts = [];
  for (const b of blocks || []) {
    if (b.kind === 'heading' || b.kind === 'para' || b.kind === 'quote') parts.push(b.text);
    else if (b.kind === 'list') for (const it of b.items) parts.push('• ' + it);
    else if (b.kind === 'table') {
      const t = b.table;
      if (t.header) parts.push(t.header.join(' | '));
      for (const r of t.rows) parts.push(r.join(' | '));
    }
  }
  return parts.join('\n\n');
}

/** تصحيح محافظ لكلمات OCR: كلمة غير معروفة → أقرب كلمة قاموس واحدة بمسافة حرف واحد */
export function correctWords(text, dict) {
  if (!dict || !dict.size) return text;
  const norm = w => w.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652\u0640]/g, '');
  const known = new Set();
  for (const w of dict) known.add(norm(w));
  const L = 'ابتثجحخدذرزسشصضطظعغفقكلمنهوي';
  const M = /^([\u0621-\u064A]{4,})([^\u0621-\u064A]*)$/;
  return String(text).split(/(\s+)/).map(tok => {
    const m = M.exec(tok);
    if (!m) return tok;
    const core = m[1];
    if (known.has(norm(core))) return tok;
    const hits = new Set();
    const push = c => { if (known.has(norm(c))) hits.add(c); };
    for (let i = 0; i < core.length; i++) push(core.slice(0, i) + core.slice(i + 1));
    for (let i = 0; i < core.length - 1; i++) push(core.slice(0, i) + core[i + 1] + core[i] + core.slice(i + 2));
    for (let i = 0; i < core.length; i++) for (const ch of L) push(core.slice(0, i) + ch + core.slice(i + 1));
    for (let i = 0; i <= core.length; i++) for (const ch of L) push(core.slice(0, i) + ch + core.slice(i));
    return hits.size === 1 ? [...hits][0] + m[2] : tok;
  }).join('');
}

/** نسبة الكلمات العربية الموجودة في القاموس — تكشف طبقة نص مبدّلة الحروف */
export function dictRatio(text, dict) {
  if (!dict || !dict.size) return { ratio: 1, tokens: 0 };
  const norm = w => w.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652\u0640]/g, '');
  const toks = String(text || '').match(/[\u0621-\u064A]{2,}/g) || [];
  if (!toks.length) return { ratio: 1, tokens: 0 };
  let hit = 0;
  for (const t of toks) if (dict.has(t) || dict.has(norm(t))) hit++;
  return { ratio: hit / toks.length, tokens: toks.length };
}

/** يفصل الكلمات العربية الملتصقة (تحتويعلى ← تحتوي على) بقاموس الكلمات */
export function repairSpacing(text, dict) {
  if (!dict || !dict.size) return text;
  const M = /^([\u0621-\u064A]{7,})([^\u0621-\u064A]*)$/;
  const norm = w => w.replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[\u064B-\u0652]/g, '');
  let normSet = null;
  const has = w => {
    if (dict.has(w)) return true;
    if (!normSet) { normSet = new Set(); for (const x of dict) normSet.add(norm(x)); }
    return normSet.has(norm(w));
  };
  return String(text).split(/(\s+)/).map(tok => {
    const m = M.exec(tok);
    if (!m) return tok;
    const core = m[1], tail = m[2];
    if (has(core)) return tok;
    for (let i = core.length - 3; i >= 3; i--) {
      const a = core.slice(0, i), b = core.slice(i);
      if (has(a) && has(b)) return a + ' ' + b + tail;
    }
    return tok;
  }).join('');
}

export function countBlocks(blocks) {
  let h = 0, t = 0, im = 0, li = 0;
  for (const b of blocks || []) {
    if (b.kind === 'heading') h++;
    else if (b.kind === 'table') t++;
    else if (b.kind === 'image') im++;
    else if (b.kind === 'list') li++;
  }
  return { headings: h, tables: t, images: im, lists: li };
}

/**
 * extractPdf(arrayBuffer, opts) → { blocks, pages, stats }
 * opts: { onProgress, quality, cloud:{enabled,key,model}, storeImage, skipRunning }
 */
export async function extractPdf(arrayBuffer, opts = {}) {
  const { onProgress = () => {}, quality = 'high', cloud = {}, storeImage = async () => null, skipRunning = true } = opts;
  const lib = await pdfjs();
  const high = quality !== 'fast';
  let dict = null;
  try { dict = await loadLexicon(); } catch (e) {}   // مطلوب أيضًا لكاشف الطبقة التالفة

  const task = lib.getDocument({ data: arrayBuffer, isEvalSupported: false, useSystemFonts: true });
  const pdf = await task.promise;
  const pages = [];
  const stats = { repairedItems: 0, scannedPages: 0, totalPages: pdf.numPages, cloudPages: 0, cloudFailed: 0, garbagePages: 0, images: 0, source: 'text' };
  const pageInfo = {};   // { صفحة: { reason, ratio } }
  const ocrPageSet = new Set();
  const pageImagesOut = [];

  for (let p = 1; p <= pdf.numPages; p++) {
    onProgress(Math.round(((p - 1) / pdf.numPages) * 82), `تحليل الصفحة ${p} من ${pdf.numPages}`);
    const page = await pdf.getPage(p);
    const vp = page.getViewport({ scale: 1 });
    const tc = await page.getTextContent();
    const styles = tc.styles || {};
    const reversePage = looksReversed(tc.items.map(x => x.str || '').join(' '));
    const items = [];
    for (const it of tc.items) {
      if (!it.str) continue;
      const tr = it.transform;
      const size = Math.hypot(tr[2], tr[3]) || Math.abs(tr[3]) || 10;
      const fam = (styles[it.fontName] || {}).fontFamily || it.fontName || '';
      const bold = /bold|black|heavy|demi|semibold/i.test(fam);
      if (!it.str.trim()) {
        items.push({ str: ' ', x: tr[4], y: vp.height - tr[5], w: it.width || 0, size, bold, space: true });
        continue;
      }
      if (isMark(it.str)) continue;
      const rep = repairArabic(it.str, reversePage);
      if (rep.fixed) stats.repairedItems++;
      items.push({ str: rep.text, x: tr[4], y: vp.height - tr[5], w: it.width || 0, size, bold });
    }
    const charCount = items.reduce((a, i) => a + i.str.length, 0);
    const imgs = await pageImages(page, lib, storeImage, p);
    stats.images += imgs.length;

    // طبقة نص موجودة لكنها مبدّلة الحروف (Word قديم) → نعاملها كصفحة مصوّرة
    let broken = null;
    if (charCount >= 25 && dict) {
      const dr = dictRatio(items.filter(i => !i.space).map(i => i.str).join(' '), dict);
      if (dr.tokens >= 15 && dr.ratio < 0.6) {
        broken = dr;
        stats.garbagePages++;
        pageInfo[p] = { reason: 'broken-layer', ratio: Math.round(dr.ratio * 100), tokens: dr.tokens };
      }
    }

    if (charCount < 25 || broken) {
      stats.scannedPages++;
      ocrPageSet.add(p);
      if (!pageInfo[p]) pageInfo[p] = { reason: 'no-text' };
      onProgress(Math.round(((p - 0.4) / pdf.numPages) * 82), `صفحة ${p} مصوّرة — قراءة بصرية`);
      let done = false;
      if (cloud && cloud.enabled && cloud.key) {
        try {
          const r = await renderPage(page, vp, high ? 2000 : 1400);
          const dataUrl = r.canvas.toDataURL('image/jpeg', 0.86);
          const text = await visionPage(dataUrl, { key: cloud.key, model: cloud.model });
          if (text && text.trim().length > 1) {
            const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
            const pageItems = lines.map((ln, k) => ({ str: ln, x: 40, y: 60 + k * 22, w: Math.max(40, ln.length * 7), size: 12, bold: false }));
            pages.push({ width: vp.width, height: vp.height, items: pageItems, images: imgs });
            stats.cloudPages++;
            done = true;
          }
        } catch (e) {
          const msg = String((e && e.message) || e);
          stats.cloudError = msg;
          stats.cloudFailed++;
          (stats.cloudErrors || (stats.cloudErrors = [])).push({ page: p, message: msg });
        }
      }
      if (!done) {
        try {
          const r = await renderPage(page, vp, high ? 2600 : 1600, 200);
          const ocr = await ocrImage(r.canvas, { dpi: 200 });
          if (ocr.lines.length) pages.push({ ...ocrToPage({ ocr, scale: r.scale }, vp), images: imgs });
          else pages.push({ width: vp.width, height: vp.height, items: [], images: imgs });
          const pageImg = await storeImage(r.canvas.toDataURL('image/jpeg', 0.8));
          const last = pages[pages.length - 1];
          if (pageImg) { last.pageImage = pageImg; pageImagesOut.push({ page: p, imageId: pageImg }); }
        } catch (e) {
          console.warn('OCR page failed', p, e && e.message);
          pages.push({ width: vp.width, height: vp.height, items: [], images: imgs });
        }
      }
    } else {
      pages.push({ width: vp.width, height: vp.height, items, images: imgs });
    }
    page.cleanup();
  }

  onProgress(88, 'ترتيب القراءة');
  let blocks = buildDoc(pages, { skipRunningHeads: skipRunning && high });

  // القراءة البصرية لا تعطي أحجام خطوط موثوقة، فلا نستنتج عناوين من صفحاتها
  if (ocrPageSet.size) {
    blocks = blocks.map(b => (ocrPageSet.has(b.page) && b.kind === 'heading'
      ? { kind: 'para', page: b.page, text: b.text, size: b.size } : b));
  }

  // إصلاح التصاق الكلمات الناتج عن القراءة البصرية (بقاموس الكلمات)
  if (dict && dict.size && ocrPageSet.size) {
    const fix = t => correctWords(repairSpacing(t, dict), dict);
    blocks = blocks.map(b => {
      if (!ocrPageSet.has(b.page)) return b;
      if (b.text) return { ...b, text: fix(b.text) };
      if (b.kind === 'list') return { ...b, items: b.items.map(fix) };
      return b;
    });
  }

  // الصور: تُدرج في موضع صفحتها داخل تسلسل الكتل
  const withImages = [];
  let pageCursor = 0;
  for (const b of blocks) {
    const bp = b.page || 1;
    while (pageCursor < pages.length && pageCursor < bp) {
      for (const im of (pages[pageCursor].images || [])) withImages.push(im);
      pageCursor++;
    }
    withImages.push(b);
  }
  while (pageCursor < pages.length) {
    for (const im of (pages[pageCursor].images || [])) withImages.push(im);
    pageCursor++;
  }
  blocks = withImages;

  if (high) {
    blocks = blocks.map(b => (b.text ? { ...b, text: repairPdfText(b.text) } : b));
    if (skipRunning) blocks = dropRunningHeads(blocks);
  }
  blocks = detectLists(blocks);

  stats.source = stats.scannedPages === 0 ? 'text'
    : stats.scannedPages >= pdf.numPages ? 'ocr' : 'mixed';
  stats.pageInfo = pageInfo;
  onProgress(100, 'تم');
  return { blocks, pages: pdf.numPages, stats, pageImages: pageImagesOut, pageInfo };
}
