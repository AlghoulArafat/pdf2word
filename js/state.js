// الحالة العامة للتطبيق
export const S = {
  screen: 'library',
  docs: [],
  doc: null,
  pending: null,          // الملف المختار قبل التحويل
  mode: 'full',           // full | text
  sort: 'date',           // date | name
  q: '',
  selecting: false,
  selected: new Set(),
  settings: {
    quality: 'high',      // high | fast
    cloud: false,
    cloudKey: '',
    cloudModel: 'gemini-2.5-flash',
    folder: 'التنزيلات',
    skipRunning: true,
  },
  progress: { pct: 0, label: '' },
  busy: false,
  lastExport: null,
};
