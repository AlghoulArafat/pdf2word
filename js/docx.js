// مولّد DOCX (OOXML) كامل: نص فقط، أو الملف بالكامل مع العناوين والجداول والقوايم والصور — RTL.
import { makeZip, bytesOf } from './zip.js';

const esc = s => String(s == null ? '' : s)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');

const EMU_PX = 9525;            // 96 نقطة في البوصة
const MAX_W = 5486400;          // ٦ بوصات

function rPr(o = {}) {
  const sz = Math.round((o.size || 12) * 2);
  let x = '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/>';
  if (o.bold) x += '<w:b/><w:bCs/>';
  x += `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>`;
  if (o.color) x += `<w:color w:val="${o.color}"/>`;
  x += '<w:rtl/></w:rPr>';
  return x;
}

function run(text, o = {}) {
  return `<w:r>${rPr(o)}<w:t xml:space="preserve">${esc(text)}</w:t></w:r>`;
}

function para(text, o = {}) {
  let pPr = '<w:pPr><w:bidi/>';
  if (o.style) pPr += `<w:pStyle w:val="${o.style}"/>`;
  if (o.numId) pPr += `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${o.numId}"/></w:numPr>`;
  pPr += `<w:jc w:val="${o.jc || 'both'}"/>`;
  pPr += `<w:spacing w:before="${o.before || 0}" w:after="${o.after == null ? 120 : o.after}" w:line="${o.line || 340}" w:lineRule="auto"/>`;
  pPr += '</w:pPr>';
  return `<w:p>${pPr}${run(text, o)}</w:p>`;
}

const BORDER = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV']
  .map(s => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="C9CFD8"/>`).join('');

function cell(text, w, o = {}) {
  return '<w:tc><w:tcPr>' +
    `<w:tcW w:w="${w}" w:type="dxa"/>` +
    (o.header ? '<w:shd w:val="clear" w:color="auto" w:fill="F3F6FA"/>' : '') +
    '<w:vAlign w:val="center"/></w:tcPr>' +
    para(text, { size: o.size || 11, bold: !!o.header, jc: 'right', after: 0, line: 260 }) +
    '</w:tc>';
}

function tableXml(t) {
  const cols = Math.max(1, t.cols || 1);
  const totalW = 9360;
  const w = Math.floor(totalW / cols);
  const rows = [];
  if (t.header && t.header.length) rows.push({ cells: t.header, header: true });
  for (const r of (t.rows || [])) rows.push({ cells: r, header: false });
  let x = '<w:tbl><w:tblPr><w:bidiVisual/><w:tblW w:w="5000" w:type="pct"/>' +
    `<w:tblBorders>${BORDER}</w:tblBorders>` +
    '<w:tblCellMar><w:top w:w="60" w:type="dxa"/><w:left w:w="80" w:type="dxa"/><w:bottom w:w="60" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar>' +
    '</w:tblPr>';
  x += '<w:tblGrid>' + Array.from({ length: cols }, () => `<w:gridCol w:w="${w}"/>`).join('') + '</w:tblGrid>';
  for (const row of rows) {
    const cells = [];
    for (let c = 0; c < cols; c++) cells.push(cell(row.cells[c] || '', w, { header: row.header }));
    x += '<w:tr><w:trPr><w:cantSplit/></w:trPr>' + cells.join('') + '</w:tr>';
  }
  return x + '</w:tbl>' + para('', { after: 60, line: 240 });
}

function imageXml(rid, id, wEmu, hEmu) {
  return '<w:p><w:pPr><w:bidi/><w:jc w:val="center"/><w:spacing w:before="80" w:after="80"/></w:pPr><w:r><w:drawing>' +
    '<wp:inline distT="0" distB="0" distL="0" distR="0">' +
    `<wp:extent cx="${wEmu}" cy="${hEmu}"/>` +
    `<wp:docPr id="${id}" name="صورة ${id}"/>` +
    '<a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    `<pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="image${id}.png"/><pic:cNvPicPr/></pic:nvPicPr>` +
    `<pic:blipFill><a:blip r:embed="${rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
    `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${wEmu}" cy="${hEmu}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>` +
    '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>';
}

