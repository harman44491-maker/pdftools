/* PDF Studio — Web PDF Toolkit (PDFgear-style)
 * 100% client-side. Uses pdf.js for rendering/OCR, pdf-lib for editing.
 * State: currentPDF = pdf-lib PDFDocument, currentBytes = original byte array.
 */
'use strict';

const { PDFDocument, rgb, StandardFonts } = PDFLib;

// ---------- State ----------
const state = {
  fileName: null,
  bytes: null,           // original ArrayBuffer
  doc: null,             // pdf-lib PDFDocument
  pdf: null,             // pdf.js PDFDocumentProxy
  aiContext: '',         // extracted text for AI
};

// ---------- Utilities ----------
const $ = (id) => document.getElementById(id);
const $$ = (sel) => document.querySelectorAll(sel);

function toast(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.remove('hidden');
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.add('hidden'), 2600);
}
function fmtSize(bytes) {
  if (!bytes) return '—';
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1048576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1048576).toFixed(2) + ' MB';
}
function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
function downloadBytes(bytes, name) {
  downloadBlob(new Blob([bytes], { type: 'application/pdf' }), name);
}
function hexToRgb(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return { r: ((n >> 16) & 255) / 255, g: ((n >> 8) & 255) / 255, b: (n & 255) / 255 };
}

// ---------- PDF.js setup ----------
pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';

async function loadPdfFromBytes(bytes, name) {
  state.bytes = bytes;
  state.fileName = name;
  state.doc = await PDFDocument.load(bytes, { updateMetadata: false });
  state.aiContext = '';
  const task = pdfjsLib.getDocument({ data: bytes.slice(0) });
  state.pdf = await task.promise;
}

async function renderPageToCanvas(pageNum, canvas, scale = 1.6) {
  const pdf = state.pdf;
  const page = await pdf.getPage(pageNum);
  const viewport = page.getViewport({ scale });
  canvas.width = viewport.width;
  canvas.height = viewport.height;
  canvas.style.width = viewport.width + 'px';
  canvas.style.height = viewport.height + 'px';
  const ctx = canvas.getContext('2d');
  await page.render({ canvasContext: ctx, viewport }).promise;
  return viewport;
}

// ---------- Tool navigation ----------
const TOOL_PANELS = {
  open: 'panel-open', edit: 'panel-edit', convert: 'panel-convert',
  organize: 'panel-organize', compress: 'panel-compress',
  protect: 'panel-protect', ocr: 'panel-ocr', ai: 'panel-ai',
};

function switchTool(tool) {
  $$('.tool-btn').forEach(b => b.classList.toggle('active', b.dataset.tool === tool));
  Object.entries(TOOL_PANELS).forEach(([k, panel]) => {
    $(panel).classList.toggle('hidden', k !== tool);
  });
  if (tool === 'edit') renderEditView();
  if (tool === 'organize') renderOrganize();
}
$$('.tool-btn').forEach(b => b.addEventListener('click', () => switchTool(b.dataset.tool)));

// ---------- Open / View ----------
$('file-open').addEventListener('change', (e) => handleFiles(e.target.files, true));
$('btnReset').addEventListener('click', () => { location.reload(); });
$('btnGitHub').addEventListener('click', () => {
  const u = document.querySelector('meta[name="github"]');
  window.open(u ? u.content : 'https://github.com/', '_blank');
});

