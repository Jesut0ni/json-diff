import { diffTree, flatten, summarize, parseJSON, typeOf, STATUS } from './diff.js';
import { toMarkdown, toJSON, preview } from './report.js';
import { EXAMPLE } from './example.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const els = {
  before: $('#before'),
  after: $('#after'),
  arrayKey: $('#arrayKey'),
  ignore: $('#ignore'),
  summary: $('#summary'),
  output: $('#output'),
  actions: $('.results-actions'),
  unchangedToggle: $('#unchangedToggle'),
  showUnchanged: $('#showUnchanged'),
  fileInput: $('#fileInput'),
  toast: $('#toast'),
};

const state = { view: 'list', filter: null, tree: null, changes: [] };

const LABEL = { added: 'Added', removed: 'Removed', changed: 'Changed', type_changed: 'Type changed' };
const SYMBOL = { added: '+', removed: '−', changed: '~', type_changed: '⇄' };

// Build DOM with textContent only, so pasted JSON can never inject HTML.
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

// ---------- compare ----------

function readSide(textarea) {
  const pane = textarea.closest('.pane');
  const err = $('.error', pane);
  if (!textarea.value.trim()) {
    err.hidden = true;
    pane.classList.remove('invalid');
    return { empty: true };
  }
  const r = parseJSON(textarea.value);
  err.hidden = r.ok;
  pane.classList.toggle('invalid', !r.ok);
  if (!r.ok) err.textContent = r.error;
  return r;
}

function options() {
  return {
    arrayKey: els.arrayKey.value.trim() || null,
    ignore: els.ignore.value.split(',').map((s) => s.trim()).filter(Boolean),
  };
}

function run() {
  const a = readSide(els.before);
  const b = readSide(els.after);
  if (!a.ok || !b.ok) {
    state.tree = null;
    state.changes = [];
    els.actions.hidden = true;
    els.output.replaceChildren();
    const msg = a.empty && b.empty
      ? 'Paste two JSON documents above, or load the example, to see what changed.'
      : a.empty || b.empty
        ? `Now paste the ${a.empty ? 'Before' : 'After'} JSON.`
        : 'Fix the invalid JSON above to see the comparison.';
    els.summary.replaceChildren(h('p', { class: 'hint' }, msg));
    return;
  }
  state.tree = diffTree(a.value, b.value, options());
  state.changes = flatten(state.tree);
  if (state.filter && !state.changes.some((c) => c.type === state.filter)) state.filter = null;
  render();
}

let timer;
function scheduleRun() {
  clearTimeout(timer);
  timer = setTimeout(run, 250);
}

// ---------- render ----------

