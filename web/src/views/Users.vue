<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">用户管理</h1>
        <p class="page-sub">
          {{ auth.isSuper
            ? '创建账号、调整角色与部门。新账号首次登录必须修改密码。'
            : '只读查看本部门及下级部门的用户。' }}
        </p>
      </div>
      <el-button v-if="auth.isSuper" type="primary" :icon="Plus" @click="openCreate">
        新增用户
      </el-button>
    </div>

    <div class="toolbar">
      <el-input
        v-model="filters.keyword"
        placeholder="搜索用户名 / 姓名"
        clearable
        style="width: 220px"
        @keyup.enter="search"
        @clear="search"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <DeptTreeSelect v-model="filters.dept_id" width="170px" />
      <el-select v-model="filters.role" placeholder="全部角色" clearable style="width: 130px">
        <el-option
          v-for="(label, value) in ROLE_LABELS"
          :key="value"
          :label="label"
          :value="value"
        />
      </el-select>
      <el-select v-model="filters.status" placeholder="全部状态" clearable style="width: 120px">
        <el-option label="启用" :value="1" />
        <el-option label="禁用" :value="0" />
      </el-select>
      <el-button type="primary" plain @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
    </div>

    <el-card shadow="never">
      <el-table v-loading="loading" :data="rows" row-key="id">
        <el-table-column prop="username" label="用户名" width="140" />
        <el-table-column prop="name" label="姓名" width="110" />
        <el-table-column prop="phone" label="手机号" width="130">
          <template #default="{ row }">{{ row.phone || '-' }}</template>
        </el-table-column>
        <el-table-column prop="dept_name" label="部门" min-width="130">
          <template #default="{ row }">{{ row.dept_name || '全单位' }}</template>
        </el-table-column>
        <el-table-column label="角色" width="120">
          <template #default="{ row }">
            <el-tag :type="roleType(row.role)" size="small" effect="light">
              {{ ROLE_LABELS[row.role] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="状态" width="90">
          <template #default="{ row }">
            <el-tag :type="row.status ? 'success' : 'info'" size="small" effect="plain">
              {{ row.status ? '启用' : '禁用' }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="上次登录" width="150">
          <template #default="{ row }">{{ formatDateTime(row.last_login_at) }}</template>
        </el-table-column>
        <el-table-column v-if="auth.isSuper" label="操作" width="210" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button link type="warning" @click="resetPassword(row)">重置密码</el-button>
            <el-button
              link
              :type="row.status ? 'danger' : 'success'"
              :disabled="row.id === auth.user?.id"
              @click="toggleStatus(row)"
            >
              {{ row.status ? '禁用' : '启用' }}
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="没有找到用户" :image-size="70" />
        </template>
      </el-table>

      <el-pagination
        v-model:current-page="filters.page"
        v-model:page-size="filters.pageSize"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next"
        @size-change="load"
        @current-change="load"
      />
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId ? '编辑用户' : '新增用户'"
      width="540px"
      :close-on-click-modal="false"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="92px">
        <el-form-item label="用户名" prop="username">
          <el-input v-model="form.username" :disabled="Boolean(editingId)" maxlength="50" />
        </el-form-item>
        <el-form-item label="姓名" prop="name">
          <el-input v-model="form.name" maxlength="50" />
        </el-form-item>
        <el-form-item label="手机号">
          <el-input v-model="form.phone" maxlength="30" placeholder="选填" />
        </el-form-item>
        <el-form-item label="角色" prop="role">
          <el-select v-model="form.role" style="width: 100%">
            <el-option
              v-for="(label, value) in ROLE_LABELS"
              :key="value"
              :label="label"
              :value="value"
            />
          </el-select>
        </el-form-item>
        <el-form-item label="所属部门" :required="form.role !== 'SUPER_ADMIN'">
          <DeptTreeSelect
            v-model="form.dept_id"
            width="100%"
            :placeholder="form.role === 'SUPER_ADMIN' ? '超级管理员可不选' : '请选择部门'"
          />
        </el-form-item>
        <el-form-item label="状态">
          <el-radio-group v-model="form.status">
            <el-radio :value="1">启用</el-radio>
            <el-radio :value="0">禁用</el-radio>
          </el-radio-group>
        </el-form-item>
        <el-form-item v-if="!editingId" label="初始密码">
          <el-input
            v-model="form.password"
            type="password"
            show-password
            placeholder="留空则自动生成并显示一次"
          />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog v-model="passwordVisible" title="临时密码" width="440px">
      <p class="password-tip">
        请把下面的临时密码交给用户。首次登录后系统会强制要求修改密码，此密码只显示一次。
      </p>
      <el-input v-model="tempPassword" readonly>
        <template #append>
          <el-button @click="copyPassword">复制</el-button>
        </template>
      </el-input>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Search } from '@element-plus/icons-vue';
import DeptTreeSelect from '../components/DeptTreeSelect.vue';
import { userApi } from '../api/index.js';
import { useAuthStore } from '../stores/auth.js';
import { useMetaStore } from '../stores/meta.js';
import { ROLE_LABELS, formatDateTime } from '../utils/format.js';

const auth = useAuthStore();
const meta = useMetaStore();

const loading = ref(false);
const rows = ref([]);
const total = ref(0);
const dialogVisible = ref(false);
const passwordVisible = ref(false);
const tempPassword = ref('');
const editingId = ref(null);
const submitting = ref(false);
const formRef = ref(null);

const filters = reactive({
  keyword: '',
  dept_id: null,
  role: null,
  status: null,
  page: 1,
  pageSize: 20,
});

const form = reactive({
  username: '',
  name: '',
  phone: '',
  dept_id: null,
  role: 'USER',
  status: 1,
  password: '',
});

const rules = {
  username: [
    { required: true, message: '请输入用户名', trigger: 'blur' },
    {
      pattern: /^[A-Za-z0-9_.-]{3,50}$/,
      message: '3-50 位，只能包含字母、数字、下划线、点或短横线',
      trigger: 'blur',
    },
  ],
  name: [{ required: true, message: '请输入姓名', trigger: 'blur' }],
  role: [{ required: true, message: '请选择角色', trigger: 'change' }],
};

function roleType(role) {
  if (role === 'SUPER_ADMIN') return 'warning';
  if (role === 'DEPT_ADMIN') return 'info';
  return 'info';
}

function buildParams() {
  const params = { page: filters.page, pageSize: filters.pageSize };
  if (filters.keyword.trim()) params.keyword = filters.keyword.trim();
  if (filters.dept_id) params.dept_id = filters.dept_id;
  if (filters.role) params.role = filters.role;
  if (filters.status !== null && filters.status !== '') params.status = filters.status;
  return params;
}

async function load() {
  loading.value = true;
  try {
    const data = await userApi.list(buildParams());
    rows.value = data.items;
    total.value = data.total;
  } catch (error) {
    ElMessage.error(error.message || '用户列表加载失败');
  } finally {
    loading.value = false;
  }
}

function search() {
  filters.page = 1;
  load();
}

function resetFilters() {
  filters.keyword = '';
  filters.dept_id = null;
  filters.role = null;
  filters.status = null;
  filters.page = 1;
  load();
}

function openCreate() {
  editingId.value = null;
  Object.assign(form, {
    username: '',
    name: '',
    phone: '',
    dept_id: null,
    role: 'USER',
    status: 1,
    password: '',
  });
  dialogVisible.value = true;
}

function openEdit(row) {
  editingId.value = row.id;
  Object.assign(form, {
    username: row.username,
    name: row.name,
    phone: row.phone ?? '',
    dept_id: row.dept_id ?? null,
    role: row.role,
    status: row.status,
    password: '',
  });
  dialogVisible.value = true;
}

async function submit() {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  if (form.role !== 'SUPER_ADMIN' && !form.dept_id) {
    ElMessage.warning('部门管理员和普通用户必须选择部门');
    return;
  }

  submitting.value = true;
  try {
    if (editingId.value) {
      await userApi.update(editingId.value, {
        name: form.name.trim(),
        phone: form.phone?.trim() || null,
        dept_id: form.dept_id || null,
        role: form.role,
        status: Number(form.status),
      });
      ElMessage.success('用户已更新');
    } else {
      const payload = {
        username: form.username.trim(),
        name: form.name.trim(),
        phone: form.phone?.trim() || null,
        dept_id: form.dept_id || null,
        role: form.role,
        status: Number(form.status),
      };
      if (form.password) payload.password = form.password;
      const result = await userApi.create(payload);
      if (result.tempPassword) {
        tempPassword.value = result.tempPassword;
        passwordVisible.value = true;
      }
      ElMessage.success('用户已创建');
    }
    dialogVisible.value = false;
    await load();
  } catch (error) {
    ElMessage.error(error.message || '保存失败');
  } finally {
    submitting.value = false;
  }
}

async function resetPassword(row) {
  try {
    await ElMessageBox.confirm(
      `确定重置用户「${row.name}」的密码吗？重置后该用户必须重新登录并修改密码。`,
      '重置密码',
      { type: 'warning', confirmButtonText: '重置', cancelButtonText: '取消' },
    );
    const result = await userApi.resetPassword(row.id);
    tempPassword.value = result.tempPassword;
    passwordVisible.value = true;
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error.message || '重置失败');
    }
  }
}

async function toggleStatus(row) {
  const nextStatus = row.status ? 0 : 1;
  try {
    await ElMessageBox.confirm(
      `确定${nextStatus ? '启用' : '禁用'}用户「${row.name}」吗？`,
      `${nextStatus ? '启用' : '禁用'}用户`,
      { type: 'warning', confirmButtonText: '确定', cancelButtonText: '取消' },
    );
    await userApi.update(row.id, {
      name: row.name,
      phone: row.phone || null,
      dept_id: row.dept_id || null,
      role: row.role,
      status: nextStatus,
    });
    ElMessage.success(nextStatus ? '用户已启用' : '用户已禁用');
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error.message || '操作失败');
    }
  }
}

async function copyPassword() {
  try {
    await navigator.clipboard.writeText(tempPassword.value);
    ElMessage.success('临时密码已复制');
  } catch {
    ElMessage.warning('复制失败，请手动选择文本复制');
  }
}

onMounted(async () => {
  await meta.loadDepartments().catch(() => {});
  load();
});
</script>

<style scoped>
.password-tip {
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.7;
  margin-bottom: 14px;
}
</style>
