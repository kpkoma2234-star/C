<template>
  <div class="layout">
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-mark">资</span>
        <span>固定资产管理</span>
      </div>

      <el-menu
        :default-active="activeMenu"
        class="sidebar-menu"
        router
        :collapse="false"
      >
        <el-menu-item
          v-for="item in menuItems"
          :key="item.path"
          :index="item.path"
          :title="item.label"
        >
          <el-icon><component :is="item.icon" /></el-icon>
          <span>{{ item.label }}</span>
        </el-menu-item>
      </el-menu>

      <div class="sidebar-foot">
        <div>{{ auth.displayRole }}</div>
        <div>{{ auth.user?.dept_name || '全单位' }}</div>
      </div>
    </aside>

    <div class="main-shell">
      <header class="topbar">
        <div class="topbar-title">{{ route.meta.title || '工作台' }}</div>
        <div class="topbar-actions">
          <ThemeToggle />
          <el-dropdown trigger="click" @command="handleCommand">
            <div class="topbar-user">
              <span class="avatar">{{ avatarText }}</span>
              <div class="user-meta">
                <span class="user-name">{{ auth.user?.name }}</span>
                <span class="user-role">{{ auth.displayRole }}</span>
              </div>
              <el-icon><ArrowDown /></el-icon>
            </div>
            <template #dropdown>
              <el-dropdown-menu>
                <el-dropdown-item command="profile">个人中心</el-dropdown-item>
                <el-dropdown-item command="logout" divided>退出登录</el-dropdown-item>
              </el-dropdown-menu>
            </template>
          </el-dropdown>
        </div>
      </header>

      <main class="content">
        <router-view />
      </main>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth.js';
import { useMetaStore } from '../stores/meta.js';
import ThemeToggle from '../components/ThemeToggle.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const meta = useMetaStore();

const avatarText = computed(() => (auth.user?.name || '?').slice(0, 1));

const menuItems = computed(() => {
  const items = [
    { path: '/dashboard', label: '工作台', icon: 'Odometer' },
    { path: '/assets', label: '资产台账', icon: 'Box' },
  ];
  if (auth.canEdit) {
    items.push({ path: '/import', label: '数据导入', icon: 'Upload' });
  }
  items.push({ path: '/stocktakes', label: '资产盘点', icon: 'Checked' });
  if (auth.isSuper) {
    items.push({ path: '/categories', label: '分类管理', icon: 'Collection' });
    items.push({ path: '/departments', label: '部门管理', icon: 'OfficeBuilding' });
  }
  if (auth.canEdit) {
    items.push({ path: '/users', label: '用户管理', icon: 'User' });
  }
  return items;
});

const activeMenu = computed(() => {
  if (route.path.startsWith('/stocktakes')) return '/stocktakes';
  if (route.path.startsWith('/assets')) return '/assets';
  return route.path;
});

async function handleCommand(command) {
  if (command === 'profile') {
    router.push('/profile');
    return;
  }
  if (command === 'logout') {
    await auth.logout();
    meta.reset();
    router.replace('/login');
  }
}

onMounted(() => {
  meta.ensureLoaded().catch((error) => {
    ElMessage.error(error.message || '基础数据加载失败');
  });
});
</script>

<style scoped>
.user-meta {
  display: flex;
  flex-direction: column;
  line-height: 1.25;
}

.user-name {
  font-size: 13px;
  color: var(--text-1);
  font-weight: 600;
}

.user-role {
  font-size: 11px;
  color: var(--text-4);
}

@media (max-width: 900px) {
  .user-meta {
    display: none;
  }
}
</style>
