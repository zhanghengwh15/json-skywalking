import { createRouter, createWebHistory, Router } from 'vue-router'

const routes = [
  {
    path: '/http-test-server',
    name: 'HttpTestServer',
    component: () => import('../views/HttpTestServer.vue')
  },
  {
    path: '/http-test-logs',
    name: 'HttpTestLogs',
    component: () => import('../views/HttpTestLogs.vue')
  },
  {
    path: '/json-parser',
    name: 'JsonParser',
    component: () => import('../views/JsonParser.vue')
  },
  {
    path: '/sql-parser',
    name: 'SqlParser',
    component: () => import('../views/SqlParser.vue')
  },
  {
    path: '/http-parser',
    name: 'HttpParser',
    component: () => import('../views/HttpParser.vue')
  },
  {
    path: '/curl-formatter',
    name: 'CurlFormatter',
    component: () => import('../views/CurlFormatter.vue')
  },
  {
    path: '/basic-auth',
    name: 'BasicAuth',
    component: () => import('../views/BasicAuth.vue')
  },
  {
    path: '/cookie-bridge',
    name: 'CookieBridge',
    component: () => import('../views/CookieBridge.vue')
  },
  {
    path: '/task-branch-group',
    name: 'TaskBranchGroup',
    component: () => import('../views/TaskBranchGroup.vue')
  },
  {
    path: '/resource-menu',
    name: 'ResourceMenuAssistant',
    component: () => import('../views/ResourceMenuAssistant.vue')
  },
  {
    path: '/timestamp-converter',
    name: 'TimestampConverter',
    component: () => import('../views/TimestampConverter.vue')
  },
  {
    path: '/:catchAll(.*)',
    redirect: '/json-parser'
  }
]

const router: Router = createRouter({
  history: createWebHistory(),
  routes
})

export default router
