<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { listen } from '@tauri-apps/api/event'
import {
  clearResourceCredentials,
  loadResourceCredentials,
  loginResourceUser,
  refreshResourceToken,
  saveResourceCredentials,
} from '../utils/resourceAuth'
import type { ResourceAuthSession } from '../utils/resourceAuth'
import {
  AI_DRAFT_ENDPOINT,
  DEFAULT_ADMIN_WEB_URL,
  DEFAULT_RESOURCE_API_BASE,
  addResources,
  buildAiDraftRequest,
  buildMenuResource,
  buildOperationResource,
  buildRequirementPackage,
  fetchResourceTree,
  flattenMenus,
  flattenResources,
  operationTypeOptions,
  parseRequirementPackage,
  platformTypeOptions,
  validateConnection,
  validateMenuDraft,
  validateOperationDraft,
  type MenuDraft,
  type OperationDraft,
  type RequirementDraft,
  type ResourceConnection,
  type ResourceNode,
} from '../utils/resourceMenu'

const connection = reactive<ResourceConnection>({
  baseUrl: DEFAULT_RESOURCE_API_BASE,
  token: '',
  operateUserId: '',
  appType: 600,
  appKey: '',
  version: 'string01',
})
const requirementName = ref('')
const requirementDescription = ref('')
const authUsername = ref('ceshi001')
const authPassword = ref('')
const rememberCredentials = ref(true)
const authStatus = ref<'idle' | 'authenticated' | 'failed'>('idle')
const authSession = ref<ResourceAuthSession | null>(null)
const menuForm = reactive<MenuDraft>({
  parentId: 0,
  resourcesCode: '',
  resourcesName: '',
  resourcesDisplayName: '',
  resourcesUri: '/',
  sort: 10,
  resourcesRemark: '',
})
const operationForm = reactive<OperationDraft>({
  parentId: 0,
  resourcesCode: '',
  resourcesName: '',
  resourcesDisplayName: '',
  operateType: 'query',
  resourcesUri: '',
  sort: 10,
  resourcesRemark: '',
})
const menuParentRef = ref('root')
const operationParentRef = ref('')
const activeType = ref<'menu' | 'operation'>('menu')
const resourceTree = ref<ResourceNode[]>([])
const draftItems = ref<RequirementDraft[]>([])
const treeQuery = ref('')
const loading = ref<'idle' | 'auth' | 'tree' | 'submit'>('idle')
const treeLoaded = ref(false)
const error = ref('')
const notice = ref('')
const formErrors = ref<string[]>([])
const preview = ref('')
const importInput = ref<HTMLInputElement | null>(null)
let unlistenAiDraft: (() => void) | null = null
let refreshTimer: ReturnType<typeof setInterval> | null = null

const parentMenus = computed(() => flattenMenus(resourceTree.value))
const resourceRows = computed(() => {
  const query = treeQuery.value.trim().toLowerCase()
  const rows = flattenResources(resourceTree.value)
  if (!query) return rows
  return rows.filter(row => [row.resourcesName, row.resourcesDisplayName, row.resourcesCode, row.resourcesUri]
    .some(value => value?.toLowerCase().includes(query)))
})
const draftMenus = computed(() => draftItems.value.filter(item => item.kind === 'menu'))
const existingParentOptions = computed(() => parentMenus.value.map(parent => ({
  value: `existing:${parent.resourcesId}`,
  label: `已有 · ${parent.label} · ${parent.route}`,
})))
const draftParentOptions = computed(() => draftMenus.value.map(item => ({
  value: `draft:${item.draftId}`,
  label: `本需求 · ${item.resourcesName || item.resourcesCode}`,
})))
const operationParentOptions = computed(() => [...existingParentOptions.value, ...draftParentOptions.value])
const hasMenus = computed(() => operationParentOptions.value.length > 0)
const busy = computed(() => loading.value !== 'idle')
const draftCountLabel = computed(() => `${draftItems.value.length} 条资源`)
const authStatusLabel = computed(() => {
  if (loading.value === 'auth') return '登录中…'
  if (authStatus.value === 'authenticated') return '已登录，令牌会自动刷新'
  if (authStatus.value === 'failed') return '登录失败，请检查账号密码'
  return '首次填写后可记住账号并自动登录'
})

function messageFrom(cause: unknown): string {
  return cause instanceof Error ? cause.message : '请求失败，请检查网络和接口配置。'
}

function typeLabel(resourcesType: number): string {
  if (resourcesType === 1) return '菜单'
  if (resourcesType === 2) return '操作'
  if (resourcesType === 3) return '接口'
  if (resourcesType === 4) return '埋点'
  return '资源'
}

function draftParentLabel(parentRef: string): string {
  if (parentRef === 'root') return '根菜单'
  const option = [...existingParentOptions.value, ...draftParentOptions.value].find(item => item.value === parentRef)
  return option?.label || '父级待确认'
}

function createDraftId(kind: 'menu' | 'operation'): string {
  const random = Math.random().toString(36).slice(2, 8)
  return `${kind}-${Date.now()}-${random}`
}

