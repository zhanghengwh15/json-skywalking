export interface ResourceNode {
  resourcesId: number
  resourcesType: number
  resourcesCode: string
  resourcesName: string
  resourcesDisplayName?: string
  resourcesUri: string
  resourcesRemark?: string
  sort?: number
  pResourcesId?: number
  operateType?: string
  childResources?: ResourceNode[]
}

export interface ParentMenuOption {
  resourcesId: number
  label: string
  depth: number
  route: string
}

export interface ResourceRow extends ResourceNode {
  depth: number
}

export interface ResourceConnection {
  baseUrl: string
  token: string
  operateUserId: string
  appType: number
  appKey: string
  version: string
}

export interface MenuDraft {
  parentId: number
  resourcesCode: string
  resourcesName: string
  resourcesDisplayName: string
  resourcesUri: string
  sort: number
  resourcesRemark: string
}

export interface OperationDraft {
  parentId: number
  resourcesCode: string
  resourcesName: string
  resourcesDisplayName: string
  operateType: string
  resourcesUri: string
  sort: number
  resourcesRemark: string
}

export type ResourceDraftKind = 'menu' | 'operation'

export interface RequirementDraft {
  draftId: string
  kind: ResourceDraftKind
  parentRef: string
  resourcesCode: string
  resourcesName: string
  resourcesDisplayName: string
  resourcesUri: string
  sort: number
  resourcesRemark: string
  operateType?: string
}

export interface RequirementPackage {
  format: 'dev-tools-resource-requirement'
  version: 1
  name: string
  description: string
  connection: {
    baseUrl: string
    appType: number
    appKey: string
    version: string
  }
  resources: RequirementDraft[]
}

export const AI_DRAFT_ENDPOINT = 'http://127.0.0.1:8765/api/resource-menu/ai/draft'
export const DEFAULT_ADMIN_WEB_URL = 'http://192.168.100.32:8075/full_platform_resource_management'
export const DEFAULT_RESOURCE_API_BASE = 'http://192.168.100.6:30010/'

export interface AddResourcePayload {
  app: string
  appKey: string
  version: string
  operateUserId: number
  appType: number
  resourcesCode: string
  resourcesType: 1 | 2
  resourcesName: string
  resourcesDisplayName: string
  resourcesUri: string
  pubType: 2
  operateType: string
  resourcesRemark: string
  sort: number
  pResourcesId: number
}

interface ApiResponse<T> {
  retCode?: string | number
  retMsg?: string
  data?: T
}

export const platformTypeOptions = [
  { value: 0, label: '统一资源' },
  { value: 100, label: '连接应用平台' },
  { value: 200, label: '数据服务平台' },
  { value: 300, label: 'APP 平台' },
  { value: 400, label: '区域平台' },
  { value: 500, label: '运营平台' },
  { value: 600, label: '内部管理平台' },
]

export const operationTypeOptions = [
  { value: 'query', label: '查询' },
  { value: 'detail', label: '详情' },
  { value: 'add', label: '新增' },
  { value: 'update', label: '编辑' },
  { value: 'delete', label: '删除' },
  { value: 'import', label: '导入' },
  { value: 'export', label: '导出' },
  { value: 'custom', label: '自定义' },
]

