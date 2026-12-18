// شاشات النتيجة والمعاينة والإعدادات
import { S } from './state.js';
import { esc, arNum, fmtSize, bar, ICONS, toast } from './ui.js';
import { countBlocks } from './extract.js';

export function resultHTML() {
  const d = S.doc;
  if (!d) return bar({ title: 'النتيجة', back: true }) + '<div class="empty">لا يوجد مستند.</div>';
  const c = d.counts || countBlocks(d.blocks);
  const badge = d.source === 'text'
    ? '<span class="badge text">نص مباشر</span>'
    : '<span class="badge ocr">مقروء بالصورة</span>';
  const chars = arNum((d.text || '').replace(/\s/g, '').length);
  const scanned = (d.pageImages || []).length;
  const canCloud = !!(S.settings.cloud && S.settings.cloudKey && scanned);
  const pi = d.pageInfo || {};
  const ratios = Object.values(pi).filter(x => x.reason === 'broken-layer').map(x => x.ratio);
  const warn = [];
  if (d.garbagePages) {
    const lo = ratios.length ? Math.min(...ratios) : 0;
    const hi = ratios.length ? Math.max(...ratios) : 0;
    const pw = d.garbagePages === 1 ? 'صفحة واحدة' : d.garbagePages === 2 ? 'صفحتين' : (d.garbagePages <= 10 ? arNum(d.garbagePages) + ' صفحات' : arNum(d.garbagePages) + ' صفحة');
    warn.push(`طبقة النص تالفة في ${pw} (نسبة الكلمات المعروفة ${arNum(lo)}٪–${arNum(hi)}٪) — قُرئت بالصورة.`);
  }
  if (d.cloudError) warn.push('الوضع السحابي: ' + d.cloudError);
  return bar({
    title: 'النتيجة', sub: d.name, back: true,
    action: `<button class="iconbtn" data-act="rename" aria-label="إعادة تسمية">${ICONS.pencil}</button><button class="iconbtn" data-act="preview" aria-label="معاينة Word">${ICONS.eye}</button>`,
  }) + `
  <div class="resulthead">${badge}<span class="small muted">${arNum(d.pages)} صفحة · ${chars} حرفًا · ${arNum(c.headings)} عنوانًا</span><span class="spacer"></span>${canCloud ? `<button class="linkbtn" data-act="cloud-page-sheet">قراءة سحابية</button>` : ''}</div>
  ${warn.length ? `<div class="warncard">${warn.map(w => `<div>${esc(w)}</div>`).join('')}${canCloud ? `<button class="linkbtn" data-act="cloud-all">اقرأ المستند كله بالسحابة</button>` : ''}</div>` : ''}
  <div class="textcard card"><div class="txt" id="fulltext">${esc(d.text)}</div></div>
  <div class="bottom-actions">
    <button class="btn amber" data-act="copy" id="copybtn">${ICONS.copy}<span>انسخ النص</span></button>
    <div class="row" style="gap:10px">
      <button class="btn ghost" data-act="preview">${ICONS.eye}<span>معاينة Word</span></button>
      <button class="btn primary" data-act="export" data-mode="full">${ICONS.word}<span>تصدير Word</span></button>
    </div>
  </div>`;
}

function previewBlocks(blocks, mode, imgs) {
  const out = [];
  let n = 0;
  for (const b of blocks || []) {
    if (n >= 14) break;
    if (b.kind === 'heading') {
      if (mode === 'text') out.push(`<p>${esc(b.text)}</p>`);
      else out.push(b.level <= 1 ? `<h3>${esc(b.text)}</h3>` : `<h4>${esc(b.text)}</h4>`);
    } else if (b.kind === 'para' || b.kind === 'quote') {
      out.push(`<p>${esc(b.text)}</p>`);
    } else if (b.kind === 'list') {
      if (mode === 'text') { for (const it of b.items) out.push(`<p>• ${esc(it)}</p>`); }
      else out.push(`<${b.ordered ? 'ol' : 'ul'}>${b.items.map(i => `<li>${esc(i)}</li>`).join('')}</${b.ordered ? 'ol' : 'ul'}>`);
    } else if (b.kind === 'table' && mode !== 'text') {
      const t = b.table;
      const head = t.header ? `<tr>${t.header.map(c => `<th>${esc(c)}</th>`).join('')}</tr>` : '';
      const rows = t.rows.slice(0, 8).map(r => `<tr>${r.map(c => `<td>${esc(c)}</td>`).join('')}</tr>`).join('');
      out.push(`<table>${head}${rows}</table>`);
    } else if (b.kind === 'image' && mode !== 'text') {
      const src = imgs && imgs[b.imageId];
      if (src) out.push(`<img src="${src}" alt="صورة في المستند">`);
    }
    n++;
  }
  return out.join('');
}

