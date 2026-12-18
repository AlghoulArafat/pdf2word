// نقطة التشغيل: التوجيه والأحداث وكل الوظائف
import { S } from './state.js';
import { store, uid } from './store.js';
import { libraryHTML, importHTML, toast, esc, arNum, fmtSize } from './ui.js';
import { resultHTML, previewHTML, settingsHTML } from './screens.js';
import { extractPdf, textOf, countBlocks } from './extract.js';
import { buildDocx } from './docx.js';
import { makeZip } from './zip.js';
import { saveFile, copyText } from './export.js';
import { listModels, pickVisionModel, visionPage, resolveModel } from './cloud.js';

const app = document.getElementById('app');
const picker = document.getElementById('filepick');

function render() {
  app.dataset.screen = S.screen;
  if (S.screen === 'library' || S.screen === 'select') app.innerHTML = libraryHTML();
  else if (S.screen === 'import') app.innerHTML = importHTML();
  else if (S.screen === 'result') app.innerHTML = resultHTML();
  else if (S.screen === 'preview') app.innerHTML = previewHTML();
  else if (S.screen === 'settings') app.innerHTML = settingsHTML();
  window.scrollTo(0, 0);
}

function go(screen) { S.screen = screen; render(); }

async function refreshDocs() {
  const docs = await store.allDocs();
  S.docs = docs.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
}

// ============ الاستيراد والتحويل ============
function openPicker() {
  picker.value = '';
  picker.click();
}

picker.addEventListener('change', () => {
  const f = picker.files && picker.files[0];
  if (!f) return;
  if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') {
    toast('الملف ليس PDF', 'bad');
    return;
  }
  S.pending = { file: f, name: f.name, size: f.size };
  S.progress = { pct: 0, label: 'جاهز للتحويل' };
  go('import');
});

function setProgress(pct, label) {
  S.progress = { pct, label };
  const fill = document.getElementById('pfill');
  const lbl = document.getElementById('plabel');
  const p = document.getElementById('ppct');
  if (fill) fill.style.width = pct + '%';
  if (lbl && label) lbl.textContent = label;
  if (p) p.textContent = arNum(Math.round(pct)) + '٪';
}

async function convert() {
  const p = S.pending;
  if (!p || S.busy) return;
  S.busy = true;
  render();
  setProgress(2, 'قراءة الملف');
  try {
    const buf = await p.file.arrayBuffer();
    const st = S.settings;
    let cloudModel = st.cloudModel;
    let cloudReady = !!(st.cloud && st.cloudKey);
    let cloudNote = '';
    if (cloudReady && !cloudModel) {
      setProgress(3, 'جلب قائمة الموديلات من جوجل');
      try {
        cloudModel = await resolveModel(st.cloudKey, '');
        await saveSetting('cloudModel', cloudModel);
      } catch (e) {
        cloudReady = false;
        cloudNote = 'تعذّر جلب الموديلات: ' + (e && e.message ? e.message : 'خطأ');
      }
    }
    const res = await extractPdf(buf, {
      quality: st.quality,
      skipRunning: st.skipRunning !== false,
      cloud: { enabled: cloudReady, key: st.cloudKey, model: cloudModel },
      onProgress: (pct, label) => setProgress(Math.min(99, pct), label),
      storeImage: async (dataUrl) => { const id = uid(); await store.putBlob(id, dataUrl); return id; },
    });
    const blocks = res.blocks || [];
    const text = textOf(blocks);
    const doc = {
      id: uid(), name: p.name, size: p.size, pages: res.pages,
      source: res.stats.source, createdAt: Date.now(), mode: S.mode,
      blocks, text, counts: countBlocks(blocks),
      cloudPages: res.stats.cloudPages || 0,
      cloudFailed: res.stats.cloudFailed || 0,
      cloudError: (res.stats.cloudErrors && res.stats.cloudErrors[0] && res.stats.cloudErrors[0].message) || cloudNote || '',
      pageImages: res.pageImages || [],
      pageInfo: res.pageInfo || {},
      garbagePages: res.stats.garbagePages || 0,
    };
    await store.putDoc(doc);
    S.doc = doc;
    await refreshDocs();
    S.busy = false;
    S.pending = null;
    setProgress(100, 'تم');
    go('result');
    if (doc.cloudFailed) toast('الوضع السحابي فشل: ' + doc.cloudError, 'bad');
    else if (!text.trim()) toast('لم يُعثر على نص في هذا الملف', 'bad');
    else if (doc.source === 'ocr') toast('قُرئ بالصورة: ' + arNum(res.stats.scannedPages) + ' صفحة');
  } catch (e) {
    S.busy = false;
    render();
    toast('تعذّر التحويل: ' + (e && e.message ? e.message : 'خطأ غير معروف'), 'bad');
  }
}

