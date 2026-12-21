# ClockOut Pro — Source Code & Build Instructions (for AMO reviewers)

This archive contains the complete source of the ClockOut Pro Firefox add-on.
The submitted `.xpi` is produced from it by a single Python script — no npm,
no bundler, no network access during the build.

## Requirements

- Python 3.8 or newer (standard library only, no packages to install)
- Any OS (tested on Windows 11 and Ubuntu). The build writes LF line endings
  and fixed zip timestamps, so the `.xpi` is byte-identical on every OS.

## Build

```
python build.py
```

Output:

- `dist/firefox/` — the unpacked add-on (identical to the submitted `.xpi`)
- `dist/clockout-pro-firefox.xpi` — the packaged add-on
- `dist/index.html` — the standalone web version (not part of the add-on)

## What the build does to the add-on files

| Output file (in the .xpi)   | Source                                                                 |
| --------------------------- | ---------------------------------------------------------------------- |
| `manifest.json`             | `extension/manifest.json`, `{{VERSION}}` replaced by `APP_VERSION` from `src/app.js` |
| `popup.html/.css/.js`, `icon*` | `extension/` — copied unchanged                                     |
| `core.js`, `style.css`      | `src/` — copied unchanged                                              |
| `vendor.js`                 | `src/vendor.js` — copied unchanged (see below)                         |
| `app.js`                    | `src/app.js`, with the block between `// {{YOUTUBE_API}}` and `// {{/YOUTUBE_API}}` replaced by a stub that rejects. The web version can play YouTube sounds via the IFrame API; the add-on must not load remote code, so that code is removed from the add-on entirely. |
| `app.html`                  | `src/index.html`: the `<!-- {{…}} -->` markers become `<script src>` / `<link>` tags, the four settings hints mentioning YouTube (two descriptions, two placeholders) are reworded, `https://www.youtube.com` is removed from the CSP `<meta>` (`script-src`, `frame-src`), and every inline `on*="…"` attribute is replaced by `data-cp-h="N"` |
| `handlers.js`               | Generated: registers the former inline handlers via `addEventListener` (MV3 CSP forbids inline handlers). Each handler body is the attribute text from `src/index.html`, verbatim. |

## Third-party code in `vendor.js`

`src/vendor.js` bundles two unmodified open-source libraries so the app works
fully offline:

- **docx 8.5.0** (MIT) — https://github.com/dolanmiu/docx — generates the
  `.docx` training report (“Berichtsheft”) export.
- **FileSaver.js 2.0.5** (MIT) — https://github.com/eligrey/FileSaver.js —
  triggers the file download.

docx's published browser bundle itself contains 39 further packages (JSZip,
pako, sax, xml-js, nanoid and the Node.js polyfills its build inlines, such as
`buffer` and `readable-stream`), under MIT, ISC and BSD-3-Clause. The
`/*! … */` comment at the top of `vendor.js` carries their copyright notices
and license texts; `THIRD-PARTY-LICENSES.md` in this archive lists every
package with its version and verbatim license file.

The four `Function(…)` / `eval` references flagged by the linter come from
docx's transitive dependencies (`function-bind`, `get-intrinsic`,
`is-generator-function`, `setimmediate`): polyfill fallbacks that Firefox
never needs, and one feature test wrapped in `try/catch`. Under the add-on's
default CSP none of them can execute anyway; the `.docx` export works without
them.

## Data & network

- All data is stored in the add-on's own `localStorage`. Nothing is sent anywhere.
- The add-on requests no permissions and declares `data_collection_permissions: none`.
- The only network access is optional: if the user configures a sound URL in
  the settings, it is played with `new Audio(url)`.