export function normalizeApiBase(value: string): string {
  const base = value.trim()
  if (!/^https?:\/\//i.test(base)) throw new Error('API 基础地址必须以 http:// 或 https:// 开头。')
  return `${base.replace(/\/+$/, '')}/`
}

export function validateConnection(connection: ResourceConnection): string[] {
  const errors: string[] = []
  try { normalizeApiBase(connection.baseUrl) } catch (cause: unknown) { errors.push(cause instanceof Error ? cause.message : 'API 基础地址无效。') }
  if (!connection.token.trim()) errors.push('访问令牌不能为空。')
  if (!/^\d+$/.test(connection.operateUserId.trim())) errors.push('操作人 ID 必须是数字。')
  if (!Number.isInteger(connection.appType) || connection.appType < 0) errors.push('平台类型必须是非负整数。')
  return errors
}

function validateCommon(fields: { resourcesCode: string; resourcesName: string; resourcesDisplayName: string; sort: number }): string[] {
  const errors: string[] = []
  if (!fields.resourcesCode.trim()) errors.push('资源编码不能为空。')
  if (fields.resourcesCode.trim().length > 32) errors.push('资源编码不能超过 32 个字符。')
  if (!fields.resourcesName.trim()) errors.push('资源名称不能为空。')
  if (fields.resourcesName.trim().length > 32) errors.push('资源名称不能超过 32 个字符。')
  if (fields.resourcesDisplayName.trim().length > 32) errors.push('资源别名不能超过 32 个字符。')
  if (!Number.isInteger(fields.sort) || fields.sort < 0) errors.push('排序必须是非负整数。')
  return errors
}

function validateRoute(value: string, label: string): string[] {
  const route = value.trim()
  if (!route) return [`${label}不能为空。`]
  if (!/^\/[A-Za-z0-9_\-/]*[A-Za-z0-9_\-]$/.test(route)) return [`${label}需要以 / 开头，只能包含字母、数字、下划线、短横线和斜线。`]
  return []
}

export function validateMenuDraft(draft: MenuDraft): string[] {
  return [...validateCommon(draft), ...validateRoute(draft.resourcesUri, '菜单路由')]
}

export function validateOperationDraft(draft: OperationDraft): string[] {
  const errors = validateCommon(draft)
  if (draft.parentId <= 0) errors.push('操作必须选择父级菜单。')
  if (!draft.operateType.trim()) errors.push('操作类型不能为空。')
  if (!draft.resourcesUri.trim()) errors.push('操作 URL 不能为空。')
  if (draft.resourcesUri.trim().length > 300) errors.push('操作 URL 不能超过 300 个字符。')
  return errors
}

function toOperatorId(value: string): number {
  const id = Number(value.trim())
  if (!Number.isSafeInteger(id) || id < 0) throw new Error('操作人 ID 超出可用范围。')
  return id
}

function commonPayload(connection: ResourceConnection, fields: { resourcesCode: string; resourcesName: string; resourcesDisplayName: string; resourcesUri: string; sort: number; resourcesRemark: string }, resourcesType: 1 | 2, parentId: number, operateType: string): AddResourcePayload {
  return {
    app: 'poit-management',
    appKey: connection.appKey.trim(),
    version: connection.version.trim(),
    operateUserId: toOperatorId(connection.operateUserId),
    appType: connection.appType,
    resourcesCode: fields.resourcesCode.trim(),
    resourcesType,
    resourcesName: fields.resourcesName.trim(),
    resourcesDisplayName: (fields.resourcesDisplayName.trim() || fields.resourcesName.trim()),
    resourcesUri: fields.resourcesUri.trim(),
    pubType: 2,
    operateType,
    resourcesRemark: fields.resourcesRemark.trim(),
    sort: fields.sort,
    pResourcesId: parentId,
  }
}

export function buildMenuResource(connection: ResourceConnection, draft: MenuDraft): AddResourcePayload {
  return commonPayload(connection, draft, 1, draft.parentId, '')
}

export function buildOperationResource(connection: ResourceConnection, draft: OperationDraft): AddResourcePayload {
  return commonPayload(connection, draft, 2, draft.parentId, draft.operateType.trim())
}

export function buildRequirementPackage(name: string, description: string, connection: ResourceConnection, resources: RequirementDraft[]): RequirementPackage {
  return {
    format: 'dev-tools-resource-requirement',
    version: 1,
    name: name.trim(),
    description: description.trim(),
    connection: {
      baseUrl: connection.baseUrl.trim(),
      appType: connection.appType,
      appKey: connection.appKey.trim(),
      version: connection.version.trim(),
    },
    resources: resources.map(resource => ({ ...resource, resourcesDisplayName: resource.resourcesDisplayName.trim() })),
  }
}

export function buildAiDraftRequest(requirement: RequirementPackage): RequirementPackage {
  return {
    ...requirement,
    connection: {
      ...requirement.connection,
      baseUrl: requirement.connection.baseUrl.trim(),
      appKey: requirement.connection.appKey.trim(),
      version: requirement.connection.version.trim(),
    },
    resources: requirement.resources.map((resource): RequirementDraft => ({
      ...resource,
      draftId: resource.draftId.trim(),
      parentRef: resource.parentRef.trim(),
      resourcesCode: resource.resourcesCode.trim(),
      resourcesName: resource.resourcesName.trim(),
      resourcesDisplayName: resource.resourcesDisplayName.trim(),
      resourcesUri: resource.resourcesUri.trim(),
      resourcesRemark: resource.resourcesRemark.trim(),
      operateType: resource.operateType?.trim(),
    })),
  }
}

export function parseRequirementPackage(value: unknown): RequirementPackage {
  if (!value || typeof value !== 'object') throw new Error('需求包不是有效的 JSON 对象。')
  const raw = value as Record<string, unknown>
  if (raw.format !== 'dev-tools-resource-requirement' || raw.version !== 1) throw new Error('需求包版本不受支持。')
  if (typeof raw.name !== 'string' || !raw.name.trim()) throw new Error('需求包名称不能为空。')
  if (!Array.isArray(raw.resources) || raw.resources.length === 0) throw new Error('需求包至少需要一条菜单或操作。')
  const resources = raw.resources.map((item, index): RequirementDraft => {
    if (!item || typeof item !== 'object') throw new Error(`第 ${index + 1} 条资源不是对象。`)
    const resource = item as Record<string, unknown>
    const kind = resource.kind === 'menu' || resource.kind === 'operation' ? resource.kind : null
    if (!kind) throw new Error(`第 ${index + 1} 条资源类型无效。`)
    const draftId = String(resource.draftId ?? '')
    const parentRef = String(resource.parentRef ?? '')
    if (!draftId || !parentRef) throw new Error(`第 ${index + 1} 条资源缺少临时 ID 或父级。`)
    const sort = Number(resource.sort)
    if (!Number.isInteger(sort) || sort < 0) throw new Error(`第 ${index + 1} 条资源排序无效。`)
    return {
      draftId,
      kind,
      parentRef,
      resourcesCode: String(resource.resourcesCode ?? ''),
      resourcesName: String(resource.resourcesName ?? ''),
      resourcesDisplayName: String(resource.resourcesDisplayName ?? ''),
      resourcesUri: String(resource.resourcesUri ?? ''),
      sort,
      resourcesRemark: String(resource.resourcesRemark ?? ''),
      operateType: resource.operateType == null ? undefined : String(resource.operateType),
    }
  })
  const connection = raw.connection && typeof raw.connection === 'object' ? raw.connection as Record<string, unknown> : {}
  return {
    format: 'dev-tools-resource-requirement',
    version: 1,
    name: raw.name.trim(),
    description: typeof raw.description === 'string' ? raw.description : '',
    connection: {
      baseUrl: typeof connection.baseUrl === 'string' ? connection.baseUrl : '',
      appType: Number(connection.appType ?? 0),
      appKey: typeof connection.appKey === 'string' ? connection.appKey : '',
      version: typeof connection.version === 'string' ? connection.version : 'string01',
    },
    resources,
  }
}

export function buildTreeRequest(connection: ResourceConnection): Record<string, unknown> {
  return {
    app: 'poit-management',
    appKey: connection.appKey.trim(),
    version: connection.version.trim(),
    operateUserId: toOperatorId(connection.operateUserId),
    appType: connection.appType,
    isShowBuriedPoint: 1,
  }
}

export function flattenMenus(nodes: ResourceNode[], depth = 0, result: ParentMenuOption[] = []): ParentMenuOption[] {
  for (const node of nodes) {
    if (node.resourcesType === 1) {
      result.push({
        resourcesId: node.resourcesId,
        label: `${'　'.repeat(depth)}${node.resourcesDisplayName || node.resourcesName}`,
        depth,
        route: node.resourcesUri,
      })
      flattenMenus(node.childResources || [], depth + 1, result)
    }
  }
  return result
}

export function flattenResources(nodes: ResourceNode[], depth = 0, result: ResourceRow[] = []): ResourceRow[] {
  for (const node of nodes) {
    result.push({ ...node, depth })
    flattenResources(node.childResources || [], depth + 1, result)
  }
  return result
}

function normalizeNode(value: unknown): ResourceNode | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const resourcesId = Number(raw.resourcesId)
  const resourcesType = Number(raw.resourcesType)
  if (!Number.isFinite(resourcesId) || !Number.isFinite(resourcesType)) return null
  const children = Array.isArray(raw.childResources)
    ? raw.childResources.map(normalizeNode).filter((node): node is ResourceNode => node !== null)
    : []
  return {
    resourcesId,
    resourcesType,
    resourcesCode: String(raw.resourcesCode ?? ''),
    resourcesName: String(raw.resourcesName ?? ''),
    resourcesDisplayName: raw.resourcesDisplayName == null ? undefined : String(raw.resourcesDisplayName),
    resourcesUri: String(raw.resourcesUri ?? ''),
    resourcesRemark: raw.resourcesRemark == null ? undefined : String(raw.resourcesRemark),
    sort: raw.sort == null ? undefined : Number(raw.sort),
    pResourcesId: raw.presourcesId == null ? undefined : Number(raw.presourcesId),
    operateType: raw.operateType == null ? undefined : String(raw.operateType),
    childResources: children,
  }
}