function resetMenuForm(): void {
  menuParentRef.value = 'root'
  menuForm.resourcesCode = ''
  menuForm.resourcesName = ''
  menuForm.resourcesDisplayName = ''
  menuForm.resourcesUri = '/'
  menuForm.sort = 10
  menuForm.resourcesRemark = ''
}

function resetOperationForm(): void {
  operationParentRef.value = operationParentOptions.value[0]?.value || ''
  operationForm.resourcesCode = ''
  operationForm.resourcesName = ''
  operationForm.resourcesDisplayName = ''
  operationForm.operateType = 'query'
  operationForm.resourcesUri = ''
  operationForm.sort = 10
  operationForm.resourcesRemark = ''
}

function setActiveType(type: 'menu' | 'operation'): void {
  activeType.value = type
  formErrors.value = []
  if (type === 'operation' && !operationParentRef.value) resetOperationForm()
}

async function loginWithCredentials(showNotice = true): Promise<boolean> {
  error.value = ''
  formErrors.value = []
  loading.value = 'auth'
  try {
    const session = await loginResourceUser(connection.baseUrl, {
      username: authUsername.value,
      password: authPassword.value,
    })
    connection.token = session.token
    connection.operateUserId = session.operateUserId
    authSession.value = session
    authStatus.value = 'authenticated'
    if (rememberCredentials.value) {
      await saveResourceCredentials({ username: authUsername.value, password: authPassword.value })
    } else {
      await clearResourceCredentials()
    }
    if (showNotice) notice.value = '开发环境登录成功，已取得访问令牌。'
    return true
  } catch (cause: unknown) {
    authStatus.value = 'failed'
    error.value = messageFrom(cause)
    return false
  } finally {
    loading.value = 'idle'
  }
}

async function ensureAuthenticated(): Promise<boolean> {
  if (connection.token.trim() && /^\d+$/.test(connection.operateUserId.trim())) {
    authStatus.value = 'authenticated'
    return true
  }
  if (!authUsername.value.trim() || !authPassword.value) return false
  return loginWithCredentials(false)
}

async function refreshLoginToken(): Promise<void> {
  if (!authSession.value || !connection.token.trim()) return
  try {
    authSession.value = await refreshResourceToken(connection.baseUrl, authSession.value)
    connection.token = authSession.value.token
    authStatus.value = 'authenticated'
  } catch {
    if (authUsername.value.trim() && authPassword.value) await loginWithCredentials(false)
  }
}

async function clearSavedLogin(): Promise<void> {
  await clearResourceCredentials()
  authPassword.value = ''
  connection.token = ''
  connection.operateUserId = ''
  authSession.value = null
  authStatus.value = 'idle'
  notice.value = '已清除本机保存的开发环境账号。'
}

async function readTree(): Promise<void> {
  error.value = ''
  notice.value = ''
  formErrors.value = []
  const authenticated = await ensureAuthenticated()
  const connectionErrors = authenticated ? validateConnection(connection) : ['请先登录开发环境，或填写访问令牌和操作人 ID。']
  if (connectionErrors.length) {
    formErrors.value = connectionErrors
    return
  }
  loading.value = 'tree'
  try {
    resourceTree.value = await fetchResourceTree(connection)
    treeLoaded.value = true
    if (!operationParentRef.value) operationParentRef.value = operationParentOptions.value[0]?.value || ''
    notice.value = resourceTree.value.length ? `已读取 ${resourceTree.value.length} 个一级资源。` : '资源树为空，可以先在需求包中新增根菜单。'
  } catch (cause: unknown) {
    error.value = messageFrom(cause)
  } finally {
    loading.value = 'idle'
  }
}

function addMenuToRequirement(): void {
  formErrors.value = validateMenuDraft({ ...menuForm, parentId: 0 })
  if (menuParentRef.value === '') formErrors.value.push('请选择菜单父级。')
  if (formErrors.value.length) return
  draftItems.value.push({
    draftId: createDraftId('menu'),
    kind: 'menu',
    parentRef: menuParentRef.value,
    resourcesCode: menuForm.resourcesCode.trim(),
    resourcesName: menuForm.resourcesName.trim(),
    resourcesDisplayName: menuForm.resourcesDisplayName.trim(),
    resourcesUri: menuForm.resourcesUri.trim(),
    sort: menuForm.sort,
    resourcesRemark: menuForm.resourcesRemark.trim(),
  })
  resetMenuForm()
  formErrors.value = []
  notice.value = '菜单已加入当前需求包。'
}

function addOperationToRequirement(): void {
  formErrors.value = validateOperationDraft({ ...operationForm, parentId: operationParentRef.value ? 1 : 0 })
  if (!operationParentRef.value) formErrors.value.push('请选择操作父级菜单。')
  if (formErrors.value.length) return
  draftItems.value.push({
    draftId: createDraftId('operation'),
    kind: 'operation',
    parentRef: operationParentRef.value,
    resourcesCode: operationForm.resourcesCode.trim(),
    resourcesName: operationForm.resourcesName.trim(),
    resourcesDisplayName: operationForm.resourcesDisplayName.trim(),
    resourcesUri: operationForm.resourcesUri.trim(),
    operateType: operationForm.operateType.trim(),
    sort: operationForm.sort,
    resourcesRemark: operationForm.resourcesRemark.trim(),
  })
  resetOperationForm()
  formErrors.value = []
  notice.value = '操作已加入当前需求包。'
}

