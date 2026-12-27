---
title: 资源菜单助手需求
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
  - repo: tauri-app
    path: src-tauri/src/cookie_bridge/http.rs
---

# 资源菜单助手需求

## 背景与问题

全平台资源管理页面把菜单和操作拆成 Excel 模板。使用者需要分别下载、填写、上传，再回到页面检查结果。一个需求往往同时包含多级菜单和多个操作，逐条处理容易漏项，也不利于交接和复用。

后端已经提供资源树查询和批量新增接口。本工具把一个需求整理成一份 JSON 需求包，支持导入、导出、校验和按层级提交。AI 可以通过本机接口提交同一格式的草稿，页面保留人工确认后提交的步骤。

## 目标与成功标准

- 用一个需求包承载一组菜单和操作，避免 Excel 往返。
- 支持菜单挂已有菜单或本需求中的另一菜单，操作挂菜单。
- 导出文件不包含访问令牌和操作人 ID。
- AI 能通过本机接口把需求包载入页面草稿，人工检查后再写入目标平台。
- 复用现有资源接口，不修改 `D:\poi_tech` 中的后端契约和数据库。

## 范围

本期包含连接配置、资源树查询、需求说明、多级菜单和操作清单、JSON 导入导出、批量提交、AI 草稿接口和错误反馈。菜单修改、删除、角色授权以及旧 Excel 流程继续由原后台处理。

本期不实现账号密码登录和自动调用具体 AI 厂商。AI 只需要生成约定 JSON 或调用本机草稿接口，令牌仍由使用者在页面内填写。

## 用户与场景

- 产品或开发人员为一个需求整理完整菜单树和操作集合。
- 运维人员导入已经评审过的需求包，补充当前会话令牌后提交。
- AI 根据需求描述生成标准 JSON，通过本机接口载入待审核清单。

## 业务规则

1. 每次访问目标平台必须带 `app`、`appKey`、`appType`、`version`、`operateUserId` 和令牌。
2. 菜单资源类型固定为 `1`，操作资源类型固定为 `2`。
3. 菜单的 `parentRef` 可以是 `root`、`existing:<资源 ID>` 或 `draft:<临时 ID>`。操作不能挂根菜单。
4. 提交先按父级层级创建菜单，使用返回的资源 ID 解析本需求中的子菜单，再统一创建操作。
5. 资源编码、名称、路由、操作类型、URL 和排序按页面规则校验，后端继续执行最终唯一性校验。
6. 需求包只保存目标地址、平台类型、应用 key 和版本。令牌与操作人 ID 永不写入导出文件，也不进入 AI 请求。
7. AI 接口只负责将需求包载入页面草稿，不直接写入目标平台。提交必须由页面使用者点击“一键提交需求”。
8. 页面离开或刷新后令牌丢失，不写入 localStorage、sessionStorage、SQLite 或日志。

## 功能需求

| 编号 | 功能 |
| --- | --- |
| FR-01 | 连接区支持 API 基础地址、访问令牌、操作人 ID、平台类型、应用 key 和版本输入，令牌使用密码控件。 |
| FR-02 | 点击“读取资源树”调用 `POST /resource/appType/tree`，展示资源层级和类型，父级选项只包含菜单。 |
| FR-03 | 需求区支持填写名称和说明，菜单表单支持根菜单、已有菜单和本需求菜单三类父级。 |
| FR-04 | 操作表单支持选择已有菜单或本需求菜单，填写编码、名称、别名、操作类型、URL、排序和备注。 |
| FR-05 | 需求包支持一份 `.resource.json` 文件导入和导出，导出内容不含令牌和操作人 ID。 |
| FR-06 | “一键提交需求”先按层级调用 `POST /resource/batchAdd` 创建菜单，再创建操作，成功后刷新资源树。 |
| FR-07 | 本机 `POST /api/resource-menu/ai/draft` 接受标准需求包并通知页面载入草稿，返回接收数量。 |
| FR-08 | AI 草稿、文件导入和页面填写都经过同一套字段校验，错误时保留原清单。 |
| FR-09 | 页面提供需求包摘要和 AI 接口约定复制能力，复制内容不包含令牌。 |
| FR-10 | 加载、空数据、网络失败、接口业务失败、重复提交和提交成功均有可见状态。 |

## 需求包格式

需求包使用 `format=dev-tools-resource-requirement` 和 `version=1`。`resources` 中每条记录包含 `draftId`、`kind`、`parentRef`、`resourcesCode`、`resourcesName`、`resourcesDisplayName`、`resourcesUri`、`sort`、`resourcesRemark`。操作记录还包含 `operateType`。

AI 接口接收完整需求包 JSON，地址为 `http://127.0.0.1:8765/api/resource-menu/ai/draft`。接口只允许本机访问，成功后页面出现待审核清单。

## 验收标准

| 编号 | 可观察结果 |
| --- | --- |
| AC-01 | 侧边栏出现“资源菜单”，进入后显示连接区、需求包区、资源树和清单编辑区。 |
| AC-02 | 缺少令牌或操作人 ID 时不会调用资源树或提交接口。 |
| AC-03 | 可在一个需求中加入多级菜单和多个操作，操作父级只能是菜单。 |
| AC-04 | 导出后得到一份 JSON 文件，文件中不存在 token 和 operateUserId 字段。 |
| AC-05 | 导入需求包或 AI 接口载入后，需求名称、连接非敏感字段和资源清单恢复。 |
| AC-06 | 一键提交按菜单层级创建资源，使用返回 ID 处理子菜单和操作，成功后刷新资源树。 |
| AC-07 | AI 接口只载入草稿，页面不自动写入目标平台，接口错误和业务错误可见。 |
| AC-08 | `npm run build`、`npm run test:resource-menu` 和 `npm run test:curl` 通过。 |

## 待确认与依赖

- 默认管理平台入口为 `http://192.168.100.32:8075/full_platform_resource_management`，资源 API 地址为 `http://192.168.100.6:30010/`，页面允许覆盖。账号密码不写入代码、需求包或安装包，登录令牌由当前会话填写。
- `appType` 预置常见平台值，实际权限以目标接口返回为准。
- 用户没有指定要创建的真实菜单字段，本次不向共享后台写入测试数据，只做只读核对、页面验证和虚构请求测试。