// ============ المكتبة ============
async function openDoc(id) {
  const d = await store.getDoc(id);
  if (!d) { toast('الملف غير موجود', 'bad'); return; }
  S.doc = d;
  S.mode = d.mode || 'full';
  go('result');
}

async function loadPreviewImgs(d) {
  const map = {};
  for (const b of d.blocks || []) {
    if (b.kind === 'image' && b.imageId && !map[b.imageId]) {
      const v = await store.getBlob(b.imageId);
      if (v) map[b.imageId] = v;
    }
  }
  S.previewImgs = map;
}

// ============ التصدير والنسخ ============
function baseName(n) { return String(n || 'مستند').replace(/\.pdf$/i, '').trim() || 'مستند'; }

async function exportDoc(mode) {
  const d = S.doc;
  if (!d) return;
  try {
    const bytes = await buildDocx({
      title: baseName(d.name), blocks: d.blocks, mode,
      getBlob: id => store.getBlob(id),
    });
    const suffix = mode === 'text' ? ' - نص' : ' - Word';
    const r = await saveFile(baseName(d.name) + suffix + '.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document', bytes);
    if (r.ok) toast('تم حفظ ملف Word في ' + r.where, 'good');
    else toast('تعذّر الحفظ: ' + r.where, 'bad');
  } catch (e) {
    toast('تعذّر التصدير: ' + (e && e.message ? e.message : 'خطأ'), 'bad');
  }
}

async function copyAll() {
  const d = S.doc;
  if (!d) return;
  const ok = await copyText(d.text || '');
  toast(ok ? 'تم نسخ النص كاملًا' : 'تعذّر النسخ — حدّد النص يدويًا', ok ? 'good' : 'bad');
  const btn = document.getElementById('copybtn');
  if (btn && ok) {
    const old = btn.innerHTML;
    btn.innerHTML = btn.innerHTML.replace('انسخ النص', 'تم النسخ');
    setTimeout(() => { btn.innerHTML = old; }, 1800);
  }
}

// ============ التحديد ============
function startSelect() { S.selecting = true; S.selected.clear(); go('select'); }
function cancelSelect() { S.selecting = false; S.selected.clear(); go('library'); }
function toggleSel(id) {
  if (S.selected.has(id)) S.selected.delete(id); else S.selected.add(id);
  render();
}

async function deleteSelected() {
  if (!S.selected.size) return;
  const n = S.selected.size;
  for (const id of [...S.selected]) await store.deleteDoc(id);
  S.selected.clear();
  await refreshDocs();
  S.selecting = false;
  go('library');
  toast('حُذف ' + arNum(n) + ' ملفًا', 'good');
}

