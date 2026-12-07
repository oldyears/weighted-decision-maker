(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.WDM = root.WDM || {};
  root.WDM.charts = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';

  function el(tag, attrs, text) {
    const node = document.createElementNS(SVG_NS, tag);
    if (attrs) {
      for (const [k, v] of Object.entries(attrs)) {
        if (v !== undefined && v !== null) {
          node.setAttribute(k, String(v));
        }
      }
    }
    if (text !== undefined && text !== null) {
      node.textContent = String(text);
    }
    return node;
  }

  function truncateLabel(text, maxChars) {
    const str = String(text ?? '');
    if (str.length <= maxChars) return str;
    return `${str.slice(0, maxChars - 1)}…`;
  }

  function formatPercent(pct) {
    return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
  }

  function polarPoint(cx, cy, radius, angleRad) {
    return {
      x: cx + radius * Math.cos(angleRad),
      y: cy + radius * Math.sin(angleRad),
    };
  }

  function computeRadarPolygon(cx, cy, maxRadius, values, maxValue) {
    const n = values.length;
    if (n === 0) return [];
    const cap = maxValue || 10;
    return values.map((val, idx) => {
      const ratio = Math.max(0, Math.min(1, Number(val) / cap));
      const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / n;
      return polarPoint(cx, cy, maxRadius * ratio, angle);
    });
  }

  function pointsToSvgString(points) {
    return points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  }

  /**
   * Render horizontal weighted score bar chart using native SVG.
   */
  function renderBarChart(container, evaluation, uiState, callbacks) {
    container.innerHTML = '';
    const ranked = evaluation.rankedOptions || [];
    if (ranked.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chart-empty';
      empty.textContent = '添加候选项后将显示加权总分对比';
      container.appendChild(empty);
      return;
    }

    const hoveredId = uiState && uiState.hoveredOptionId;
    const width = 440;
    const rowHeight = 46;
    const topPad = 14;
    const bottomPad = 24;
    const height = topPad + ranked.length * rowHeight + bottomPad;

    const barStartX = 14;
    const barMaxWidth = 328;
    const scoreColX = 356;

    const svg = el('svg', {
      class: 'bar-svg',
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': '加权总分横向对比条形图',
    });

    // Subtle vertical scale grid lines (0, 5, 10)
    [0, 5, 10].forEach((tick) => {
      const x = barStartX + (tick / 10) * barMaxWidth;
      svg.appendChild(
        el('line', {
          x1: x,
          y1: topPad - 4,
          x2: x,
          y2: height - bottomPad,
          class: 'chart-grid-line',
        })
      );
      svg.appendChild(
        el(
          'text',
          {
            x,
            y: height - 7,
            'text-anchor': tick === 0 ? 'start' : tick === 10 ? 'end' : 'middle',
            class: 'chart-axis-tick',
          },
          tick === 10 ? '10 分' : String(tick)
        )
      );
    });

    ranked.forEach((opt, idx) => {
      const y = topPad + idx * rowHeight;
      const isHovered = hoveredId === opt.id;
      const isDimmed = hoveredId && hoveredId !== opt.id;

      const rowGroup = el('g', {
        class: `bar-row${opt.isTop ? ' is-top' : ''}${isHovered ? ' is-hovered' : ''}${isDimmed ? ' is-dimmed' : ''}`,
        'data-option-id': opt.id,
      });

      // Invisible hit target for smooth hover
      rowGroup.appendChild(
        el('rect', {
          x: 0,
          y: y - 4,
          width,
          height: rowHeight - 2,
          rx: 8,
          class: 'bar-row-hit',
        })
      );

      // Rank + color dot + name
      const rankLabel = `#${opt.rank}`;
      rowGroup.appendChild(
        el(
          'text',
          {
            x: barStartX,
            y: y + 11,
            class: `bar-rank-text${opt.isTop ? ' is-top' : ''}`,
          },
          rankLabel
        )
      );

      rowGroup.appendChild(
        el('circle', {
          cx: barStartX + 27,
          cy: y + 7,
          r: 4,
          fill: opt.color,
        })
      );

      const nameText = el(
        'text',
        {
          x: barStartX + 38,
          y: y + 11,
          class: 'bar-name-text',
        },
        truncateLabel(opt.name || '未命名选项', 20)
      );
      nameText.appendChild(el('title', null, opt.name));
      rowGroup.appendChild(nameText);

      // Bar track
      const barY = y + 19;
      const barH = 12;
      rowGroup.appendChild(
        el('rect', {
          x: barStartX,
          y: barY,
          width: barMaxWidth,
          height: barH,
          rx: 6,
          class: 'bar-track',
        })
      );

      // Filled bar
      const fillW = Math.max(4, (Math.min(10, Math.max(0, opt.totalScore)) / 10) * barMaxWidth);
      rowGroup.appendChild(
        el('rect', {
          x: barStartX,
          y: barY,
          width: fillW.toFixed(1),
          height: barH,
          rx: 6,
          fill: opt.color,
          class: 'bar-fill',
        })
      );

      // Total score text
      rowGroup.appendChild(
        el(
          'text',
          {
            x: scoreColX,
            y: y + 18,
            class: `bar-score-text${opt.isTop ? ' is-top' : ''}`,
          },
          opt.totalScore.toFixed(2)
        )
      );

      // Gap text
      const gapLabel =
        opt.rank === 1
          ? evaluation.isTieForFirst
            ? '并列第一'
            : evaluation.runnerUp
              ? `领先 +${evaluation.leadMargin.toFixed(2)}`
              : '唯一项'
          : `${opt.gapFromTop.toFixed(2)}`;

      rowGroup.appendChild(
        el(
          'text',
          {
            x: scoreColX,
            y: y + 32,
            class: `bar-gap-text${opt.rank === 1 ? ' is-leader' : ''}`,
          },
          gapLabel
        )
      );

      if (callbacks && callbacks.onHoverOption) {
        rowGroup.addEventListener('mouseenter', () => callbacks.onHoverOption(opt.id));
        rowGroup.addEventListener('mouseleave', () => callbacks.onHoverOption(null));
      }

      svg.appendChild(rowGroup);
    });

    container.appendChild(svg);
  }

  /**
   * Fallback grouped bar visualization when criteria < 3.
   */
  function renderRadarFallback(container, state, evaluation, uiState) {
    const hiddenSet = (uiState && uiState.hiddenOptionIds) || new Set();
    const visibleOptions = evaluation.options.filter((o) => !hiddenSet.has(o.id));
    const criteria = evaluation.criteria;

    const note = document.createElement('div');
    note.className = 'radar-fallback-note';
    note.textContent = '当前维度少于 3 个，已切换为分维度条形预览（添加至 3 个及以上维度自动展示雷达图）';
    container.appendChild(note);

    const width = 420;
    const perOptH = 16;
    const groupGap = 24;
    const blockH = 22 + Math.max(1, visibleOptions.length) * perOptH;
    const height = 16 + criteria.length * (blockH + groupGap);

    const svg = el('svg', {
      class: 'radar-svg',
      viewBox: `0 0 ${width} ${height}`,
      role: 'img',
      'aria-label': '分维度得分对比图',
    });

    criteria.forEach((cri, ci) => {
      const yBase = 14 + ci * (blockH + groupGap);
      svg.appendChild(
        el(
          'text',
          {
            x: 12,
            y: yBase + 12,
            class: 'bar-name-text',
          },
          `${truncateLabel(cri.name, 16)} (${formatPercent(cri.weightPercent)})`
        )
      );

      visibleOptions.forEach((opt, oi) => {
        const score = Number((state.scores[cri.id] && state.scores[cri.id][opt.id]) || 5);
        const y = yBase + 22 + oi * perOptH;
        svg.appendChild(
          el('rect', {
            x: 12,
            y,
            width: 344,
            height: 9,
            rx: 4.5,
            class: 'bar-track',
          })
        );
        svg.appendChild(
          el('rect', {
            x: 12,
            y,
            width: ((score / 10) * 344).toFixed(1),
            height: 9,
            rx: 4.5,
            fill: opt.color,
          })
        );
        svg.appendChild(
          el(
            'text',
            {
              x: 366,
              y: y + 8,
              class: 'chart-axis-tick',
            },
            `${score}`
          )
        );
      });
    });

    container.appendChild(svg);
  }

  /**
   * Render multi-option radar chart + interactive legend.
   */
  function renderRadarChart(container, state, evaluation, uiState, callbacks) {
    container.innerHTML = '';
    const criteria = evaluation.criteria || [];
    const options = evaluation.options || [];

    if (criteria.length === 0 || options.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'chart-empty';
      empty.textContent = '暂无可展示的维度数据';
      container.appendChild(empty);
      return;
    }

    const hiddenSet = (uiState && uiState.hiddenOptionIds) || new Set();
    const hoveredId = uiState && uiState.hoveredOptionId;

    if (criteria.length < 3) {
      renderRadarFallback(container, state, evaluation, uiState);
    } else {
      const width = 440;
      const height = 340;
      const cx = 220;
      const cy = 174;
      const maxRadius = 112;
      const axisCount = criteria.length;
      const rings = [2, 4, 6, 8, 10];

      const svg = el('svg', {
        class: 'radar-svg',
        viewBox: `0 0 ${width} ${height}`,
        role: 'img',
        'aria-label': '各维度得分对比雷达图',
      });

      // Concentric web rings
      rings.forEach((level) => {
        const pts = [];
        for (let i = 0; i < axisCount; i += 1) {
          const angle = -Math.PI / 2 + (i * 2 * Math.PI) / axisCount;
          pts.push(polarPoint(cx, cy, (level / 10) * maxRadius, angle));
        }
        svg.appendChild(
          el('polygon', {
            points: pointsToSvgString(pts),
            class: level === 10 ? 'radar-ring-outer' : 'radar-ring',
          })
        );
      });

      // Axis spokes + outer labels
      criteria.forEach((cri, idx) => {
        const angle = -Math.PI / 2 + (idx * 2 * Math.PI) / axisCount;
        const edge = polarPoint(cx, cy, maxRadius, angle);
        svg.appendChild(
          el('line', {
            x1: cx,
            y1: cy,
            x2: edge.x.toFixed(1),
            y2: edge.y.toFixed(1),
            class: 'radar-spoke',
          })
        );

        const labelPt = polarPoint(cx, cy, maxRadius + 24, angle);
        const cosA = Math.cos(angle);
        const sinA = Math.sin(angle);
        let anchor = 'middle';
        if (cosA > 0.22) anchor = 'start';
        else if (cosA < -0.22) anchor = 'end';

        const yOffset = sinA < -0.7 ? -6 : sinA > 0.7 ? 10 : 0;

        const labelText = el(
          'text',
          {
            x: labelPt.x.toFixed(1),
            y: (labelPt.y + yOffset).toFixed(1),
            'text-anchor': anchor,
            class: 'radar-axis-label',
          },
          truncateLabel(cri.name || `维度 ${idx + 1}`, 9)
        );
        labelText.appendChild(el('title', null, `${cri.name} · 权重 ${formatPercent(cri.weightPercent)}`));
        svg.appendChild(labelText);

        svg.appendChild(
          el(
            'text',
            {
              x: labelPt.x.toFixed(1),
              y: (labelPt.y + yOffset + 13).toFixed(1),
              'text-anchor': anchor,
              class: 'radar-axis-weight',
            },
            formatPercent(cri.weightPercent)
          )
        );
      });

      // Ring scale tick numbers along top spoke
      [4, 8, 10].forEach((level) => {
        svg.appendChild(
          el(
            'text',
            {
              x: cx + 4,
              y: cy - (level / 10) * maxRadius + 10,
              class: 'radar-scale-tick',
            },
            String(level)
          )
        );
      });

      // Draw series (hovered last so it stays on top)
      const visibleOptions = options.filter((o) => !hiddenSet.has(o.id));
      const drawOrder = [...visibleOptions].sort((a, b) => {
        if (a.id === hoveredId) return 1;
        if (b.id === hoveredId) return -1;
        return 0;
      });

      drawOrder.forEach((opt) => {
        const values = criteria.map((cri) =>
          Number((state.scores[cri.id] && state.scores[cri.id][opt.id]) || 5)
        );
        const pts = computeRadarPolygon(cx, cy, maxRadius, values, 10);
        const isHovered = hoveredId === opt.id;
        const isDimmed = hoveredId && hoveredId !== opt.id;

        const seriesGroup = el('g', {
          class: `radar-series${isHovered ? ' is-hovered' : ''}${isDimmed ? ' is-dimmed' : ''}`,
          'data-option-id': opt.id,
        });

        seriesGroup.appendChild(
          el('polygon', {
            points: pointsToSvgString(pts),
            fill: opt.color,
            stroke: opt.color,
            'fill-opacity': isHovered ? '0.26' : isDimmed ? '0.04' : '0.13',
            'stroke-opacity': isDimmed ? '0.22' : '0.95',
            'stroke-width': isHovered ? '2.75' : '2',
            'stroke-linejoin': 'round',
            class: 'radar-polygon',
          })
        );

        pts.forEach((pt, idx) => {
          seriesGroup.appendChild(
            el('circle', {
              cx: pt.x.toFixed(1),
              cy: pt.y.toFixed(1),
              r: isHovered ? '4.2' : '3',
              fill: opt.color,
              'fill-opacity': isDimmed ? '0.25' : '1',
              class: 'radar-dot',
            })
          );

          if (isHovered) {
            seriesGroup.appendChild(
              el(
                'text',
                {
                  x: pt.x.toFixed(1),
                  y: (pt.y - 8).toFixed(1),
                  'text-anchor': 'middle',
                  class: 'radar-value-badge',
                  fill: opt.color,
                },
                String(values[idx])
              )
            );
          }
        });

        if (callbacks && callbacks.onHoverOption) {
          seriesGroup.addEventListener('mouseenter', () => callbacks.onHoverOption(opt.id));
          seriesGroup.addEventListener('mouseleave', () => callbacks.onHoverOption(null));
        }

        svg.appendChild(seriesGroup);
      });

      container.appendChild(svg);
    }

    // Interactive Legend (toggle visibility + hover highlight)
    const legend = document.createElement('div');
    legend.className = 'radar-legend';
    options.forEach((opt) => {
      const isHidden = hiddenSet.has(opt.id);
      const isHovered = hoveredId === opt.id;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `legend-pill${isHidden ? ' is-hidden' : ''}${isHovered ? ' is-hovered' : ''}`;
      btn.setAttribute('aria-pressed', String(!isHidden));
      btn.title = isHidden ? `点击显示「${opt.name}」` : `点击隐藏「${opt.name}」`;

      const dot = document.createElement('span');
      dot.className = 'legend-dot';
      dot.style.backgroundColor = opt.color;

      const label = document.createElement('span');
      label.className = 'legend-label';
      label.textContent = opt.name || '未命名';

      btn.appendChild(dot);
      btn.appendChild(label);

      if (callbacks && callbacks.onToggleOption) {
        btn.addEventListener('click', () => callbacks.onToggleOption(opt.id));
      }
      if (callbacks && callbacks.onHoverOption) {
        btn.addEventListener('mouseenter', () => {
          if (!isHidden) callbacks.onHoverOption(opt.id);
        });
        btn.addEventListener('mouseleave', () => callbacks.onHoverOption(null));
      }

      legend.appendChild(btn);
    });

    container.appendChild(legend);
  }

  return {
    computeRadarPolygon,
    renderBarChart,
    renderRadarChart,
  };
});
