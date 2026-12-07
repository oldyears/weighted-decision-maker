(function () {
  'use strict';

  const { model, templates, codec, markdown, charts } = window.WDM || {};
  if (!model || !templates || !codec || !markdown || !charts) {
    throw new Error('WDM modules failed to load');
  }

  const STORAGE_DRAFT_KEY = 'wdm_last_draft_v1';
  const STORAGE_THEME_KEY = 'wdm_theme_v1';

  const dom = {
    titleInput: document.getElementById('decisionTitleInput'),
    templateSelect: document.getElementById('templateSelect'),
    exportMdBtn: document.getElementById('exportMdBtn'),
    shareBtn: document.getElementById('shareBtn'),
    resetBtn: document.getElementById('resetBtn'),
    themeToggleBtn: document.getElementById('themeToggleBtn'),
    themeIcon: document.getElementById('themeIcon'),
    addOptionBtn: document.getElementById('addOptionBtn'),
    addCriterionBtn: document.getElementById('addCriterionBtn'),
    matrixHead: document.getElementById('matrixHead'),
    matrixBody: document.getElementById('matrixBody'),
    matrixFoot: document.getElementById('matrixFoot'),
    matrixStatsText: document.getElementById('matrixStatsText'),
    summaryCard: document.getElementById('summaryCard'),
    barChartContainer: document.getElementById('barChartContainer'),
    radarChartContainer: document.getElementById('radarChartContainer'),
    mdModal: document.getElementById('mdModal'),
    mdPreviewArea: document.getElementById('mdPreviewArea'),
    closeMdModalBtn: document.getElementById('closeMdModalBtn'),
    copyMdBtn: document.getElementById('copyMdBtn'),
    downloadMdBtn: document.getElementById('downloadMdBtn'),
    toastStack: document.getElementById('toastStack'),
  };

  let state = null;
  let activeTemplateId = templates.DEFAULT_TEMPLATE_ID;
  const uiState = {
    hiddenOptionIds: new Set(),
    hoveredOptionId: null,
  };
  let hashSyncTimer = null;

  function formatPercent(pct) {
    return Number.isInteger(pct) ? `${pct}%` : `${pct.toFixed(1)}%`;
  }

  function showToast(message, variant) {
    const toast = document.createElement('div');
    toast.className = `toast${variant === 'warn' ? ' is-warn' : ''}`;
    toast.textContent = message;
    dom.toastStack.appendChild(toast);
    window.setTimeout(() => {
      toast.remove();
    }, 2800);
  }

  async function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      try {
        await navigator.clipboard.writeText(text);
        return true;
      } catch (_err) {
        // Fallback below
      }
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    ta.style.pointerEvents = 'none';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch (_err) {
      ok = false;
    }
    ta.remove();
    return ok;
  }

  function persistStateNow(updateHash) {
    try {
      localStorage.setItem(STORAGE_DRAFT_KEY, JSON.stringify(state));
    } catch (_err) {
      // Ignore private browsing storage errors
    }
    if (updateHash) {
      const hash = codec.encodeStateToHash(state);
      if (window.location.hash !== hash) {
        try {
          window.history.replaceState(null, '', hash);
        } catch (_err) {
          window.location.hash = hash;
        }
      }
    }
  }

  function schedulePersist() {
    window.clearTimeout(hashSyncTimer);
    hashSyncTimer = window.setTimeout(() => {
      persistStateNow(true);
    }, 180);
  }

  function initTheme() {
    let theme = 'light';
    try {
      const saved = localStorage.getItem(STORAGE_THEME_KEY);
      if (saved === 'dark' || saved === 'light') {
        theme = saved;
      } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
        theme = 'dark';
      }
    } catch (_err) {
      // Default light
    }
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    dom.themeIcon.textContent = theme === 'dark' ? '☀' : '☾';
    try {
      localStorage.setItem(STORAGE_THEME_KEY, theme);
    } catch (_err) {
      // Ignore
    }
  }

  function populateTemplates() {
    dom.templateSelect.innerHTML = '';
    const customOpt = document.createElement('option');
    customOpt.value = 'custom';
    customOpt.textContent = '当前自定义';
    dom.templateSelect.appendChild(customOpt);

    for (const tpl of templates.listTemplates()) {
      const opt = document.createElement('option');
      opt.value = tpl.id;
      opt.textContent = tpl.label;
      dom.templateSelect.appendChild(opt);
    }
  }

  function loadInitialState() {
    // Priority 1: URL Hash
    if (window.location.hash && window.location.hash.length > 1) {
      const decoded = codec.decodeHashToState(window.location.hash);
      if (decoded.ok) {
        activeTemplateId = 'custom';
        showToast('已从分享链接还原决策数据');
        return decoded.state;
      }
      showToast('分享链接格式无效，已自动加载默认示例', 'warn');
    }

    // Priority 2: LocalStorage draft
    try {
      const raw = localStorage.getItem(STORAGE_DRAFT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (
          parsed &&
          Array.isArray(parsed.options) &&
          parsed.options.length > 0 &&
          Array.isArray(parsed.criteria) &&
          parsed.criteria.length > 0
        ) {
          activeTemplateId = 'custom';
          return model.cloneState(parsed);
        }
      }
    } catch (_err) {
      // Ignore corrupted local draft
    }

    // Priority 3: Default built-in template
    activeTemplateId = templates.DEFAULT_TEMPLATE_ID;
    return templates.getTemplateState(activeTemplateId);
  }

  function renderSummary(evaluation) {
    dom.summaryCard.innerHTML = '';
    const ranked = evaluation.rankedOptions;
    if (ranked.length === 0) {
      dom.summaryCard.textContent = '添加候选项后将实时生成决策结论。';
      return;
    }

    const winner = ranked[0];
    const accentBar = document.createElement('div');
    accentBar.className = 'summary-accent-bar';
    accentBar.style.backgroundColor = winner.color;
    dom.summaryCard.appendChild(accentBar);

    const eyebrow = document.createElement('div');
    eyebrow.className = 'summary-eyebrow';
    eyebrow.textContent = evaluation.isTieForFirst ? '当前并列第一' : '当前综合胜出';
    dom.summaryCard.appendChild(eyebrow);

    const mainRow = document.createElement('div');
    mainRow.className = 'summary-main';

    const winnerName = document.createElement('div');
    winnerName.className = 'summary-winner-name';
    if (evaluation.isTieForFirst) {
      winnerName.textContent = evaluation.topOptions.map((o) => o.name || '未命名').join(' / ');
    } else {
      const dot = document.createElement('span');
      dot.className = 'option-dot';
      dot.style.backgroundColor = winner.color;
      dot.style.width = '11px';
      dot.style.height = '11px';
      winnerName.appendChild(dot);
      winnerName.appendChild(document.createTextNode(winner.name || '未命名选项'));
    }

    const scoreWrap = document.createElement('div');
    scoreWrap.className = 'summary-score-wrap';
    const scoreNum = document.createElement('span');
    scoreNum.className = 'summary-score';
    scoreNum.textContent = winner.totalScore.toFixed(2);
    const scoreMax = document.createElement('span');
    scoreMax.className = 'summary-score-max';
    scoreMax.textContent = '/ 10';
    scoreWrap.appendChild(scoreNum);
    scoreWrap.appendChild(scoreMax);

    mainRow.appendChild(winnerName);
    mainRow.appendChild(scoreWrap);
    dom.summaryCard.appendChild(mainRow);

    const detail = document.createElement('p');
    detail.className = 'summary-detail';
    if (evaluation.isTieForFirst) {
      detail.textContent = `共有 ${evaluation.topOptions.length} 个选项总分相同，建议微调最核心维度的权重或拉开关键维度分差。`;
    } else if (evaluation.runnerUp) {
      detail.textContent = `领先第二名「${evaluation.runnerUp.name || '未命名'}」+${evaluation.leadMargin.toFixed(2)} 分（${evaluation.runnerUp.totalScore.toFixed(2)} 分）`;
    } else {
      detail.textContent = '再添加一个候选项即可开启横向对比。';
    }
    dom.summaryCard.appendChild(detail);

    if (evaluation.isCloseCall) {
      const nudge = document.createElement('div');
      nudge.className = 'summary-nudge';
      nudge.textContent = '差距较接近（< 0.35 分）：可以试着拖动最关键维度的权重滑块，测试排名是否稳定。';
      dom.summaryCard.appendChild(nudge);
    }
  }

  function renderChartsOnly(evaluation) {
    const callbacks = {
      onHoverOption: (optionId) => {
        if (uiState.hoveredOptionId === optionId) return;
        uiState.hoveredOptionId = optionId;
        renderChartsOnly(model.evaluateState(state));
      },
      onToggleOption: (optionId) => {
        if (uiState.hiddenOptionIds.has(optionId)) {
          uiState.hiddenOptionIds.delete(optionId);
        } else {
          const visibleCount = state.options.filter((o) => !uiState.hiddenOptionIds.has(o.id)).length;
          if (visibleCount <= 1) {
            showToast('雷达图至少保留 1 个可见候选项');
            return;
          }
          uiState.hiddenOptionIds.add(optionId);
          if (uiState.hoveredOptionId === optionId) {
            uiState.hoveredOptionId = null;
          }
        }
        renderChartsOnly(model.evaluateState(state));
      },
    };

    charts.renderBarChart(dom.barChartContainer, evaluation, uiState, callbacks);
    charts.renderRadarChart(dom.radarChartContainer, state, evaluation, uiState, callbacks);
  }

  /**
   * Surgically update dynamic numbers, highlights, summary, and charts
   * without destroying active inputs or weight sliders.
   */
  function updateLiveOutputs() {
    const evaluation = model.evaluateState(state);
    const evalOptionById = Object.fromEntries(evaluation.options.map((o) => [o.id, o]));
    const evalCriterionById = Object.fromEntries(evaluation.criteria.map((c) => [c.id, c]));

    // Update option column header ranks & winner highlight
    dom.matrixHead.querySelectorAll('th[data-option-id]').forEach((th) => {
      const oid = th.getAttribute('data-option-id');
      const info = evalOptionById[oid];
      if (!info) return;
      th.classList.toggle('is-top', info.isTop);
      const pill = th.querySelector('.rank-pill');
      if (pill) {
        pill.textContent = `#${info.rank}`;
        pill.classList.toggle('is-top', info.isTop);
      }
    });

    // Update criterion weight displays & row leader cell highlights
    dom.matrixBody.querySelectorAll('tr[data-criterion-id]').forEach((tr) => {
      const cid = tr.getAttribute('data-criterion-id');
      const criInfo = evalCriterionById[cid];
      if (!criInfo) return;

      const rawEl = tr.querySelector('.weight-raw');
      const pctEl = tr.querySelector('.weight-pct');
      if (rawEl) rawEl.textContent = String(criInfo.weight);
      if (pctEl) pctEl.textContent = formatPercent(criInfo.weightPercent);

      const winners = new Set(evaluation.winnersByCriterion[cid] || []);
      const allEqual = winners.size === evaluation.options.length;
      tr.querySelectorAll('.score-box[data-option-id]').forEach((box) => {
        const oid = box.getAttribute('data-option-id');
        box.classList.toggle('is-leader', !allEqual && winners.has(oid));
      });
    });

    // Update footer totals
    const weightSumEl = dom.matrixFoot.querySelector('.total-weight-sum');
    if (weightSumEl) {
      weightSumEl.textContent = `总权重 ${evaluation.totalWeight}`;
    }
    dom.matrixFoot.querySelectorAll('td[data-option-id]').forEach((td) => {
      const oid = td.getAttribute('data-option-id');
      const info = evalOptionById[oid];
      if (!info) return;
      td.classList.toggle('is-top', info.isTop);
      const numEl = td.querySelector('.total-score-num');
      const gapEl = td.querySelector('.total-score-gap');
      if (numEl) numEl.textContent = info.totalScore.toFixed(2);
      if (gapEl) {
        gapEl.textContent =
          info.rank === 1
            ? evaluation.isTieForFirst
              ? '并列 #1'
              : '排名 #1'
            : `落后 ${Math.abs(info.gapFromTop).toFixed(2)}`;
      }
    });

    dom.matrixStatsText.textContent = `${state.options.length} 个候选项 · ${state.criteria.length} 个评估维度`;
    dom.addOptionBtn.disabled = state.options.length >= model.MAX_OPTIONS;
    dom.addCriterionBtn.disabled = state.criteria.length >= model.MAX_CRITERIA;

    renderSummary(evaluation);
    renderChartsOnly(evaluation);
    schedulePersist();
  }

  function focusMatrixCell(rowIdx, colIdx) {
    const selector = `.score-input[data-row="${rowIdx}"][data-col="${colIdx}"]`;
    const target = dom.matrixBody.querySelector(selector);
    if (target) {
      target.focus();
      target.select();
    }
  }

  function handleScoreKeyDown(e, rowIdx, colIdx) {
    const maxRow = state.criteria.length - 1;
    const maxCol = state.options.length - 1;

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusMatrixCell(rowIdx, colIdx < maxCol ? colIdx + 1 : 0);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusMatrixCell(rowIdx, colIdx > 0 ? colIdx - 1 : maxCol);
    } else if (e.key === 'ArrowDown' || e.key === 'Enter') {
      e.preventDefault();
      if (rowIdx < maxRow) {
        focusMatrixCell(rowIdx + 1, colIdx);
      } else if (e.key === 'Enter') {
        focusMatrixCell(0, colIdx < maxCol ? colIdx + 1 : 0);
      } else {
        focusMatrixCell(0, colIdx);
      }
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      focusMatrixCell(rowIdx > 0 ? rowIdx - 1 : maxRow, colIdx);
    }
  }

  function renderMatrix() {
    // Clean hiddenOptionIds of removed options
    const validOptIds = new Set(state.options.map((o) => o.id));
    for (const id of [...uiState.hiddenOptionIds]) {
      if (!validOptIds.has(id)) uiState.hiddenOptionIds.delete(id);
    }

    // Build Head
    dom.matrixHead.innerHTML = '';
    const headRow = document.createElement('tr');

    const cornerTh = document.createElement('th');
    cornerTh.className = 'col-criterion-head';
    cornerTh.textContent = '评估维度 / 权重（归一化%）';
    headRow.appendChild(cornerTh);

    state.options.forEach((opt) => {
      const th = document.createElement('th');
      th.className = 'col-option-head';
      th.setAttribute('data-option-id', opt.id);

      const box = document.createElement('div');
      box.className = 'option-head-box';

      const meta = document.createElement('div');
      meta.className = 'option-head-meta';

      const metaLeft = document.createElement('span');
      metaLeft.className = 'option-meta-left';

      const dot = document.createElement('span');
      dot.className = 'option-dot';
      dot.style.backgroundColor = opt.color;

      const rankPill = document.createElement('span');
      rankPill.className = 'rank-pill';
      rankPill.textContent = '#1';

      metaLeft.appendChild(dot);
      metaLeft.appendChild(rankPill);

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'icon-delete-btn';
      delBtn.textContent = '×';
      delBtn.title = state.options.length <= 1 ? '至少保留 1 个候选项' : `删除候选项「${opt.name}」`;
      delBtn.disabled = state.options.length <= 1;
      delBtn.addEventListener('click', () => {
        state = model.removeOption(state, opt.id);
        activeTemplateId = 'custom';
        dom.templateSelect.value = 'custom';
        renderAll();
      });

      meta.appendChild(metaLeft);
      meta.appendChild(delBtn);

      const nameInput = document.createElement('input');
      nameInput.type = 'text';
      nameInput.className = 'inline-name-input option-name-input';
      nameInput.value = opt.name;
      nameInput.maxLength = 32;
      nameInput.placeholder = '选项名称';
      nameInput.setAttribute('aria-label', '候选项名称');
      nameInput.addEventListener('input', (e) => {
        opt.name = e.target.value;
        activeTemplateId = 'custom';
        dom.templateSelect.value = 'custom';
        updateLiveOutputs();
      });
      nameInput.addEventListener('blur', (e) => {
        if (!e.target.value.trim()) {
          opt.name = '未命名选项';
          e.target.value = opt.name;
          updateLiveOutputs();
        }
      });

      box.appendChild(meta);
      box.appendChild(nameInput);
      th.appendChild(box);
      headRow.appendChild(th);
    });

    dom.matrixHead.appendChild(headRow);

    // Build Body
    dom.matrixBody.innerHTML = '';
    state.criteria.forEach((cri, rowIdx) => {
      const tr = document.createElement('tr');
      tr.className = 'criterion-row';
      tr.setAttribute('data-criterion-id', cri.id);

      const criTd = document.createElement('td');
      criTd.className = 'criterion-cell';

      const criTop = document.createElement('div');
      criTop.className = 'criterion-top';

      const criNameInput = document.createElement('input');
      criNameInput.type = 'text';
      criNameInput.className = 'inline-name-input criterion-name-input';
      criNameInput.value = cri.name;
      criNameInput.maxLength = 28;
      criNameInput.placeholder = '评估维度';
      criNameInput.setAttribute('aria-label', '评估维度名称');
      criNameInput.addEventListener('input', (e) => {
        cri.name = e.target.value;
        activeTemplateId = 'custom';
        dom.templateSelect.value = 'custom';
        updateLiveOutputs();
      });
      criNameInput.addEventListener('blur', (e) => {
        if (!e.target.value.trim()) {
          cri.name = `维度 ${rowIdx + 1}`;
          e.target.value = cri.name;
          updateLiveOutputs();
        }
      });

      const delCriBtn = document.createElement('button');
      delCriBtn.type = 'button';
      delCriBtn.className = 'icon-delete-btn';
      delCriBtn.textContent = '×';
      delCriBtn.title = state.criteria.length <= 1 ? '至少保留 1 个评估维度' : `删除维度「${cri.name}」`;
      delCriBtn.disabled = state.criteria.length <= 1;
      delCriBtn.addEventListener('click', () => {
        state = model.removeCriterion(state, cri.id);
        activeTemplateId = 'custom';
        dom.templateSelect.value = 'custom';
        renderAll();
      });

      criTop.appendChild(criNameInput);
      criTop.appendChild(delCriBtn);

      const weightCtrl = document.createElement('div');
      weightCtrl.className = 'weight-control';

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.className = 'weight-slider';
      slider.min = String(model.MIN_WEIGHT);
      slider.max = String(model.MAX_WEIGHT);
      slider.step = '1';
      slider.value = String(cri.weight);
      slider.setAttribute('aria-label', `${cri.name} 权重`);
      slider.addEventListener('input', (e) => {
        cri.weight = model.clampWeight(e.target.value);
        activeTemplateId = 'custom';
        dom.templateSelect.value = 'custom';
        updateLiveOutputs();
      });

      const rawBadge = document.createElement('span');
      rawBadge.className = 'weight-raw';
      rawBadge.title = '原始权重 (1-10)';

      const pctBadge = document.createElement('span');
      pctBadge.className = 'weight-pct';
      pctBadge.title = '归一化权重占比';

      weightCtrl.appendChild(slider);
      weightCtrl.appendChild(rawBadge);
      weightCtrl.appendChild(pctBadge);

      criTd.appendChild(criTop);
      criTd.appendChild(weightCtrl);
      tr.appendChild(criTd);

      // Score cells for each option
      state.options.forEach((opt, colIdx) => {
        const td = document.createElement('td');
        td.className = 'score-cell';

        const box = document.createElement('div');
        box.className = 'score-box';
        box.setAttribute('data-option-id', opt.id);

        const decBtn = document.createElement('button');
        decBtn.type = 'button';
        decBtn.className = 'score-step-btn';
        decBtn.tabIndex = -1;
        decBtn.textContent = '−';
        decBtn.setAttribute('aria-label', '减 1 分');

        const input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'numeric';
        input.className = 'score-input';
        input.maxLength = 2;
        input.value = String(model.clampScore(state.scores[cri.id]?.[opt.id]));
        input.setAttribute('data-row', String(rowIdx));
        input.setAttribute('data-col', String(colIdx));
        input.setAttribute('aria-label', `${opt.name} 在 ${cri.name} 上的得分`);

        const incBtn = document.createElement('button');
        incBtn.type = 'button';
        incBtn.className = 'score-step-btn';
        incBtn.tabIndex = -1;
        incBtn.textContent = '+';
        incBtn.setAttribute('aria-label', '加 1 分');

        const commitScore = (nextVal) => {
          const clamped = model.clampScore(nextVal);
          if (!state.scores[cri.id]) state.scores[cri.id] = {};
          state.scores[cri.id][opt.id] = clamped;
          input.value = String(clamped);
          activeTemplateId = 'custom';
          dom.templateSelect.value = 'custom';
          updateLiveOutputs();
        };

        decBtn.addEventListener('click', () => {
          commitScore((state.scores[cri.id]?.[opt.id] || 5) - 1);
        });

        incBtn.addEventListener('click', () => {
          commitScore((state.scores[cri.id]?.[opt.id] || 5) + 1);
        });

        input.addEventListener('focus', () => {
          input.select();
        });

        input.addEventListener('input', (e) => {
          const digits = e.target.value.replace(/[^\d]/g, '');
          if (digits !== e.target.value) {
            e.target.value = digits;
          }
          if (digits === '') return;
          const num = Number(digits);
          if (num >= 1 && num <= 10) {
            if (!state.scores[cri.id]) state.scores[cri.id] = {};
            state.scores[cri.id][opt.id] = num;
            activeTemplateId = 'custom';
            dom.templateSelect.value = 'custom';
            updateLiveOutputs();
          } else if (num > 10) {
            commitScore(10);
          }
        });

        input.addEventListener('blur', () => {
          commitScore(input.value);
        });

        input.addEventListener('keydown', (e) => handleScoreKeyDown(e, rowIdx, colIdx));

        box.appendChild(decBtn);
        box.appendChild(input);
        box.appendChild(incBtn);
        td.appendChild(box);
        tr.appendChild(td);
      });

      dom.matrixBody.appendChild(tr);
    });

    // Build Foot
    dom.matrixFoot.innerHTML = '';
    const footRow = document.createElement('tr');
    const labelTd = document.createElement('td');
    labelTd.className = 'total-label-cell';
    labelTd.innerHTML = '加权总分<span class="total-weight-sum"></span>';
    footRow.appendChild(labelTd);

    state.options.forEach((opt) => {
      const td = document.createElement('td');
      td.className = 'total-score-cell';
      td.setAttribute('data-option-id', opt.id);
      td.innerHTML = '<span class="total-score-num">0.00</span><span class="total-score-gap"></span>';
      footRow.appendChild(td);
    });

    dom.matrixFoot.appendChild(footRow);
  }

  function renderAll() {
    dom.titleInput.value = state.title;
    dom.templateSelect.value = activeTemplateId;
    renderMatrix();
    updateLiveOutputs();
  }

  function openMarkdownModal() {
    const md = markdown.exportMarkdown(state);
    dom.mdPreviewArea.value = md;
    dom.mdModal.classList.remove('hidden');
    dom.mdPreviewArea.focus();
    dom.mdPreviewArea.setSelectionRange(0, 0);
  }

  function closeMarkdownModal() {
    dom.mdModal.classList.add('hidden');
  }

  function bindGlobalEvents() {
    dom.titleInput.addEventListener('input', (e) => {
      state.title = e.target.value;
      activeTemplateId = 'custom';
      dom.templateSelect.value = 'custom';
      schedulePersist();
    });

    dom.templateSelect.addEventListener('change', (e) => {
      const val = e.target.value;
      if (val === 'custom') return;
      activeTemplateId = val;
      uiState.hiddenOptionIds.clear();
      uiState.hoveredOptionId = null;
      state = templates.getTemplateState(val);
      renderAll();
      showToast(`已切换模板：${e.target.options[e.target.selectedIndex].text}`);
    });

    dom.addOptionBtn.addEventListener('click', () => {
      if (state.options.length >= model.MAX_OPTIONS) {
        showToast(`最多支持 ${model.MAX_OPTIONS} 个候选项`);
        return;
      }
      state = model.addOption(state);
      activeTemplateId = 'custom';
      dom.templateSelect.value = 'custom';
      renderAll();
      const inputs = dom.matrixHead.querySelectorAll('.option-name-input');
      const last = inputs[inputs.length - 1];
      if (last) {
        last.focus();
        last.select();
      }
    });

    dom.addCriterionBtn.addEventListener('click', () => {
      if (state.criteria.length >= model.MAX_CRITERIA) {
        showToast(`最多支持 ${model.MAX_CRITERIA} 个评估维度`);
        return;
      }
      state = model.addCriterion(state);
      activeTemplateId = 'custom';
      dom.templateSelect.value = 'custom';
      renderAll();
      const inputs = dom.matrixBody.querySelectorAll('.criterion-name-input');
      const last = inputs[inputs.length - 1];
      if (last) {
        last.focus();
        last.select();
      }
    });

    dom.resetBtn.addEventListener('click', () => {
      activeTemplateId = 'custom';
      uiState.hiddenOptionIds.clear();
      uiState.hoveredOptionId = null;
      state = templates.getTemplateState('blank');
      renderAll();
      persistStateNow(true);
      showToast('已重置为空白决策模板');
    });

    dom.shareBtn.addEventListener('click', async () => {
      persistStateNow(true);
      const url = window.location.href;
      const ok = await copyText(url);
      if (ok) {
        if (window.location.protocol === 'file:') {
          showToast('已复制当前链接（部署为网页后发给他人即可直接还原）');
        } else {
          showToast('分享链接已复制，打开即可完整还原当前决策');
        }
      } else {
        showToast('链接已更新到地址栏，请直接复制地址栏', 'warn');
      }
    });

    dom.exportMdBtn.addEventListener('click', openMarkdownModal);
    dom.closeMdModalBtn.addEventListener('click', closeMarkdownModal);
    dom.mdModal.addEventListener('click', (e) => {
      if (e.target === dom.mdModal) closeMarkdownModal();
    });

    dom.copyMdBtn.addEventListener('click', async () => {
      const ok = await copyText(dom.mdPreviewArea.value);
      showToast(ok ? 'Markdown 对比表已复制到剪贴板' : '复制失败，请手动全选复制', ok ? undefined : 'warn');
    });

    dom.downloadMdBtn.addEventListener('click', () => {
      const content = dom.mdPreviewArea.value;
      const safeTitle = (state.title || 'decision')
        .replace(/[\\/:*?"<>|]/g, '-')
        .trim()
        .slice(0, 40);
      const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeTitle || 'decision'}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast('已导出 .md 文件');
    });

    dom.themeToggleBtn.addEventListener('click', () => {
      const current = document.documentElement.getAttribute('data-theme');
      applyTheme(current === 'dark' ? 'light' : 'dark');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !dom.mdModal.classList.contains('hidden')) {
        closeMarkdownModal();
      }
    });

    window.addEventListener('hashchange', () => {
      if (!window.location.hash || window.location.hash.length <= 1) return;
      const decoded = codec.decodeHashToState(window.location.hash);
      if (decoded.ok) {
        state = decoded.state;
        activeTemplateId = 'custom';
        uiState.hiddenOptionIds.clear();
        uiState.hoveredOptionId = null;
        renderAll();
      }
    });
  }

  function init() {
    initTheme();
    populateTemplates();
    state = loadInitialState();
    bindGlobalEvents();
    renderAll();
  }

  init();
})();