function handleFiles(fileList, showList) {
  const files = Array.from(fileList).filter(f => f.type === 'application/pdf' || f.name.toLowerCase().endsWith('.pdf'));
  if (!files.length) { toast('Please choose PDF files'); return; }
  showFileList(files);
  if (showList) {
    openFirst(files[0]);
  }
}
function showFileList(files) {
  const list = $('file-list');
  list.innerHTML = '';
  files.forEach((f, i) => {
    const item = document.createElement('div');
    item.className = 'file-item';
    item.innerHTML = `<span class="fi-icon">📄</span>
      <div class="fi-name">${f.name}</div>
      <div class="fi-meta">${fmtSize(f.size)}</div>
      <button class="primary" data-i="${i}">Open</button>`;
    item.querySelector('button').addEventListener('click', () => openFirst(files[i]));
    list.appendChild(item);
  });
}
async function openFirst(file) {
  const buf = await file.arrayBuffer();
  try {
    await loadPdfFromBytes(buf, file.name);
    toast(`Loaded "${file.name}"`);
    await renderViewer();
    switchTool('open');
  } catch (err) {
    console.error(err);
    toast('Could not load that PDF.');
  }
}
async function renderViewer() {
  const wrap = $('viewer-wrap');
  const container = $('pdf-container');
  const num = state.doc.getPageCount();
  wrap.style.display = 'block';
  let cur = 1;
  const updateNum = () => { $('pv-page-num').textContent = `${cur} / ${num}`; };
  const showPage = async () => {
    container.innerHTML = '';
    const c = document.createElement('canvas');
    container.appendChild(c);
    const scale = parseInt($('pv-zoom').value, 10) / 100 * 1.8;
    await renderPageToCanvas(cur - 1, c, scale);
    updateNum();
  };
  $('pv-prev').onclick = () => { if (cur > 1) { cur--; showPage(); } };
  $('pv-next').onclick = () => { if (cur < num) { cur++; showPage(); } };
  $('pv-zoom').onchange = () => { $('pv-zoom-val').textContent = $('pv-zoom').value + '%'; showPage(); };
  $('pv-thumbs').onclick = () => { showAllPages(container); };
  await showPage();
}
async function showAllPages(container) {
  container.innerHTML = '';
  const num = state.doc.getPageCount();
  for (let i = 0; i < num; i++) {
    const c = document.createElement('canvas');
    container.appendChild(c);
    c.style.maxWidth = '420px';
    await renderPageToCanvas(i, c, 1.2);
  }
}

// ---------- Edit & Annotate ----------
const annot = { tool: 'highlight', color: '#ffd400', pages: [] };

$('annot-color').addEventListener('input', (e) => annot.color = e.target.value);
$$('.annot-tool').forEach(b => b.addEventListener('click', () => {
  $$('.annot-tool').forEach(x => x.classList.remove('active'));
  b.classList.add('active');
  annot.tool = b.dataset.tool2;
}));
$('btn-clear-annots').addEventListener('click', () => {
  annot.pages.forEach(p => p.clear());
  annot.pages = [];
  toast('Annotations cleared (current view).');
});
$('btn-export-annots').addEventListener('click', exportAnnotated);

async function renderEditView() {
  const container = $('edit-container');
  const msg = $('edit-msg');
  if (!state.doc) { container.innerHTML = ''; msg.style.display = 'block'; return; }
  msg.style.display = 'none';
  container.innerHTML = '';
  annot.pages = [];
  const num = state.doc.getPageCount();
  for (let i = 0; i < num; i++) {
    const wrapDiv = document.createElement('div');
    wrapDiv.style.position = 'relative'; wrapDiv.style.display = 'inline-block';
    const c = document.createElement('canvas');
    wrapDiv.appendChild(c);
    const overlay = document.createElement('canvas');
    overlay.className = 'annot-canvas';
    overlay.style.position = 'absolute'; overlay.style.top = '0'; overlay.style.left = '0';
    wrapDiv.appendChild(overlay);
    container.appendChild(wrapDiv);
    const vp = await renderPageToCanvas(i, c, 1.8);
    overlay.width = c.width; overlay.height = c.height;
    overlay.style.width = c.width + 'px'; overlay.style.height = c.height + 'px';
    const octx = overlay.getContext('2d');
    annot.pages.push(octx);
    setupAnnotation(overlay, octx, i);
  }
}

