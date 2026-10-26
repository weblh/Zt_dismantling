# 后台管理系统 · PC 端列表优化需求

本文档约定 `admin-app` 桌面端（PC）业务列表的三项体验优化：可配置搜索字段、列表内联改数、表头宽度/顺序持久化。后续新列表页、改列定义、改筛选区均按本文执行。

**范围：** `admin-app/src` 桌面端列表（antd `Table`）。不含 `/H5` 壳与移动端卡片列表（见 [`MOBILE.md`](./MOBILE.md)）。

**现状摘要：**

| 能力 | 现状 |
|------|------|
| 列表实现 | 各页手写 antd `Table` + 工具栏，非 ProTable |
| 模糊筛选 | `BasicFuzzyFilter`：单关键字 + 勾选字段（确认后不落成独立搜索框） |
| 编辑 | 多为 Modal / Drawer，无单元格内联编辑 |
| 列宽 / 列序 | 写死 `width`，无拖拽、无持久化 |
| 偏好存储 | 无列表级全局配置（仅有登录态、`biz-local-*` 等） |

---

## 1. 目标

| # | 目标 | 说明 |
|---|------|------|
| 1 | 可配置搜索字段 | 点「筛选」勾选字段 → 确认后，选中字段以独立搜索控件出现在列表搜索区，可直接按字段搜 |
| 2 | 列表内联改数 | 业务量大的页（优先业务结账）支持点单元格改值并直接保存，少开弹窗 |
| 3 | 表头可调且记住 | 拖拽改列宽、拖拽改列顺序；下次打开仍生效；各管理页配置统一存全局列表配置 |

**不做（本期）：** 把所有列表改成 ProTable；移动端内联编辑；跨账号云端同步偏好（可先本地，预留用户维度）。

---

## 2. 优化项 1：筛选字段 → 搜索区

### 2.1 交互

```
[搜索区：已选字段的输入/下拉…]  [筛选 ▾]
                                    │
                                    ▼
                              勾选可选字段
                              [清空] [确定]
                                    │
                                    ▼
                    搜索区按确认结果增删对应搜索控件
```

1. 列表工具栏右侧保留「筛选」入口（可延续现有绿色按钮样式）。
2. 弹出层列出本页可搜索字段（与列定义 / `FILTER_FIELDS` 对齐，可含提交人、提交时间等元字段）。
3. 用户勾选后点**确定**：
   - 选中字段在**列表搜索区域**生成对应控件（文本框 / 日期 / 枚举下拉等，按字段类型）。
   - 未选中字段从搜索区移除。
4. 用户在搜索区填写条件后即时或点查询触发过滤（与现有客户端 `filterBasicRows` 或服务端查询策略一致）。
5. 「清空」：清空勾选并收起已生成的搜索控件（或恢复默认：仅保留关键字，由产品定一种）。

### 2.2 与现状差异

| | 现有 `BasicFuzzyFilter` | 目标 |
|--|-------------------------|------|
| 确认后 | 仍一个「模糊搜索」框，仅缩小匹配字段范围 | 每个选中字段各有一个搜索控件，直接出现在搜索区 |
| 条件形态 | 单关键字 OR 匹配多字段 | 按字段独立条件（可 AND） |
| 记忆 | 页面内 state | 建议写入全局列表配置（见 §4），下次打开仍显示上次勾选字段 |

### 2.3 组件改造建议

| 项 | 建议 |
|----|------|
| 升级组件 | 扩展或替换 `src/components/BasicFuzzyFilter.tsx` → 如 `ListSearchBar` |
| 字段元数据 | 每页声明 `SearchFieldMeta[]`：`key` / `label` / `type`（text \| number \| date \| select）/ `options?` |
| 过滤实现 | 本地列表：按字段精确/模糊过滤；服务端列表：把字段条件映射到查询参数 |
| 布局 | 搜索区可换行；字段过多时横向滚动或折叠「更多」 |