async function batchExport() {
  if (!S.selected.size) return;
  const files = [];
  for (const id of S.selected) {
    const d = await store.getDoc(id);
    if (!d) continue;
    const bytes = await buildDocx({ title: baseName(d.name), blocks: d.blocks, mode: S.mode, getBlob: x => store.getBlob(x) });
    files.push({ name: baseName(d.name) + (S.mode === 'text' ? ' - نص' : ' - Word') + '.docx', data: bytes });
  }
  if (!files.length) { toast('لا ملفات للتصدير', 'bad'); return; }
  const zip = await makeZip(files);
  const r = await saveFile('تصدير-جماعي-' + arNum(files.length) + '.zip', 'application/zip', zip);
  toast(r.ok ? 'تم تصدير ' + arNum(files.length) + ' ملفًا في ' + r.where : 'تعذّر التصدير: ' + r.where, r.ok ? 'good' : 'bad');
}

// ============ الإعدادات ============
async function saveSetting(k, v) {
  S.settings[k] = v;
  await store.setSetting(k, v);
}

function sheet(html) {
  const w = document.createElement('div');
  w.className = 'sheet-wrap';
  w.innerHTML = `<div class="sheet" role="dialog" aria-modal="true">${html}</div>`;
  w.addEventListener('click', e => { if (e.target === w) w.remove(); });
  document.body.appendChild(w);
  return w;
}

function renameSheet() {
  const d = S.doc;
  if (!d) return;
  const w = sheet(`
    <h3>إعادة تسمية الملف</h3>
    <input type="text" id="namein" value="${esc(d.name)}" dir="auto">
    <div class="hint">الاسم يظهر في المكتبة وفي اسم ملف Word المُصدَّر.</div>
    <div class="acts">
      <button class="btn primary" data-k="save">حفظ</button>
      <button class="btn ghost" data-k="cancel">إلغاء</button>
    </div>`);
  const inp = w.querySelector('#namein');
  inp.focus(); inp.select();
  w.querySelector('[data-k=cancel]').onclick = () => w.remove();
  w.querySelector('[data-k=save]').onclick = async () => {
    const v = inp.value.trim();
    if (!v) { toast('اكتب اسمًا للملف', 'bad'); return; }
    const name = /\.pdf$/i.test(v) ? v : v + '.pdf';
    d.name = name;
    await store.putDoc(d);
    await refreshDocs();
    w.remove();
    render();
    toast('تم تغيير الاسم', 'good');
  };
}

function replacePageText(d, pageNo, text) {
  const lines = text.split(/\n+/).map(s => s.trim()).filter(Boolean);
  const newBlocks = lines.map(t => ({ kind: 'para', page: pageNo, text: t }));
  const pageImgs = d.blocks.filter(b => b.page === pageNo && b.kind === 'image');
  const out = [];
  let inserted = false;
  for (const b of d.blocks) {
    if (b.page === pageNo) {
      if (!inserted) { out.push(...pageImgs, ...newBlocks); inserted = true; }
      continue;
    }
    out.push(b);
  }
  if (!inserted) out.push(...pageImgs, ...newBlocks);
  d.blocks = out;
  d.text = textOf(d.blocks);
  d.counts = countBlocks(d.blocks);
  if (d.pageInfo && d.pageInfo[pageNo]) d.pageInfo[pageNo].read = 'cloud';
}

