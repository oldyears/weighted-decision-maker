'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const model = require('../core/model.js');
const templates = require('../core/templates.js');
const codec = require('../core/codec.js');
const markdown = require('../core/markdown.js');
const charts = require('../ui/charts.js');

test('model.evaluateState computes normalized weights, weighted totals, ties, gaps, and criterion leaders', () => {
  const state = {
    title: '测试决策',
    options: [
      { id: 'o1', name: '方案 A', color: '#2563eb' },
      { id: 'o2', name: '方案 B', color: '#059669' },
      { id: 'o3', name: '方案 C', color: '#d97706' },
    ],
    criteria: [
      { id: 'c1', name: '性能', weight: 6 },
      { id: 'c2', name: '价格', weight: 4 },
    ],
    scores: {
      c1: { o1: 9, o2: 7, o3: 9 },
      c2: { o1: 6, o2: 9, o3: 6 },
    },
  };

  const result = model.evaluateState(state);

  assert.equal(result.totalWeight, 10);
  assert.equal(result.criteria[0].normalizedWeight, 0.6);
  assert.equal(result.criteria[0].weightPercent, 60);
  assert.equal(result.criteria[1].weightPercent, 40);

  // o1: 0.6*9 + 0.4*6 = 7.8; o2: 0.6*7 + 0.4*9 = 7.8; o3: 7.8 -> all tied at rank 1
  const byId = Object.fromEntries(result.rankedOptions.map((item) => [item.id, item]));
  assert.equal(byId.o1.totalScore, 7.8);
  assert.equal(byId.o2.totalScore, 7.8);
  assert.equal(byId.o3.totalScore, 7.8);
  assert.equal(byId.o1.rank, 1);
  assert.equal(byId.o2.rank, 1);
  assert.equal(byId.o3.rank, 1);
  assert.equal(result.isTieForFirst, true);

  // Per-criterion leaders
  assert.deepEqual(result.winnersByCriterion.c1.sort(), ['o1', 'o3']);
  assert.deepEqual(result.winnersByCriterion.c2, ['o2']);
});

test('model.evaluateState ranks strictly and computes gaps accurately', () => {
  const state = {
    title: '排名差距测试',
    options: [
      { id: 'o1', name: '甲', color: '#2563eb' },
      { id: 'o2', name: '乙', color: '#059669' },
      { id: 'o3', name: '丙', color: '#d97706' },
    ],
    criteria: [
      { id: 'c1', name: '核心体验', weight: 8 },
      { id: 'c2', name: '扩展性', weight: 2 },
    ],
    scores: {
      c1: { o1: 8, o2: 9, o3: 5 },
      c2: { o1: 8, o2: 4, o3: 10 },
    },
  };

  const result = model.evaluateState(state);
  // o1 = 8.00, o2 = 8.00, o3 = 6.00 -> o1/o2 tie at rank 1, o3 is rank 3 with gap -2.00
  assert.equal(result.rankedOptions[0].rank, 1);
  assert.equal(result.rankedOptions[1].rank, 1);
  assert.equal(result.rankedOptions[2].id, 'o3');
  assert.equal(result.rankedOptions[2].rank, 3);
  assert.equal(result.rankedOptions[2].gapFromTop, -2);
});

test('model.evaluateState falls back to equal weights when all weights are zero', () => {
  const state = {
    title: '零权重兜底',
    options: [
      { id: 'o1', name: 'A', color: '#2563eb' },
      { id: 'o2', name: 'B', color: '#059669' },
    ],
    criteria: [
      { id: 'c1', name: '维度 1', weight: 0 },
      { id: 'c2', name: '维度 2', weight: 0 },
    ],
    scores: {
      c1: { o1: 10, o2: 2 },
      c2: { o1: 4, o2: 8 },
    },
  };

  const result = model.evaluateState(state);
  assert.equal(result.criteria[0].normalizedWeight, 0.5);
  assert.equal(result.criteria[1].normalizedWeight, 0.5);
  assert.equal(result.rankedOptions[0].id, 'o1');
  assert.equal(result.rankedOptions[0].totalScore, 7);
  assert.equal(result.rankedOptions[1].totalScore, 5);
});

test('model helpers clamp scores/weights and enforce minimum counts when removing', () => {
  assert.equal(model.clampScore(15), 10);
  assert.equal(model.clampScore(-2), 1);
  assert.equal(model.clampScore('abc'), 5);
  assert.equal(model.clampWeight(0), 1);
  assert.equal(model.clampWeight(12), 10);

  let state = templates.getTemplateState('blank');
  const initialOptCount = state.options.length;
  state = model.addOption(state, '新增选项');
  assert.equal(state.options.length, initialOptCount + 1);
  const newOptId = state.options[state.options.length - 1].id;
  for (const cri of state.criteria) {
    assert.equal(state.scores[cri.id][newOptId], 5);
  }

  // Removing down to 1 option stops at 1
  while (state.options.length > 1) {
    state = model.removeOption(state, state.options[0].id);
  }
  assert.equal(state.options.length, 1);
  state = model.removeOption(state, state.options[0].id);
  assert.equal(state.options.length, 1);
});

test('templates provides 4 realistic presets plus blank, each deep-cloned and valid', () => {
  const list = templates.listTemplates();
  assert.equal(list.length, 4);

  for (const item of list) {
    const a = templates.getTemplateState(item.id);
    const b = templates.getTemplateState(item.id);
    assert.notEqual(a, b);
    assert.ok(a.title.length > 0);
    assert.ok(a.options.length >= 3);
    assert.ok(a.criteria.length >= 4);
    for (const cri of a.criteria) {
      for (const opt of a.options) {
        const val = a.scores[cri.id][opt.id];
        assert.ok(val >= 1 && val <= 10);
      }
    }
  }
});

