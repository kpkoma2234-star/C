import { createRouter, createWebHistory } from 'vue-router';
import { useAuthStore } from '../stores/auth.js';
import MainLayout from '../layouts/MainLayout.vue';
import Login from '../views/Login.vue';

const Dashboard = () => import('../views/Dashboard.vue');
const Assets = () => import('../views/Assets.vue');
const AssetDetail = () => import('../views/AssetDetail.vue');
const Import = () => import('../views/Import.vue');
const Categories = () => import('../views/Categories.vue');
const Departments = () => import('../views/Departments.vue');
const Users = () => import('../views/Users.vue');
const Stocktakes = () => import('../views/Stocktakes.vue');
const StocktakeDetail = () => import('../views/StocktakeDetail.vue');
const Profile = () => import('../views/Profile.vue');
const ScanResolver = () => import('../views/ScanResolver.vue');

const routes = [
  { path: '/login', component: Login, meta: { public: true, title: '登录' } },
  {
    path: '/',
    component: MainLayout,
    children: [
      { path: '', redirect: '/dashboard' },
      { path: 'dashboard', component: Dashboard, meta: { title: '工作台' } },
      { path: 'assets', component: Assets, meta: { title: '资产台账' } },
      { path: 'assets/:id', component: AssetDetail, meta: { title: '资产详情' } },
      {
        path: 'import',
        component: Import,
        meta: { title: '数据导入', roles: ['SUPER_ADMIN', 'DEPT_ADMIN'] },
      },
      {
        path: 'stocktakes',
        component: Stocktakes,
        meta: { title: '资产盘点' },
      },
      {
        path: 'stocktakes/:id',
        component: StocktakeDetail,
        meta: { title: '盘点详情' },
      },
      {
        path: 'categories',
        component: Categories,
        meta: { title: '分类管理', roles: ['SUPER_ADMIN'] },
      },
      {
        path: 'departments',
        component: Departments,
        meta: { title: '部门管理', roles: ['SUPER_ADMIN'] },
      },
      {
        path: 'users',
        component: Users,
        meta: { title: '用户管理', roles: ['SUPER_ADMIN', 'DEPT_ADMIN'] },
      },
      { path: 'profile', component: Profile, meta: { title: '个人中心' } },
    ],
  },
  { path: '/s/:token', component: ScanResolver, meta: { title: '扫码查看' } },
  { path: '/:pathMatch(.*)*', redirect: '/dashboard' },
];

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
});

router.beforeEach(async (to) => {
  const auth = useAuthStore();

  if (to.meta.public) {
    if (to.path === '/login' && auth.user) return '/dashboard';
    return true;
  }

  if (!auth.user) {
    try {
      await auth.fetchMe();
    } catch {
      return { path: '/login', query: { redirect: to.fullPath } };
    }
  }

  if (auth.user?.must_change_password && to.path !== '/profile') {
    return '/profile';
  }

  if (to.meta.roles && !to.meta.roles.includes(auth.user.role)) {
    return '/dashboard';
  }

  return true;
});

router.afterEach((to) => {
  document.title = to.meta.title
    ? `${to.meta.title} · 固定资产管理平台`
    : '固定资产管理平台';
});

export default router;