async function cloudAllPages() {
  const d = S.doc;
  if (!d) return;
  if (!S.settings.cloudKey) { toast('أضف مفتاح Gemini أولًا', 'bad'); return; }
  const pages = (d.pageImages || []).map(x => x.page);
  if (!pages.length) { toast('لا توجد صفحات محفوظة للقراءة السحابية', 'bad'); return; }
  let model = S.settings.cloudModel;
  if (!model) {
    try { model = await resolveModel(S.settings.cloudKey, ''); await saveSetting('cloudModel', model); }
    catch (e) { toast('تعذّر جلب الموديلات: ' + (e && e.message ? e.message : 'خطأ'), 'bad'); return; }
  }
  let ok = 0, fail = 0, lastErr = '';
  for (let i = 0; i < pages.length; i++) {
    const pg = pages[i];
    toast('قراءة سحابية: صفحة ' + arNum(i + 1) + ' من ' + arNum(pages.length));
    try {
      const entry = d.pageImages.find(x => x.page === pg);
      const dataUrl = await store.getBlob(entry.imageId);
      const text = await visionPage(dataUrl, { key: S.settings.cloudKey, model });
      if (!text || text.trim().length < 2) throw new Error('لم يرجع نص');
      replacePageText(d, pg, text);
      ok++;
    } catch (e) { fail++; lastErr = (e && e.message) || 'خطأ'; }
  }
  d.cloudPages = (d.cloudPages || 0) + ok;
  d.cloudFailed = (d.cloudFailed || 0) + fail;
  if (fail) d.cloudError = lastErr;
  await store.putDoc(d);
  await refreshDocs();
  render();
  toast(fail
    ? 'تمت ' + arNum(ok) + ' صفحة، وفشلت ' + arNum(fail) + ': ' + lastErr
    : 'تمت قراءة ' + arNum(ok) + ' صفحة سحابيًا', fail ? 'bad' : 'good');
}

function cloudPageSheet() {
  const d = S.doc;
  if (!d) return;
  const pages = d.pageImages || [];
  if (!pages.length) { toast('لا توجد صفحات مصوّرة في هذا المستند', 'bad'); return; }
  if (!S.settings.cloudKey) { toast('أضف مفتاح Gemini أولاً', 'bad'); return; }
  const rows = pages.map(pg => `
    <div class="srow">
      <div class="grow"><div class="t">صفحة ${arNum(pg.page)}</div><div class="d">مقروءة بالصورة على الجهاز</div></div>
      <button class="linkbtn" data-p="${pg.page}">اقرأها بالسحابة</button>
    </div>`).join('');
  const w = sheet(`<h3>قراءة سحابية</h3>
    <div class="hint">تُرسل صورة الصفحة المختارة إلى موديل رؤية من Gemini، فيُستبدل النص المحلي لهذه الصفحة بنص يقرأه الموديل. باقي الصفحات لا تُرسل.</div>
    ${rows}
    <div class="acts"><button class="btn ghost" data-k="close">إغلاق</button></div>`);
  w.querySelector('[data-k=close]').onclick = () => w.remove();
  w.querySelectorAll('[data-p]').forEach(btn => {
    btn.onclick = () => cloudPage(Number(btn.dataset.p), btn, w);
  });
}

async function ensureModel() {
  if (S.settings.cloudModel) return S.settings.cloudModel;
  const m = await resolveModel(S.settings.cloudKey, '');
  await saveSetting('cloudModel', m);
  return m;
}

async function cloudPage(pageNo, btn, sheetEl) {
  const d = S.doc;
  if (!d) return;
  const entry = (d.pageImages || []).find(x => x.page === pageNo);
  if (!entry) { toast('لا توجد صورة محفوظة لهذه الصفحة', 'bad'); return; }
  const label = btn.textContent;
  btn.disabled = true;
  btn.textContent = 'جارٍ…';
  try {
    const dataUrl = await store.getBlob(entry.imageId);
    if (!dataUrl) throw new Error('الصورة غير موجودة');
    const model = await ensureModel();
    const text = await visionPage(dataUrl, { key: S.settings.cloudKey, model });
    if (!text || text.trim().length < 2) throw new Error('لم يرجع نص من النموذج');
    replacePageText(d, pageNo, text);
    d.cloudPages = (d.cloudPages || 0) + 1;
    await store.putDoc(d);
    await refreshDocs();
    if (sheetEl) sheetEl.remove();
    render();
    toast('تمت قراءة الصفحة ' + arNum(pageNo) + ' سحابيًا', 'good');
  } catch (e) {
    btn.disabled = false;
    btn.textContent = label;
    toast('تعذّر: ' + (e && e.message ? e.message : 'خطأ'), 'bad');
  }
}

