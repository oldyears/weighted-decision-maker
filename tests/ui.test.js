'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

/**
 * Lightweight DOM shim sufficient to execute ui/charts.js and ui/app.js end-to-end.
 */
function createMiniDom(initialHash) {
  class FakeClassList {
    constructor(el) {
      this.el = el;
    }
    _set() {
      return new Set((this.el._attrs.class || '').split(/\s+/).filter(Boolean));
    }
    _write(set) {
      this.el._attrs.class = [...set].join(' ');
    }
    add(...names) {
      const s = this._set();
      names.forEach((n) => s.add(n));
      this._write(s);
    }
    remove(...names) {
      const s = this._set();
      names.forEach((n) => s.delete(n));
      this._write(s);
    }
    toggle(name, force) {
      const s = this._set();
      const shouldAdd = force === undefined ? !s.has(name) : Boolean(force);
      if (shouldAdd) s.add(name);
      else s.delete(name);
      this._write(s);
      return shouldAdd;
    }
    contains(name) {
      return this._set().has(name);
    }
  }

  class FakeNode {
    constructor(tagName) {
      this.tagName = tagName ? tagName.toLowerCase() : '#text';
      this.children = [];
      this.parentNode = null;
      this._attrs = {};
      this._text = '';
      this.value = '';
      this.disabled = false;
      this.style = {};
      this.listeners = {};
      this.classList = new FakeClassList(this);
    }
    get className() {
      return this._attrs.class || '';
    }
    set className(val) {
      this._attrs.class = String(val || '');
    }
    get id() {
      return this._attrs.id || '';
    }
    set id(val) {
      this._attrs.id = String(val || '');
    }
    get textContent() {
      if (this.children.length === 0) return this._text;
      return this.children.map((c) => c.textContent).join('');
    }
    set textContent(val) {
      this.children = [];
      this._text = String(val ?? '');
    }
    get innerHTML() {
      return this._html || this.textContent;
    }
    set innerHTML(val) {
      this.children = [];
      this._text = '';
      this._html = String(val || '');
      // Minimal parser for our two static innerHTML templates in tfoot
      if (this._html.includes('total-weight-sum')) {
        const span = new FakeNode('span');
        span.className = 'total-weight-sum';
        this.appendChild(span);
      } else if (this._html.includes('total-score-num')) {
        const num = new FakeNode('span');
        num.className = 'total-score-num';
        const gap = new FakeNode('span');
        gap.className = 'total-score-gap';
        this.appendChild(num);
        this.appendChild(gap);
      }
    }
    get options() {
      return this.children.filter((c) => c.tagName === 'option');
    }
    get selectedIndex() {
      const idx = this.options.findIndex((o) => o.value === this.value);
      return idx >= 0 ? idx : 0;
    }
    setAttribute(k, v) {
      this._attrs[k] = String(v);
    }
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(this._attrs, k) ? this._attrs[k] : null;
    }
    appendChild(child) {
      child.parentNode = this;
      this.children.push(child);
      return child;
    }
    remove() {
      if (!this.parentNode) return;
      this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      this.parentNode = null;
    }
    addEventListener(type, fn) {
      if (!this.listeners[type]) this.listeners[type] = [];
      this.listeners[type].push(fn);
    }
    dispatchEvent(type, extra) {
      const evt = Object.assign(
        {
          type,
          target: this,
          preventDefault() {},
        },
        extra || {}
      );
      (this.listeners[type] || []).forEach((fn) => fn(evt));
    }
    focus() {
      this._focused = true;
    }
    select() {}
    setSelectionRange() {}
    matches(selector) {
      // Support simple selectors used by app.js:
      // .cls, tag, tag[attr], .cls[attr="val"][attr2="val2"], tag[attr="val"]
      const tagMatch = selector.match(/^([a-zA-Z0-9_-]+)/);
      if (tagMatch && this.tagName !== tagMatch[1].toLowerCase()) return false;
      const clsMatches = [...selector.matchAll(/\.([a-zA-Z0-9_-]+)/g)];
      for (const m of clsMatches) {
        if (!this.classList.contains(m[1])) return false;
      }
      const attrMatches = [...selector.matchAll(/\[([a-zA-Z0-9_-]+)(?:="([^"]*)")?\]/g)];
      for (const m of attrMatches) {
        const val = this.getAttribute(m[1]);
        if (val === null) return false;
        if (m[2] !== undefined && val !== m[2]) return false;
      }
      return true;
    }
    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (child.matches(selector)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  const byId = new Map();
  const rootEl = new FakeNode('html');
  const bodyEl = new FakeNode('body');
  rootEl.appendChild(bodyEl);

  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  for (const m of html.matchAll(/<([a-zA-Z0-9]+)[^>]*\sid="([^"]+)"/g)) {
    const node = new FakeNode(m[1]);
    node.id = m[2];
    if (m[2] === 'mdModal') node.classList.add('hidden');
    bodyEl.appendChild(node);
    byId.set(m[2], node);
  }

  const storage = new Map();
  const docListeners = {};
  const winListeners = {};
  const locationObj = {
    protocol: 'https:',
    href: `https://example.test/index.html${initialHash || ''}`,
    hash: initialHash || '',
  };

  const sandbox = {
    console,
    TextEncoder,
    TextDecoder,
    btoa,
    atob,
    URL,
    Blob,
    Set,
    Map,
    Math,
    Number,
    String,
    Array,
    Object,
    JSON,
    Error,
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
    },
    navigator: {
      clipboard: {
        lastCopied: null,
        async writeText(text) {
          this.lastCopied = text;
        },
      },
    },
    isSecureContext: true,
    location: locationObj,
    history: {
      replaceState(_s, _t, newHash) {
        locationObj.hash = newHash;
        locationObj.href = `https://example.test/index.html${newHash}`;
      },
    },
    setTimeout(fn) {
      fn();
      return 1;
    },
    clearTimeout() {},
    addEventListener(type, fn) {
      if (!winListeners[type]) winListeners[type] = [];
      winListeners[type].push(fn);
    },
    document: {
      documentElement: rootEl,
      body: bodyEl,
      getElementById: (id) => byId.get(id) || null,
      createElement: (tag) => new FakeNode(tag),
      createElementNS: (_ns, tag) => new FakeNode(tag),
      createTextNode: (text) => {
        const n = new FakeNode('#text');
        n._text = String(text);
        return n;
      },
      addEventListener(type, fn) {
        if (!docListeners[type]) docListeners[type] = [];
        docListeners[type].push(fn);
      },
      execCommand: () => true,
    },
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;

  const ctx = vm.createContext(sandbox);
  const scripts = [
    'core/model.js',
    'core/templates.js',
    'core/codec.js',
    'core/markdown.js',
    'ui/charts.js',
    'ui/app.js',
  ];
  for (const rel of scripts) {
    const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    vm.runInContext(src, ctx, { filename: rel });
  }

  return { sandbox, byId, locationObj };
}

test('UI boot renders default template matrix, summary winner, and both SVG charts', () => {
  const { byId } = createMiniDom('');

  assert.equal(byId.get('decisionTitleInput').value, '换哪台主力笔记本？');
  assert.equal(byId.get('matrixBody').querySelectorAll('.score-input').length, 20);
  assert.equal(byId.get('barChartContainer').querySelectorAll('.bar-row').length, 4);
  assert.equal(byId.get('radarChartContainer').querySelectorAll('.radar-polygon').length, 4);
  assert.equal(byId.get('radarChartContainer').querySelectorAll('.legend-pill').length, 4);
  assert.ok(byId.get('summaryCard').textContent.includes('MacBook Pro 14'));
});

test('UI interactions: score edit updates leader, markdown modal exports table, and hash restores state', async () => {
  const { sandbox, byId, locationObj } = createMiniDom('');

  // Click reset -> blank 2 options x 3 criteria
  byId.get('resetBtn').dispatchEvent('click');
  assert.equal(byId.get('matrixBody').querySelectorAll('.score-input').length, 6);
  assert.equal(byId.get('radarChartContainer').querySelectorAll('.radar-polygon').length, 2);

  // Raise option B (col 1) scores to 10 across all 3 rows
  const col1Inputs = [0, 1, 2].map((r) =>
    byId.get('matrixBody').querySelector(`.score-input[data-row="${r}"][data-col="1"]`)
  );
  col1Inputs.forEach((inp) => {
    inp.value = '10';
    inp.dispatchEvent('input');
  });

  assert.ok(byId.get('summaryCard').textContent.includes('选项 B'));
  assert.ok(byId.get('summaryCard').textContent.includes('10.00'));

  // Remove one criterion -> drops to 2 criteria -> radar gracefully falls back
  const delButtons = byId.get('matrixBody').querySelectorAll('.icon-delete-btn');
  delButtons[0].dispatchEvent('click');
  assert.equal(byId.get('radarChartContainer').querySelectorAll('.radar-fallback-note').length, 1);

  // Open Markdown export modal
  byId.get('exportMdBtn').dispatchEvent('click');
  assert.equal(byId.get('mdModal').classList.contains('hidden'), false);
  const mdText = byId.get('mdPreviewArea').value;
  assert.ok(mdText.includes('# 我的新决策'));
  assert.ok(mdText.includes('选项 B'));
  assert.ok(mdText.includes('10.00'));

  // Click share button -> encodes URL hash and copies to clipboard
  byId.get('shareBtn').dispatchEvent('click');
  assert.ok(locationObj.hash.startsWith('#v1='));
  assert.equal(sandbox.navigator.clipboard.lastCopied, locationObj.href);

  // Boot a brand-new session with that exact hash -> full state restored!
  const restored = createMiniDom(locationObj.hash);
  assert.equal(restored.byId.get('decisionTitleInput').value, '我的新决策');
  assert.equal(restored.byId.get('matrixBody').querySelectorAll('.score-input').length, 4);
  assert.ok(restored.byId.get('summaryCard').textContent.includes('选项 B'));
  assert.ok(restored.byId.get('summaryCard').textContent.includes('10.00'));
});
