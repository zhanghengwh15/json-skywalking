import assert from 'node:assert/strict'
import { readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import ts from 'typescript'

const source = await readFile(new URL('../src/utils/resourceMenu.ts', import.meta.url), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext } }).outputText
const compiledPath = join(tmpdir(), `resource-menu-${process.pid}.mjs`)
await writeFile(compiledPath, compiled)
const resourceMenu = await import(pathToFileURL(compiledPath).href)

const connection = {
  baseUrl: 'http://example.test/api///', token: 'secret-token', operateUserId: '10001',
  appType: 600, appKey: '', version: 'string01',
}

test('normalizes API base and validates connection without exposing token', () => {
  assert.equal(resourceMenu.normalizeApiBase(connection.baseUrl), 'http://example.test/api/')
  assert.deepEqual(resourceMenu.validateConnection({ ...connection, token: '' }), ['访问令牌不能为空。'])
})

test('flattens only menu nodes as parent options and preserves display hierarchy', () => {
  const tree = [{
    resourcesId: 1, resourcesType: 1, resourcesCode: 'root', resourcesName: '根菜单', resourcesUri: '/root',
    childResources: [{
      resourcesId: 2, resourcesType: 1, resourcesCode: 'child', resourcesName: '子菜单', resourcesUri: '/root/child',
      childResources: [{ resourcesId: 3, resourcesType: 2, resourcesCode: 'query', resourcesName: '查询', resourcesUri: '/api/query' }],
    }],
  }]
  assert.deepEqual(resourceMenu.flattenMenus(tree), [
    { resourcesId: 1, label: '根菜单', depth: 0, route: '/root' },
    { resourcesId: 2, label: '　子菜单', depth: 1, route: '/root/child' },
  ])
  assert.equal(resourceMenu.flattenResources(tree).length, 3)
})

test('builds menu and operation payloads with the backend resource contract', () => {
  const menu = resourceMenu.buildMenuResource(connection, {
    parentId: 0, resourcesCode: 'production', resourcesName: '生产管理', resourcesDisplayName: '',
    resourcesUri: '/production', sort: 10, resourcesRemark: 'demo',
  })
  assert.deepEqual(menu, {
    app: 'poit-management', appKey: '', version: 'string01', operateUserId: 10001, appType: 600,
    resourcesCode: 'production', resourcesType: 1, resourcesName: '生产管理', resourcesDisplayName: '生产管理',
    resourcesUri: '/production', pubType: 2, operateType: '', resourcesRemark: 'demo', sort: 10, pResourcesId: 0,
  })
  const operation = resourceMenu.buildOperationResource(connection, {
    parentId: 1, resourcesCode: 'production_query', resourcesName: '查询', resourcesDisplayName: '查询',
    operateType: 'query', resourcesUri: '/production/page', sort: 10, resourcesRemark: '',
  })
  assert.equal(operation.resourcesType, 2)
  assert.equal(operation.pResourcesId, 1)
  assert.equal(operation.operateType, 'query')
})

test('builds tree and batch requests with authorization headers', async () => {
  const calls = []
  const fetchStub = async (url, init) => {
    calls.push({ url, init })
    return { ok: true, status: 200, json: async () => ({ retCode: '0', data: [] }) }
  }
  await resourceMenu.fetchResourceTree(connection, fetchStub)
  await resourceMenu.addResource(connection, resourceMenu.buildMenuResource(connection, {
    parentId: 0, resourcesCode: 'demo', resourcesName: '示例', resourcesDisplayName: '',
    resourcesUri: '/demo', sort: 10, resourcesRemark: '',
  }), fetchStub)
  assert.equal(calls[0].url, 'http://example.test/api/resource/appType/tree')
  assert.equal(calls[1].url, 'http://example.test/api/resource/batchAdd')
  assert.equal(calls[1].init.method, 'POST')
  assert.equal(calls[1].init.headers.Authorization, 'secret-token')
  assert.equal(JSON.parse(calls[1].init.body)[0].resourcesType, 1)
})

test('reports backend business errors to the caller', async () => {
  const fetchStub = async () => ({ ok: true, status: 200, json: async () => ({ retCode: '100', retMsg: '重复编码' }) })
  await assert.rejects(() => resourceMenu.fetchResourceTree(connection, fetchStub), /重复编码/)
})

test('builds and parses an AI-safe requirement package without credentials', () => {
  const requirement = resourceMenu.buildRequirementPackage('生产任务', '菜单和操作', connection, [{
    draftId: 'menu-1', kind: 'menu', parentRef: 'root', resourcesCode: 'production', resourcesName: '生产管理',
    resourcesDisplayName: '', resourcesUri: '/production', sort: 10, resourcesRemark: '',
  }])
  const request = resourceMenu.buildAiDraftRequest(requirement)
  assert.equal(request.format, 'dev-tools-resource-requirement')
  assert.equal(request.resources[0].resourcesCode, 'production')
  assert.equal('token' in request, false)
  assert.equal('operateUserId' in request.connection, false)
  assert.equal(resourceMenu.parseRequirementPackage(request).resources.length, 1)
  assert.match(resourceMenu.AI_DRAFT_ENDPOINT, /127\.0\.0\.1:8765/)
})

test('batch add returns resource IDs for topological submission', async () => {
  const fetchStub = async (_url, init) => ({
    ok: true,
    status: 200,
    json: async () => ({ retCode: '0', data: JSON.parse(init.body).map((_item, index) => index + 10) }),
  })
  const resources = [resourceMenu.buildMenuResource(connection, {
    parentId: 0, resourcesCode: 'demo', resourcesName: '示例', resourcesDisplayName: '',
    resourcesUri: '/demo', sort: 10, resourcesRemark: '',
  })]
  assert.deepEqual(await resourceMenu.addResources(connection, resources, fetchStub), [10])
})