function sizeEmu(w, h) {
  let cw = (w || 600) * EMU_PX;
  let ch = (h || 400) * EMU_PX;
  if (cw > MAX_W) { ch = Math.round(ch * MAX_W / cw); cw = MAX_W; }
  return [Math.max(1, Math.round(cw)), Math.max(1, Math.round(ch))];
}

function base64ToBytes(b64) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function pngBytes(dataUrl) {
  const m = /^data:image\/(png|jpeg);base64,(.*)$/.exec(dataUrl || '');
  if (!m) return null;
  return { ext: m[1] === 'jpeg' ? 'jpg' : 'png', bytes: base64ToBytes(m[2]) };
}

function stylesXml() {
  const heading = (n, sz) => `<w:style w:type="paragraph" w:styleId="Heading${n}"><w:name w:val="heading ${n}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/>` +
    `<w:pPr><w:keepNext/><w:bidi/><w:spacing w:before="${n === 1 ? 280 : 200}" w:after="120"/><w:outlineLvl w:val="${n - 1}"/></w:pPr>` +
    `<w:rPr><w:b/><w:bCs/><w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:color w:val="1F3A5F"/></w:rPr></w:style>`;
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/><w:sz w:val="24"/><w:szCs w:val="24"/><w:rtl/>' +
    '<w:lang w:val="ar-EG" w:bidi="ar-EG"/></w:rPr></w:rPrDefault>' +
    '<w:pPrDefault><w:pPr><w:bidi/><w:jc w:val="both"/><w:spacing w:after="120" w:line="340" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
    '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:bidi/><w:jc w:val="both"/></w:pPr><w:rPr><w:rtl/></w:rPr></w:style>' +
    heading(1, 36) + heading(2, 30) + heading(3, 26) +
    '<w:style w:type="table" w:default="1" w:styleId="TableNormal"><w:name w:val="Normal Table"/><w:tblPr><w:tblCellMar><w:top w:w="0" w:type="dxa"/><w:left w:w="108" w:type="dxa"/><w:bottom w:w="0" w:type="dxa"/><w:right w:w="108" w:type="dxa"/></w:tblCellMar></w:tblPr></w:style>' +
    '</w:styles>';
}