function removeDraft(draftId: string): void {
  draftItems.value = draftItems.value.filter(item => item.draftId !== draftId && item.parentRef !== `draft:${draftId}`)
}

function clearRequirement(): void {
  requirementName.value = ''
  requirementDescription.value = ''
  draftItems.value = []
  preview.value = ''
  formErrors.value = []
  notice.value = '已清空当前需求包。'
  resetMenuForm()
  resetOperationForm()
}

function validatePackage(): string[] {
  const errors = validateConnection(connection)
  if (!requirementName.value.trim()) errors.push('需求名称不能为空。')
  if (!draftItems.value.length) errors.push('需求包至少需要一条菜单或操作。')
  const draftIds = new Set<string>()
  for (const [index, item] of draftItems.value.entries()) {
    if (draftIds.has(item.draftId)) errors.push(`第 ${index + 1} 条资源临时 ID 重复。`)
    draftIds.add(item.draftId)
    const fieldErrors = item.kind === 'menu'
      ? validateMenuDraft({ ...item, parentId: 0 })
      : validateOperationDraft({ ...item, parentId: item.parentRef ? 1 : 0, operateType: item.operateType || '' })
    if (item.parentRef === 'root' && item.kind === 'operation') fieldErrors.push(`第 ${index + 1} 条操作不能挂在根菜单。`)
    if (!item.parentRef) fieldErrors.push(`第 ${index + 1} 条资源缺少父级。`)
    fieldErrors.forEach(message => errors.push(`第 ${index + 1} 条资源${message}`))
  }
  return [...new Set(errors)]
}

function downloadText(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  URL.revokeObjectURL(url)
}

function applyRequirement(requirement: ReturnType<typeof parseRequirementPackage>, source: string): void {
  requirementName.value = requirement.name
  requirementDescription.value = requirement.description
  connection.baseUrl = requirement.connection.baseUrl || connection.baseUrl
  connection.appType = requirement.connection.appType
  connection.appKey = requirement.connection.appKey
  connection.version = requirement.connection.version
  draftItems.value = requirement.resources
  preview.value = JSON.stringify(requirement, null, 2)
  notice.value = `已从${source}载入需求包，共 ${requirement.resources.length} 条资源。请检查后提交。`
}