function setupAnnotation(canvas, ctx, pageIdx) {
  let drawing = false, start = null, points = [];
  const toXY = (e) => {
    const r = canvas.getBoundingClientRect();
    const evt = e.touches ? e.touches[0] : e;
    return { x: (evt.clientX - r.left), y: (evt.clientY - r.top) };
  };
  const down = (e) => { e.preventDefault(); drawing = true; start = toXY(e); points = [start]; ctx.strokeStyle = annot.color; ctx.fillStyle = annot.color; };
  const move = (e) => {
    if (!drawing) return;
    const p = toXY(e); points.push(p);
    if (annot.tool === 'draw') {
      ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(points[points.length - 2].x, points[points.length - 2].y); ctx.lineTo(p.x, p.y); ctx.stroke();
    } else if (annot.tool === 'highlight' || annot.tool === 'strike') {
      ctx.clearRect(0, 0, canvas.width, canvas.height); redrawStored(ctx, pageIdx);
      ctx.globalAlpha = annot.tool === 'highlight' ? 0.45 : 0.8;
      ctx.lineWidth = annot.tool === 'highlight' ? 22 : 4;
      ctx.beginPath(); ctx.moveTo(start.x, start.y);
      points.forEach(pp => ctx.lineTo(pp.x, pp.y));
      ctx.stroke(); ctx.globalAlpha = 1;
    }
  };
  const up = () => {
    if (!drawing) return; drawing = false;
    storeAnnotation(pageIdx, annot.tool, points, annot.color);
    if (annot.tool === 'text') {
      const text = prompt('Note text:'); if (text) { ctx.font = '26px sans-serif'; ctx.fillText(text, start.x, start.y + 26); }
    }
  };
  canvas.addEventListener('mousedown', down);
  canvas.addEventListener('mousemove', move);
  canvas.addEventListener('mouseup', up);
  canvas.addEventListener('touchstart', down, { passive: false });
  canvas.addEventListener('touchmove', move, { passive: false });
  canvas.addEventListener('touchend', up, { passive: false });
}
function storeAnnotation(pageIdx, tool, pts, color) {
  if (!window._annots) window._annots = [];
  window._annots.push({ page: pageIdx, tool, points: pts, color });
}
function redrawStored(ctx, pageIdx) {
  if (!window._annots) return;
  window._annots.filter(a => a.page === pageIdx).forEach(a => {
    ctx.strokeStyle = a.color; ctx.fillStyle = a.color;
    ctx.lineWidth = a.tool === 'highlight' ? 22 : 4;
    ctx.globalAlpha = a.tool === 'highlight' ? 0.45 : 0.8;
    ctx.beginPath();
    if (a.points.length) { ctx.moveTo(a.points[0].x, a.points[0].y); a.points.forEach(p => ctx.lineTo(p.x, p.y)); }
    ctx.stroke(); ctx.globalAlpha = 1;
  });
}

async function exportAnnotated() {
  if (!state.doc) { toast('Open a PDF first'); return; }
  const pdf = await PDFDocument.load(state.bytes, { updateMetadata: false });
  const pages = pdf.getPages();
  const drawScale = 1.8;
  (window._annots || []).forEach(a => {
    const pg = pages[a.page];
    const { r, g, b } = hexToRgb(a.color);
    const opts = { color: rgb(r, g, b), thickness: a.tool === 'highlight' ? 22 / drawScale * 0.8 : 4 / drawScale * 0.8, opacity: a.tool === 'highlight' ? 0.45 : 0.8 };
    const pts = a.points.map(p => ({ x: p.x / drawScale, y: pg.getHeight() - p.y / drawScale }));
    if (pts.length > 1) {
      for (let i = 1; i < pts.length; i++) {
        pg.drawLine({ start: pts[i - 1], end: pts[i], ...opts });
      }
    }
  });
  const out = await pdf.save();
  downloadBytes(out, 'annotated-' + state.fileName);
  toast('Annotated PDF downloaded.');
}

