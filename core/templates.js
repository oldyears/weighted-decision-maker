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
  root.WDM.templates = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (model) {
  'use strict';

  function buildFromMatrix(title, optionNames, criteriaRows, scoreMatrix) {
    const options = optionNames.map((name, idx) => ({
      id: `opt_${idx + 1}`,
      name,
      color: model.getPaletteColor(idx),
    }));

    const criteria = criteriaRows.map(([name, weight], idx) => ({
      id: `cri_${idx + 1}`,
      name,
      weight: model.clampWeight(weight),
    }));

    const scores = {};
    criteria.forEach((cri, ci) => {
      scores[cri.id] = {};
      const row = scoreMatrix[ci] || [];
      options.forEach((opt, oi) => {
        scores[cri.id][opt.id] = model.clampScore(row[oi]);
      });
    });

    return { title, options, criteria, scores };
  }

  const PRESETS = [
    {
      id: 'laptop',
      label: '换主力笔记本',
      tagline: '性能、续航、便携与预算权衡',
      build: () =>
        buildFromMatrix(
          '换哪台主力笔记本？',
          ['MacBook Pro 14 (M4)', 'ThinkPad X1 Carbon', 'ROG 幻 14 Air', 'MacBook Air 15'],
          [
            ['性能与多任务', 9],
            ['续航与静音', 8],
            ['屏幕与键盘手感', 7],
            ['便携与做工', 6],
            ['价格友好度', 6],
          ],
          [
            [9, 7, 9, 7],
            [10, 8, 6, 9],
            [9, 9, 8, 8],
            [8, 10, 8, 8],
            [5, 5, 8, 8],
          ]
        ),
    },
    {
      id: 'tech',
      label: '技术方案选型',
      tagline: '新项目前端框架与工程成本对比',
      build: () =>
        buildFromMatrix(
          '新中台项目技术栈选型',
          ['React + Vite', 'Vue 3 + Nuxt', 'SvelteKit', '零依赖原生 Web'],
          [
            ['团队熟悉度', 9],
            ['生态与组件库', 8],
            ['性能与包体积', 7],
            ['长期可维护性', 8],
            ['开发交付速度', 7],
          ],
          [
            [9, 8, 5, 7],
            [10, 9, 6, 4],
            [7, 7, 9, 10],
            [9, 8, 7, 6],
            [8, 9, 8, 6],
          ]
        ),
    },
    {
      id: 'rent',
      label: '通勤租房对比',
      tagline: '通勤、月租、舒适度与周边权衡',
      build: () =>
        buildFromMatrix(
          '换房三选一：住哪最舒服？',
          ['地铁口老小区一居', '远 3 站精装次新', '公司旁合租大主卧'],
          [
            ['单程通勤时间', 9],
            ['月租性价比', 8],
            ['室内舒适与隔音', 8],
            ['采光与楼层', 6],
            ['周边餐饮便利', 5],
          ],
          [
            [9, 6, 10],
            [7, 7, 9],
            [6, 9, 6],
            [6, 9, 7],
            [9, 7, 8],
          ]
        ),
    },
    {
      id: 'travel',
      label: '假期旅行目的地',
      tagline: '预算、交通、美食与松弛感评估',
      build: () =>
        buildFromMatrix(
          '4 天小长假去哪玩？',
          ['京都·关西慢游', '成都·川西美食', '云南·大理沙溪', '厦门·闽南看海'],
          [
            ['人少松弛感', 8],
            ['美食丰富度', 8],
            ['交通便利程度', 7],
            ['预算友好度', 6],
            ['风景与出片率', 7],
          ],
          [
            [6, 6, 9, 7],
            [8, 10, 7, 8],
            [7, 9, 6, 9],
            [5, 8, 8, 8],
            [10, 8, 9, 8],
          ]
        ),
    },
  ];

  function buildBlankState() {
    return buildFromMatrix(
      '我的新决策',
      ['选项 A', '选项 B'],
      [
        ['核心维度 1', 8],
        ['核心维度 2', 6],
        ['核心维度 3', 5],
      ],
      [
        [5, 5],
        [5, 5],
        [5, 5],
      ]
    );
  }

  function listTemplates() {
    return PRESETS.map((p) => ({
      id: p.id,
      label: p.label,
      tagline: p.tagline,
    }));
  }

  function getTemplateState(templateId) {
    if (templateId === 'blank') {
      return model.cloneState(buildBlankState());
    }
    const found = PRESETS.find((p) => p.id === templateId) || PRESETS[0];
    return model.cloneState(found.build());
  }

  return {
    listTemplates,
    getTemplateState,
    DEFAULT_TEMPLATE_ID: 'laptop',
  };
});