export function previewHTML() {
  const d = S.doc;
  if (!d) return bar({ title: 'معاينة Word', back: true }) + '<div class="empty">لا يوجد مستند.</div>';
  const c = d.counts || countBlocks(d.blocks);
  const imgs = S.previewImgs || {};
  const has = (k) => (c[k] ? '' : ' off');
  return bar({ title: 'معاينة Word', sub: 'هكذا سيبدو الملف بعد التصدير', back: true }) + `
  <div class="chips" style="padding-top:8px">
    <button class="chip" data-act="pmode" data-v="text" aria-pressed="${S.mode === 'text'}">نص فقط</button>
    <button class="chip" data-act="pmode" data-v="full" aria-pressed="${S.mode === 'full'}">الملف بالكامل مع الشكل</button>
  </div>
  <div class="badges">
    <span class="b${has('headings')}">${ICONS.heading} العناوين ${arNum(c.headings)}</span>
    <span class="b${has('tables')}">${ICONS.table} الجداول ${arNum(c.tables)}</span>
    <span class="b${has('images')}">${ICONS.image} الصور ${arNum(c.images)}</span>
  </div>
  <div class="pagewrap"><div class="page">${previewBlocks(d.blocks, S.mode, imgs) || '<p class="ph">لا يوجد محتوى للمعاينة.</p>'}</div></div>
  <div class="bottom-actions">
    <div class="small muted" style="text-align:center">${S.mode === 'text' ? 'نص فقط: فقرات متصلة بدون تنسيق.' : 'الملف بالكامل: عناوين وجداول وقوايم وصور بترتيبها.'}</div>
    <button class="btn primary" data-act="export" data-mode="${S.mode}">${ICONS.word}<span>تصدير Word</span></button>
  </div>`;
}

export function settingsHTML() {
  const st = S.settings;
  const cloudOn = !!st.cloud;
  const soon = (t) => `<div class="srow disabled"><div class="grow"><div class="t">${t}</div></div><span class="badge soon">قريبًا</span></div>`;
  return bar({ title: 'الإعدادات', sub: 'كل شيء محلي على جهازك', back: true }) + `
  <h2 class="sect" style="margin-inline:18px">القراءة</h2>
  <div class="sect-card">
    <div class="srow">
      <div class="grow">
        <div class="t">الوضع السحابي</div>
        <div class="d">عند فتحه تُرسل كل صفحة مصوّرة إلى موديل رؤية من Gemini بمفتاحك. مقفول افتراضيًا، ولا تخرج أي صورة من الجهاز ما دام مقفولًا.</div>
      </div>
      <button class="switch" data-act="cloud-toggle" role="switch" aria-checked="${cloudOn}" aria-label="الوضع السحابي"></button>
    </div>
    ${cloudOn ? `
    <div class="srow">
      <div class="grow"><div class="t">مفتاح Gemini</div>
        <div class="d">${st.cloudKey ? 'محفوظ على هذا الجهاز: ••••' + esc(st.cloudKey.slice(-4)) : 'لم يُضف مفتاح بعد'}</div></div>
      <button class="linkbtn" data-act="cloud-key">${st.cloudKey ? 'تغيير' : 'إضافة'}</button>
    </div>
    <div class="srow">
      <div class="grow"><div class="t">الموديل</div><div class="d">${st.cloudModel ? esc(st.cloudModel) : 'يُجلب من جوجل تلقائيًا'}<br>يُرسل إلى Google: صورة الصفحة المصوّرة فقط، وقت التحويل.</div></div>
      <button class="linkbtn" data-act="cloud-model">تغيير</button>
      <button class="linkbtn" data-act="cloud-test">اختبار</button>
    </div>` : ''}
    <div class="srow">
      <div class="grow"><div class="t">جودة الاستخراج</div>
        <div class="d">${st.quality === 'high' ? 'دقيقة: قاموس كامل وإصلاحات أعمق ودقة أعلى في القراءة البصرية.' : 'سريعة: تحويل أسرع بإصلاحات أساسية.'}</div></div>
      <div class="seg" role="group" aria-label="جودة الاستخراج">
        <button data-act="quality" data-v="high" aria-pressed="${st.quality === 'high'}">دقيقة</button>
        <button data-act="quality" data-v="fast" aria-pressed="${st.quality === 'fast'}">سريعة</button>
      </div>
    </div>
    <div class="srow">
      <div class="grow"><div class="t">مجلد الحفظ</div><div class="d">${esc(st.folder)}</div></div>
      <button class="linkbtn" data-act="folder">تغيير</button>
    </div>
  </div>

  <h2 class="sect" style="margin-inline:18px">قريبًا</h2>
  <div class="sect-card">
    ${soon('تصدير الجداول إلى Excel')}
    ${soon('مزامنة المكتبة بين الأجهزة')}
    ${soon('تحويل دفعة ملفات في الخلفية')}
  </div>

  <h2 class="sect" style="margin-inline:18px">عن التطبيق</h2>
  <div class="sect-card">
    <div class="about">
      <div class="logo">${ICONS.word}</div>
      <div class="nm">تحويل PDF عربي إلى Word</div>
      <div>المطور: عرفات الغول</div>
      <div style="margin-top:4px">للتواصل:</div>
      <div><a href="tel:+201095979616" dir="ltr" style="unicode-bidi:isolate;letter-spacing:.5px">+20 109 597 9616</a></div>
      <div>الإصدار 1.1.3</div>
    </div>
  </div>
  <div style="height:24px"></div>`;
}
