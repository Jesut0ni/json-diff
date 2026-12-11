# JSON Diff

Compare two API responses and see exactly what changed: added, removed and changed fields, nested differences, and type changes like `42` → `"42"`.

**[Try it live →](https://jesut0ni.github.io/json-diff/)**

![JSON Diff comparing two versions of an order from a payments API: 8 differences, including a number that became a string](docs/screenshot.png)

[![CI](https://github.com/Jesut0ni/json-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/Jesut0ni/json-diff/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

## The problem

An API starts behaving differently after a deploy, a version bump or a config change. You have the old response and the new one, and you need to know what changed.

A plain text diff doesn't help much here:

- Reformatting or reordering keys shows up as hundreds of changed lines.
- A list whose items came back in a different order looks completely different, even if only one item changed.
- Fields that change on every request, like timestamps and request IDs, bury the real changes.
- A number that became a string (`"total": 45500` → `"total": "45500"`) is easy to miss, but it's exactly the kind of change that breaks clients.

## What it does

Paste or drop two JSON documents. JSON Diff compares their structure, not their text, and lists every difference with its exact path:

| Change | Path | Before | After |
|---|---|---|---|
| Changed | `$.data.status` | `"pending"` | `"paid"` |
| Type changed | `$.data.total` | `45500` | `"47000"` |
| Removed | `$.data.customer.phone` | `"+2348012345678"` | |
| Changed | `$.data.items[id="itm_1"].qty` | `2` | `3` |
| Added | `$.data.items[id="itm_4"]` | | `{"id":"itm_4",…}` |

- **Structural comparison.** Whitespace and key order never count as changes.
- **Type changes are flagged separately** from value changes, because they're usually bugs.
- **Match array items by a field** such as `id`, so reordered lists only show real changes.
- **Ignore noisy fields** by name (`updated_at`, at any depth) or by path (`meta.request_id`, `items[*].etag`).
- **Two views:** a filterable table of changes, and a colour-coded tree of the whole document that folds away unchanged parts.
- **Copy the result** as a Markdown table (for a PR, issue or Slack message) or as JSON.
- **Private.** Everything runs in your browser. There is no server, and your JSON is never uploaded or saved. That matters, because API responses often contain tokens and personal data.

## Using it

Open the [live version](https://jesut0ni.github.io/json-diff/), or run it locally (see below). Click **Load example** to see a realistic before and after: an order from a payments API, fetched before and after a deploy.

- Paste JSON into **Before** and **After**, or drop a `.json` file on either side. The comparison updates as you type.
- **Format** pretty-prints a side. **⇄** swaps the two sides.
- Click a path in the table to copy it.
- Click a count in the summary (for example, "2 added") to show only that kind of change.

### Path syntax

| Path | Means |
|---|---|
| `$` | The whole document |
| `$.data.user.name` | A field inside nested objects |
| `$.items[2]` | The third item of an array (matched by position) |
| `$.items[id="itm_4"]` | The array item whose `id` is `"itm_4"` (when matching by `id`) |
| `$["content-type"]` | A field whose name isn't a plain identifier |

Ignore patterns use the same syntax without the `$`, plus `[*]` for any array position: `meta.request_id`, `data.items[*].etag`, `headers["x-request-id"]`.

## Run it locally

There is no build step and there are no dependencies. The page uses ES modules, so it has to be served over HTTP rather than opened as a file:

```bash
git clone https://github.com/Jesut0ni/json-diff.git
cd json-diff
python3 -m http.server 8000
# open http://localhost:8000
```

Any static server works (`npx serve`, VS Code Live Server, and so on).

## Tests

The diff engine has its own test suite with no dependencies:

```bash
node tests/diff.test.js
# or: npm test
```

On a Mac without Node, macOS's built-in JavaScript engine runs the tests too:

```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc -m tests/diff.test.js
```

The tests run on every push through GitHub Actions.

## How it works

```
index.html, styles.css   the page
src/diff.js              the diff engine: pure functions, no DOM
src/report.js            Markdown and JSON reports
src/app.js               the UI: reads inputs, renders the table and tree
src/example.js           sample data for "Load example"
tests/diff.test.js       engine tests
```

`diffTree(before, after, options)` walks both documents together and returns one tree. Each node has a status: `same`, `added`, `removed`, `changed`, `type_changed`, or `nested` (a container with changes inside). `diff()` flattens that tree into the list of changes. The tree view renders the tree, and the table renders the list.

The engine is a separate module with no DOM dependencies, so other projects can reuse it. The next project in this series, [API Response Explainer](https://github.com/Jesut0ni/api-response-explainer), builds on it: its compare mode uses this engine to explain what changed between a working and a failing response.

```js
import { diff } from './src/diff.js';

diff({ total: 100, items: [{ id: 1 }] }, { total: '100', items: [{ id: 1 }, { id: 2 }] }, { arrayKey: 'id' });
// [
//   { type: 'type_changed', path: '$.total', before: 100, after: '100', ... },
//   { type: 'added', path: '$.items[id=2]', after: { id: 2 }, ... }
// ]
```

## Limitations

- **Big integers:** numbers above 2^53 (some IDs, for example) lose precision when the browser parses JSON, so two different large IDs can look equal. If your IDs are that large, send them as strings.
- **Array matching:** by default, array items are compared by position, so inserting an item at the start shows every later item as changed. Use **Match array items by field** for lists of records. If that field is missing or repeated in any item, the tool falls back to matching by position for that array.
- **Very large documents** (tens of MB) work, but the tree view gets slow. Use the table view for those.

## Read more

[A text diff will not tell you what changed in your API. I built JSON Diff to fix it.](https://medium.com/@jesutoniomiye/a-text-diff-will-not-tell-you-what-changed-in-your-api-i-built-json-diff-to-fix-it-c328ab3a6d5e), the story behind this tool on Medium.

## License

[MIT](LICENSE)