export function normalizeResourceTree(value: unknown): ResourceNode[] {
  if (!Array.isArray(value)) return []
  return value.map(normalizeNode).filter((node): node is ResourceNode => node !== null)
}

function submitKey(): string {
  return `${Math.floor(Math.random() * 10_000_000_000)}_${Date.now()}`
}

function headers(connection: ResourceConnection): HeadersInit {
  return {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-Requested-With': 'XMLHttpRequest',
    'poit-cloud-src-client': 'poit-management',
    Authorization: connection.token.trim(),
    token: connection.token.trim(),
    'x-poit-tif-submit': submitKey(),
  }
}

async function request<T>(connection: ResourceConnection, path: string, body: unknown, fetchImpl: typeof fetch): Promise<T> {
  const response = await fetchImpl(`${normalizeApiBase(connection.baseUrl)}${path}`, {
    method: 'POST',
    headers: headers(connection),
    body: JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`接口请求失败（HTTP ${response.status}）。`)
  const payload = await response.json() as ApiResponse<T>
  if (String(payload.retCode ?? '0') !== '0') throw new Error(payload.retMsg || '接口返回失败。')
  return payload.data as T
}

export async function fetchResourceTree(connection: ResourceConnection, fetchImpl: typeof fetch = fetch): Promise<ResourceNode[]> {
  return normalizeResourceTree(await request<unknown>(connection, 'resource/appType/tree', buildTreeRequest(connection), fetchImpl))
}

export async function addResource(connection: ResourceConnection, resource: AddResourcePayload, fetchImpl: typeof fetch = fetch): Promise<unknown> {
  return addResources(connection, [resource], fetchImpl)
}

export async function addResources(connection: ResourceConnection, resources: AddResourcePayload[], fetchImpl: typeof fetch = fetch): Promise<number[]> {
  const data = await request<unknown>(connection, 'resource/batchAdd', resources, fetchImpl)
  if (!Array.isArray(data)) return []
  return data.map(Number).filter(value => Number.isSafeInteger(value) && value > 0)
}

export function summarizeResource(resource: AddResourcePayload): string {
  return JSON.stringify({
    appType: resource.appType,
    resourcesType: resource.resourcesType,
    pResourcesId: resource.pResourcesId,
    resourcesCode: resource.resourcesCode,
    resourcesName: resource.resourcesName,
    resourcesDisplayName: resource.resourcesDisplayName,
    resourcesUri: resource.resourcesUri,
    operateType: resource.operateType,
    sort: resource.sort,
    resourcesRemark: resource.resourcesRemark,
  }, null, 2)
}