function cloudKeySheet() {
  const w = sheet(`
    <h3>مفتاح Gemini</h3>
    <input type="password" id="keyin" placeholder="AIza…" value="${esc(S.settings.cloudKey)}" autocomplete="off" dir="ltr">
    <div class="hint">يُحفظ المفتاح على جهازك فقط، ولا يُرسل إلى أي جهة غير Google. يُستخدم لقراءة الصفحات المصوّرة عند فتح الوضع السحابي.</div>
    <div class="acts">
      <button class="btn primary" data-k="save">حفظ</button>
      <button class="btn ghost" data-k="cancel">إلغاء</button>
    </div>`);
  w.querySelector('[data-k=cancel]').onclick = () => w.remove();
  w.querySelector('[data-k=save]').onclick = async () => {
    const v = w.querySelector('#keyin').value.trim();
    await saveSetting('cloudKey', v);
    w.remove();
    render();
    toast(v ? 'حُفظ المفتاح' : 'أُزيل المفتاح', v ? 'good' : '');
  };
}

function modelSheet() {
  const w = sheet(`
    <h3>موديل الرؤية</h3>
    <input type="text" id="modelin" value="${esc(S.settings.cloudModel)}" placeholder="يُجلب من جوجل تلقائيًا" dir="ltr" autocomplete="off">
    <div class="hint">القائمة تأتي من جوجل (ListModels) بمفتاحك. اتركه فارغًا ليُختار موديل يدعم قراءة الصور تلقائيًا، أو اكتب اسمًا من القائمة.</div>
    <div class="acts">
      <button class="btn primary" data-k="save">حفظ</button>
      <button class="btn ghost" data-k="cancel">إلغاء</button>
    </div>`);
  w.querySelector('[data-k=cancel]').onclick = () => w.remove();
  w.querySelector('[data-k=save]').onclick = async () => {
    const v = w.querySelector('#modelin').value.trim();
    await saveSetting('cloudModel', v);
    w.remove();
    render();
    toast(v ? 'حُفظ الموديل: ' + v : 'سيُختار الموديل تلقائيًا من جوجل', 'good');
  };
}

async function cloudTest() {
  const st = S.settings;
  if (!st.cloudKey) { toast('أضف مفتاح Gemini أولًا', 'bad'); return; }
  toast('جارٍ اختبار الاتصال…');
  try {
    const models = await listModels(st.cloudKey);
    if (!models.length) { toast('المفتاح صالح لكن لا موديلات متاحة', 'bad'); return; }
    const pick = pickVisionModel(models);
    if (pick) await saveSetting('cloudModel', pick);
    render();
    toast('الاتصال ناجح · ' + arNum(models.length) + ' موديلًا', 'good');
  } catch (e) {
    toast('فشل الاختبار: ' + (e && e.message ? e.message : 'خطأ'), 'bad');
  }
}

async function chooseFolder() {
  if (window.AndroidSave) {
    await saveSetting('folder', 'التنزيلات (داخل التطبيق)');
    render();
    toast('يُحفظ الملف في مجلد التنزيلات على هذا الجهاز');
    return;
  }
  if (typeof window.showDirectoryPicker === 'function') {
    try {
      const h = await window.showDirectoryPicker({ mode: 'readwrite' });
      S.dirHandle = h;
      await saveSetting('folder', 'مجلد مخصص: ' + h.name);
      render();
      toast('مجلد الحفظ: ' + h.name, 'good');
      return;
    } catch (e) { /* أُلغيت */ }
  }
  await saveSetting('folder', 'التنزيلات');
  render();
  toast('يُحفظ الملف في مجلد التنزيلات');
}

