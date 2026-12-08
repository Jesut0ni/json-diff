// Turns a list of changes into text you can paste into a PR, issue or chat.
import { summarize } from './diff.js';

const LABEL = {
  added: 'Added',
  removed: 'Removed',
  changed: 'Changed',
  type_changed: 'Type changed',
};

export function preview(value, max = 80) {
  if (value === undefined) return '';
  const s = JSON.stringify(value);
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

function cell(s) {
  return s.replace(/\|/g, '\\|').replace(/`/g, 'ˋ');
}

export function toMarkdown(changes) {
  const s = summarize(changes);
  if (!s.total) return '**JSON Diff:** no differences.';
  const parts = ['added', 'removed', 'changed', 'type_changed']
    .filter((k) => s[k])
    .map((k) => `${s[k]} ${LABEL[k].toLowerCase()}`);
  const lines = [
    `**JSON Diff:** ${s.total} difference${s.total === 1 ? '' : 's'} (${parts.join(', ')})`,
    '',
    '| Change | Path | Before | After |',
    '|---|---|---|---|',
  ];
  for (const c of changes) {
    const b = c.before === undefined ? '' : '`' + cell(preview(c.before)) + '`';
    const a = c.after === undefined ? '' : '`' + cell(preview(c.after)) + '`';
    lines.push(`| ${LABEL[c.type]} | \`${cell(c.path)}\` | ${b} | ${a} |`);
  }
  return lines.join('\n');
}

export function toJSON(changes) {
  return JSON.stringify(
    {
      summary: summarize(changes),
      changes: changes.map(({ type, path, before, after }) => ({ type, path, before, after })),
    },
    null,
    2,
  );
}
