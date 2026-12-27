---
title: 资源菜单助手前端设计
status: completed
business: dev-tools
module: resource-menu-assistant
requirement: 资源菜单助手
created: 2026-12-26
updated: 2026-12-26
author: AI 辅助编写
related-code:
  - repo: tauri-app
    path: src/views/ResourceMenuAssistant.vue
  - repo: tauri-app
    path: src/utils/resourceMenu.ts
  - repo: tauri-app
    path: src/router/index.ts
  - repo: tauri-app
    path: src/App.vue
---

# 资源菜单助手前端设计

## 页面与导航

新增路由 `/resource-menu`，组件为 `src/views/ResourceMenuAssistant.vue`。`src/App.vue` 侧边栏增加“资源菜单”项。页面沿用当前暗色面板和按钮样式，不引入组件库。

页面由连接配置、需求包、现有资源树和需求资源清单组成。资源树位于左侧，清单编辑区位于右侧。窄窗口下改为纵向排列。

## 本地状态

- `connection` 保存 API 地址、令牌、操作人 ID、appType、appKey 和 version。全部只存在页面内存。
- `requirementName`、`requirementDescription` 和 `draftItems` 保存当前需求包。
- `draftItems` 使用 `draftId` 标识临时资源。`parentRef` 记录根菜单、已有菜单或本需求菜单。
- `resourceTree` 保存接口返回的资源树，`treeLoaded` 控制空态。
- `activeType` 为 `menu` 或 `operation`。两个表单分别维护菜单和操作字段。
- `loading` 区分读取和提交请求。请求在途时锁定重复操作。
- `preview` 保存不含敏感字段的需求包摘要。
- `authUsername`、`authPassword` 和 `rememberCredentials` 管理开发环境登录。账号密码只在登录区使用，不进入需求包。
- `authSession` 只保留当前会话的访问令牌、刷新令牌和操作人 ID。

## 主要交互

1. 页面初始不自动请求，要求填写令牌和操作人 ID 后再读取资源树。
2. 读取成功后将菜单节点扁平化为父级选项，按钮和接口节点不会进入父级下拉框。
3. 加入菜单时允许根菜单、已有菜单或本需求中的菜单。加入操作时只允许菜单父级。
4. 清单可移除资源。移除菜单时同时移除挂在该菜单下的本需求子菜单。
5. 导出先校验业务字段，再调用 `buildRequirementPackage` 和 `buildAiDraftRequest` 下载 `.resource.json` 文件。缺少令牌或操作人 ID 不影响导出，其他错误会阻止导出。
6. 导入文件使用 `parseRequirementPackage`，恢复需求名称、说明、连接非敏感字段和清单。令牌与操作人 ID保持当前页面值。
7. 提交时按菜单层级分批调用 `resource/batchAdd`。每批返回的 ID 写入临时 ID 映射，所有菜单完成后再提交操作。
8. AI 接口事件 `resource-menu:ai-draft` 到达后复用同一套解析和载入逻辑。载入只改变草稿，不自动调用目标平台接口。
9. 复制 AI 接口约定时只复制地址、请求格式和示例，不复制令牌或操作人 ID。
10. 登录区支持一次填写账号密码并保存。页面启动读取本机保存内容后自动登录，每 14 分钟刷新一次令牌。登录失败时允许手动填写访问令牌和操作人 ID作为回退。

## 接口消费

目标平台接口由 `src/utils/resourceMenu.ts` 统一构造。

| 用途 | 方法 | 路径 |
| --- | --- | --- |
| 读取资源树 | POST | `/resource/appType/tree` |
| 批量新增资源 | POST | `/resource/batchAdd` |

开发环境登录由 `src/utils/resourceAuth.ts` 处理。

| 用途 | 方法 | 路径 |
| --- | --- | --- |
| 账号登录 | POST | `/biz/user/account/login` |
| 令牌刷新 | POST | `/biz/user/token/refresh` |

本机 AI 草稿接口由 Tauri 的 Cookie Bridge 服务提供。

| 用途 | 方法 | 路径 |
| --- | --- | --- |
| 载入 AI 需求草稿 | POST | `http://127.0.0.1:8765/api/resource-menu/ai/draft` |

AI 接口成功后通过 `resource-menu:ai-draft` 事件通知页面。浏览器预览环境没有 Tauri 事件总线，文件导入仍可用。

## 加载、空态与错误

连接未配置时显示可见校验列表。资源树未读取时显示读取提示，资源树为空时仍允许新增根菜单。没有菜单时操作表单不可提交。需求包和 AI 载入失败时保留原清单。接口返回非零 `retCode` 或网络失败时保留当前清单并显示错误。

## 安全与边界

访问令牌不进入需求包、AI 请求、预览、剪贴板或日志。账号密码只在本机应用数据中保存，提供清除入口。本机 AI 接口只监听既有 `127.0.0.1:8765` 服务，不扩大网络暴露范围。AI 只能载入草稿，最终写入需要页面按钮确认。

## 验证

- `npm run build` 验证 Vue、TypeScript 和 Vite 构建。
- `npm run test:resource-menu` 验证需求包、AI 请求、字段校验、树处理和接口请求构造。
- `npm run test:curl` 验证已有 cURL 工具回归。
- 浏览器预览使用虚构配置检查页面状态和缺少令牌时的阻止逻辑。
- 真实目标平台写入未执行，避免向共享配置写入未指定资源。
