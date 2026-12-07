(function (root, factory) {
  const model =
    typeof module === 'object' && module.exports
      ? require('./model.js')
      : root.WDM && root.WDM.model;
  const api = factory(model);
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.WDM = root.WDM || {};
  root.WDM.markdown = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (model) {
  'use strict';

  function escapeCell(text) {
    return String(text ?? '')
      .replace(/\r?\n/g, ' ')
      .replace(/\|/g, '\\|')
      .trim();
  }

  function formatPercent(pct) {
    return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
  }

  function exportMarkdown(state) {
    const clean = model.cloneState(state);
    const evalResult = model.evaluateState(clean);
    const lines = [];

    lines.push(`# ${clean.title || '加权决策对比'}`);
    lines.push('');

    if (evalResult.rankedOptions.length > 0) {
      if (evalResult.isTieForFirst) {
        const tiedNames = evalResult.topOptions.map((o) => `**${o.name}**`).join('、');
        lines.push(
          `> **结论**：${tiedNames} 并列第一（**${evalResult.topOptions[0].totalScore.toFixed(2)} / 10**）。`
        );
      } else {
        const winner = evalResult.rankedOptions[0];
        const marginText = evalResult.runnerUp
          ? `，领先第二名 ${evalResult.runnerUp.name} **+${evalResult.leadMargin.toFixed(2)}** 分`
          : '';
        lines.push(
          `> **推荐结论**：**${winner.name}** 综合得分最高（**${winner.totalScore.toFixed(2)} / 10**${marginText}）。`
        );
      }
      lines.push('');
    }

    lines.push('## 加权总分排名');
    lines.push('');
    evalResult.rankedOptions.forEach((opt) => {
      const gap = opt.rank === 1 ? '最高分' : `${opt.gapFromTop.toFixed(2)}`;
      lines.push(`- **#${opt.rank} ${opt.name}**：\`${opt.totalScore.toFixed(2)}\` 分（${gap}）`);
    });
    lines.push('');

    lines.push('## 维度打分矩阵');
    lines.push('');

    const headerCells = ['评估维度', '权重', ...evalResult.options.map((o) => escapeCell(o.name))];
    const alignCells = [':---', '---:', ...evalResult.options.map(() => '---:')];
    lines.push(`| ${headerCells.join(' | ')} |`);
    lines.push(`| ${alignCells.join(' | ')} |`);

    for (const cri of evalResult.criteria) {
      const winners = new Set(evalResult.winnersByCriterion[cri.id] || []);
      const row = clean.scores[cri.id] || {};
      const allEqual = winners.size === evalResult.options.length;
      const scoreCells = evalResult.options.map((opt) => {
        const val = model.clampScore(row[opt.id]);
        return !allEqual && winners.has(opt.id) ? `**${val}**` : `${val}`;
      });
      lines.push(
        `| ${escapeCell(cri.name)} | ${cri.weight} (${formatPercent(cri.weightPercent)}) | ${scoreCells.join(' | ')} |`
      );
    }

    const totalCells = evalResult.options.map((opt) =>
      opt.isTop ? `**${opt.totalScore.toFixed(2)}**` : opt.totalScore.toFixed(2)
    );
    lines.push(`| **加权总分** | **100%** | ${totalCells.join(' | ')} |`);

    const rankCells = evalResult.options.map((opt) => `#${opt.rank}`);
    lines.push(`| **最终排名** | - | ${rankCells.join(' | ')} |`);

    return lines.join('\n');
  }

  return {
    exportMarkdown,
  };
});