// ---------- Convert ----------
$('btn-pdf2img').addEventListener('click', async () => {
  if (!state.doc) { toast('Open a PDF first'); return; }
  const num = state.doc.getPageCount();
  for (let i = 0; i < num; i++) {
    const c = document.createElement('canvas');
    await renderPageToCanvas(i, c, 2.2);
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a'); a.href = url; a.download = `${state.fileName.slice(0, -4)}_p${i + 1}.png`; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
  }
  toast(`Exported ${num} page image(s).`);
});
$('btn-pdf2txt').addEventListener('click', async () => {
  if (!state.doc) { toast('Open a PDF first'); return; }
  let text = '';
  for (let i = 0; i < state.doc.getPageCount(); i++) {
    const page = await state.pdf.getPage(i);
    const tc = await page.getTextContent();
    text += tc.items.map(it => it.str).join(' ') + '\n\n';
  }
  downloadBlob(new Blob([text], { type: 'text/plain' }), state.fileName.slice(0, -4) + '.txt');
  toast('Text extracted & downloaded.');
});
$('btn-img2pdf').addEventListener('click', () => $('file-img2pdf').click());
$('file-img2pdf').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files);
  if (!files.length) return;
  const pdf = await PDFDocument.create();
  for (const f of files) {
    const b = await f.arrayBuffer();
    let img;
    if (f.type === 'image/png') img = await pdf.embedPng(b);
    else img = await pdf.embedJpg(b);
    const page = pdf.addPage([img.width, img.height]);
    page.drawImage(img, { x: 0, y: 0, width: img.width, height: img.height });
  }
  const out = await pdf.save();
  downloadBytes(out, 'images-to-pdf.pdf');
  toast('Images converted to PDF.');
});
$('btn-merge2pdf').addEventListener('click', () => $('file-mergepdf').click());
$('file-mergepdf').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files).filter(f => f.name.toLowerCase().endsWith('.pdf'));
  if (!files.length) return;
  const merged = await PDFDocument.create();
  for (const f of files) {
    const src = await PDFDocument.load(await f.arrayBuffer());
    const pages = await merged.copyPages(src, src.getPageIndices());
    pages.forEach(p => merged.addPage(p));
  }
  const out = await merged.save();
  downloadBytes(out, 'merged.pdf');
  toast(`Merged ${files.length} PDF(s).`);
});

// ---------- Organize ----------
let organizeSources = [];
$('btn-org-add').addEventListener('click', () => $('file-org-merge').click());
$('file-org-merge').addEventListener('change', async (e) => {
  const files = Array.from(e.target.files).filter(f => f.name.toLowerCase().endsWith('.pdf'));
  if (!files.length) return;
  if (!state.doc) {
    await loadPdfFromBytes(await files[0].arrayBuffer(), files[0].name);
    organizeSources = [{ bytes: state.bytes, name: state.fileName }];
    files.slice(1).forEach(f => { f.arrayBuffer().then(b => organizeSources.push({ bytes: b, name: f.name })); });
  } else {
    files.forEach(f => f.arrayBuffer().then(b => organizeSources.push({ bytes: b, name: f.name })));
  }
  await loadOrganize();
});
async function loadOrganize() {
  if (organizeSources.length === 0 && state.doc) organizeSources = [{ bytes: state.bytes, name: state.fileName }];
  renderOrganize();
}
async function renderOrganize() {
  const grid = $('org-thumb-grid');
  if (organizeSources.length === 0) { grid.innerHTML = '<p class="hint-msg">No PDFs loaded. Add files to organize.</p>'; return; }
  window._orgModel = [];
  $('org-thumb-grid').innerHTML = '';
  for (let s = 0; s < organizeSources.length; s++) {
    const pdf = await PDFDocument.load(organizeSources[s].bytes, { updateMetadata: false });
    const num = pdf.getPageCount();
    for (let i = 0; i < num; i++) {
      window._orgModel.push({ src: s, page: i });
    }
  }
  for (let si = 0; si < organizeSources.length; si++) {
    const src = organizeSources[si];
    const task = pdfjsLib.getDocument({ data: src.bytes });
    const pdf = await task.promise;
    for (let i = 0; i < pdf.numPages; i++) {
      const idx = window._orgModel.findIndex(m => m.src === si && m.page === i);
      if (idx < 0) continue;
      const card = document.createElement('div');
      card.className = 'thumb-card'; card.dataset.idx = idx;
      const cnv = document.createElement('canvas');
      const page = await pdf.getPage(i);
      const vp = page.getViewport({ scale: 0.6 });
      cnv.width = vp.width; cnv.height = vp.height;
      await page.render({ canvasContext: cnv.getContext('2d'), viewport: vp }).promise;
      card.innerHTML = `<span class="tn-num">${idx + 1}</span>`;
      card.insertBefore(cnv, card.firstChild);
      const actions = document.createElement('div');
      actions.className = 'thumb-actions';
      actions.innerHTML = `
        <button data-act="up">◀</button><button data-act="down">▶</button>
        <button data-act="rot">↻</button><button data-act="del">✕</button>`;
      card.appendChild(actions);
      grid.appendChild(card);
    }
  }
  $$('#org-thumb-grid .thumb-actions button').forEach(b => b.addEventListener('click', (e) => {
    e.stopPropagation();
    const idx = parseInt(b.closest('.thumb-card').dataset.idx, 10);
    const act = b.dataset.act;
    if (act === 'del') { window._orgModel.splice(idx, 1); toast('Page removed (apply to save).'); }
    if (act === 'up' && idx > 0) { [window._orgModel[idx - 1], window._orgModel[idx]] = [window._orgModel[idx], window._orgModel[idx - 1]]; }
    if (act === 'down' && idx < window._orgModel.length - 1) { [window._orgModel[idx + 1], window._orgModel[idx]] = [window._orgModel[idx], window._orgModel[idx + 1]]; }
    if (act === 'rot') { toast('Rotation applied on download'); window._orgModel[idx].rot = (window._orgModel[idx].rot || 0) + 90; }
    renderOrganize();
  }));
}
$('btn-org-apply').addEventListener('click', async () => {
  if (!window._orgModel) { toast('Add PDFs first'); return; }
  const merged = await PDFDocument.create();
  for (const m of window._orgModel) {
    const src = await PDFDocument.load(organizeSources[m.src].bytes, { updateMetadata: false });
    const [page] = await merged.copyPages(src, [m.page]);
    if (m.rot) page.setRotation(page.getRotation().angle + m.rot);
    merged.addPage(page);
  }
  state.doc = merged; state.pdf = null;
  const out = await merged.save();
  state.bytes = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
  downloadBytes(out, 'organized.pdf');
  toast('Organized PDF ready.');
});