### 2.4 落地优先级

1. 已用 `BasicFuzzyFilter` 的业务页（结账、付款申请、收货、过磅查验、成品/配件审批与台账、基础资料等）
2. 仍用「查询条件 Card + Form」的页（资金使用申请、费用报销、金蝶等）：可复用同一「筛选 → 露出字段」交互，或保持 Form，二选一统一体验

---

## 3. 优化项 2：列表内联改数（优先业务结账）

### 3.1 背景

业务结账等页面列多、改数频繁（扣款、吨位、单价等）。现有流程：点「编辑」→ Modal → 保存，吞吐低。需支持**在表格单元格上直接改、直接存**。

### 3.2 交互

1. 可编辑列：单元格展示值；悬停/聚焦有可编辑提示（边框或铅笔图标，风格克制）。
2. 单击进入编辑：按类型渲染 `InputNumber` / `Input` / `Select` / `DatePicker`。
3. 失焦或回车触发保存；Esc 取消并还原。
4. 保存中单元格 loading；成功 toast 轻提示；失败还原并报错。
5. 不可编辑列（编号、只读汇总、操作列等）保持原样。
6. **权限**：无编辑权限时不进入编辑态；与现有「编辑」按钮权限一致。

### 3.3 数据与校验

| 项 | 约定 |
|----|------|
| 写入 | 单字段或同行脏字段批量 PATCH/本地 store 更新，与现有结账保存 API / `localBizStore` 对齐 |
| 校验 | 数字范围、必填、枚举合法；失败不落库 |
| 派生字段 | 改单价/吨位等后，总价等计算字段同步刷新（与 Modal 内逻辑共用同一套计算函数） |
| 变更记录 | 若结账有变更摘要（如 `buildChangeSummary`），内联保存同样写入 |

### 3.4 首批范围

| 页面 | 路径 | 说明 |
|------|------|------|
| **业务结账** | `src/pages/business/settlement/index.tsx` | 首期必做：数值/扣款/状态等业务字段内联 |
| 付款申请 | `src/pages/business/payment-application/index.tsx` | 二期：主表或明细表按需开放 |
| 其他宽表 | 收货、过磅查验等 | 评估后再开，避免全表可编辑失控 |

### 3.5 实现建议

- 封装可复用 `EditableCell` / `useInlineTableEdit`，挂到 `ColumnsType` 的 `onCell` / `render`。
- 同行同时只允许一个单元格处于编辑态，避免焦点混乱。
- Modal 编辑可保留作「整单/复杂字段」入口，与内联并存。

---

## 4. 优化项 3：表头列宽、列序 + 全局列表配置

### 4.1 交互

| 能力 | 行为 |
|------|------|
| 改列宽 | 表头右缘拖拽调整；松手即写入配置 |
| 改列序 | 拖拽表头调整左右顺序；`fixed: 'left' \| 'right'` 列不可拖出固定区（或固定列不参与排序） |
| 持久化 | 刷新 / 下次打开同一管理页，列宽与列序与上次一致 |
| 重置 | 提供「重置列设置」恢复页面默认 `columns` 定义 |

### 4.2 全局列表配置（必须）

统一存储**不同管理页面**的列表基础配置，避免每页各自 `localStorage` 键散落。

**建议结构：**

```ts
/** 全局列表配置根对象 */
interface ListUiConfigRoot {
  version: 1;
  pages: Record<PageListKey, PageListConfig>;
}

/** 页面唯一键：与路由或业务模块对齐，如 business.settlement */
type PageListKey = string;

interface PageListConfig {
  /** 搜索区：用户勾选后展示的字段 key 列表（优化项 1） */
  searchFieldKeys?: string[];
  /** 列顺序：dataIndex / key 数组 */
  columnOrder?: string[];
  /** 列宽：key → px */
  columnWidths?: Record<string, number>;
  /** 可选：隐藏列（若后续做显示/隐藏） */
  hiddenColumns?: string[];
  updatedAt?: string;
}
```

