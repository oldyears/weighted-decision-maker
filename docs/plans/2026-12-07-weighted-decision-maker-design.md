# 带权重的「纠结决策器」（weighted-decision-maker）设计文档

**日期**：2026-12-07
**目录**：`/Users/bytedance/CodeFiles/weighted-decision-maker`
**范围**：精炼 P0 + 4 个内置场景模板 + 一键导出 Markdown 对比表

## 1. 目标与形态

把日常多维纠结（换笔记本、选技术方案、挑租房、定旅行地）转化为直观的「权重滑块 + 打分矩阵 + 实时可视化 + URL 分享」工具。

采用**零依赖模块化原生 HTML/CSS/JS**，使用经典 `defer` 脚本 + UMD 导出，同时满足：
- 直接双击 `index.html`（`file://`）离线运行，无需构建或 `node_modules`
- 任意静态托管服务器可直接部署
- 核心逻辑可通过 `node --test` 跑完整自动化单元测试

## 2. 目录结构

```text
weighted-decision-maker/
├── docs/plans/
│   ├── 2026-12-07-weighted-decision-maker-design.md
│   └── 2026-12-07-weighted-decision-maker-plan.md
├── index.html
├── styles.css
├── core/
│   ├── model.js        # 状态构造、增删改、权重归一化、加权总分与排名分析
│   ├── codec.js        # 紧凑位置数组序列化 + UTF-8 安全 Base64URL 编解码 (#v1=...)
│   ├── templates.js    # 4 个真实感内置模板 + 空白起步模板
│   └── markdown.js     # 生成 Markdown 对比表格与结论摘要
├── ui/
│   ├── charts.js       # 原生 SVG 横向总分条形图 + 多选项多维度雷达图
│   └── app.js          # 渲染、事件绑定、键盘矩阵导航、URL Hash 同步、导出/复制
├── tests/
│   └── core.test.js    # Node 原生单元测试
└── README.md
```

## 3. 核心数据与算法

### 3.1 状态模型

```js
{
  title: '换哪台主力笔记本？',
  options: [
    { id: 'opt_1', name: 'MacBook Pro 14 (M4)', color: '#2563eb' },
    // ...
  ],
  criteria: [
    { id: 'cri_1', name: '性能与续航', weight: 9 },
    // ...
  ],
  scores: {
    cri_1: { opt_1: 9, opt_2: 7 }
  }
}
```

### 3.2 加权与排名

- 权重范围：`1..10`（整数，内部对 `0` 防御：总权重为 0 时回退等权）
- 分数范围：`1..10`（整数，自动 clamp）
- 归一化权重：$w_i = \frac{\text{weight}_i}{\sum_k \text{weight}_k}$
- 候选项总分：$S_j = \sum_i w_i \cdot \text{score}_{i,j}$（满分 10.00）
- 并列排名：四舍五入到 2 位小数后同分共享同一 `rank`（1, 1, 3...），记录相对最高分的分差 `gap`
- 单维度优势：记录每个维度下得分最高的候选项集合 `winnersByCriterion`

### 3.3 URL Hash 编码（`#v1=...`）

将完整状态压缩为位置数组对象：

```json
{
  "t": "决策标题",
  "o": ["选项A", "选项B"],
  "c": [["维度1", 8], ["维度2", 6]],
  "s": [[9, 7], [6, 8]]
}
```

经 `JSON.stringify` → `TextEncoder` UTF-8 字节流 → Base64URL（`-` / `_` 替代 `+` / `/`，去除 `=` 填充）拼成 `#v1=<payload>`。解码时做完整结构校验与数值 clamp，异常时返回 `{ ok: false, error }` 供 UI 优雅回退。

## 4. UI 与交互规范

- **视觉定位**：干净、克制、现代的数据仪表盘风格（Editorial Analytical 工具感），支持浅色（默认）与深色主题切换，数值统一使用 `tabular-nums`。
- **双栏响应式布局**：
  - 左栏（打分矩阵）：候选项列头（色点、内联改名、实时排名、删除）、维度行头（内联改名、权重滑块 + 实时百分比、删除）、1–10 矩阵输入（支持 `↑↓←→`、`Tab`、`Enter` 快速切换单元格；维度最高分柔和标注）、底部总分行。
  - 右栏（结论与双图表）：结论摘要卡（胜出者、总分、领先分差与敏感提示）+ 原生 SVG 横向条形图 + 原生 SVG 多选项对比雷达图（支持图例开关显隐、悬停高亮；维度 `< 3` 时优雅降级为维度得分对比提示/分组柱状视图）。
- **状态持久优先级**：URL Hash > `localStorage` 最近草稿 > 默认模板（换笔记本）。