// ---------- Compress ----------
$('comp-quality').addEventListener('input', () => $('comp-quality-val').textContent = $('comp-quality').value + '%');
$('btn-compress').addEventListener('click', async () => {
  if (!state.doc) { toast('Open a PDF first'); return; }
  $('comp-orig').textContent = fmtSize(state.bytes.byteLength);
  const q = parseInt($('comp-quality').value, 10) / 100;
  const outPdf = await PDFDocument.create();
  const num = state.doc.getPageCount();
  for (let i = 0; i < num; i++) {
    const c = document.createElement('canvas');
    await renderPageToCanvas(i, c, 1.2);
    const jpgB = await new Promise(res => c.toBlob(res, 'image/jpeg', q * 0.6));
    const jpg = await outPdf.embedJpg(await jpgB.arrayBuffer());
    const [origPage] = await state.doc.copyPages(state.doc, [i]);
    const w = origPage.getWidth(), h = origPage.getHeight();
    const page = outPdf.addPage([w, h]);
    page.drawImage(jpg, { x: 0, y: 0, width: w, height: h });
  }
  const out = await outPdf.save();
  const sz = out.byteLength;
  $('comp-new').textContent = fmtSize(sz);
  if (sz < state.bytes.byteLength) {
    state.bytes = out.buffer.slice(out.byteOffset, out.byteOffset + out.byteLength);
    downloadBytes(out, 'compressed-' + state.fileName);
    toast('Compressed PDF downloaded.');
  } else {
    toast('Already well-optimized; no size gain. Try lower quality.');
  }
});

// ---------- Protect / Sign ----------
$('btn-protect').addEventListener('click', async () => {
  if (!state.doc) { toast('Open a PDF first'); return; }
  const pass = $('prot-pass').value;
  if (!pass) { toast('Enter a password'); return; }
  const pdf = await PDFDocument.load(state.bytes, { updateMetadata: false });
  await pdf.encrypt({ userPassword: pass, ownerPassword: pass, permissions: { printing: 'highResolution', modifying: false, copying: false, annotating: false } });
  const out = await pdf.save();
  downloadBytes(out, 'protected-' + state.fileName);
  toast('Password-protected PDF downloaded.');
});