function exportRequirement(): void {
  error.value = ''
  formErrors.value = validatePackage().filter(message => !message.includes('访问令牌') && !message.includes('操作人 ID'))
  if (formErrors.value.length) return
  const requirement = buildAiDraftRequest(buildRequirementPackage(requirementName.value, requirementDescription.value, connection, draftItems.value))
  preview.value = JSON.stringify(requirement, null, 2)
  const safeName = requirement.name.replace(/[\\/:*?"<>|]/g, '_') || 'resource-requirement'
  downloadText(`${safeName}.resource.json`, preview.value)
  notice.value = '需求包已导出，文件不包含访问令牌和操作人 ID。'
}

async function importRequirement(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  error.value = ''
  formErrors.value = []
  try {
    const requirement = parseRequirementPackage(JSON.parse(await file.text()) as unknown)
    applyRequirement(requirement, '文件')
  } catch (cause: unknown) {
    error.value = messageFrom(cause)
  }
}

async function copyAiContract(): Promise<void> {
  const contract = JSON.stringify({
    endpoint: AI_DRAFT_ENDPOINT,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: {
      format: 'dev-tools-resource-requirement',
      version: 1,
      name: '需求名称',
      description: '需求说明',
      connection: { baseUrl: connection.baseUrl, appType: connection.appType, appKey: connection.appKey, version: connection.version },
      resources: [{
        draftId: 'menu-1',
        kind: 'menu',
        parentRef: 'root',
        resourcesCode: 'example_menu',
        resourcesName: '示例菜单',
        resourcesDisplayName: '示例菜单',
        resourcesUri: '/example/menu',
        sort: 10,
        resourcesRemark: '',
      }],
    },
    note: 'AI 请求不应包含 token 或 operateUserId。接口只载入草稿，提交仍需在页面确认。',
  }, null, 2)
  try {
    await navigator.clipboard.writeText(contract)
    notice.value = 'AI 接口约定已复制。'
  } catch (cause: unknown) {
    error.value = `复制失败：${messageFrom(cause)}`
  }
}

function resolveParentId(parentRef: string, resolved: Map<string, number>): number | null {
  if (parentRef === 'root') return 0
  if (parentRef.startsWith('existing:')) {
    const id = Number(parentRef.slice('existing:'.length))
    return Number.isSafeInteger(id) && id > 0 ? id : null
  }
  if (parentRef.startsWith('draft:')) return resolved.get(parentRef.slice('draft:'.length)) ?? null
  return null
}

async function submitRequirement(): Promise<void> {
  error.value = ''
  notice.value = ''
  const authenticated = await ensureAuthenticated()
  formErrors.value = authenticated ? validatePackage() : ['请先登录开发环境，或填写访问令牌和操作人 ID。']
  if (formErrors.value.length) return
  loading.value = 'submit'
  const resolved = new Map<string, number>()
  try {
    let pendingMenus = draftItems.value.filter(item => item.kind === 'menu')
    while (pendingMenus.length) {
      const ready = pendingMenus.filter(item => resolveParentId(item.parentRef, resolved) !== null)
      if (!ready.length) throw new Error('菜单层级存在无法解析的父级，请检查需求包。')
      const payloads = ready.map(item => buildMenuResource(connection, {
        parentId: resolveParentId(item.parentRef, resolved) as number,
        resourcesCode: item.resourcesCode,
        resourcesName: item.resourcesName,
        resourcesDisplayName: item.resourcesDisplayName,
        resourcesUri: item.resourcesUri,
        sort: item.sort,
        resourcesRemark: item.resourcesRemark,
      }))
      const ids = await addResources(connection, payloads)
      if (ids.length !== ready.length) throw new Error('菜单保存成功但没有返回完整资源 ID，已停止提交操作。')
      ready.forEach((item, index) => resolved.set(item.draftId, ids[index]))
      const readyIds = new Set(ready.map(item => item.draftId))
      pendingMenus = pendingMenus.filter(item => !readyIds.has(item.draftId))
    }

    const operationItems = draftItems.value.filter(item => item.kind === 'operation')
    if (operationItems.length) {
      const payloads = operationItems.map(item => {
        const parentId = resolveParentId(item.parentRef, resolved)
        if (parentId === null || parentId === 0) throw new Error(`操作“${item.resourcesName}”的父级菜单无法解析。`)
        return buildOperationResource(connection, {
          parentId,
          resourcesCode: item.resourcesCode,
          resourcesName: item.resourcesName,
          resourcesDisplayName: item.resourcesDisplayName,
          operateType: item.operateType || '',
          resourcesUri: item.resourcesUri,
          sort: item.sort,
          resourcesRemark: item.resourcesRemark,
        })
      })
      const ids = await addResources(connection, payloads)
      if (ids.length !== operationItems.length) throw new Error('操作保存成功但没有返回完整资源 ID。')
    }

    await readTree()
    draftItems.value = []
    preview.value = ''
    notice.value = `需求“${requirementName.value.trim()}”已提交，资源树已刷新。`
  } catch (cause: unknown) {
    error.value = messageFrom(cause)
  } finally {
    loading.value = 'idle'
  }
}

async function copyPreview(): Promise<void> {
  if (!preview.value) return
  try {
    await navigator.clipboard.writeText(preview.value)
    notice.value = '已复制需求包摘要，内容不包含访问令牌。'
  } catch (cause: unknown) {
    error.value = `复制失败：${messageFrom(cause)}`
  }
}

onMounted(async () => {
  try {
    unlistenAiDraft = await listen<unknown>('resource-menu:ai-draft', event => {
      try {
        const requirement = parseRequirementPackage(event.payload)
        applyRequirement(requirement, 'AI 接口')
      } catch (cause: unknown) {
        error.value = `AI 需求包无效：${messageFrom(cause)}`
      }
    })
  } catch {
    // 浏览器预览环境没有 Tauri 事件总线，文件导入仍可用。
  }
  const savedCredentials = await loadResourceCredentials()
  if (savedCredentials) {
    authUsername.value = savedCredentials.username
    authPassword.value = savedCredentials.password
    rememberCredentials.value = true
    await loginWithCredentials(false)
  }
  refreshTimer = setInterval(() => { void refreshLoginToken() }, 14 * 60 * 1000)
})

onUnmounted(() => {
  unlistenAiDraft?.()
  unlistenAiDraft = null
  if (refreshTimer) clearInterval(refreshTimer)
  refreshTimer = null
})
</script>

<template>
  <section class="resource-tool">
    <header class="resource-header">
      <div>
        <h1>资源菜单助手</h1>
        <p>按一个需求整理菜单与操作，导出一份需求包，之后可以导入并一键提交。</p>
      </div>
      <span class="resource-badge"><span class="material-icons">account_tree</span>需求包模式</span>
    </header>

    <section class="resource-panel connection-panel">
      <div class="panel-heading">
        <div><h2><span class="material-icons">link</span>连接配置</h2><p>管理平台入口为 <a :href="DEFAULT_ADMIN_WEB_URL" target="_blank" rel="noreferrer">192.168.100.32:8075</a>，资源 API 默认使用开发后端地址。令牌只保留在当前页面内存，导出的需求包不包含令牌和操作人 ID。</p></div>
        <button class="btn btn-primary" :disabled="busy" @click="readTree"><span class="material-icons">refresh</span>{{ loading === 'auth' ? '登录中…' : loading === 'tree' ? '读取中…' : '读取资源树' }}</button>
      </div>
      <div class="connection-grid">
        <label class="field field-wide">API 基础地址<input v-model="connection.baseUrl" type="url" placeholder="http://192.168.100.6:30010/" autocomplete="off" /></label>
        <label class="field">开发环境账号<input v-model="authUsername" type="text" placeholder="例如 ceshi001" autocomplete="username" /></label>
        <label class="field">开发环境密码<input v-model="authPassword" type="password" placeholder="首次填写后自动保存" autocomplete="current-password" /></label>
        <label class="field field-wide">访问令牌（自动登录后生成）<input v-model="connection.token" type="password" placeholder="也可以手动填写令牌" autocomplete="off" /></label>
        <label class="field">操作人 ID<input v-model="connection.operateUserId" inputmode="numeric" placeholder="例如 10001" autocomplete="off" /></label>
        <label class="field">平台类型<select v-model.number="connection.appType"><option v-for="option in platformTypeOptions" :key="option.value" :value="option.value">{{ option.value }} · {{ option.label }}</option></select></label>
        <label class="field">应用 key<input v-model="connection.appKey" placeholder="没有则留空" autocomplete="off" /></label>
        <label class="field">版本<input v-model="connection.version" placeholder="string01" autocomplete="off" /></label>
      </div>
      <div class="auth-toolbar">
        <label class="remember-login"><input v-model="rememberCredentials" type="checkbox" />记住账号密码并自动登录</label>
        <span class="auth-status" :class="`auth-${authStatus}`">{{ authStatusLabel }}</span>
        <div class="auth-actions"><button class="btn btn-primary" :disabled="busy" @click="loginWithCredentials()"><span class="material-icons">login</span>{{ loading === 'auth' ? '登录中…' : '登录开发环境' }}</button><button class="btn btn-ghost" :disabled="busy" @click="clearSavedLogin">清除保存账号</button></div>
      </div>
    </section>

    <section class="resource-panel requirement-panel">
      <div class="panel-heading">
        <div><h2><span class="material-icons">description</span>需求包</h2><p>先填写需求说明，再把菜单和操作逐条加入清单。</p></div>
        <div class="heading-actions"><button class="btn btn-ghost" :disabled="busy" @click="clearRequirement">清空需求</button><button class="btn btn-ghost" :disabled="busy" @click="importInput?.click()"><span class="material-icons">upload_file</span>导入需求包</button><input ref="importInput" class="file-input" type="file" accept=".json,application/json" @change="importRequirement" /><button class="btn btn-ghost" :disabled="busy || !draftItems.length" @click="exportRequirement"><span class="material-icons">download</span>导出需求包</button></div>
      </div>
      <div class="requirement-meta">
        <label class="field">需求名称<input v-model="requirementName" placeholder="例如 生产任务管理" autocomplete="off" /></label>
        <label class="field field-wide">需求说明<textarea v-model="requirementDescription" rows="2" placeholder="记录本次需求包含的菜单和操作范围" /></label>
      </div>
      <div class="ai-bridge">
        <div><strong><span class="material-icons">smart_toy</span>AI 接口</strong><p>AI 向本机接口提交需求 JSON 后，会自动载入本页草稿。令牌和操作人 ID 只在页面内填写，提交前保留人工确认。</p></div>
        <button class="btn btn-ghost" :disabled="busy" @click="copyAiContract"><span class="material-icons">content_copy</span>复制接口约定</button>
      </div>
    </section>

    <p v-if="error" class="resource-message resource-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="resource-message resource-success" role="status">{{ notice }}</p>
    <div v-if="formErrors.length" class="resource-message resource-error" role="alert"><strong>请先修正以下内容</strong><ul><li v-for="item in formErrors" :key="item">{{ item }}</li></ul></div>

    <div class="resource-layout">
      <section class="resource-panel tree-panel">
        <div class="panel-heading compact"><div><h2><span class="material-icons">account_tree</span>现有资源树</h2><p>{{ treeLoaded ? `${resourceRows.length} 个资源` : '读取后显示当前平台资源' }}</p></div></div>
        <label class="field search-field">筛选资源<input v-model="treeQuery" placeholder="名称、编码或路由" autocomplete="off" /></label>
        <div v-if="!treeLoaded" class="empty-state"><span class="material-icons">travel_explore</span><p>先读取资源树</p><small>确认平台类型和令牌后查看现有菜单。</small></div>
        <div v-else-if="!resourceRows.length" class="empty-state"><span class="material-icons">playlist_add</span><p>还没有匹配资源</p><small>可以在右侧需求包中先新增根菜单。</small></div>
        <div v-else class="tree-list" aria-label="资源树"><div v-for="row in resourceRows" :key="`${row.resourcesId}-${row.resourcesType}`" class="tree-row"><div class="tree-name" :style="{ paddingLeft: `${row.depth * 18 + 4}px` }"><span class="material-icons tree-arrow">{{ row.childResources?.length ? 'chevron_right' : 'remove' }}</span><span>{{ row.resourcesDisplayName || row.resourcesName }}</span></div><span class="type-pill" :class="`type-${row.resourcesType}`">{{ typeLabel(row.resourcesType) }}</span><code>{{ row.resourcesUri }}</code></div></div>
      </section>

      <section class="resource-panel editor-panel">
        <div class="panel-heading compact"><div><h2><span class="material-icons">playlist_add</span>需求资源清单 <span class="count-badge">{{ draftCountLabel }}</span></h2><p>菜单可以挂到已有菜单或本需求中的另一菜单，操作挂到菜单。</p></div></div>
        <div class="tab-switch" role="tablist" aria-label="需求资源类型"><button :class="['tab-button', { active: activeType === 'menu' }]" role="tab" :aria-selected="activeType === 'menu'" @click="setActiveType('menu')"><span class="material-icons">folder</span>加入菜单</button><button :class="['tab-button', { active: activeType === 'operation' }]" role="tab" :aria-selected="activeType === 'operation'" @click="setActiveType('operation')"><span class="material-icons">touch_app</span>加入操作</button></div>
        <form v-if="activeType === 'menu'" class="resource-form" @submit.prevent="addMenuToRequirement">
          <label class="field">父级菜单<select v-model="menuParentRef"><option value="root">根菜单</option><option v-for="option in existingParentOptions" :key="option.value" :value="option.value">{{ option.label }}</option><option v-for="option in draftParentOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
          <div class="form-grid"><label class="field">菜单编码<input v-model="menuForm.resourcesCode" placeholder="例如 production_manage" autocomplete="off" /></label><label class="field">菜单名称<input v-model="menuForm.resourcesName" placeholder="例如 生产管理" autocomplete="off" /></label><label class="field">展示别名<input v-model="menuForm.resourcesDisplayName" placeholder="留空跟随菜单名称" autocomplete="off" /></label><label class="field">排序<input v-model.number="menuForm.sort" type="number" min="0" step="1" /></label></div>
          <label class="field">菜单路由<input v-model="menuForm.resourcesUri" placeholder="/production/manage" autocomplete="off" /></label><label class="field">备注<textarea v-model="menuForm.resourcesRemark" rows="2" placeholder="可选" /></label>
          <div class="form-footer"><span>先加入清单，最后统一提交</span><button class="btn btn-primary" type="submit" :disabled="busy"><span class="material-icons">add</span>加入菜单</button></div>
        </form>
        <form v-else class="resource-form" @submit.prevent="addOperationToRequirement">
          <label class="field">父级菜单<select v-model="operationParentRef" :disabled="!hasMenus"><option value="">请选择菜单</option><option v-for="option in operationParentOptions" :key="option.value" :value="option.value">{{ option.label }}</option></select></label>
          <div class="form-grid"><label class="field">操作编码<input v-model="operationForm.resourcesCode" placeholder="例如 production_query" autocomplete="off" /></label><label class="field">操作名称<input v-model="operationForm.resourcesName" placeholder="例如 查询" autocomplete="off" /></label><label class="field">展示别名<input v-model="operationForm.resourcesDisplayName" placeholder="留空跟随操作名称" autocomplete="off" /></label><label class="field">操作类型<select v-model="operationForm.operateType"><option v-for="option in operationTypeOptions" :key="option.value" :value="option.value">{{ option.label }} · {{ option.value }}</option></select></label></div>
          <label class="field">操作 URL<input v-model="operationForm.resourcesUri" placeholder="/production/task/page" autocomplete="off" /></label><label class="field">备注<textarea v-model="operationForm.resourcesRemark" rows="2" placeholder="可选" /></label>
          <div class="form-footer"><span>操作会在父级菜单创建完成后提交</span><button class="btn btn-primary" type="submit" :disabled="busy || !hasMenus"><span class="material-icons">add</span>加入操作</button></div>
        </form>

        <div v-if="draftItems.length" class="draft-list"><div v-for="item in draftItems" :key="item.draftId" class="draft-row"><div class="draft-main"><span class="type-pill" :class="item.kind === 'menu' ? 'type-1' : 'type-2'">{{ item.kind === 'menu' ? '菜单' : '操作' }}</span><strong>{{ item.resourcesName || item.resourcesCode }}</strong><code>{{ item.resourcesUri }}</code><small>父级 {{ draftParentLabel(item.parentRef) }}</small></div><button class="btn btn-ghost remove-button" :disabled="busy" @click="removeDraft(item.draftId)">移除</button></div></div>
        <div v-else class="draft-empty"><span class="material-icons">inventory_2</span><p>需求清单还是空的</p><small>从上方加入菜单和操作后，可以导出或一键提交。</small></div>

        <div v-if="draftItems.length" class="submit-bar"><span>提交会先创建菜单，再创建操作，共 {{ draftItems.length }} 条资源</span><button class="btn btn-primary" :disabled="busy" @click="submitRequirement"><span class="material-icons">publish</span>{{ loading === 'submit' ? '提交中…' : '一键提交需求' }}</button></div>
        <div v-if="preview" class="preview-box"><div class="preview-heading"><div><h3>需求包摘要</h3><p>不包含访问令牌和操作人 ID，可安全交接。</p></div><button class="btn btn-ghost" @click="copyPreview"><span class="material-icons">content_copy</span>复制摘要</button></div><pre>{{ preview }}</pre></div>
      </section>
    </div>
    <p class="resource-footnote">旧后台的 Excel 菜单导入和操作导入仍可使用。本页面的需求包是一份 JSON 文件，导入后通过现有 `resource/batchAdd` 接口一次提交整个需求。</p>
  </section>
</template>

<style scoped>
.resource-tool { min-height: 100%; height: auto; overflow: auto; padding: 28px; display: flex; flex-direction: column; gap: 16px; }
.resource-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 18px; }
h1 { margin: 0 0 8px; font-size: 24px; letter-spacing: -0.02em; }
.resource-header p, .panel-heading p { margin: 0; color: var(--text-muted); font-size: 12px; line-height: 1.6; }
.resource-badge { display: inline-flex; align-items: center; gap: 7px; padding: 8px 12px; border-radius: 18px; border: 1px solid rgba(214,186,255,.2); color: var(--accent-primary); background: rgba(214,186,255,.08); font-size: 12px; white-space: nowrap; }
.resource-badge .material-icons { font-size: 16px; }
.resource-panel { flex-shrink: 0; background: var(--bg-secondary); border: 1px solid var(--border-default); border-radius: 12px; overflow: hidden; }
.panel-heading { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 15px 18px; border-bottom: 1px solid var(--border-subtle); }
.panel-heading.compact { padding: 14px 16px; }
.heading-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 7px; }
h2 { display: flex; align-items: center; gap: 8px; margin: 0 0 4px; font-size: 14px; }
h2 .material-icons { color: var(--accent-primary); font-size: 19px; }
.count-badge { color: var(--accent-secondary); font-size: 11px; font-weight: 400; }
.connection-panel { padding-bottom: 16px; }
.connection-grid, .requirement-meta { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; padding: 16px 18px 0; }
.requirement-meta { grid-template-columns: 1fr 2fr; padding: 16px 18px; }
.auth-toolbar { display: flex; align-items: center; gap: 12px; margin: 14px 18px 0; padding: 10px 12px; border: 1px solid var(--border-subtle); border-radius: 8px; background: rgba(255,255,255,.025); }
.remember-login { display: inline-flex; align-items: center; gap: 7px; color: var(--text-secondary); font-size: 11px; white-space: nowrap; }
.remember-login input { width: 14px; height: 14px; accent-color: var(--accent-primary); }
.auth-status { color: var(--text-muted); font-size: 11px; }
.auth-authenticated { color: #b2ecc1; }
.auth-failed { color: #ffb4ab; }
.auth-actions { display: flex; gap: 7px; margin-left: auto; }
.ai-bridge { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0 18px 16px; padding: 10px 12px; border: 1px solid rgba(173,198,255,.18); border-radius: 8px; background: rgba(173,198,255,.05); }
.ai-bridge strong { display: flex; align-items: center; gap: 6px; color: var(--text-primary); font-size: 12px; }
.ai-bridge strong .material-icons { color: var(--accent-secondary); font-size: 17px; }
.ai-bridge p { margin: 4px 0 0; color: var(--text-muted); font-size: 11px; line-height: 1.6; }
.field { display: flex; flex-direction: column; gap: 6px; min-width: 0; color: var(--text-secondary); font-size: 12px; }
.field-wide { grid-column: span 2; }
input, select, textarea { width: 100%; border: 1px solid var(--border-default); border-radius: 7px; background: var(--bg-elevated); color: var(--text-primary); padding: 9px 10px; font: inherit; outline: none; }
textarea { resize: vertical; min-height: 58px; line-height: 1.6; }
input::placeholder, textarea::placeholder { color: var(--text-disabled); }
input:focus, select:focus, textarea:focus { border-color: rgba(214,186,255,.6); box-shadow: 0 0 0 2px rgba(214,186,255,.12); }
.btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; border: 1px solid transparent; border-radius: 8px; padding: 8px 12px; cursor: pointer; background: rgba(255,255,255,.08); color: var(--text-primary); font: inherit; font-size: 12px; white-space: nowrap; }
.btn:hover { background: rgba(255,255,255,.13); }
.btn:disabled { opacity: .45; cursor: not-allowed; }
.btn-primary { background: var(--accent-primary); color: #430089; font-weight: 600; }
.btn-primary:hover { opacity: .9; background: var(--accent-primary); }
.btn-ghost { border-color: var(--border-default); background: transparent; color: var(--text-secondary); }
.btn .material-icons { font-size: 16px; }
.file-input { display: none; }
.resource-message { margin: 0; padding: 10px 14px; border-radius: 8px; font-size: 12px; line-height: 1.6; }
.resource-message ul { margin: 5px 0 0; padding-left: 18px; }
.resource-error { border: 1px solid rgba(255,180,171,.25); background: rgba(255,180,171,.06); color: #ffb4ab; }
.resource-success { border: 1px solid rgba(178,236,193,.22); background: rgba(178,236,193,.06); color: #b2ecc1; }
.resource-layout { flex-shrink: 0; display: grid; grid-template-columns: minmax(300px, .9fr) minmax(480px, 1.35fr); gap: 16px; align-items: start; min-height: 470px; }
.tree-panel, .editor-panel { min-height: 470px; }
.search-field { padding: 14px 16px 4px; }
.tree-list { padding: 8px 10px 16px; max-height: 520px; overflow: auto; }
.tree-row { display: grid; grid-template-columns: minmax(160px, 1fr) 52px minmax(100px, .8fr); gap: 8px; align-items: center; min-height: 38px; border-bottom: 1px solid rgba(255,255,255,.035); color: var(--text-secondary); font-size: 12px; }
.tree-row code { overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; font: 11px/1.4 'SFMono-Regular', Consolas, monospace; }
.tree-name { display: flex; align-items: center; gap: 3px; min-width: 0; color: var(--text-primary); }
.tree-name > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.tree-arrow { width: 16px; color: var(--text-disabled); font-size: 16px; }
.type-pill { display: inline-flex; justify-content: center; padding: 3px 5px; border-radius: 5px; font-size: 10px; }
.type-1 { color: #d6baff; background: rgba(214,186,255,.12); }
.type-2 { color: #adc6ff; background: rgba(173,198,255,.12); }
.type-3 { color: #f3cc8c; background: rgba(243,204,140,.12); }
.type-4 { color: #b2ecc1; background: rgba(178,236,193,.12); }
.empty-state, .draft-empty { min-height: 280px; display: flex; align-items: center; justify-content: center; flex-direction: column; gap: 8px; padding: 24px; color: var(--text-muted); text-align: center; }
.empty-state .material-icons, .draft-empty .material-icons { font-size: 42px; opacity: .45; }
.empty-state p, .draft-empty p { margin: 0; color: var(--text-secondary); font-size: 13px; }
.empty-state small, .draft-empty small { font-size: 11px; line-height: 1.6; }
.tab-switch { display: flex; gap: 4px; padding: 12px 16px 0; }
.tab-button { display: inline-flex; align-items: center; gap: 6px; border: 1px solid transparent; border-radius: 7px 7px 0 0; padding: 8px 12px; background: transparent; color: var(--text-muted); cursor: pointer; font: inherit; font-size: 12px; }
.tab-button.active { color: var(--accent-primary); background: rgba(214,186,255,.08); border-color: rgba(214,186,255,.2); }
.tab-button .material-icons { font-size: 16px; }
.resource-form { display: flex; flex-direction: column; gap: 12px; padding: 16px; }
.form-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.form-footer, .submit-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 4px; color: var(--text-muted); font-size: 11px; }
.draft-list { padding: 0 16px 12px; display: flex; flex-direction: column; gap: 7px; }
.draft-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 10px; border: 1px solid var(--border-subtle); border-radius: 8px; background: rgba(255,255,255,.025); }
.draft-main { display: grid; grid-template-columns: 42px minmax(100px, .8fr) minmax(90px, 1fr); align-items: center; gap: 7px; min-width: 0; font-size: 12px; }
.draft-main strong { overflow: hidden; color: var(--text-primary); text-overflow: ellipsis; white-space: nowrap; }
.draft-main code { overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; font: 11px 'SFMono-Regular', Consolas, monospace; }
.draft-main small { grid-column: 2 / -1; overflow: hidden; color: var(--text-muted); text-overflow: ellipsis; white-space: nowrap; }
.remove-button { padding: 5px 8px; }
.submit-bar { margin: 0 16px 16px; padding: 12px; border: 1px solid rgba(214,186,255,.18); border-radius: 8px; background: rgba(214,186,255,.06); }
.preview-box { margin: 0 16px 16px; border: 1px solid var(--border-default); border-radius: 8px; background: rgba(255,255,255,.025); overflow: hidden; }
.preview-heading { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 10px 12px; border-bottom: 1px solid var(--border-subtle); }
.preview-heading h3 { margin: 0 0 3px; font-size: 12px; color: var(--text-primary); }
.preview-heading p { margin: 0; color: var(--text-muted); font-size: 10px; }
.preview-box pre { margin: 0; padding: 12px; max-height: 230px; overflow: auto; color: #c9deb4; font: 11px/1.7 'SFMono-Regular', Consolas, monospace; white-space: pre-wrap; }
.resource-footnote { margin: 0; color: var(--text-muted); font-size: 11px; line-height: 1.6; }
@media (max-width: 1100px) { .connection-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } .resource-layout { grid-template-columns: 1fr; } .tree-panel, .editor-panel { min-height: 0; } }
@media (max-width: 680px) { .resource-tool { padding: 18px; } .resource-header, .panel-heading { align-items: flex-start; flex-direction: column; } .heading-actions { justify-content: flex-start; } .connection-grid, .requirement-meta, .form-grid { grid-template-columns: 1fr; } .field-wide { grid-column: span 1; } .auth-toolbar { align-items: flex-start; flex-direction: column; } .auth-actions { margin-left: 0; } .form-footer, .submit-bar { align-items: flex-start; flex-direction: column; } .draft-main { grid-template-columns: 42px minmax(100px, 1fr); } .draft-main code { grid-column: 2; } }
</style>
