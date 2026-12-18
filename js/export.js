// حفظ الملفات ونسخ النص — تعمل في المتصفح وفي تطبيق أندرويد.
import { S } from './state.js';

export function toBase64(bytes) {
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) {
    s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  }
  return btoa(s);
}

function sanitize(name) {
  return String(name || 'ملف').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 90) || 'ملف';
}

/** يعيد { ok, where } */
export async function saveFile(name, mime, bytes) {
  const fname = sanitize(name);
  // ١. جسر أندرويد (يحفظ في مجلد التنزيلات عبر MediaStore)
  if (window.AndroidSave && typeof window.AndroidSave.save === 'function') {
    const r = window.AndroidSave.save(fname, mime, toBase64(bytes));
    if (r && String(r).startsWith('OK')) return { ok: true, where: 'مجلد التنزيلات' };
    return { ok: false, where: String(r || 'فشل الحفظ') };
  }
  // ٢. مجلد اختاره المستخدم على الويب
  if (S.dirHandle) {
    try {
      const fh = await S.dirHandle.getFileHandle(fname, { create: true });
      const w = await fh.createWritable();
      await w.write(bytes);
      await w.close();
      return { ok: true, where: S.dirHandle.name || 'المجلد المختار' };
    } catch (e) { /* نكمل للتنزيل العادي */ }
  }
  // ٣. تنزيل المتصفح
  const blob = new Blob([bytes], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = fname;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { ok: true, where: 'التنزيلات' };
}

export async function copyText(text) {
  if (window.AndroidClipboard && typeof window.AndroidClipboard.copy === 'function') {
    const r = window.AndroidClipboard.copy(text);
    if (r === 'OK') return true;
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (e) { /* نجرّب البديل */ }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch (e) { return false; }
}
