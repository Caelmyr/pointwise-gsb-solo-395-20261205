// Calibration panel controller. All comparison logic lives in engine.mjs and
// reuses the workbench modules; this file only owns the DOM and the real
// PNG decode/encode round trips.

import { develop } from '../frame.mjs';
import { paint } from '../raster.mjs';
import {
  DEFAULT_OPTIONS,
  STUDY_STORAGE_KEY,
  APPLIED_STORAGE_KEY,
  candidateKey,
  evaluateSheet,
  evaluateStudy,
  parseNumberList,
  serializeStudy,
  deserializeStudy,
} from './engine.mjs';
import { PRACTICE_SHEETS, PRACTICE_STAGES, practiceSheetById, SENSOR_WIDTH as W, SENSOR_HEIGHT as H } from './practice-spec.mjs';

const $ = selector => document.querySelector(selector);
const listEl = $('#sheet-list');
const statusEl = $('#cal-status');

let sheets = [];
let focusKey = null;
let report = null;
let sheetSeq = 0;
const focusEval = new Map();

const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[ch]));

function setStatus(text, error = false) {
  statusEl.textContent = text;
  statusEl.dataset.error = String(error);
}

// ---------------------------------------------------------------------------
// Real PNG reading: platform decoder -> canvas -> getImageData. The panel
// only accepts the native 96x48 sensor size and keeps the integer gray codes.
// ---------------------------------------------------------------------------

async function decodeImageBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error(`Could not decode the PNG “${name}”.`));
      image.src = url;
    });
    const width = img.naturalWidth;
    const height = img.naturalHeight;
    if (width !== W || height !== H) {
      throw new Error(`“${name}” is ${width}×${height}; this panel compares native ${W}×${H} pixels and never resamples.`);
    }
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);
    ctx.drawImage(img, 0, 0);
    const pixels = ctx.getImageData(0, 0, W, H).data;
    const codes = new Uint8Array(W * H);
    let channelSpread = 0;
    for (let i = 0; i < W * H; i++) {
      const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2];
      channelSpread = Math.max(channelSpread, Math.max(r, g, b) - Math.min(r, g, b));
      codes[i] = r; // workbench gray PNGs store R=G=B
    }
    let colorNote = null;
    if (channelSpread > 3) {
      for (let i = 0; i < W * H; i++) {
        const r = pixels[i * 4], g = pixels[i * 4 + 1], b = pixels[i * 4 + 2];
        codes[i] = Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b);
      }
      colorNote = 'Color PNG detected; compared via Rec.709 luma (the practice files are neutral gray).';
    }
    return { codes, width: W, height: H, colorNote };
  } finally {
    URL.revokeObjectURL(url);
  }
}

// Encode a practice spec with the exact workbench pipeline and round-trip it
// through the browser PNG encoder (also used by the download buttons).
function renderPracticePngBlob(spec) {
  const frame = develop(spec.scene, spec.capture);
  const canvas = document.createElement('canvas');
  paint(canvas, frame);
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))), 'image/png');
  });
}

