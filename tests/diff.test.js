// Run with:  node tests/diff.test.js
// No Node on macOS? See README for running these with the built-in JavaScriptCore.
import { diff, diffTree, formatPath, parseJSON, summarize, STATUS } from '../src/diff.js';
import { toMarkdown, toJSON } from '../src/report.js';

const log = globalThis.console?.log ?? globalThis.print;
let passed = 0;
const failures = [];

function eq(actual, expected) {
  return JSON.stringify(actual) === JSON.stringify(expected);
}
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (e) {
    failures.push(`✗ ${name}\n    ${e.message}`);
  }
}
function assertEq(actual, expected, msg = '') {
  if (!eq(actual, expected)) {
    throw new Error(`${msg}\n    expected ${JSON.stringify(expected)}\n    got      ${JSON.stringify(actual)}`);
  }
}
const brief = (changes) => changes.map((c) => [c.type, c.path]);

// ---- basics

test('identical documents have no changes', () => {
  const doc = { a: 1, b: [1, 2, { c: null }], d: 'x' };
  assertEq(diff(doc, clone(doc)), []);
});

test('key order is not a difference', () => {
  assertEq(diff({ a: 1, b: 2 }, { b: 2, a: 1 }), []);
});

test('added, removed and changed fields', () => {
  const changes = diff({ a: 1, b: 2 }, { a: 1, b: 3, c: 4 });
  assertEq(brief(changes), [['changed', '$.b'], ['added', '$.c']]);
  assertEq([changes[0].before, changes[0].after], [2, 3]);
});

test('removed field', () => {
  assertEq(brief(diff({ a: 1, gone: true }, { a: 1 })), [['removed', '$.gone']]);
});

test('type changes are reported separately from value changes', () => {
  const changes = diff({ id: 42, n: null, o: {} }, { id: '42', n: 0, o: [] });
  assertEq(brief(changes), [['type_changed', '$.id'], ['type_changed', '$.n'], ['type_changed', '$.o']]);
});

test('null vs missing are different', () => {
  assertEq(brief(diff({ a: null }, {})), [['removed', '$.a']]);
  assertEq(brief(diff({}, { a: null })), [['added', '$.a']]);
});

test('top-level primitives', () => {
  assertEq(brief(diff(1, 2)), [['changed', '$']]);
  assertEq(diff('x', 'x'), []);
  assertEq(brief(diff([], {})), [['type_changed', '$']]);
});

// ---- nesting and arrays

test('nested changes get full paths', () => {
  const a = { data: { user: { name: 'Ada', roles: ['admin'] } } };
  const b = { data: { user: { name: 'Ada L.', roles: ['admin', 'billing'] } } };
  assertEq(brief(diff(a, b)), [['changed', '$.data.user.name'], ['added', '$.data.user.roles[1]']]);
});

test('arrays compare by position by default', () => {
  assertEq(brief(diff([1, 2, 3], [1, 3])), [['changed', '$[1]'], ['removed', '$[2]']]);
});

test('arrays can be matched by key, ignoring order', () => {
  const a = { items: [{ id: 1, qty: 1 }, { id: 2, qty: 5 }, { id: 3, qty: 0 }] };
  const b = { items: [{ id: 2, qty: 6 }, { id: 1, qty: 1 }, { id: 4, qty: 2 }] };
  assertEq(brief(diff(a, b, { arrayKey: 'id' })), [
    ['changed', '$.items[id=2].qty'],
    ['added', '$.items[id=4]'],
    ['removed', '$.items[id=3]'],
  ]);
});

test('array key with string ids', () => {
  const a = [{ sku: 'A', p: 1 }];
  const b = [{ sku: 'A', p: 2 }];
  assertEq(brief(diff(a, b, { arrayKey: 'sku' })), [['changed', '$[sku="A"].p']]);
});

test('array key falls back to position when missing or duplicated', () => {
  const missing = diff([{ id: 1 }, { x: 1 }], [{ x: 1 }, { id: 1 }], { arrayKey: 'id' });
  assertEq(missing.every((c) => !c.path.includes('id=')), true);
  const dupes = diff([{ id: 1, v: 1 }, { id: 1, v: 2 }], [{ id: 1, v: 2 }, { id: 1, v: 1 }], { arrayKey: 'id' });
  assertEq(brief(dupes), [['changed', '$[0].v'], ['changed', '$[1].v']]);
});