function render() {
  const s = summarize(state.changes);
  els.actions.hidden = false;
  els.unchangedToggle.hidden = state.view !== 'tree';
  $$('.tabs [role=tab]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.view === state.view)));

  if (!s.total) {
    els.summary.replaceChildren(h('p', { class: 'same-badge' }, '✓ No differences'));
    els.output.replaceChildren(h('p', { class: 'hint' }, 'Both documents are the same', options().ignore.length ? ' (ignoring the fields you listed).' : '. Key order is not compared.'));
    if (state.view === 'tree') els.output.append(renderTree(state.tree));
    return;
  }

  const chips = ['added', 'removed', 'changed', 'type_changed']
    .filter((k) => s[k])
    .map((k) => h('button', {
      type: 'button',
      class: `chip ${k}`,
      'aria-pressed': String(state.filter === k),
      title: state.filter === k ? 'Show all changes' : `Show only ${LABEL[k].toLowerCase()}`,
      onclick: () => { state.filter = state.filter === k ? null : k; render(); },
    }, h('span', { class: 'sym' }, SYMBOL[k]), ` ${s[k]} ${LABEL[k].toLowerCase()}`));
  els.summary.replaceChildren(
    h('strong', {}, `${s.total} difference${s.total === 1 ? '' : 's'}`),
    ...chips,
  );

  els.output.replaceChildren(state.view === 'list' ? renderList() : renderTree(state.tree));
}

function valueCell(v) {
  if (v === undefined) return h('td', { class: 'val none' }, '—');
  const full = JSON.stringify(v, null, 2);
  const short = preview(v, 120);
  return h('td', { class: 'val' },
    h('code', { title: full.length > 120 ? full.slice(0, 2000) : null }, short),
    h('span', { class: 'type' }, typeOf(v)),
  );
}

function renderList() {
  const rows = state.changes
    .filter((c) => !state.filter || c.type === state.filter)
    .map((c) => h('tr', { class: c.type },
      h('td', { class: 'kind' }, h('span', { class: `badge ${c.type}` }, SYMBOL[c.type], ' ', LABEL[c.type])),
      h('td', { class: 'path' }, h('button', {
        type: 'button', class: 'path-btn', title: 'Copy path',
        onclick: () => copy(c.path, 'Path copied'),
      }, c.path)),
      valueCell(c.before),
      valueCell(c.after),
    ));
  return h('div', { class: 'table-wrap' },
    h('table', { class: 'changes' },
      h('thead', {}, h('tr', {}, h('th', {}, 'Change'), h('th', {}, 'Path'), h('th', {}, 'Before'), h('th', {}, 'After'))),
      h('tbody', {}, rows),
    ));
}

// ---------- tree view ----------

function keyLabel(n) {
  const seg = n.path[n.path.length - 1];
  if (!seg) return null;
  if (seg.match) return h('span', { class: 'k idx' }, `[${seg.match.k}=${JSON.stringify(seg.match.v)}]`);
  if ('index' in seg) return h('span', { class: 'k idx' }, `[${seg.index}]`);
  return h('span', { class: 'k' }, JSON.stringify(seg.key));
}

function scalar(v, cls = '') {
  const t = typeOf(v);
  if (t === 'object' || t === 'array') {
    const n = t === 'array' ? v.length : Object.keys(v).length;
    const open = t === 'array' ? '[' : '{';
    const close = t === 'array' ? ']' : '}';
    return h('span', { class: `v ${cls}`, title: preview(v, 2000) },
      n ? `${open}… ${n} ${t === 'array' ? 'item' : 'key'}${n === 1 ? '' : 's'} ${close}` : `${open}${close}`);
  }
  return h('span', { class: `v t-${t} ${cls}` }, JSON.stringify(v));
}

function row(n, content, depth) {
  return h('div', { class: `row ${n.status}`, style: `--d:${depth}` },
    h('span', { class: 'gutter', 'aria-label': LABEL[n.status] || '' }, SYMBOL[n.status] || ''),
    h('span', { class: 'line' }, content),
  );
}

function renderNode(n, depth, showSame) {
  const key = keyLabel(n);
  const pre = key ? [key, ': '] : [];
  switch (n.status) {
    case STATUS.SAME:
      return row(n, [...pre, scalar(n.after, 'dim')], depth);
    case STATUS.ADDED:
      return valueBlock(n, pre, n.after, depth);
    case STATUS.REMOVED:
      return valueBlock(n, pre, n.before, depth);
    case STATUS.CHANGED:
      return row(n, [...pre, scalar(n.before, 'old'), h('span', { class: 'arrow' }, ' → '), scalar(n.after, 'new')], depth);
    case STATUS.TYPE_CHANGED:
      return row(n, [...pre, scalar(n.before, 'old'), h('span', { class: 'arrow' }, ' → '), scalar(n.after, 'new'),
        h('span', { class: 'type-note' }, `${typeOf(n.before)} → ${typeOf(n.after)}`)], depth);
    case STATUS.NESTED: {
      const isArr = typeOf(n.after) === 'array';
      const body = h('div', { class: 'children' });
      let hidden = 0;
      const flush = () => {
        if (!hidden) return;
        body.append(h('div', { class: 'row same folded', style: `--d:${depth + 1}` },
          h('span', { class: 'gutter' }), h('span', { class: 'line dim' }, `… ${hidden} unchanged`)));
        hidden = 0;
      };
      for (const c of n.children) {
        if (c.status === STATUS.SAME && !showSame) { hidden++; continue; }
        flush();
        body.append(renderNode(c, depth + 1, showSame));
      }
      flush();
      return h('details', { open: true, class: 'nest' },
        h('summary', { class: 'row nested', style: `--d:${depth}` },
          h('span', { class: 'gutter' }),
          h('span', { class: 'line', 'data-close': isArr ? ']' : '}' }, ...pre, isArr ? '[' : '{')),
        body,
        h('div', { class: 'row nested', style: `--d:${depth}` }, h('span', { class: 'gutter' }), h('span', { class: 'line' }, isArr ? ']' : '}')),
      );
    }
  }
}

// Added/removed containers show their full content, line by line.
function valueBlock(n, pre, value, depth) {
  const t = typeOf(value);
  if (t !== 'object' && t !== 'array') return row(n, [...pre, scalar(value)], depth);
  const lines = JSON.stringify(value, null, 2).split('\n');
  const frag = h('div', { class: 'block' });
  lines.forEach((ln, i) => {
    const indent = ln.match(/^ */)[0].length / 2;
    frag.append(row(n, i === 0 ? [...pre, ln.trim()] : ln.trim(), depth + indent));
  });
  return frag;
}

function renderTree(tree) {
  if (!tree) return h('div');
  return h('div', { class: 'tree', role: 'tree' }, renderNode(tree, 0, els.showUnchanged.checked));
}

// ---------- actions ----------

let toastTimer;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 1800);
}

