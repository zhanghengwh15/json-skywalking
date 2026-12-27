# MOC - 资源菜单助手

## 文档列表

| 类型 | 文档 | 状态 |
| --- | --- | --- |
| PRD | [资源菜单助手需求](prd/PRD-资源菜单助手.md) | completed |
| FLD | [前端设计](design/fld/FLD-资源菜单助手.md) | completed |
| LLD | [后端详细设计](design/lld/LLD-资源菜单助手.md) | completed |
| 测试 | [测试用例](testcase/testcase-资源菜单助手-2026-12-26.md) | completed |

## 关联信息

- 模块：`resource-menu-assistant`，复用 `poit-management` 现有资源接口。
- 页面：[ResourceMenuAssistant.vue](../../../src/views/ResourceMenuAssistant.vue)。
- 工具：[resourceMenu.ts](../../../src/utils/resourceMenu.ts)。
- AI 接口：[cookie_bridge/http.rs](../../../src-tauri/src/cookie_bridge/http.rs) 提供本机草稿接收端点。
- 后端核实：外部参考项目 `poit-management` 的 `ResourceController.java` 和 `ResourceService.java`。
- 原始输入：用户提供的后台地址和登录信息，仅用于页面流程核对，不写入仓库。

## 变更日志

- 2026-12-26 完成资源菜单助手需求、前端设计、后端契约核实和测试用例。
- 2026-12-26 完成需求包模式，支持一份 JSON 文件导入、导出和按层级提交。
- 2026-12-26 增加本机 AI 草稿接口 `POST /api/resource-menu/ai/draft`。AI 只写入待审核草稿，人工确认后提交。
- 2026-12-27 区分管理页面入口 `192.168.100.32:8075` 和资源 API `192.168.100.6:30010`，敏感登录凭据不写入仓库。
- 2026-12-27 增加开发环境账号登录、记住账号、启动自动登录和令牌自动刷新。
