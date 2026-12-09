# H5 App 样式约束

本文档约束 `admin-app/app` 下移动端（`/H5/*`）页面的颜色、字号、间距与交互。PC 后台仍遵循根目录 `MOBILE.md`；进入 `/H5` 后以本文为准。

---

## 1. 设计目标

- 接近原生 App：顶栏固定、内容区滚动、列表用卡片、主操作易点。
- 不出现整页横向滚动；表格仅允许卡片内部或详情内局部横滑。
- 拇指可点：主操作最小点击高度 **44px**。

---

## 2. 色板（CSS 变量，见 `styles/h5-app.css`）

| 用途 | Token | 色值 |
|------|-------|------|
| 品牌主色 | `--h5-color-primary` | `#13227a` |
| 主色浅底 | `--h5-color-primary-soft` | `#e8ebf5` |
| 成功 / 筛选强调 | `--h5-color-success` | `#52c41a` |
| 危险 | `--h5-color-danger` | `#ff4d4f` |
| 警告 | `--h5-color-warning` | `#faad14` |
| 页面背景 | `--h5-color-bg` | `#f5f6f8` |
| 卡片背景 | `--h5-color-card` | `#ffffff` |
| 主文字 | `--h5-color-text` | `#1f1f1f` |
| 次文字 | `--h5-color-text-secondary` | `#8c8c8c` |
| 分割线 | `--h5-color-border` | `#f0f0f0` |
| 顶栏背景 | `--h5-color-header` | `#ffffff` |

---

## 3. 字号与字重

| 层级 | 字号 | 字重 | 用途 |
|------|------|------|------|
| 顶栏标题 | 17px | 600 | 页面名 |
| 卡片主标题 | 16px | 600 | 编号 / 车牌等主键 |
| 正文 | 14px | 400 | 字段值 |
| 辅助 | 12px | 400 | 标签、时间、提示 |
| 禁止 | &lt; 12px | — | 除角标外不用 |

字体栈：`-apple-system, BlinkMacSystemFont, "PingFang SC", "Helvetica Neue", "Microsoft YaHei", sans-serif`。

---

## 4. 间距与圆角

| Token | 值 | 用途 |
|-------|-----|------|
| `--h5-page-padding` | 12px | 页边距 |
| `--h5-card-gap` | 10px | 卡片间距 |
| `--h5-card-radius` | 12px | 卡片圆角 |
| `--h5-card-padding` | 14px | 卡片内边距 |
| `--h5-header-height` | 48px | 顶栏内容高度（另加 safe-area） |
| `--h5-touch-min` | 44px | 最小可点高度 |

---

## 5. 布局约定

1. **顶栏**：固定顶部，左侧返回/菜单，中间标题，右侧头像或次要操作；无 TagsView。
2. **底部 TabBar**：固定五栏——首页 / 业务 / 生产 / 聊天 / 我的（议价构建隐藏「聊天」）；仅 Tab 根页显示，进入子页隐藏并显示返回。
3. **首页**：顶部 Segmented 切换「工作台 | 大屏」，**默认工作台**（`/H5/home`，`?view=screen` 为大屏）。
4. **业务 / 生产**：宫格入口（3 列），按菜单权限过滤后跳转对应 `/H5/...` 业务页。
5. **我的**：展示昵称、账号、角色、部门、钉钉 UserId，提供退出登录。
6. **内容区**：`padding` + 安全区；有 TabBar 时由壳层预留底栏高度。
7. **列表**：优先卡片列表（`H5ListCard`）；一行展示主键 + 1～2 个状态标签；次要字段两列网格；编辑按钮最小高度约 36px。
8. **工具栏**：`H5ListToolbar`——搜索条占满宽；「筛选 / 同步 / 导入 / 导出 / 删除」等收入「更多」（`buildH5BizMoreItems`），禁止多按钮挤一行。
9. **主操作**：右下 `H5Fab` 打开二级「新增」页；卡片脚「编辑 / 详情」跳转二级页；勾选条用于批量删除。
10. **新增 / 编辑 / 详情**：使用二级全屏页（`{biz}/form`、`{biz}/detail`）+ `H5FormPage`，**禁止**用 Modal/Drawer 承载业务表单或详情。仅 `Modal.confirm` 等轻量确认可用。审批/付款详情可复用 PC Drawer 组件，但须传 `asPage` 去掉 Drawer 壳。
11. **路由**：在 `adminRoutes` 为列表 path 配置 `h5Element`，并注册同前缀的 `form` / `detail`（仅 H5）；PC 仍用 `src/pages` 表格页。跳转用 `h5OpenForm` / `h5OpenDetail`，顶栏标题经 `state.tabTitle`。

---

## 6. 禁止项

- TagsView / 多标签页栏
- 桌面式多列工具栏无 wrap
- 根容器固定 `minWidth` / `width: 1200px`
- 整页横向滚动
- 在卡片列表场景继续使用宽表作为主视图（详情内表除外）
- 在 Tab 根页隐藏底部导航（子页除外）
- H5 业务新增/编辑/详情使用 Modal 或 Drawer（确认框除外）

---

## 7. 组件类名约定

| 类名 | 用途 |
|------|------|
| `.h5-shell` | App 外壳 |
| `.h5-header` | 顶栏 |
| `.h5-content` | 主内容滚动区 |
| `.h5-page` | 业务页容器 |
| `.h5-list-card` | 列表卡片 |
| `.h5-fab` | 右下浮动主按钮 |
| `.h5-search-bar` | 顶区搜索 |
| `.h5-form-page` | 二级表单/详情页 |
| `.h5-form-page__footer` | 二级页底栏操作 |
| `.h5-detail-page` | 审批/付款等详情二级页 |
| `.h5-detail-page__toolbar` | 详情页顶栏操作（流程/打印等） |

新增 H5 页面样式优先写在 `styles/h5-app.css` 或页面旁的局部 class，不要污染 PC 的 `.page-container` 规则。