// ============ الأحداث ============
app.addEventListener('click', async (e) => {
  const el = e.target.closest('[data-act]');
  if (!el) return;
  const act = el.dataset.act;
  const id = el.dataset.id;
  if (act === 'import') openPicker();
  else if (act === 'settings') go('settings');
  else if (act === 'back') {
    if (S.screen === 'result') go('library');
    else if (S.screen === 'preview') go('result');
    else if (S.screen === 'import') { S.pending = null; go('library'); }
    else go('library');
  }
  else if (act === 'mode') { S.mode = el.dataset.v; render(); }
  else if (act === 'pmode') { S.mode = el.dataset.v; render(); }
  else if (act === 'convert') convert();
  else if (act === 'open') openDoc(id);
  else if (act === 'copy') copyAll();
  else if (act === 'export') exportDoc(el.dataset.mode || S.mode);
  else if (act === 'rename') renameSheet();
  else if (act === 'preview') { if (S.doc) { await loadPreviewImgs(S.doc); go('preview'); } }
  else if (act === 'sort') { S.sort = el.dataset.v; render(); }
  else if (act === 'start-select') startSelect();
  else if (act === 'cancel-select') cancelSelect();
  else if (act === 'toggle') toggleSel(id);
  else if (act === 'sel-delete') deleteSelected();
  else if (act === 'sel-sort') { S.sort = S.sort === 'date' ? 'name' : 'date'; render(); toast(S.sort === 'date' ? 'ترتيب: الأحدث' : 'ترتيب: الاسم'); }
  else if (act === 'sel-export') batchExport();
  else if (act === 'cloud-toggle') {
    const on = !S.settings.cloud;
    await saveSetting('cloud', on);
    render();
    if (on && !S.settings.cloudKey) cloudKeySheet();
    else toast(on ? 'فُتح الوضع السحابي' : 'أُقفل الوضع السحابي — كل شيء يعمل دون اتصال');
  }
  else if (act === 'cloud-page-sheet') cloudPageSheet();
  else if (act === 'cloud-all') cloudAllPages();
  else if (act === 'cloud-key') cloudKeySheet();
  else if (act === 'cloud-model') modelSheet();
  else if (act === 'cloud-test') cloudTest();
  else if (act === 'quality') { await saveSetting('quality', el.dataset.v); render(); }
  else if (act === 'folder') chooseFolder();
});

app.addEventListener('input', (e) => {
  if (e.target.id === 'q') {
    S.q = e.target.value;
    const list = document.querySelector('.list');
    // إعادة رسم القائمة فقط للحفاظ على المؤشر داخل الحقل
    const html = libraryHTML();
    const tmp = document.createElement('div');
    tmp.innerHTML = html;
    const newList = tmp.querySelector('.list') || tmp.querySelector('.empty');
    if (list && newList) list.replaceWith(newList);
    else if (!list && newList) {
      const cur = document.querySelector('.empty');
      if (cur) cur.replaceWith(newList);
    }
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && S.selecting) cancelSelect();
});

// ============ التشغيل ============
(async function boot() {
  try {
    const st = await store.settings();
    Object.assign(S.settings, st || {});
    await refreshDocs();
  } catch (e) {
    toast('تعذّر فتح المخزن المحلي', 'bad');
  }
  render();
  window.__ready = true;
})();

// زر الرجوع في أندرويد: يرجع بين الشاشات، ويخرج من التطبيق عند المكتبة
window.__back = function () {
  if (S.selecting) { cancelSelect(); return 'handled'; }
  if (S.screen === 'preview') { go('result'); return 'handled'; }
  if (S.screen === 'result') { go('library'); return 'handled'; }
  if (S.screen === 'settings') { go('library'); return 'handled'; }
  if (S.screen === 'import') { S.pending = null; go('library'); return 'handled'; }
  return 'exit';
};

// عامل الخدمة لنسخة الويب فقط — لا يعمل داخل تطبيق أندرويد (127.0.0.1)
if ('serviceWorker' in navigator && location.hostname !== '127.0.0.1' && location.hostname !== 'localhost') {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
}

// للاختبارات ولجسر أندرويد
window.PDF2WORD = {
  S, go, render, convert, exportDoc, copyAll, openDoc, refreshDocs, extractPdf, buildDocx, makeZip, textOf,
};