async function getTextRects(term) {
  const results = [];
  const lower = term.toLowerCase();
  for (let i = 0; i < state.doc.getPageCount(); i++) {
    const page = await state.pdf.getPage(i);
    const tc = await page.getTextContent();
    const items = tc.items.filter(it => it.str && it.str.toLowerCase().includes(lower));
    items.forEach(it => {
      results.push({ page: i, x: it.transform[4], y: it.transform[5], width: it.width, fontHeight: it.height });
    });
  }
  return results;
}
$('btn-redact').addEventListener('click', async () => {
  if (!state.doc) { toast('Open a PDF first'); return; }
  const term = $('redact-term').value.trim();
  if (!term) { toast('Enter a term to redact'); return; }
  const rects = await getTextRects(term);
  if (!rects.length) { toast(`No matches for "${term}"`); return; }
  const pdf = await PDFDocument.load(state.bytes, { updateMetadata: false });
  const pages = pdf.getPages();
  const black = rgb(0, 0, 0);
  rects.forEach(r => {
    const pg = pages[r.page];
    const ph = pg.getHeight();
    pg.drawRectangle({ x: r.x, y: ph - r.y - (r.fontHeight || 12) - 2, width: r.width + 2, height: (r.fontHeight || 12) + 4, color: black });
  });
  const out = await pdf.save();
  downloadBytes(out, 'redacted-' + state.fileName);
  toast(`Redacted ${rects.length} match(es).`);
});

// Signature
let sigDone = false;
const sigCv = $('sign-canvas');
const sigCtx = sigCv.getContext('2d');
let sigDraw = false;
sigCv.addEventListener('mousedown', e => { sigDraw = true; sigCtx.beginPath(); });
sigCv.addEventListener('mousemove', e => {
  if (!sigDraw) return;
  const r = sigCv.getBoundingClientRect();
  const x = (e.clientX - r.left) * (sigCv.width / r.width);
  const y = (e.clientY - r.top) * (sigCv.height / r.height);
  sigCtx.lineTo(x, y); sigCtx.strokeStyle = $('sign-color').value; sigCtx.lineWidth = 2.5; sigCtx.stroke();
});
sigCv.addEventListener('mouseup', () => { sigDraw = false; sigDone = true; });
$('btn-sign-clear').addEventListener('click', () => { sigCtx.clearRect(0, 0, sigCv.width, sigCv.height); sigDone = false; });
$('btn-sign-apply').addEventListener('click', async () => {
  if (!state.doc) { toast('Open a PDF first'); return; }
  if (!sigDone) { toast('Draw a signature first'); return; }
  const sigBlob = await new Promise(res => sigCv.toBlob(res, 'image/png'));
  const pdf = await PDFDocument.load(state.bytes, { updateMetadata: false });
  const img = await pdf.embedPng(await sigBlob.arrayBuffer());
  const page = pdf.getPages()[0];
  const w = 160, h = (img.height / img.width) * w;
  page.drawImage(img, { x: page.getWidth() - w - 40, y: 40, width: w, height: h });
  const out = await pdf.save();
  downloadBytes(out, 'signed-' + state.fileName);
  toast('Signature applied to page 1.');
});

// ---------- OCR ----------
$('btn-ocr').addEventListener('click', async () => {
  if (!state.doc) { toast('Open a PDF first'); return; }
  const lang = $('ocr-lang').value;
  $('ocr-progress').classList.remove('hidden');
  const bar = $('ocr-progress-bar');
  const c = document.createElement('canvas');
  await renderPageToCanvas(0, c, 2.0);
  const worker = await Tesseract.createWorker(lang, 1, {
    logger: m => { if (m.status === 'recognizing text') bar.style.width = Math.round(m.progress * 100) + '%'; }
  });
  const { data } = await worker.recognize(c);
  $('ocr-text').textContent = data.text || '(no text detected)';
  $('ocr-result').classList.remove('hidden');
  $('btn-ocr-copy').onclick = () => { navigator.clipboard.writeText(data.text).then(() => toast('Copied!')); };
  await worker.terminate();
  toast('OCR complete (page 1).');
});