**存储策略：**

| 阶段 | 方案 |
|------|------|
| 一期 | `localStorage` 单键，如 `admin-list-ui-config-v1`；按登录用户 id 再包一层更佳：`admin-list-ui-config-v1:{userId}` |
| 二期（可选） | 后端用户偏好 API，登录后拉取/合并，多设备同步 |

**模块建议：**

| 文件 | 职责 |
|------|------|
| `src/utils/listUiConfig.ts` | 读/写根配置、按 `pageKey` get/set、版本迁移 |
| `src/hooks/useListTableConfig.ts` | 合并默认 columns + 已存 order/width；暴露 `onResize` / `onReorder` / `reset` |
| `src/components/ResizableTitle.tsx`（或等价） | 表头拖拽改宽 |
| 列拖拽 | 选用轻量 dnd（如 `@dnd-kit`）或 antd 生态方案，仅表头 |

**`pageKey` 约定示例：**

| 页面 | pageKey |
|------|---------|
| 业务结账 | `business.settlement` |
| 付款申请 | `business.payment-application` |
| 收货 | `business.receipt` |
| 成品审批 | `sales.finished-product-approval` |
| … | `{模块}.{路由段}` |

列 `key` / `dataIndex` 必须稳定；改名时在配置里做映射或 bump `version` 丢弃旧配置。

### 4.3 与 Table 的衔接

```tsx
const { columns, components, onHeaderCell } = useListTableConfig({
  pageKey: 'business.settlement',
  defaultColumns,
});

<Table
  columns={columns}
  components={components}  // header cell = 可拖拽宽度
  scroll={{ x: /* 按当前列宽合计或保留下限 */ }}
  ...
/>
```

- `scroll.x`：按当前可见列宽之和动态计算，避免拖窄后仍强制超大横向滚动。
- 操作列（`makeEditColumn`）建议始终 `fixed: 'right'`，且不参与排序或固定在最后。

---

## 5. 落地顺序（建议）

| 阶段 | 内容 | 产出 |
|------|------|------|
| P0 | 全局 `listUiConfig` + 列宽拖拽持久化 | 基础设施，任意一页可试点 |
| P0 | 列顺序拖拽 + 重置 | 与列宽共用同一配置 |
| P1 | 搜索：筛选确认 → 搜索区字段控件 + 写入 `searchFieldKeys` | 替换/升级 `BasicFuzzyFilter` |
| P1 | 业务结账内联编辑 | 首个业务闭环 |
| P2 | 推广到付款申请及其他宽表；可选服务端偏好同步 | 全站列表体验统一 |

---

## 6. 验收要点

### 6.1 搜索字段

- [ ] 筛选勾选 → 确定后，选中字段出现在列表搜索区
- [ ] 取消勾选再确定，对应控件从搜索区消失
- [ ] 按字段填写条件可正确过滤（本地/服务端页各验一页）
- [ ] 刷新后仍恢复上次勾选字段（若已接入全局配置）

### 6.2 内联改数（业务结账）

- [ ] 允许编辑的列单击可改，保存成功后列表与再次打开数据一致
- [ ] 校验失败不落库；网络失败有提示并还原
- [ ] 无编辑权限不可改
- [ ] 派生字段（如总价）随改数更新

### 6.3 列宽 / 列序

- [ ] 拖拽列宽松手后刷新页面宽度保持
- [ ] 拖拽列序松手后刷新页面顺序保持
- [ ] 不同 `pageKey` 互不覆盖
- [ ] 「重置列设置」恢复代码默认列宽与顺序
- [ ] 固定列、操作列行为符合 §4.2 / §4.3

---

## 7. 相关文件（改造锚点）