async function loadPracticeImage(spec) {
  try {
    const response = await fetch(`practice/${spec.fileName}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const decoded = await decodeImageBlob(await response.blob(), spec.fileName);
    return { ...decoded, fileName: spec.fileName };
  } catch (error) {
    // Opened straight from file:// or the practice folder is missing:
    // generate the identical frame in-browser and decode that PNG instead.
    const blob = await renderPracticePngBlob(spec);
    const decoded = await decodeImageBlob(blob, spec.fileName);
    return { ...decoded, fileName: spec.fileName };
  }
}

function sheetFromSpec(spec, image) {
  return {
    id: spec.id,
    label: spec.label,
    role: spec.role,
    fileName: spec.fileName,
    rowsText: spec.rows.join(', '),
    scene: { ...spec.scene },
    ...image,
  };
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// ---------------------------------------------------------------------------
// Candidate options from the editable lists
// ---------------------------------------------------------------------------

function collectOptions() {
  const modes = [...document.querySelectorAll('input[name="mode"]:checked')].map(input => input.value);
  return {
    modes,
    starts: parseNumberList($('#opt-starts').value, { name: 'Opening times', min: 0, max: 50 }),
    strides: parseNumberList($('#opt-strides').value, { name: 'Row intervals', min: 0, max: 5 }),
    exposures: parseNumberList($('#opt-exposures').value, { name: 'Exposure lengths', min: 0.0001, max: 50 }),
    tolerance: Number($('#opt-tolerance').value),
  };
}

function setCandidateForm(options) {
  const selectedModes = new Set(options.modes ?? DEFAULT_OPTIONS.modes);
  document.querySelectorAll('input[name="mode"]').forEach(input => { input.checked = selectedModes.has(input.value); });
  $('#opt-starts').value = (options.starts ?? DEFAULT_OPTIONS.starts).join(', ');
  $('#opt-strides').value = (options.strides ?? DEFAULT_OPTIONS.strides).join(', ');
  $('#opt-exposures').value = (options.exposures ?? DEFAULT_OPTIONS.exposures).join(', ');
  $('#opt-tolerance').value = options.tolerance ?? DEFAULT_OPTIONS.tolerance;
}

// ---------------------------------------------------------------------------
// Sheet cards
// ---------------------------------------------------------------------------

function cardHtml(sheet) {
  const scene = sheet.scene ?? { left: 0, speed: 0, barWidth: 4 };
  return `<article class="sheet-card" data-id="${esc(sheet.id)}">
    <div class="sheet-card-head">
      <input class="sheet-label-input" data-field="label" value="${esc(sheet.label)}" aria-label="Sheet label">
      <select data-field="role" aria-label="Sheet role">
        <option value="screen"${sheet.role === 'screen' ? ' selected' : ''}>Calibration · screens candidates</option>
        <option value="verify"${sheet.role === 'verify' ? ' selected' : ''}>Validation · held-out check</option>
        <option value="off"${sheet.role === 'off' ? ' selected' : ''}>Excluded</option>
      </select>
      <span class="focus-pill" data-pill>—</span>
      <button type="button" class="sheet-remove" data-action="remove">Remove</button>
    </div>
    <div class="sheet-card-body">
      <div class="sheet-image-col">
        <div class="thumb-wrap"><canvas class="sheet-thumb" width="${W}" height="${H}" aria-label="Display-only preview of ${esc(sheet.label)}"></canvas></div>
        <label class="file-btn small">Replace PNG<input type="file" accept="image/png,image/*" data-png-replace hidden></label>
        <div class="sheet-meta" data-meta></div>
      </div>
      <div class="sheet-params-col">
        <div class="scene-grid">
          <label>Bar width (px)<input type="number" step="any" min="0.25" max="32" data-field="barWidth" value="${esc(scene.barWidth)}"></label>
          <label>Start x (px)<input type="number" step="any" min="-96" max="192" data-field="left" value="${esc(scene.left)}"></label>
          <label>Signed speed (px/ms)<input type="number" step="any" min="-12" max="12" data-field="speed" value="${esc(scene.speed)}"></label>
        </div>
        <label class="rows-field">Original rows compared (comma list, e.g. “0, 5, 12” or “0-47”)
          <input type="text" data-field="rowsText" value="${esc(sheet.rowsText)}" spellcheck="false">
        </label>
        <div class="table-caption" data-caption></div>
        <div class="row-table-wrap">
          <table class="row-table">
            <thead><tr><th>Original row</th><th class="num">Samples</th><th class="num">Max |Δ| (codes)</th><th class="num">Differing px</th><th>Residual strip</th><th>Row verdict</th></tr></thead>
            <tbody data-rows></tbody>
          </table>
        </div>
      </div>
    </div>
  </article>`;
}

function paintThumb(card, sheet) {
  const canvas = card.querySelector('.sheet-thumb');
  const ctx = canvas.getContext('2d');
  const image = new ImageData(new Uint8ClampedArray(W * H * 4), W, H);
  for (let i = 0; i < W * H; i++) {
    const v = sheet.codes ? sheet.codes[i] : 0;
    image.data[i * 4] = v;
    image.data[i * 4 + 1] = v;
    image.data[i * 4 + 2] = v;
    image.data[i * 4 + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
}

function updateCardMeta(card, sheet) {
  const meta = card.querySelector('[data-meta]');
  if (sheet.codes) {
    meta.innerHTML = `${esc(sheet.fileName || 'imported PNG')}<br>${sheet.width}×${sheet.height} · native 8-bit gray<br>${sheet.colorNote ? esc(sheet.colorNote) : 'Decoded pixels used as-is.'}`;
  } else {
    meta.textContent = 'No image loaded.';
  }
}

function renderSheetList() {
  listEl.innerHTML = sheets.map(cardHtml).join('');
  $('#sheets-empty').hidden = sheets.length > 0;
  for (const card of listEl.querySelectorAll('.sheet-card')) {
    const sheet = sheets.find(s => s.id === card.dataset.id);
    paintThumb(card, sheet);
    updateCardMeta(card, sheet);
  }
}

// Delegated edits / imports / removal.
listEl.addEventListener('input', event => {
  const card = event.target.closest('.sheet-card');
  const field = event.target.dataset?.field;
  if (!card || !field) return;
  const sheet = sheets.find(s => s.id === card.dataset.id);
  if (!sheet) return;
  if (field === 'label' || field === 'rowsText') {
    sheet[field] = event.target.value;
  } else if (field === 'left' || field === 'speed' || field === 'barWidth') {
    sheet.scene[field] = event.target.valueAsNumber;
  }
  renderReport();
});

listEl.addEventListener('change', async event => {
  const card = event.target.closest('.sheet-card');
  if (!card) return;
  const sheet = sheets.find(s => s.id === card.dataset.id);
  if (event.target.matches('select[data-field="role"]') && sheet) {
    sheet.role = event.target.value;
    renderReport();
    return;
  }
  if (event.target.matches('input[data-png-replace]') && sheet) {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      const image = await decodeImageBlob(file, file.name);
      Object.assign(sheet, image, { fileName: file.name });
      paintThumb(card, sheet);
      updateCardMeta(card, sheet);
      renderReport();
      setStatus(`Re-read native grayscale from “${file.name}”. The previous pass state is invalidated until the report recomputes.`);
    } catch (error) {
      setStatus(error.message, true);
    } finally {
      event.target.value = '';
    }
  }
});

listEl.addEventListener('click', event => {
  const button = event.target.closest('button[data-action="remove"]');
  if (!button) return;
  const id = button.closest('.sheet-card').dataset.id;
  sheets = sheets.filter(s => s.id !== id);
  if (focusEval.has(id)) focusEval.delete(id);
  renderSheetList();
  renderReport();
  setStatus('Sheet removed; results recomputed.');
});

// ---------------------------------------------------------------------------
// Report rendering
// ---------------------------------------------------------------------------

function renderVerdict(rep) {
  const box = $('#verdict');
  const tol = rep.tolerance;
  if (rep.status === 'no-fit') {
    box.className = 'verdict status-no-fit';
    box.innerHTML = `<div class="verdict-title">No calibration sheets are being screened</div>
      <p>Load practice A (Stage 1) or import a calibration PNG with its bar width, start, speed and read rows. Sheets marked “Validation” or “Excluded” are not counted.</p>`;
    return;
  }
  if (rep.status === 'incomplete') {
    box.className = 'verdict status-incomplete';
    box.innerHTML = `<div class="verdict-title">Study incomplete</div><ul>${rep.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`;
    return;
  }
  if (rep.status === 'none') {
    let bestKey = null, bestWorst = Infinity;
    for (const entry of rep.ledger) {
      const worst = Math.max(...rep.fitSheets.map(s => entry.perSheet[s.id]?.worst ?? 256));
      if (worst < bestWorst) { bestWorst = worst; bestKey = entry.key; }
    }
    const best = rep.candidates.find(c => candidateKey(c) === bestKey);
    box.className = 'verdict status-none';
    box.innerHTML = `<div class="verdict-title">No candidate is within ±${tol} gray code on every read row</div>
      <p>Closest grid set by maximum row deviation: <code>${esc(best ? formatCandidateSafe(best) : '—')}</code> (worst max Δ ${bestWorst}). Check the PNG dimensions, scene numbers or row list, or widen the candidate lists / tolerance.</p>`;
    return;
  }
  if (rep.status === 'undetermined') {
    box.className = 'verdict status-undetermined';
    box.innerHTML = `<div class="verdict-title">Undetermined — ${rep.survivors.length} candidate sets remain</div>
      <p>All ${rep.survivors.length} sets satisfy every read row of the ${rep.fitSheets.length} calibration sheet(s) within ±${tol} code. Add another calibration sheet (the staged B separates the A-only sets) or narrow the lists. Multiple sets cannot be applied.</p>
      <ul>${rep.survivors.map(entry => `<li><code>${esc(formatCandidateSafe(entry.candidate))}</code></li>`).join('')}</ul>`;
    return;
  }
  box.className = 'verdict status-unique';
  box.innerHTML = `<div class="verdict-title">✓ Unique screened readout</div>
    <p><code>${esc(formatCandidateSafe(rep.unique))}</code></p>
    <p style="margin-top:.35rem">It passes every selected row of ${rep.fitSheets.map(s => `“${esc(s.label)}”`).join(', ')} within ±${tol} code. The held-out sheet${rep.checkSheets.length === 1 ? '' : 's'} below then independently checks the same set.</p>`;
}

function formatCandidateSafe(candidate) {
  const labels = { global: 'Global', down: 'Rolling ↓', up: 'Rolling ↑' };
  return `${labels[candidate.mode] ?? candidate.mode} · start ${candidate.start} ms · interval ${candidate.stride} ms · exposure ${candidate.exposure} ms`;
}

function renderSurvivors(rep) {
  const root = $('#survivors');
  if (!rep.survivors.length) { root.innerHTML = ''; return; }
  root.innerHTML = rep.survivors.map(entry => {
    const chips = rep.fitSheets.map(sheet => {
      const ev = entry.perSheet[sheet.id];
      const cls = ev?.passed ? 'ok' : 'bad';
      const text = ev?.ready ? `${esc(sheet.id)} maxΔ ${ev.worst}` : `${esc(sheet.id)} not ready`;
      return `<span class="chip ${cls}" title="${esc(ev?.rowReports?.map(r => `row ${r.row}: max ${r.maxDiff}`).join('; ') ?? ev?.error ?? '')}">${text}</span>`;
    }).join('');
    return `<div class="survivor-card ${rep.status === 'unique' ? 'is-unique' : ''}">
      <div class="survivor-cand">${esc(formatCandidateSafe(entry.candidate))}
        <button type="button" data-focus="${esc(entry.key)}">Focus tables</button>
      </div>
      <div class="survivor-sheets">${chips}</div>
    </div>`;
  }).join('');
}

function renderLedger(rep) {
  $('#ledger-count').textContent = rep.candidates.length;
  const table = $('#ledger-table');
  const head = `<thead><tr>
      <th>#</th><th>Direction</th><th>Open ms</th><th>Interval ms</th><th>Exposure ms</th>
      ${rep.fitSheets.map(s => `<th title="${esc(s.label)} — worst max |Δ| across its read rows">${esc(s.id)} worstΔ</th>`).join('')}
      <th>Verdict</th>
    </tr></thead>`;
  const body = `<tbody>${rep.ledger.map((entry, index) => {
    const c = entry.candidate;
    const cells = rep.fitSheets.map(sheet => {
      const ev = entry.perSheet[sheet.id];
      if (!ev?.ready) return `<td class="cell-na">—</td>`;
      const title = ev.rowReports.map(r => `row ${r.row}: samples ${r.samples}, maxΔ ${r.maxDiff}, differing ${r.mismatched}`).join('\n');
      return `<td class="${ev.passed ? 'cell-pass' : 'cell-fail'}" title="${esc(title)}">${ev.worst}</td>`;
    }).join('');
    const classes = [entry.key === focusKey ? 'focus' : '', entry.passes ? 'survivor' : ''].join(' ').trim();
    return `<tr data-focus-key="${esc(entry.key)}" tabindex="0" class="${classes}">
      <td>${index + 1}</td>
      <td style="text-align:left">${esc({ global: 'Global', down: 'Rolling ↓', up: 'Rolling ↑' }[c.mode])}</td>
      <td>${c.start}</td><td>${c.stride}</td><td>${c.exposure}</td>
      ${cells}
      <td>${entry.passes ? '<span class="ledger-badge ok">PASS</span>' : '<span class="ledger-badge no">—</span>'}</td>
    </tr>`;
  }).join('')}</tbody>`;
  table.innerHTML = head + body;
}

function drawResidualStrip(canvas, rowReport) {
  const ctx = canvas.getContext('2d');
  for (let x = 0; x < W; x++) {
    const d = rowReport.diffs[x];
    if (d === 0) ctx.fillStyle = '#151821';
    else {
      const r = Math.min(255, 70 + d * 7);
      const g = Math.min(190, 45 + d * 3);
      const b = Math.min(190, 42 + d * 3);
      ctx.fillStyle = `rgb(${r},${g},${b})`;
    }
    ctx.fillRect(x, 0, 1, 1);
  }
  canvas.title = `Residual |expected − actual| per pixel for row ${rowReport.row}`;
}

function renderCardTables(rep, focus) {
  focusEval.clear();
  for (const sheet of sheets) {
    const card = listEl.querySelector(`.sheet-card[data-id="${CSS.escape(sheet.id)}"]`);
    if (!card) continue;
    const ev = evaluateSheet(sheet, focus, rep.tolerance);
    focusEval.set(sheet.id, ev);
    card.querySelector('[data-caption]').textContent =
      `Per-row comparison vs ${formatCandidateSafe(focus)} · limit ±${rep.tolerance} code · native 96 columns`;
    const pill = card.querySelector('[data-pill]');
    if (!ev.ready) {
      pill.className = 'focus-pill warn';
      pill.textContent = 'needs input';
      pill.title = ev.error;
      card.querySelector('[data-rows]').innerHTML = `<tr><td colspan="6" class="row-error">${esc(ev.error)}</td></tr>`;
      continue;
    }
    pill.className = `focus-pill ${ev.passed ? 'ok' : 'bad'}`;
    pill.textContent = `focus maxΔ ${ev.worst}${ev.passed ? ' · within limit' : ' · over limit'}`;
    pill.title = ev.rowReports.map(r => `row ${r.row}: max ${r.maxDiff}, samples ${r.samples}`).join('\n');
    card.querySelector('[data-rows]').innerHTML = ev.rowReports.map(r => `
      <tr class="${r.maxDiff <= rep.tolerance ? 'row-ok' : 'row-bad'}">
        <td>${r.row}</td>
        <td class="num">${r.samples}</td>
        <td class="num strong">${r.maxDiff}</td>
        <td class="num">${r.mismatched}</td>
        <td><canvas class="res-strip" width="${W}" height="1" aria-label="Residual strip for row ${r.row}"></canvas></td>
        <td>${r.maxDiff <= rep.tolerance ? '<span class="tag ok">pass</span>' : '<span class="tag bad">fail</span>'}</td>
      </tr>`).join('');
    const canvases = card.querySelectorAll('.res-strip');
    ev.rowReports.forEach((rowReport, i) => { if (canvases[i]) drawResidualStrip(canvases[i], rowReport); });
  }
}

function renderCheckPanel(rep) {
  const root = $('#check-panel');
  if (!rep.checkSheets.length) {
    root.innerHTML = `<div class="check-empty">No held-out validation sheet loaded. In the practice workflow, <strong>C</strong> (the upward shot with width 5 / x24 / +1.3, rows 1, 8, 21, 36, 46) is loaded by “Stage 3 · A + B + C” and is never used while screening. The conflict image C-down is added separately.</div>
      <ul class="gate-reasons"><li class="bad">${esc(rep.reasons[0] ?? 'Load a validation sheet to enable applying.')}</li></ul>`;
    return;
  }
  const blocks = rep.checkReports.map(check => {
    const ev = check.evaluation;
    if (!ev) {
      return `<div class="check-block"><div class="check-head"><h3>${esc(check.label)}</h3><span class="hint">${esc(check.fileName)}</span></div>
        <p class="micro" style="margin:0">Independent check is finalized only for the unique screened set; current screening status is “${esc(rep.status)}”.</p></div>`;
    }
    const rows = ev.rowReports.map(r => `
      <tr class="${r.maxDiff <= rep.tolerance ? '' : ''}">
        <td>original row ${r.row}</td><td>${r.samples}</td><td>${r.maxDiff}</td><td>${r.mismatched}</td><td>${r.meanAbs.toFixed(3)}</td>
        <td>${r.maxDiff <= rep.tolerance ? '<span class="tag ok">within</span>' : '<span class="tag bad">FAIL</span>'}</td>
      </tr>`).join('');
    return `<div class="check-block ${ev.passed ? 'pass' : 'fail'}">
      <div class="check-head">
        <h3>${esc(check.label)}</h3><span class="hint">${esc(check.fileName)}</span>
        <span class="check-verdict">${ev.passed ? `✓ independent check passed · worst maxΔ ${ev.worst}` : `✗ conflict · worst maxΔ ${ev.worst}`}</span>
      </div>
      ${ev.passed ? `<p class="micro" style="margin:0 0 .3rem">All ${ev.rowReports.length} read rows stay within ±${rep.tolerance} gray code against the screened set; C was not used to choose it.</p>`
        : `<p class="failing-rows">Failing original rows: ${ev.failedRows.join(', ')} (limit ±${rep.tolerance})</p>`}
      <table class="check-table"><thead><tr><th>Row</th><th>Samples</th><th>Max |Δ|</th><th>Differing px</th><th>Mean |Δ|</th><th>Verdict</th></tr></thead><tbody>${rows}</tbody></table>
    </div>`;
  }).join('');
  const gate = rep.canApply
    ? `<p class="gate-ok">✓ Apply gate passed for fingerprint ${esc(rep.fingerprint)}. The button writes this exact readout back to the workbench.</p>`
    : `<ul class="gate-reasons">${rep.reasons.map(r => `<li class="bad">${esc(r)}</li>`).join('')}</ul>`;
  root.innerHTML = blocks + gate;
}

function renderApplyGate(rep) {
  const button = $('#apply-btn');
  button.disabled = !rep.canApply;
  button.title = rep.canApply
    ? `Apply ${formatCandidateSafe(rep.unique)}`
    : 'Resolve the screening and held-out check gates first.';
  $('#fp-line').textContent = rep.fingerprint;
}

function renderReport() {
  let options;
  try {
    options = collectOptions();
  } catch (error) {
    const box = $('#verdict');
    box.className = 'verdict status-incomplete';
    box.innerHTML = `<div class="verdict-title">Candidate list error</div><p>${esc(error.message)}</p>`;
    $('#apply-btn').disabled = true;
    return;
  }
  let rep;
  try {
    rep = evaluateStudy({ options, sheets });
  } catch (error) {
    const box = $('#verdict');
    box.className = 'verdict status-incomplete';
    box.innerHTML = `<div class="verdict-title">Cannot evaluate</div><p>${esc(error.message)}</p>`;
    $('#apply-btn').disabled = true;
    return;
  }
  report = rep;
  const keys = rep.candidates.map(candidateKey);
  if (!focusKey || !keys.includes(focusKey)) {
    focusKey = rep.uniqueKey ?? rep.survivors[0]?.key ?? keys[0];
  }
  const focus = rep.candidates.find(c => candidateKey(c) === focusKey) ?? rep.candidates[0];
  $('#candidate-count').textContent = `${rep.candidates.length} candidate sets`;
  $('#sheet-count').textContent = `${sheets.length} sheet${sheets.length === 1 ? '' : 's'} · ${rep.fitSheets.length} screening · ${rep.checkSheets.length} validation`;
  renderVerdict(rep);
  renderSurvivors(rep);
  renderLedger(rep);
  renderCardTables(rep, focus);
  renderCheckPanel(rep);
  renderApplyGate(rep);
}

// ---------------------------------------------------------------------------
// Practice buttons, imports, persistence and apply
// ---------------------------------------------------------------------------

async function loadStage(ids) {
  setStatus(`Loading practice stage ${ids.join(' + ')}…`);
  const next = [];
  for (const id of ids) {
    const spec = practiceSheetById(id);
    if (!spec) continue;
    const image = await loadPracticeImage(spec);
    next.push(sheetFromSpec(spec, image));
  }
  sheets = next;
  focusKey = null;
  renderSheetList();
  renderReport();
}

$('#download-buttons').addEventListener('click', async event => {
  const button = event.target.closest('button[data-download]');
  if (!button) return;
  const spec = practiceSheetById(button.dataset.download);
  if (!spec) return;
  try {
    setStatus(`Generating ${spec.fileName} with the workbench exposure model…`);
    const blob = await renderPracticePngBlob(spec);
    downloadBlob(blob, spec.fileName);
    setStatus(`Downloaded ${spec.fileName} — a real 96×48 8-bit grayscale PNG.`);
  } catch (error) {
    setStatus(error.message, true);
  }
});

$('#download-all').addEventListener('click', async () => {
  try {
    for (const spec of PRACTICE_SHEETS) {
      const blob = await renderPracticePngBlob(spec);
      downloadBlob(blob, spec.fileName);
      await sleep(350);
    }
    setStatus('Downloaded all four practice PNGs (A, B, C, C-down).');
  } catch (error) {
    setStatus(error.message, true);
  }
});

document.querySelectorAll('[data-stage]').forEach(button => {
  button.addEventListener('click', async () => {
    try {
      await loadStage(PRACTICE_STAGES[button.dataset.stage]);
      const stage = button.dataset.stage;
      setStatus(stage === 'A'
        ? 'Stage 1 loaded: only A is screened. Notice the three A-only survivors — A’s slow motion cannot separate their start/exposure trade-off.'
        : stage === 'AB'
          ? 'Stage 2 loaded: B now separates the A-only sets. Open the ledger to see the two killed candidates’ B residuals (worst maxΔ 45 and 106).'
          : 'Stage 3 loaded: A+B leave exactly one set; held-out C checks it with zero residual and the apply gate is open.');
    } catch (error) {
      setStatus(error.message, true);
    }
  });
});

document.querySelector('[data-practice-add="Cdown"]').addEventListener('click', async () => {
  try {
    const spec = practiceSheetById('Cdown');
    const image = await loadPracticeImage(spec);
    const sheet = sheetFromSpec(spec, image);
    const existing = sheets.findIndex(s => s.id === 'Cdown');
    if (existing >= 0) sheets[existing] = sheet;
    else sheets.push(sheet);
    renderSheetList();
    renderReport();
    setStatus('Conflict variant C-down added as a held-out validation sheet. The unique up-readout fails its rows; applying is blocked and the workbench setup is untouched.');
  } catch (error) {
    setStatus(error.message, true);
  }
});

$('#png-import').addEventListener('change', async event => {
  const files = [...(event.target.files ?? [])];
  const failures = [];
  let imported = 0;
  for (const file of files) {
    try {
      const image = await decodeImageBlob(file, file.name);
      const id = `user-${++sheetSeq}-${Date.now().toString(36)}`;
      sheets.push({
        id,
        label: file.name.replace(/\.[^.]+$/, ''),
        role: 'screen',
        fileName: file.name,
        rowsText: '0-47',
        scene: { left: 0, speed: 0, barWidth: 4 },
        ...image,
      });
      imported++;
    } catch (error) {
      failures.push(error.message);
    }
  }
  event.target.value = '';
  renderSheetList();
  renderReport();
  if (imported) setStatus(`Imported ${imported} PNG(s) with native pixel reads. Fill in each bar’s width / start / signed speed and the rows to compare.${failures.length ? ` Rejected: ${failures.join(' ')}` : ''}`, failures.length > 0);
  else if (failures.length) setStatus(failures.join(' '), true);
});

$('#clear-all').addEventListener('click', () => {
  sheets = [];
  focusKey = null;
  focusEval.clear();
  renderSheetList();
  renderReport();
  setStatus('Cleared all sheets and results.');
});

$('#candidate-form').addEventListener('input', renderReport);
$('#candidate-form').addEventListener('change', renderReport);

$('#ledger-table').addEventListener('click', event => {
  const row = event.target.closest('tr[data-focus-key]');
  if (!row) return;
  focusKey = row.dataset.focusKey;
  renderReport();
});
$('#ledger-table').addEventListener('keydown', event => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const row = event.target.closest('tr[data-focus-key]');
  if (!row) return;
  event.preventDefault();
  focusKey = row.dataset.focusKey;
  renderReport();
});

$('#survivors').addEventListener('click', event => {
  const button = event.target.closest('button[data-focus]');
  if (!button) return;
  focusKey = button.dataset.focus;
  renderReport();
  $('#sheet-list').scrollIntoView({ behavior: 'smooth', block: 'start' });
});

function loadStudyText(text) {
  const study = deserializeStudy(text);
  sheets = study.sheets;
  focusKey = null;
  focusEval.clear();
  setCandidateForm(study.options);
  renderSheetList();
  renderReport();
  const when = study.savedAt ? ` from ${new Date(study.savedAt).toLocaleString()}` : '';
  setStatus(`Opened saved calibration study${when}: ${sheets.length} sheet(s) restored with their original rows and native grayscale; every judgment was recomputed.`);
}

$('#save-study').addEventListener('click', () => {
  try {
    const options = collectOptions();
    localStorage.setItem(STUDY_STORAGE_KEY, serializeStudy({ options, sheets }));
    setStatus('Calibration study saved in this browser — PNG grayscale codes, bar parameters, read rows and candidate lists. Use “Open saved” (or reopen the page) to re-check the judgments.');
  } catch (error) {
    setStatus(`Save failed: ${error.message}`, true);
  }
});

$('#open-study').addEventListener('click', () => {
  const raw = localStorage.getItem(STUDY_STORAGE_KEY);
  if (!raw) { setStatus('No saved calibration study in this browser yet — use “Save study” first.', true); return; }
  try { loadStudyText(raw); } catch (error) { setStatus(error.message, true); }
});

$('#export-study').addEventListener('click', () => {
  try {
    const json = serializeStudy({ options: collectOptions(), sheets });
    downloadBlob(new Blob([json], { type: 'application/json' }), 'shutter-calibration-study.json');
    setStatus('Exported the calibration study as JSON (includes embedded grayscale codes).');
  } catch (error) {
    setStatus(`Export failed: ${error.message}`, true);
  }
});

$('#study-import').addEventListener('change', event => {
  const file = event.target.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => { try { loadStudyText(String(reader.result)); } catch (error) { setStatus(error.message, true); } };
  reader.onerror = () => setStatus('Could not read the study file.', true);
  reader.readAsText(file);
  event.target.value = '';
});

$('#apply-btn').addEventListener('click', () => {
  if (!report?.canApply || !report.unique) {
    setStatus('The current study has not passed the unique-screening plus held-out-check gate; nothing was applied.', true);
    return;
  }
  const payload = {
    version: 1,
    kind: 'shutter-study/applied-readout',
    appliedAt: new Date().toISOString(),
    fingerprint: report.fingerprint,
    camera: report.unique,
    evidence: {
      tolerance: report.tolerance,
      calibrationSheets: report.fitSheets.map(s => ({ id: s.id, label: s.label })),
      validationSheets: report.checkReports.map(r => ({
        id: r.sheetId, label: r.label, passed: r.evaluation.passed,
        worst: r.evaluation.worst, failedRows: r.evaluation.failedRows,
      })),
    },
  };
  try {
    localStorage.setItem(APPLIED_STORAGE_KEY, JSON.stringify(payload));
    setStatus(`Applying ${report.fingerprint} → ${formatCandidateSafe(report.unique)} and returning to the workbench…`);
    window.location.href = 'index.html?applied=1';
  } catch (error) {
    setStatus(`Could not write the applied setup: ${error.message}`, true);
  }
});

// ---------------------------------------------------------------------------
// Boot: render the empty panel, restore a saved study if one exists, otherwise
// stage the bundled A+B+C practice study so the result is immediately visible.
// ---------------------------------------------------------------------------

setCandidateForm(DEFAULT_OPTIONS);
renderSheetList();
renderReport();

(async function boot() {
  const saved = localStorage.getItem(STUDY_STORAGE_KEY);
  if (saved) {
    try {
      loadStudyText(saved);
      return;
    } catch (error) {
      console.warn('Saved calibration study could not be restored:', error);
    }
  }
  try {
    await loadStage(PRACTICE_STAGES.ABC);
    setStatus('Bundled practice study loaded: A and B screen the 81 candidates and C is the untouched held-out check. Use “Stage 1 · read A only” to replay how B separates the A-only sets; “Add conflict C↓” shows the failed conflict case.');
  } catch (error) {
    setStatus(`Practice images could not be auto-loaded (${error.message}). Use the stage buttons or import your own PNGs.`, true);
  }
})();
