// الواجهة: أدوات مشتركة + شاشة المكتبة + شاشة الاستيراد + وضع التحديد
import { S } from './state.js';

export const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const AR_D = '٠١٢٣٤٥٦٧٨٩';
export const arNum = n => String(n).replace(/[0-9]/g, d => AR_D[+d]);

export function fmtSize(b) {
  if (!b && b !== 0) return '—';
  if (b >= 1048576) return arNum((b / 1048576).toFixed(1)) + ' م.ب';
  if (b >= 1024) return arNum(Math.round(b / 1024)) + ' ك.ب';
  return arNum(b) + ' بايت';
}

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
export function fmtDate(ts) {
  const d = new Date(ts);
  return arNum(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + arNum(d.getFullYear());
}

const svg = (p, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra}>${p}</svg>`;
export const ICONS = {
  gear: svg('<circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.5-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 3a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.5l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 1 1 0 4z"/>'),
  back: svg('<path d="M9 6l6 6-6 6"/>'),
  search: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>'),
  pdf: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M9 13h6M9 17h4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  check: svg('<path d="M4 12l5 5L20 6"/>', 'stroke-width="2.6"'),
  copy: svg('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>'),
  word: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M8.5 12.5l1.4 4 1.6-3 1.6 3 1.4-4"/>'),
  trash: svg('<path d="M4 7h16M9 7V5h6v2M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/>'),
  sort: svg('<path d="M7 4v16M4 17l3 3 3-3"/><path d="M14 7h6M14 12h4M14 17h2"/>'),
  zip: svg('<path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/><path d="M12 11v2M12 15v2"/>'),
  eye: svg('<path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z"/><circle cx="12" cy="12" r="2.6"/>'),
  table: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 10v10M15 10v10"/>'),
  image: svg('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M21 16l-5-5-6 6"/>'),
  heading: svg('<path d="M5 5v14M13 5v14M5 12h8"/><path d="M17 9h3v10"/>'),
  list: svg('<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>'),
  cloud: svg('<path d="M7 18a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.5-1.5A3.5 3.5 0 0 1 18 18z"/>'),
  folder: svg('<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>'),
  back2: svg('<path d="M15 6l-6 6 6 6"/>'),
  x: svg('<path d="M6 6l12 12M18 6L6 18"/>'),
  pencil: svg('<path d="M4 20h4l10-10a2.5 2.5 0 0 0-3.5-3.5L4 16v4z"/><path d="M13.5 6.5l4 4"/>'),
  clock: svg('<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>'),
};

export function toast(msg, kind = '') {
  const host = document.getElementById('toasts');
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.setAttribute('role', 'status');
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; }, 2200);
  setTimeout(() => el.remove(), 2600);
}

export function bar({ title, sub, back = false, action = '' }) {
  return `<div class="bar">
    ${back ? `<button class="iconbtn" data-act="back" aria-label="رجوع">${ICONS.back}</button>` : ''}
    <div class="titles"><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>
    ${action}
  </div>`;
}

// بحث عربي: تجاهل التشكيل وأشكال الألف
export function normAr(s) {
  return String(s || '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .toLowerCase().trim();
}

export function visibleDocs() {
  const q = normAr(S.q);
  let list = S.docs.slice();
  if (q) list = list.filter(d => normAr(d.name).includes(q));
  list.sort((a, b) => S.sort === 'name'
    ? String(a.name).localeCompare(String(b.name), 'ar')
    : (b.createdAt || 0) - (a.createdAt || 0));
  return list;
}

const sourceBadge = src => src === 'text'
  ? '<span class="badge text">نص مباشر</span>'
  : '<span class="badge ocr">مقروء بالصورة</span>';

export function filesLabel(n) {
  if (n === 0) return 'لا ملفات';
  if (n === 1) return 'ملف واحد';
  if (n === 2) return 'ملفان';
  if (n <= 10) return arNum(n) + ' ملفات';
  return arNum(n) + ' ملفًا';
}

export function docRow(d) {
  const sel = S.selected.has(d.id);
  const pages = d.pages ? arNum(d.pages) + ' صفحة' : '—';
  return `<div class="doc" data-act="${S.selecting ? 'toggle' : 'open'}" data-id="${d.id}" role="button" tabindex="0" aria-selected="${sel}">
    <div class="ficon">${ICONS.pdf}</div>
    <div class="body">
      <div class="name">${esc(d.name)}</div>
      <div class="meta">${fmtDate(d.createdAt)} · ${fmtSize(d.size)} · ${pages}</div>
    </div>
    ${S.selecting ? `<div class="check">${ICONS.check}</div>` : sourceBadge(d.source)}
  </div>`;
}

export function libraryHTML() {
  const list = visibleDocs();
  const sel = S.selecting;
  const head = sel
    ? bar({
      title: 'تحديد', sub: filesLabel(S.selected.size) + ' محدد',
      action: `<button class="linkbtn" data-act="cancel-select">إلغاء</button>`,
    })
    : bar({
      title: 'تحويل PDF عربي إلى Word',
      sub: 'استخراج نص عربي متصل من أي PDF — دون اتصال.',
      action: `<button class="iconbtn" data-act="settings" aria-label="الإعدادات">${ICONS.gear}</button>`,
    });

  const search = `<div class="search">${ICONS.search}<input id="q" type="search" placeholder="ابحث باسم الملف" value="${esc(S.q)}" aria-label="بحث"></div>`;

  const chips = `<div class="chips">
    <button class="chip" data-act="sort" data-v="date" aria-pressed="${S.sort === 'date'}">الأحدث</button>
    <button class="chip" data-act="sort" data-v="name" aria-pressed="${S.sort === 'name'}">الاسم</button>
    <span class="spacer"></span>
    ${sel ? '' : `<button class="linkbtn" data-act="start-select">تحديد</button>`}
  </div>`;

  let body;
  if (!S.docs.length) {
    body = `<div class="empty"><div class="big">📄</div><div>لا توجد ملفات بعد.</div><div class="small" style="margin-top:6px">اضغط «استيراد PDF» واختر ملفًا من جهازك.</div></div>`;
  } else if (!list.length) {
    body = `<div class="empty"><div class="big">🔍</div><div>لا ملفات بهذا الاسم.</div></div>`;
  } else {
    body = `<div class="list">${list.map(docRow).join('')}</div>`;
  }

  const totalSize = [...S.selected].reduce((a, id) => {
    const d = S.docs.find(x => x.id === id);
    return a + (d ? d.size || 0 : 0);
  }, 0);

  const selbar = sel ? `
    <div class="selinfo"><span><b>${filesLabel(S.selected.size)}</b></span><span>الحجم <b>${fmtSize(totalSize)}</b></span></div>
    <div class="selbar">
      <button data-act="sel-delete" ${S.selected.size ? '' : 'disabled'}>${ICONS.trash}<span>حذف</span></button>
      <button data-act="sel-sort">${ICONS.sort}<span>ترتيب</span></button>
      <button data-act="sel-export" ${S.selected.size ? '' : 'disabled'}>${ICONS.zip}<span>تصدير جماعي</span></button>
    </div>` : '';

  const fab = sel ? '' : `<button class="fab" data-act="import">${ICONS.plus}<span>استيراد PDF</span></button>`;

  return head + search + chips + body + selbar + fab;
}

export function importHTML() {
  const p = S.pending;
  if (!p) return bar({ title: 'الاستيراد والتحويل', back: true }) + '<div class="empty">لم يُختَر ملف.</div>';
  const running = S.busy;
  return bar({ title: 'الاستيراد والتحويل', sub: 'اختر شكل الخروج ثم ابدأ التحويل', back: true }) + `
  <div class="filecard card">
    <div class="ficon">${ICONS.pdf}</div>
    <div style="flex:1;min-width:0">
      <div class="name">${esc(p.name)}</div>
      <div class="meta">${fmtSize(p.size)} · ملف PDF</div>
    </div>
  </div>

  <h2 class="sect" style="margin-inline:18px">الوضع</h2>
  <div class="mode" role="radiogroup" aria-label="وضع التحويل">
    <div class="opt" role="radio" tabindex="0" aria-checked="${S.mode === 'text'}" data-act="mode" data-v="text">
      <div class="radio"></div>
      <div><div class="t">نص فقط</div><div class="d">نص عربي متصل بدون تنسيق — مناسب للنسخ والتحرير السريع.</div></div>
    </div>
    <div class="opt" role="radio" tabindex="0" aria-checked="${S.mode === 'full'}" data-act="mode" data-v="full">
      <div class="radio"></div>
      <div><div class="t">الملف بالكامل مع الشكل</div><div class="d">عناوين وجداول وقوايم وصور بترتيبها في صفحة Word.</div></div>
    </div>
  </div>

  <div class="grow-space"></div>
  <div class="progress">
    <div class="track"><div class="fill" id="pfill" style="width:${S.progress.pct}%"></div></div>
    <div class="lbl"><span id="plabel">${esc(S.progress.label || 'جاهز للتحويل')}</span><span id="ppct">${arNum(Math.round(S.progress.pct))}٪</span></div>
  </div>

  <div class="btnrow" style="margin-top:6px">
    <button class="btn amber" data-act="convert" ${running ? 'disabled' : ''}>${ICONS.eye}<span>${running ? 'جارٍ التحويل…' : 'ابدأ التحويل'}</span></button>
  </div>`;
}