async function copy(text, msg) {
  try {
    await navigator.clipboard.writeText(text);
    toast(msg);
  } catch {
    toast('Copy failed. Your browser blocked clipboard access.');
  }
}

function formatSide(textarea) {
  const r = parseJSON(textarea.value);
  if (r.ok) {
    textarea.value = JSON.stringify(r.value, null, 2);
    scheduleRun();
  } else {
    readSide(textarea);
  }
}

let fileTarget = null;
async function loadFile(file, textarea) {
  if (!file) return;
  if (file.size > 20 * 1024 * 1024) return toast('That file is over 20 MB. Try a smaller one.');
  textarea.value = await file.text();
  formatSide(textarea);
  run();
}

for (const pane of $$('.pane')) {
  const ta = $('textarea', pane);
  ta.addEventListener('input', scheduleRun);
  pane.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'format') formatSide(ta);
    if (action === 'clear') { ta.value = ''; run(); ta.focus(); }
    if (action === 'file') { fileTarget = ta; els.fileInput.click(); }
  });
  pane.addEventListener('dragover', (e) => { e.preventDefault(); pane.classList.add('drop'); });
  pane.addEventListener('dragleave', () => pane.classList.remove('drop'));
  pane.addEventListener('drop', (e) => {
    e.preventDefault();
    pane.classList.remove('drop');
    loadFile(e.dataTransfer.files[0], ta);
  });
}

els.fileInput.addEventListener('change', () => {
  loadFile(els.fileInput.files[0], fileTarget);
  els.fileInput.value = '';
});

els.arrayKey.addEventListener('input', scheduleRun);
els.ignore.addEventListener('input', scheduleRun);
els.showUnchanged.addEventListener('change', render);

$('#swap').addEventListener('click', () => {
  [els.before.value, els.after.value] = [els.after.value, els.before.value];
  run();
});

$('#example').addEventListener('click', () => {
  els.before.value = JSON.stringify(EXAMPLE.before, null, 2);
  els.after.value = JSON.stringify(EXAMPLE.after, null, 2);
  els.arrayKey.value = EXAMPLE.arrayKey;
  els.ignore.value = EXAMPLE.ignore;
  state.filter = null;
  run();
});

$$('.tabs [role=tab]').forEach((t) => t.addEventListener('click', () => {
  state.view = t.dataset.view;
  render();
}));

$('#copyMd').addEventListener('click', () => copy(toMarkdown(state.changes), 'Markdown copied'));
$('#copyJson').addEventListener('click', () => copy(toJSON(state.changes), 'JSON copied'));

run();
