<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">个人中心</h1>
        <p class="page-sub">查看账号信息并修改登录密码</p>
      </div>
    </div>

    <div class="profile-grid">
      <el-card shadow="never">
        <div class="chart-head">
          <div>
            <h3>账号信息</h3>
            <p>角色与部门由管理员维护</p>
          </div>
        </div>
        <el-descriptions :column="1" border>
          <el-descriptions-item label="用户名">{{ auth.user?.username }}</el-descriptions-item>
          <el-descriptions-item label="姓名">{{ auth.user?.name }}</el-descriptions-item>
          <el-descriptions-item label="角色">{{ auth.displayRole }}</el-descriptions-item>
          <el-descriptions-item label="部门">{{ auth.user?.dept_name || '全单位' }}</el-descriptions-item>
          <el-descriptions-item label="上次登录">
            {{ formatDateTime(auth.user?.last_login_at) }}
          </el-descriptions-item>
        </el-descriptions>
      </el-card>

      <el-card shadow="never">
        <div class="chart-head">
          <div>
            <h3>修改密码</h3>
            <p>至少 8 位，需同时包含字母和数字</p>
          </div>
        </div>

        <el-alert
          v-if="auth.user?.must_change_password"
          title="首次登录必须修改初始密码后才能使用系统"
          type="warning"
          :closable="false"
          show-icon
          class="force-alert"
        />

        <el-form
          ref="formRef"
          :model="form"
          :rules="rules"
          label-position="top"
          @submit.prevent="submit"
        >
          <el-form-item label="当前密码" prop="currentPassword">
            <el-input
              v-model="form.currentPassword"
              type="password"
              show-password
              autocomplete="current-password"
              placeholder="请输入当前密码"
            />
          </el-form-item>
          <el-form-item label="新密码" prop="newPassword">
            <el-input
              v-model="form.newPassword"
              type="password"
              show-password
              autocomplete="new-password"
              placeholder="至少 8 位，含字母和数字"
            />
          </el-form-item>
          <el-form-item label="确认新密码" prop="confirmPassword">
            <el-input
              v-model="form.confirmPassword"
              type="password"
              show-password
              autocomplete="new-password"
              placeholder="再次输入新密码"
            />
          </el-form-item>
          <el-button type="primary" :loading="submitting" @click="submit">
            保存新密码
          </el-button>
        </el-form>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { authApi } from '../api/index.js';
import { useAuthStore } from '../stores/auth.js';
import { formatDateTime } from '../utils/format.js';

const auth = useAuthStore();
const router = useRouter();
const formRef = ref(null);
const submitting = ref(false);

const form = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
});

const rules = {
  currentPassword: [{ required: true, message: '请输入当前密码', trigger: 'blur' }],
  newPassword: [
    { required: true, message: '请输入新密码', trigger: 'blur' },
    { min: 8, message: '新密码至少 8 位', trigger: 'blur' },
    {
      pattern: /^(?=.*[A-Za-z])(?=.*\d).+$/,
      message: '新密码需同时包含字母和数字',
      trigger: 'blur',
    },
  ],
  confirmPassword: [
    { required: true, message: '请再次输入新密码', trigger: 'blur' },
    {
      validator: (_rule, value, callback) => {
        if (value !== form.newPassword) callback(new Error('两次输入的新密码不一致'));
        else callback();
      },
      trigger: 'blur',
    },
  ],
};

async function submit() {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  submitting.value = true;
  try {
    const forced = auth.user?.must_change_password;
    await authApi.changePassword({
      currentPassword: form.currentPassword,
      newPassword: form.newPassword,
    });
    if (auth.user) auth.user.must_change_password = false;
    ElMessage.success('密码已修改');
    form.currentPassword = '';
    form.newPassword = '';
    form.confirmPassword = '';
    formRef.value?.clearValidate();
    if (forced) router.replace('/dashboard');
  } catch (error) {
    ElMessage.error(error.message || '修改密码失败');
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.profile-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  gap: 16px;
  max-width: 980px;
}

.force-alert {
  margin-bottom: 16px;
}

@media (max-width: 900px) {
  .profile-grid {
    grid-template-columns: 1fr;
  }
}
</style>
