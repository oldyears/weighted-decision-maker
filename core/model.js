(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.WDM = root.WDM || {};
  root.WDM.model = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PALETTE = [
    '#2563eb', // Cobalt Blue
    '#0d9488', // Teal
    '#d97706', // Amber
    '#7c3aed', // Violet
    '#e11d48', // Rose
    '#0284c7', // Sky
    '#65a30d', // Lime
    '#ea580c', // Orange
  ];

  const MIN_SCORE = 1;
  const MAX_SCORE = 10;
  const DEFAULT_SCORE = 5;
  const MIN_WEIGHT = 1;
  const MAX_WEIGHT = 10;
  const DEFAULT_WEIGHT = 5;
  const MAX_OPTIONS = 8;
  const MAX_CRITERIA = 12;

  let uidCounter = 1;

  function createId(prefix) {
    uidCounter += 1;
    return `${prefix}_${Date.now().toString(36)}_${uidCounter.toString(36)}`;
  }

  function clampInt(val, min, max, fallback) {
    const num = Number(val);
    if (!Number.isFinite(num)) return fallback;
    return Math.min(max, Math.max(min, Math.round(num)));
  }

  function clampScore(val) {
    return clampInt(val, MIN_SCORE, MAX_SCORE, DEFAULT_SCORE);
  }

  function clampWeight(val) {
    return clampInt(val, MIN_WEIGHT, MAX_WEIGHT, DEFAULT_WEIGHT);
  }

  function getPaletteColor(index) {
    return PALETTE[index % PALETTE.length];
  }

  function pickNextColor(existingOptions) {
    const used = new Set((existingOptions || []).map((o) => o.color));
    for (const color of PALETTE) {
      if (!used.has(color)) return color;
    }
    return getPaletteColor((existingOptions || []).length);
  }

  function round2(num) {
    return Math.round((num + Number.EPSILON) * 100) / 100;
  }

  function round1(num) {
    return Math.round((num + Number.EPSILON) * 10) / 10;
  }

  function cloneState(state) {
    const options = (state.options || []).map((opt, idx) => ({
      id: String(opt.id || `opt_${idx + 1}`),
      name: String(opt.name ?? `选项 ${idx + 1}`),
      color: opt.color || getPaletteColor(idx),
    }));

    const criteria = (state.criteria || []).map((cri, idx) => ({
      id: String(cri.id || `cri_${idx + 1}`),
      name: String(cri.name ?? `维度 ${idx + 1}`),
      weight:
        cri.weight === 0
          ? 0
          : clampWeight(cri.weight),
    }));

    const scores = {};
    for (const cri of criteria) {
      scores[cri.id] = {};
      const row = (state.scores && state.scores[cri.id]) || {};
      for (const opt of options) {
        scores[cri.id][opt.id] = clampScore(row[opt.id]);
      }
    }

    return {
      title: String(state.title ?? '未命名决策'),
      options,
      criteria,
      scores,
    };
  }

  function addOption(state, name) {
    if (state.options.length >= MAX_OPTIONS) return state;
    const next = cloneState(state);
    const label =
      typeof name === 'string' && name.trim().length > 0
        ? name.trim()
        : `选项 ${String.fromCharCode(65 + (next.options.length % 26))}`;
    const newOpt = {
      id: createId('opt'),
      name: label,
      color: pickNextColor(next.options),
    };
    next.options.push(newOpt);
    for (const cri of next.criteria) {
      if (!next.scores[cri.id]) next.scores[cri.id] = {};
      next.scores[cri.id][newOpt.id] = DEFAULT_SCORE;
    }
    return next;
  }

  function removeOption(state, optionId) {
    if (state.options.length <= 1) return state;
    const next = cloneState(state);
    next.options = next.options.filter((o) => o.id !== optionId);
    for (const cri of next.criteria) {
      if (next.scores[cri.id]) {
        delete next.scores[cri.id][optionId];
      }
    }
    return next;
  }

  function renameOption(state, optionId, name) {
    const next = cloneState(state);
    const target = next.options.find((o) => o.id === optionId);
    if (target) target.name = String(name ?? '');
    return next;
  }

  function addCriterion(state, name, weight) {
    if (state.criteria.length >= MAX_CRITERIA) return state;
    const next = cloneState(state);
    const label =
      typeof name === 'string' && name.trim().length > 0
        ? name.trim()
        : `评估维度 ${next.criteria.length + 1}`;
    const newCri = {
      id: createId('cri'),
      name: label,
      weight: clampWeight(weight === undefined ? DEFAULT_WEIGHT : weight),
    };
    next.criteria.push(newCri);
    next.scores[newCri.id] = {};
    for (const opt of next.options) {
      next.scores[newCri.id][opt.id] = DEFAULT_SCORE;
    }
    return next;
  }

  function removeCriterion(state, criterionId) {
    if (state.criteria.length <= 1) return state;
    const next = cloneState(state);
    next.criteria = next.criteria.filter((c) => c.id !== criterionId);
    delete next.scores[criterionId];
    return next;
  }

  function updateCriterion(state, criterionId, patch) {
    const next = cloneState(state);
    const target = next.criteria.find((c) => c.id === criterionId);
    if (!target) return next;
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'name')) {
      target.name = String(patch.name ?? '');
    }
    if (patch && Object.prototype.hasOwnProperty.call(patch, 'weight')) {
      target.weight = clampWeight(patch.weight);
    }
    return next;
  }

  function setScore(state, criterionId, optionId, value) {
    const next = cloneState(state);
    if (!next.scores[criterionId]) next.scores[criterionId] = {};
    next.scores[criterionId][optionId] = clampScore(value);
    return next;
  }

  function evaluateState(state) {
    const options = state.options || [];
    const criteria = state.criteria || [];
    const scores = state.scores || {};

    const totalWeight = criteria.reduce((sum, c) => {
      const w = Number(c.weight);
      return sum + (Number.isFinite(w) && w > 0 ? w : 0);
    }, 0);

    const equalFallback = criteria.length > 0 ? 1 / criteria.length : 0;

    const evaluatedCriteria = criteria.map((c) => {
      const rawW = Number(c.weight);
      const safeW = Number.isFinite(rawW) && rawW > 0 ? rawW : 0;
      const normalizedWeight = totalWeight > 0 ? safeW / totalWeight : equalFallback;
      return {
        id: c.id,
        name: c.name,
        weight: safeW,
        normalizedWeight,
        weightPercent: round1(normalizedWeight * 100),
      };
    });

    const winnersByCriterion = {};
    for (const cri of evaluatedCriteria) {
      let maxVal = -Infinity;
      const row = scores[cri.id] || {};
      for (const opt of options) {
        const s = clampScore(row[opt.id]);
        if (s > maxVal) maxVal = s;
      }
      winnersByCriterion[cri.id] = options
        .filter((opt) => clampScore(row[opt.id]) === maxVal)
        .map((opt) => opt.id);
    }

    const evaluatedOptions = options.map((opt, index) => {
      let rawTotal = 0;
      const contributions = {};
      for (const cri of evaluatedCriteria) {
        const row = scores[cri.id] || {};
        const s = clampScore(row[opt.id]);
        const contrib = s * cri.normalizedWeight;
        contributions[cri.id] = round2(contrib);
        rawTotal += contrib;
      }
      return {
        id: opt.id,
        name: opt.name,
        color: opt.color || getPaletteColor(index),
        originalIndex: index,
        rawTotal,
        totalScore: round2(rawTotal),
        contributions,
        rank: 1,
        gapFromTop: 0,
        isTop: false,
      };
    });

    const rankedOptions = [...evaluatedOptions].sort((a, b) => {
      if (b.totalScore !== a.totalScore) return b.totalScore - a.totalScore;
      return a.originalIndex - b.originalIndex;
    });

    const topScore = rankedOptions.length > 0 ? rankedOptions[0].totalScore : 0;

    rankedOptions.forEach((item, idx) => {
      if (idx === 0) {
        item.rank = 1;
      } else if (item.totalScore === rankedOptions[idx - 1].totalScore) {
        item.rank = rankedOptions[idx - 1].rank;
      } else {
        item.rank = idx + 1;
      }
      item.gapFromTop = round2(item.totalScore - topScore);
      item.isTop = item.rank === 1;
    });

    const topOptions = rankedOptions.filter((o) => o.rank === 1);
    const isTieForFirst = topOptions.length > 1;
    const runnerUp = rankedOptions.find((o) => o.rank > 1) || null;
    const leadMargin =
      !isTieForFirst && runnerUp ? round2(topScore - runnerUp.totalScore) : 0;
    const isCloseCall =
      !isTieForFirst && rankedOptions.length > 1 && leadMargin > 0 && leadMargin < 0.35;

    return {
      totalWeight,
      criteria: evaluatedCriteria,
      options: evaluatedOptions,
      rankedOptions,
      winnersByCriterion,
      topOptions,
      runnerUp,
      isTieForFirst,
      leadMargin,
      isCloseCall,
    };
  }

  return {
    PALETTE,
    MIN_SCORE,
    MAX_SCORE,
    DEFAULT_SCORE,
    MIN_WEIGHT,
    MAX_WEIGHT,
    DEFAULT_WEIGHT,
    MAX_OPTIONS,
    MAX_CRITERIA,
    createId,
    clampScore,
    clampWeight,
    getPaletteColor,
    pickNextColor,
    cloneState,
    addOption,
    removeOption,
    renameOption,
    addCriterion,
    removeCriterion,
    updateCriterion,
    setScore,
    evaluateState,
  };
});
