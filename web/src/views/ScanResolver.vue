<template>
  <div class="scan-page">
    <div class="scan-theme-toggle">
      <ThemeToggle />
    </div>
    <div class="scan-card glass-card">
      <div class="brand-mark large">资</div>
      <template v-if="error">
        <h1>无法打开资产</h1>
        <p class="scan-sub">{{ error }}</p>
        <div class="scan-actions">
          <el-button type="primary" @click="router.replace('/assets')">返回资产台账</el-button>
          <el-button @click="router.replace('/login')">重新登录</el-button>
        </div>
      </template>
      <template v-else>
        <h1>正在打开资产…</h1>
        <p class="scan-sub">正在校验你的权限并跳转详情</p>
        <el-progress :percentage="100" :indeterminate="true" :show-text="false" />
      </template>
    </div>
  </div>
</template>

<script setup>
import { onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { assetApi } from '../api/index.js';
import ThemeToggle from '../components/ThemeToggle.vue';

const route = useRoute();
const router = useRouter();
const error = ref('');

onMounted(async () => {
  try {
    const asset = await assetApi.scan(route.params.token);
    router.replace(`/assets/${asset.id}`);
  } catch (err) {
    error.value = err.message || '资产不存在或无权查看';
  }
});
</script>

<style scoped>
.scan-page {
  min-height: 100vh;
  display: grid;
  place-items: center;
  background: transparent;
  padding: 24px;
}

.scan-card {
  width: 100%;
  max-width: 420px;
  padding: 40px 34px;
  text-align: center;
  color: var(--text-1);
}

.scan-theme-toggle {
  position: fixed;
  top: 24px;
  right: 28px;
  z-index: 10;
}

.brand-mark {
  width: 30px;
  height: 30px;
  border-radius: 10px;
  background: var(--brand-mark-bg);
  border: 1px solid var(--brand-mark-border);
  display: grid;
  place-items: center;
  color: var(--brand-mark-text);
  font-weight: 700;
  box-shadow: inset 1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.55),
    inset -1.5px 1.5px 1px -1px rgba(255, 255, 255, 0.4);
}

.brand-mark.large {
  width: 52px;
  height: 52px;
  border-radius: 16px;
  font-size: 20px;
  margin: 0 auto 20px;
}

h1 {
  font-size: 19px;
  font-weight: 600;
  color: var(--text-1);
}

.scan-sub {
  color: var(--text-4);
  font-size: 13px;
  margin: 10px 0 22px;
  line-height: 1.7;
}

.scan-actions {
  display: flex;
  gap: 10px;
  justify-content: center;
}
</style>
