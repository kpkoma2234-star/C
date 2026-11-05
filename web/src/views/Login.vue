<template>
  <div class="login-page">
    <section class="login-brand">
      <div>
        <div class="brand-pill">
          <span class="brand-mark">资</span>
          <span>固定资产管理平台</span>
        </div>
        <h1>把每一件资产，<br />都放在<span class="accent">看得见</span>的地方。</h1>
        <p class="lead">
          面向单位内部的分部门资产台账。统一编号、责任到人、扫码可查，
          让盘点从翻表格变成点几下的事。
        </p>
        <div class="login-points">
          <div class="login-point">
            <span class="dot" />
            <span>部门数据隔离，各自只看自己的一亩三分地</span>
          </div>
          <div class="login-point">
            <span class="dot" />
            <span>Excel 批量导入、台账导出与二维码标签打印</span>
          </div>
          <div class="login-point">
            <span class="dot" />
            <span>按部门发起盘点，自动汇总盘盈盘亏</span>
          </div>
        </div>
      </div>
      <div class="login-foot">内部系统 · 账号由管理员统一创建</div>
    </section>

    <section class="login-main">
      <div class="login-card">
        <h2>登录</h2>
        <p class="sub">请输入管理员分配的用户名和密码</p>

        <el-alert
          v-if="errorMessage"
          :title="errorMessage"
          type="error"
          :closable="false"
          show-icon
          class="login-alert"
        />

        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-position="top"
          @submit.prevent="submit"
        >
          <el-form-item label="用户名" prop="username">
            <el-input
              v-model="form.username"
              size="large"
              placeholder="请输入用户名"
              autocomplete="username"
            >
              <template #prefix>
                <el-icon><User /></el-icon>
              </template>
            </el-input>
          </el-form-item>
          <el-form-item label="密码" prop="password">
            <el-input
              v-model="form.password"
              type="password"
              size="large"
              show-password
              placeholder="请输入密码"
              autocomplete="current-password"
              @keyup.enter="submit"
            >
              <template #prefix>
                <el-icon><Lock /></el-icon>
              </template>
            </el-input>
          </el-form-item>
          <el-button
            type="primary"
            size="large"
            class="login-submit"
            :loading="loading"
            @click="submit"
          >
            登录
          </el-button>
        </el-form>

        <p class="login-extra">
          首次登录需要使用管理员提供的初始密码，并立即修改密码。<br />
          忘记密码请联系系统管理员重置。
        </p>
      </div>
    </section>

    <div class="login-theme-toggle">
      <ThemeToggle />
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { useAuthStore } from '../stores/auth.js';
import ThemeToggle from '../components/ThemeToggle.vue';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const formRef = ref(null);
const loading = ref(false);
const errorMessage = ref('');

const form = reactive({ username: '', password: '' });

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
};

function safeRedirect() {
  const redirect = route.query.redirect;
  if (typeof redirect === 'string' && redirect.startsWith('/') && !redirect.startsWith('//')) {
    return redirect;
  }
  return '/dashboard';
}

async function submit() {
  errorMessage.value = '';
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  loading.value = true;
  try {
    const user = await auth.login({
      username: form.username.trim(),
      password: form.password,
    });
    if (user.must_change_password) {
      ElMessage.warning('首次登录请先修改密码');
      router.replace('/profile');
      return;
    }
    router.replace(safeRedirect());
  } catch (error) {
    errorMessage.value = error.message || '登录失败';
  } finally {
    loading.value = false;
  }
}
</script>

<style scoped>
.brand-pill {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  font-size: 12px;
  color: var(--text-3);
  margin-bottom: 44px;
  padding: 8px 14px;
  border-radius: 999px;
  background: linear-gradient(
      180deg,
      var(--control-highlight),
      transparent 55%
    ),
    var(--control-bg);
  border: 1px solid var(--control-border);
  -webkit-backdrop-filter: blur(8px) saturate(160%);
  backdrop-filter: blur(8px) saturate(160%);
  box-shadow: var(--btn-shadow);
  position: relative;
  z-index: 1;
}

.brand-pill .brand-mark {
  width: 26px;
  height: 26px;
  border-radius: 9px;
  font-size: 12px;
}

.login-alert {
  margin-bottom: 16px;
}

.login-submit {
  width: 100%;
  margin-top: 4px;
  background: var(--cta-bg) !important;
  border-color: var(--cta-border) !important;
  color: var(--cta-text) !important;
  box-shadow: var(--cta-shadow) !important;
}

.login-submit:hover {
  background: var(--cta-hover-bg) !important;
  border-color: var(--cta-hover-border) !important;
  color: var(--cta-text) !important;
}
</style>