// ---------- AI Copilot ----------
async function buildAiContext() {
  if (!state.pdf) return '';
  let text = '';
  for (let i = 0; i < state.pdf.numPages; i++) {
    const page = await state.pdf.getPage(i);
    const tc = await page.getTextContent();
    text += `--- Page ${i + 1} ---\n` + tc.items.map(it => it.str).join(' ') + '\n';
  }
  return text;
}
$('btn-ai-prepare').addEventListener('click', async () => {
  if (!state.pdf) { toast('Open a PDF first'); return; }
  state.aiContext = await buildAiContext();
  const n = state.aiContext.trim().length;
  $('ai-context-state').textContent = `Context built: ${n.toLocaleString()} characters extracted. Ready to chat.`;
  toast('PDF context loaded.');
});
function addMsg(role, text) {
  const msgs = $('ai-msgs');
  const div = document.createElement('div');
  div.className = 'msg ' + role;
  div.textContent = text;
  msgs.appendChild(div); msgs.scrollTop = msgs.scrollHeight;
}
$('btn-ai-send').addEventListener('click', sendAi);
$('ai-user').addEventListener('keydown', e => { if (e.key === 'Enter') sendAi(); });
async function sendAi() {
  const q = $('ai-user').value.trim();
  if (!q) return;
  if (!state.aiContext) { toast('Build PDF context first'); return; }
  addMsg('user', q);
  $('ai-user').value = '';
  const provider = $('ai-provider').value;
  const key = $('ai-key').value.trim();
  addMsg('bot', '…');
  try {
    let reply;
    if (provider === 'local') {
      reply = localReply(q);
    } else {
      if (!key) { reply = 'Please provide an OpenAI API key (kept in memory only) to use the live model. Or switch to Local demo. Context is ready though.'; }
      else {
        const res = await fetch('https://api.openai.com/v1/chat/completions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + key },
          body: JSON.stringify({
            model: 'gpt-3.5-turbo',
            messages: [
              { role: 'system', content: 'You are a helpful assistant analyzing the following PDF text. Answer based on it.\n\nDOCUMENT:\n' + state.aiContext.slice(0, 20000) },
              { role: 'user', content: q }
            ]
          })
        });
        if (!res.ok) { reply = 'API error ' + res.status + '. Check your key.'; }
        else { const j = await res.json(); reply = j.choices[0].message.content; }
      }
    }
    const msgs = $('ai-msgs').querySelectorAll('.msg');
    msgs[msgs.length - 1].textContent = reply;
  } catch (err) {
    const msgs = $('ai-msgs').querySelectorAll('.msg');
    msgs[msgs.length - 1].textContent = 'Error: ' + err.message;
  }
}
function localReply(q) {
  const ql = q.toLowerCase();
  if (ql.includes('summary') || ql.includes('summarize')) return '📄 This is a local demo. Here is a short summary of your document:\n' + (state.aiContext.slice(0, 600) || '(no text)') + '…';
  if (ql.includes('page')) return 'Your PDF has ' + state.doc.getPageCount() + ' page(s).';
  if (ql.includes('word') || ql.includes('how long')) return 'The document contains about ' + state.aiContext.split(/\s+/).length + ' words of extracted text.';
  return '🤖 Local demo mode:\n"' + q + '"\n\nConnect an OpenAI API key (top field) to get real answers from the model. Your PDF context is ready (' + state.aiContext.trim().length.toLocaleString() + ' chars).';
}

// ---------- Drag & drop ----------
const dz = $('dropzone');
['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.add('dragover'); }));
['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, (e) => { e.preventDefault(); dz.classList.remove('dragover'); }));
dz.addEventListener('drop', (e) => handleFiles(e.dataTransfer.files, true));

// init
switchTool('open');
