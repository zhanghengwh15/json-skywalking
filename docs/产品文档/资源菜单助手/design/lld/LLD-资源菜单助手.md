---
title: 资源菜单助手后端详细设计
status: completed
business: dev-tools
module: resource-menu-assistant
requirement: 资源菜单助手
created: 2026-12-26
updated: 2026-12-26
author: AI 辅助编写
related-code:
  - repo: poit-management
    path: src/main/java/com/poit/management/controller/ResourceController.java
  - repo: poit-management
    path: src/main/java/com/poit/management/service/ResourceService.java
  - repo: poit-resources
    path: poit-resources-api/src/main/java/com/poit/resources/dto/req/AddResourcesReq.java
  - repo: poit-resources
    path: poit-resources-biz/src/main/java/com/poit/resources/service/ResourcesService.java
  - repo: tauri-app
    path: src/utils/resourceMenu.ts
  - repo: tauri-app
    path: src-tauri/src/cookie_bridge/http.rs
---

# 资源菜单助手后端详细设计

## 设计结论

不修改 `D:\poi_tech` 中的资源后端。Dev Tools 复用已有资源树和 `batchAdd` 接口，并在本地 Cookie Bridge 增加一个只负责接收 AI 草稿的 HTTP 适配层。AI 草稿接口不持有目标平台令牌，也不直接写目标平台。

## 目标平台接口

`ResourceController` 的资源前缀为 `/resource`。

- `POST /resource/appType/tree` 读取当前平台资源树。
- `POST /resource/batchAdd` 批量新增菜单或操作。

原后台的 `POST /resource/sub/operation` 会整体替换父级子资源，可能删除未在请求中出现的旧资源。因此本工具不使用该接口做单条新增。

`AddResourcesReq` 继承 `BaseRequest`，公共字段包括 `app`、`appKey`、`version` 和 `operateUserId`。业务字段包括 `resourcesCode`、`resourcesType`、`resourcesName`、`resourcesDisplayName`、`resourcesUri`、`appType`、`pubType`、`operateType`、`resourcesRemark`、`sort` 和 `pResourcesId`。

## 需求包格式

```json
{
  "format": "dev-tools-resource-requirement",
  "version": 1,
  "name": "生产任务管理",
  "description": "菜单和操作集合",
  "connection": {
    "baseUrl": "http://192.168.100.6:30010/",
    "appType": 600,
    "appKey": "",
    "version": "string01"
  },
  "resources": [
    {
      "draftId": "menu-1",
      "kind": "menu",
      "parentRef": "root",
      "resourcesCode": "production",
      "resourcesName": "生产管理",
      "resourcesDisplayName": "生产管理",
      "resourcesUri": "/production",
      "sort": 10,
      "resourcesRemark": ""
    }
  ]
}
```

`parentRef` 使用 `root`、`existing:<资源 ID>` 或 `draft:<临时 ID>`。操作记录增加 `operateType`，并且不能使用 `root`。

## AI 草稿接口

本地服务新增 `POST /api/resource-menu/ai/draft`，监听地址仍为 `127.0.0.1:8765`。请求体就是完整需求包 JSON，服务端只做格式、版本和非空资源数组检查。

成功响应沿用本地服务的包装格式，示例为 `success=true`，数据包含 `accepted=true` 和 `resourceCount`。服务随后通过 Tauri 事件 `resource-menu:ai-draft` 把原始 JSON 发送给资源菜单页面。页面使用 `parseRequirementPackage` 和页面校验后载入草稿。

AI 请求禁止携带 `token` 和 `operateUserId`。这两个字段不属于需求包格式，页面使用者在连接区补充。AI 接口只载入草稿，不调用目标平台接口，最终提交由页面按钮触发。

## 开发环境账号登录

页面调用 `POST /biz/user/account/login` 完成开发环境登录。用户名和密码使用目标前端相同的 RSA 公钥加密后发送，登录请求体包含 `app`、`appKey`、`version`、`loginName` 和 `pwd`。成功响应返回 `token`、`refreshToken`、`userId` 和 `openUserId`，页面使用 `token` 和 `userId` 访问资源接口。

令牌刷新调用 `POST /biz/user/token/refresh`，请求包含 `app`、`appKey`、`version`、`operateUserId`、`token` 和 `refreshToken`。页面每 14 分钟刷新一次，失败时使用已保存账号重新登录。

勾选记住账号后，账号密码保存在 Tauri Store 的本机应用数据文件中，页面启动读取并自动登录。当前 Store 文件没有接入系统钥匙串加密，用户可以点击“清除保存账号”删除凭据。账号密码不进入需求包、AI 请求、日志或 Git。

## 提交算法

1. 校验连接和全部资源字段，检查临时 ID 重复以及父级引用。
2. 取出菜单资源，筛选父级已经解析或为根菜单的记录。
3. 调用一次 `resource/batchAdd`，得到与请求顺序对应的资源 ID。
4. 将返回 ID 写入 `draftId -> resourcesId` 映射，继续处理下一层菜单。
5. 菜单全部完成后，解析操作父级并调用 `resource/batchAdd`。
6. 重新读取资源树。任一步返回不完整 ID 或异常时停止后续提交并保留当前清单。

这种顺序可以支持一个需求包中同时包含根菜单、子菜单和菜单操作，也不会调用具有覆盖语义的整体替换接口。

## 请求头与敏感信息

目标平台请求沿用现有管理端约定，包含 `Authorization`、`token`、`poit-cloud-src-client` 和随机 `x-poit-tif-submit`。令牌只存在页面内存。需求包、AI 请求体、摘要、剪贴板和日志均不包含令牌与操作人 ID。

## 事务与升级

资源写入事务和唯一性校验沿用目标后端。Dev Tools 没有新增数据库表、索引、迁移脚本或 Tauri command。AI 草稿接口只在内存事件链路中转发，不持久化需求包。

## 受影响文件

- `src/utils/resourceMenu.ts` 增加需求包、AI 请求构造和批量新增模型。
- `src/utils/resourceAuth.ts` 增加 RSA 登录、令牌刷新和本机凭据存储。
- `src/views/ResourceMenuAssistant.vue` 增加需求清单、导入导出、批量提交和 AI 事件监听。
- `src-tauri/src/cookie_bridge/http.rs` 增加本机 AI 草稿接收接口。
- `src/router/index.ts` 和 `src/App.vue` 增加页面入口。
- `tests/resourceMenu.test.mjs` 增加需求包和批量请求测试。

## 限制

构建和单元测试只能证明页面、校验和请求构造正确。真实写入仍需要有效令牌、目标平台权限和用户指定资源字段。本次不向共享后台创建测试数据。浏览器预览环境不能接收 Tauri AI 事件，文件导入路径仍可验证。