function numberingXml() {
  const lvl = (i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="right"/>` +
    '<w:pPr><w:bidi/><w:ind w:start="420" w:hanging="280"/></w:pPr><w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial" w:cs="Arial"/></w:rPr></w:lvl>';
  const lvlNum = (i) => `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="%${i + 1}."/><w:lvlJc w:val="right"/>` +
    '<w:pPr><w:bidi/><w:ind w:start="420" w:hanging="280"/></w:pPr></w:lvl>';
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
    '<w:abstractNum w:abstractNumId="0"><w:multiLevelType w:val="hybridMultilevel"/>' + lvl(0) + lvl(1) + lvl(2) + '</w:abstractNum>' +
    '<w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>' + lvlNum(0) + lvlNum(1) + lvlNum(2) + '</w:abstractNum>' +
    '<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>' +
    '<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>' +
    '</w:numbering>';
}

const CONTENT_TYPES = (imgs) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
  '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
  '<Default Extension="xml" ContentType="application/xml"/>' +
  '<Default Extension="png" ContentType="image/png"/>' +
  '<Default Extension="jpg" ContentType="image/jpeg"/>' +
  '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
  '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
  '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
  '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
  '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
  '</Types>';

const ROOT_RELS = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
  '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
  '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
  '<Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties" Target="docProps/app.xml"/>' +
  '</Relationships>';

const APP_XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
  '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" xmlns:vt="http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes">' +
  '<Application>تحويل PDF عربي إلى Word</Application><AppVersion>1.0</AppVersion></Properties>';

function coreXml(title) {
  const iso = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    `<dc:title>${esc(title)}</dc:title><dc:creator>تحويل PDF عربي إلى Word</dc:creator><dc:language>ar-EG</dc:language>` +
    `<dcterms:created xsi:type="dcterms:W3CDTF">${iso}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${iso}</dcterms:modified>` +
    '</cp:coreProperties>';
}

function flattenToText(blocks) {
  const out = [];
  for (const b of blocks) {
    if (b.kind === 'heading' || b.kind === 'para' || b.kind === 'quote') out.push(para(b.text, { jc: 'both' }));
    else if (b.kind === 'list') for (const it of b.items) out.push(para((b.ordered ? '• ' : '• ') + it, { jc: 'both' }));
    else if (b.kind === 'table') {
      const t = b.table;
      if (t.header) out.push(para(t.header.join(' | '), { jc: 'both' }));
      for (const r of t.rows) out.push(para(r.join(' | '), { jc: 'both' }));
    }
  }
  return out;
}

/**
 * buildDocx({ title, blocks, mode, getBlob }) → Uint8Array
 * mode: 'text' | 'full'
 */
export async function buildDocx({ title, blocks, mode = 'full', getBlob = null }) {
  const body = [];
  const media = [];   // {name, bytes}
  const rels = [];    // {rid, target}
  let imgId = 0;

  if (mode === 'text') {
    body.push(...flattenToText(blocks || []));
  } else {
    for (const b of blocks || []) {
      if (b.kind === 'heading') {
        const lvl = Math.min(3, Math.max(1, b.level || 1));
        body.push(para(b.text, { style: 'Heading' + lvl, bold: true, size: lvl === 1 ? 18 : lvl === 2 ? 15 : 13, jc: 'right' }));
      } else if (b.kind === 'para' || b.kind === 'quote') {
        body.push(para(b.text, { jc: 'both', size: 12 }));
      } else if (b.kind === 'list') {
        const numId = b.ordered ? 2 : 1;
        for (const it of b.items || []) body.push(para(it, { numId, jc: 'right', size: 12 }));
      } else if (b.kind === 'table' && b.table) {
        body.push(tableXml(b.table));
      } else if (b.kind === 'image') {
        if (!getBlob || !b.imageId) continue;
        const dataUrl = await getBlob(b.imageId);
        const png = pngBytes(dataUrl);
        if (!png) continue;
        imgId++;
        const name = `image${imgId}.${png.ext}`;
        media.push({ name, bytes: png.bytes });
        const rid = 'rIdImg' + imgId;
        rels.push({ rid, target: `media/${name}` });
        const [cw, ch] = sizeEmu(b.w, b.h);
        body.push(imageXml(rid, imgId, cw, ch));
      }
    }
  }
  if (!body.length) body.push(para('', {}));

  const sect = '<w:sectPr><w:bidi/><w:pgSz w:w="11906" w:h="16838"/>' +
    '<w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/>' +
    '<w:cols w:space="708"/><w:docGrid w:linePitch="360"/></w:sectPr>';

  const documentXml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
    'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
    'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" ' +
    'xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
    '<w:body>' + body.join('') + sect + '</w:body></w:document>';

  const docRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
    '<Relationship Id="rIdNum" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' +
    rels.map(r => `<Relationship Id="${r.rid}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${r.target}"/>`).join('') +
    '</Relationships>';

  const files = [
    { name: '[Content_Types].xml', data: CONTENT_TYPES() },
    { name: '_rels/.rels', data: ROOT_RELS },
    { name: 'word/document.xml', data: documentXml },
    { name: 'word/styles.xml', data: stylesXml() },
    { name: 'word/numbering.xml', data: numberingXml() },
    { name: 'word/_rels/document.xml.rels', data: docRels },
    { name: 'docProps/core.xml', data: coreXml(title || '') },
    { name: 'docProps/app.xml', data: APP_XML },
  ];
  for (const m of media) files.push({ name: 'word/media/' + m.name, data: m.bytes });
  return makeZip(files);
}

export { esc };