| 角色 | 路径 |
|------|------|
| 现有模糊筛选 | `src/components/BasicFuzzyFilter.tsx` |
| 编辑列工厂 | `src/components/TableEditColumn.tsx` |
| 业务结账 | `src/pages/business/settlement/index.tsx` |
| 付款申请 | `src/pages/business/payment-application/index.tsx` |
| 收货 | `src/pages/business/receipt/index.tsx` |
| 过磅查验 | `src/pages/production/weighing-inspection/index.tsx` |
| 成品审批 | `src/pages/sales/finished-product-approval/index.tsx` |
| 配件审批 | `src/pages/sales/part-approval/index.tsx` |
| 成品台账 | `src/pages/sales/finished-product-ledger/index.tsx` |
| 配件台账 | `src/pages/sales/part-ledger/index.tsx` |
| 报废车/拆解/综拆 | `src/pages/production/scrapped-vehicle` 等 |
| 拣顶/查验/车辆照片 | `pick-top-photo` / `inspection-photo` / `vehicle-photo` |
| 基础资料 6 页 | `basic/supplier` `salesman` `staff` `payee-info` `product-name` `vehicle-model` |
| 过磅同步（凭证页） | `src/pages/kingdee/voucher/index.tsx` |
| 路由 | `src/router/adminRoutes.tsx` |
| 列表配置 | `src/utils/listUiConfig.ts`、`src/hooks/useListTableConfig.ts` |
| 表头拖拽 | `src/components/ResizableTitle.tsx` |
| 内联单元格 | `src/components/EditableCell.tsx` |

---

## 8. 落地进度

| 项 | 状态 | 说明 |
|----|------|------|
| 全局 `listUiConfig` | ✅ | 按用户隔离；patch 忽略 `undefined` |
| 列宽 / 列序 / 重置 | ✅ | Fuzzy 21 页 + Form 查询页 + 钉钉/询盘/系统管理 Table 页均已接入 |
| 筛选 → 搜索区字段 | ✅ | Fuzzy 列表；勾选后搜索区出独立输入框并持久化 |
| 内联改数 | 按页 | 结账/收货/过磅/成品配件审批与台账已开；付款申请、照片类、基础资料、凭证页以弹窗为主 |
| 推广 | ✅ 完成 | PC 侧带 antd Table 的业务/系统列表均具备列宽拖拽与列序持久化 |

**已纳入列配置（无 Fuzzy 的 Form/系统页）：** 资金使用、费用报销、农机回收证明、金蝶供应商/账户/银行流水/零售调拨、销售统计、询盘、钉钉事件/表单配置/OA 表单、系统用户/角色/菜单/组织/字典。

**弹层 Table：** `BizLinkDataModal`、`PaymentDetailDrawer` 明细表已接列配置。

**未纳入（约定外/二期）：** H5/`app/`；付款申请主表明细内联改数；Form 查询页改为 Fuzzy 分字段搜索（保持 Form）；云端同步偏好。

---

## 9. 修订记录

| 日期 | 说明 |
|------|------|
| 2026-10-22 | 初稿：三项 PC 列表优化需求与全局列表配置约定 |
| 2026-10-22 | 业务结账试点落地 P0/P1（配置、搜索区字段、内联编辑） |
| 2026-10-22 | 排查修复 scroll.x/改序把手/配置持久化；付款申请接入列配置与分字段搜索 |
| 2026-10-22 | 收货、成品审批接入列配置+分字段搜索；按页开放内联编辑 |
| 2026-10-22 | 过磅查验、配件审批接入列配置+分字段搜索+内联编辑 |
| 2026-10-22 | 成品/配件台账接入列配置+分字段搜索+内联编辑 |
| 2026-10-22 | 生产宽表、照片页、基础资料、过磅同步凭证页全部接入；Fuzzy 列表清零 |
| 2026-10-23 | Form 查询页、询盘、钉钉、系统管理 Table 页接入 `useListTableConfig`；PC Table 列配置清零 |
| 2026-10-23 | 联动选数弹窗、付款详情明细表接入列配置；全站 antd Table（除 H5）无遗漏 |