test('codec round-trips Chinese, symbols, and scores cleanly in compact URL hash', () => {
  const original = {
    title: '买哪台笔记本？（2026 主力机 / 开发+剪辑）',
    options: [
      { id: 'opt_a', name: 'MacBook Pro 14" M4', color: '#2563eb' },
      { id: 'opt_b', name: 'ThinkPad X1 Carbon | 顶配', color: '#059669' },
      { id: 'opt_c', name: 'ROG 幻 14 Air 🚀', color: '#d97706' },
    ],
    criteria: [
      { id: 'cri_1', name: '续航 & 静音', weight: 9 },
      { id: 'cri_2', name: '性价比', weight: 6 },
      { id: 'cri_3', name: '屏幕素质', weight: 8 },
    ],
    scores: {
      cri_1: { opt_a: 10, opt_b: 8, opt_c: 6 },
      cri_2: { opt_a: 6, opt_b: 5, opt_c: 9 },
      cri_3: { opt_a: 10, opt_b: 8, opt_c: 9 },
    },
  };

  const hash = codec.encodeStateToHash(original);
  assert.ok(hash.startsWith('#v1='));
  assert.ok(!/[+/=]/.test(hash.slice(4)), 'Base64URL should not contain +, /, or =');
  assert.ok(hash.length < 400, `Expected compact hash, got length ${hash.length}`);

  const decoded = codec.decodeHashToState(hash);
  assert.equal(decoded.ok, true);
  assert.equal(decoded.state.title, original.title);
  assert.deepEqual(
    decoded.state.options.map((o) => o.name),
    original.options.map((o) => o.name)
  );
  assert.deepEqual(
    decoded.state.criteria.map((c) => [c.name, c.weight]),
    original.criteria.map((c) => [c.name, c.weight])
  );

  // Verify scores match positionally
  decoded.state.criteria.forEach((cri, ci) => {
    const origCri = original.criteria[ci];
    decoded.state.options.forEach((opt, oi) => {
      const origOpt = original.options[oi];
      assert.equal(decoded.state.scores[cri.id][opt.id], original.scores[origCri.id][origOpt.id]);
    });
  });
});

test('codec rejects corrupted or malformed hashes gracefully', () => {
  assert.equal(codec.decodeHashToState('').ok, false);
  assert.equal(codec.decodeHashToState('#v1=!!!not-valid-base64!!!').ok, false);
  assert.equal(codec.decodeHashToState('#v2=abc').ok, false);
  // Valid base64url of "{}" missing required fields
  assert.equal(codec.decodeHashToState('#v1=e30').ok, false);
});

test('markdown.exportMarkdown produces clean ranked summary and escaped GFM table', () => {
  const state = {
    title: '数据库 | 选型对比',
    options: [
      { id: 'o1', name: 'PostgreSQL | 16', color: '#2563eb' },
      { id: 'o2', name: 'MySQL 8', color: '#059669' },
    ],
    criteria: [
      { id: 'c1', name: '生态 & 插件', weight: 8 },
      { id: 'c2', name: '团队熟悉度', weight: 2 },
    ],
    scores: {
      c1: { o1: 9, o2: 7 },
      c2: { o1: 7, o2: 9 },
    },
  };

  const md = markdown.exportMarkdown(state);
  assert.ok(md.includes('# 数据库 | 选型对比'));
  assert.ok(md.includes('PostgreSQL \\| 16'));
  assert.ok(md.includes('80%'));
  assert.ok(md.includes('20%'));
  assert.ok(md.includes('8.60'));
  assert.ok(md.includes('7.40'));
  assert.ok(md.includes('| 评估维度 | 权重 |'));
});

test('charts.computeRadarPolygon places vertices at expected angles and radii', () => {
  const pts = charts.computeRadarPolygon(100, 100, 50, [10, 10, 5, 0], 10);
  assert.equal(pts.length, 4);
  // 0 deg is top (-PI/2): (100, 50)
  assert.ok(Math.abs(pts[0].x - 100) < 0.01);
  assert.ok(Math.abs(pts[0].y - 50) < 0.01);
  // 90 deg is right (0): (150, 100)
  assert.ok(Math.abs(pts[1].x - 150) < 0.01);
  assert.ok(Math.abs(pts[1].y - 100) < 0.01);
  // 180 deg is bottom (PI/2), val=5 -> r=25: (100, 125)
  assert.ok(Math.abs(pts[2].x - 100) < 0.01);
  assert.ok(Math.abs(pts[2].y - 125) < 0.01);
  // 270 deg is center when val=0: (100, 100)
  assert.ok(Math.abs(pts[3].x - 100) < 0.01);
  assert.ok(Math.abs(pts[3].y - 100) < 0.01);
});

test('all scripts referenced by index.html exist, parse cleanly, and have zero external CDN dependencies', () => {
  const root = path.resolve(__dirname, '..');
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  assert.ok(!/https?:\/\//i.test(html), 'index.html should have zero external HTTP(S) URLs');

  const scriptMatches = [...html.matchAll(/<script\s+[^>]*src="([^"]+)"/g)];
  assert.ok(scriptMatches.length >= 6);
  for (const match of scriptMatches) {
    const relPath = match[1];
    const absPath = path.join(root, relPath);
    assert.ok(fs.existsSync(absPath), `Missing script: ${relPath}`);
    const source = fs.readFileSync(absPath, 'utf8');
    // Verify valid JS syntax via vm.Script
    new vm.Script(source, { filename: relPath });
  }
});
