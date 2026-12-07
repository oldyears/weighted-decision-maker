# Weighted Decision Maker Implementation Plan

**Goal:** Build a zero-dependency, `file://`-compatible pure frontend weighted decision matrix app with real-time ranking, dual native SVG charts, URL Hash sharing, 4 built-in templates, and one-click Markdown export.

**Architecture:** Modular vanilla HTML/CSS/JS with classic `defer` scripts and UMD exports (`window.WDM` in browser, `module.exports` in Node). Pure state/math/codec/template/markdown modules live under `core/`, SVG visualizations and DOM orchestration live under `ui/`, and Node native tests live under `tests/`.

**Tech Stack:** Vanilla HTML5, CSS3 (custom properties, light/dark theme, tabular-nums), ES2020 JavaScript (UMD), Native SVG, Node `node:test`.

---

### Task 1: Core Data Model, Evaluation & Built-in Templates (TDD)
- Create `tests/core.test.js` covering `model.js`, `templates.js`, `codec.js`, `markdown.js`.
- Run `node --test tests/core.test.js` to confirm Red.
- Implement `core/model.js` (state helpers, immutable-friendly normalization, weighted totals, tie-aware ranking, gap & leader insights, palette assignment).
- Implement `core/templates.js` (4 realistic templates: 换笔记本 / 技术方案选型 / 租房对比 / 旅行目的地 + 空白起步模板).

### Task 2: URL Hash Codec & Markdown Exporter (TDD)
- Implement `core/codec.js` (compact positional serialization + UTF-8 safe Base64URL encode/decode + strict schema validation & graceful fallback).
- Implement `core/markdown.js` (ranked summary + weighted decision matrix table with proper pipe escaping).
- Run `node --test tests/core.test.js` to confirm Green.

### Task 3: Native SVG Visualization Module (`ui/charts.js`)
- Implement `renderBarChart(container, evaluation, options)` — sorted horizontal weighted score bars with rank badges, score labels, leader highlight, and accessible labels.
- Implement `renderRadarChart(container, state, evaluation, uiOptions)` — multi-series radar polygon with concentric grid rings, axis labels, interactive legend toggle, hover emphasis, and clean fallback when `criteria.length < 3`.

### Task 4: HTML Skeleton, Modern Theme CSS & Interactive Controller (`index.html`, `styles.css`, `ui/app.js`)
- Build semantic `index.html` loading `core/*.js` and `ui/*.js` via classic `defer` scripts.
- Craft clean, restrained, modern editorial-tool CSS with light & dark mode, tabular numbers, clear score gap hierarchy, and responsive breakpoints.
- Implement `ui/app.js` wiring inline editing, add/remove options & criteria, weight sliders with live % display, 1–10 score matrix with arrow/Tab/Enter keyboard navigation, template switcher, reset button, debounced URL Hash sync, copy share link with fallback, Markdown export & preview/copy, and toast notifications.

### Task 5: End-to-End Verification & Documentation
- Run full unit test suite (`node --test tests/core.test.js`).
- Verify real browser DOM, SVG rendering, URL Hash round-trip, keyboard matrix navigation, and zero console errors.
- Write concise `README.md` documenting how to open, use, and verify.