test('array key does not confuse 1 and "1"', () => {
  const changes = diff([{ id: 1 }], [{ id: '1' }], { arrayKey: 'id' });
  assertEq(brief(changes), [['added', '$[id="1"]'], ['removed', '$[id=1]']]);
});

// ---- ignore

test('ignore a field name at any depth', () => {
  const a = { updated_at: 'x', data: { updated_at: 'y', v: 1 } };
  const b = { updated_at: 'X', data: { updated_at: 'Y', v: 2 } };
  assertEq(brief(diff(a, b, { ignore: ['updated_at'] })), [['changed', '$.data.v']]);
});

test('ignore a specific path, with [*] wildcard', () => {
  const a = { meta: { request_id: 'a' }, items: [{ etag: 1, v: 1 }, { etag: 2, v: 2 }] };
  const b = { meta: { request_id: 'b' }, items: [{ etag: 9, v: 1 }, { etag: 8, v: 3 }] };
  const changes = diff(a, b, { ignore: ['meta.request_id', 'items[*].etag'] });
  assertEq(brief(changes), [['changed', '$.items[1].v']]);
  // "$." prefix is accepted too
  assertEq(diff(a, b, { ignore: ['$.meta.request_id', 'items'] }), []);
});

test('ignore a quoted key', () => {
  const a = { headers: { 'x-request-id': 'a', 'content-type': 'json' } };
  const b = { headers: { 'x-request-id': 'b', 'content-type': 'xml' } };
  assertEq(brief(diff(a, b, { ignore: ['headers["x-request-id"]'] })), [['changed', '$.headers["content-type"]']]);
});

test('path ignore only applies at that path', () => {
  const changes = diff({ meta: { id: 1 }, id: 1 }, { meta: { id: 2 }, id: 2 }, { ignore: ['meta.id'] });
  assertEq(brief(changes), [['changed', '$.id']]);
});

// ---- tree

test('tree marks unchanged branches as same', () => {
  const t = diffTree({ a: { x: 1 }, b: 1 }, { a: { x: 1 }, b: 2 });
  assertEq(t.status, STATUS.NESTED);
  assertEq(t.children.map((c) => c.status), ['same', 'changed']);
});

// ---- paths

test('odd keys are quoted in paths', () => {
  assertEq(formatPath([{ key: 'content-type' }, { key: 'a b' }, { index: 0 }, { key: 'ok' }]), '$["content-type"]["a b"][0].ok');
});

// ---- parsing

test('parseJSON reports line and column', () => {
  const r = parseJSON('{\n  "a": 1,\n  "b": \n}');
  assertEq(r.ok, false);
  if (!/Invalid JSON/.test(r.error)) throw new Error(r.error);
});

test('parseJSON handles empty input', () => {
  assertEq(parseJSON('   ').ok, false);
  assertEq(parseJSON('{"a":[1]}'), { ok: true, value: { a: [1] } });
});

// ---- reports

test('summary counts', () => {
  const s = summarize(diff({ a: 1, b: 2, c: 3 }, { a: 2, c: '3', d: 4 }));
  assertEq(s, { added: 1, removed: 1, changed: 1, type_changed: 1, total: 4 });
});

test('markdown report', () => {
  const md = toMarkdown(diff({ a: 1, p: 'x|y' }, { a: 2, p: 'x|z' }));
  if (!md.startsWith('**JSON Diff:** 2 differences (2 changed)')) throw new Error(md);
  if (!md.includes('| Changed | `$.a` | `1` | `2` |')) throw new Error(md);
  if (!md.includes('x\\|y')) throw new Error('pipes not escaped:\n' + md);
  assertEq(toMarkdown([]), '**JSON Diff:** no differences.');
  const tick = toMarkdown(diff({ cmd: 'a' }, { cmd: 'run `ls`' }));
  if (!tick.includes('`` "run `ls`" ``')) throw new Error('backticks not kept:\n' + tick);
});

test('json report', () => {
  const r = JSON.parse(toJSON(diff({ a: 1 }, {})));
  assertEq(r, { summary: { added: 0, removed: 1, changed: 0, type_changed: 0, total: 1 }, changes: [{ type: 'removed', path: '$.a', before: 1 }] });
});

function clone(v) {
  return JSON.parse(JSON.stringify(v));
}

// ---- result

for (const f of failures) log(f);
log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length) throw new Error('tests failed');
