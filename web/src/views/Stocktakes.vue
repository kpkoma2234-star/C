<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">资产盘点</h1>
        <p class="page-sub">
          按部门生成资产快照，逐项核对后自动汇总盘盈盘亏。进行中的任务会锁定相关资产的删除与调拨。
        </p>
      </div>
      <el-button v-if="auth.canEdit" type="primary" :icon="Plus" @click="openCreate">
        发起盘点
      </el-button>
    </div>

    <div class="toolbar">
      <el-input
        v-model="filters.keyword"
        placeholder="搜索盘点名称"
        clearable
        style="width: 240px"
        @keyup.enter="search"
        @clear="search"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-select v-model="filters.status" placeholder="全部状态" clearable style="width: 130px">
        <el-option
          v-for="(label, value) in TASK_STATUS_LABELS"
          :key="value"
          :label="label"
          :value="value"
        />
      </el-select>
      <el-button type="primary" plain @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
    </div>

    <el-card shadow="never">
      <el-table v-loading="loading" :data="rows" row-key="id">
        <el-table-column prop="name" label="盘点名称" min-width="180" />
        <el-table-column prop="dept_name" label="盘点部门" width="110" />
        <el-table-column label="状态" width="86">
          <template #default="{ row }">
            <el-tag :type="TASK_STATUS_TYPES[row.status]" size="small" effect="light">
              {{ TASK_STATUS_LABELS[row.status] }}
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="进度" min-width="160">
          <template #default="{ row }">
            <el-progress
              :percentage="progress(row)"
              :stroke-width="8"
              :color="progressColor(row)"
            />
            <span class="progress-text">{{ row.checked }} / {{ row.total }} 项</span>
          </template>
        </el-table-column>
        <el-table-column prop="creator_name" label="发起人" width="90" />
        <el-table-column label="开始时间" width="150">
          <template #default="{ row }">{{ formatDateTime(row.started_at) }}</template>
        </el-table-column>
        <el-table-column label="完成时间" width="150">
          <template #default="{ row }">{{ formatDateTime(row.finished_at) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="router.push(`/stocktakes/${row.id}`)">
              查看
            </el-button>
            <el-button
              v-if="auth.canEdit && row.status === 'ONGOING'"
              link
              type="danger"
              @click="remove(row)"
            >
              删除
            </el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="还没有盘点任务" :image-size="70" />
        </template>
      </el-table>

      <el-pagination
        v-model:current-page="filters.page"
        v-model:page-size="filters.pageSize"
        :total="total"
        :page-sizes="[10, 20, 50]"
        layout="total, sizes, prev, pager, next"
        @size-change="load"
        @current-change="load"
      />
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      title="发起盘点"
      width="500px"
      :close-on-click-modal="false"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="92px">
        <el-form-item label="盘点名称" prop="name">
          <el-input v-model="form.name" maxlength="100" placeholder="例如：2026 年度信息中心盘点" />
        </el-form-item>
        <el-form-item label="盘点部门" prop="dept_id">
          <DeptTreeSelect v-model="form.dept_id" width="100%" placeholder="请选择部门" />
        </el-form-item>
      </el-form>
      <el-alert
        type="info"
        :closable="false"
        show-icon
        title="创建时会按部门（含下级部门）的当前资产生成快照，之后新增的资产不会自动加入。"
      />
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">创建</el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Search } from '@element-plus/icons-vue';
import DeptTreeSelect from '../components/DeptTreeSelect.vue';
import { stocktakeApi } from '../api/index.js';
import { useAuthStore } from '../stores/auth.js';
import { useMetaStore } from '../stores/meta.js';
import { useThemeStore } from '../stores/theme.js';
import {
  TASK_STATUS_LABELS,
  TASK_STATUS_TYPES,
  formatDateTime,
} from '../utils/format.js';

const router = useRouter();
const auth = useAuthStore();
const meta = useMetaStore();
const theme = useThemeStore();

const loading = ref(false);
const rows = ref([]);
const total = ref(0);
const dialogVisible = ref(false);
const submitting = ref(false);
const formRef = ref(null);

const filters = reactive({
  keyword: '',
  status: null,
  page: 1,
  pageSize: 20,
});

const form = reactive({ name: '', dept_id: null });

const rules = {
  name: [{ required: true, message: '请输入盘点名称', trigger: 'blur' }],
  dept_id: [{ required: true, message: '请选择盘点部门', trigger: 'change' }],
};

function progress(row) {
  const totalCount = Number(row.total) || 0;
  if (!totalCount) return 0;
  return Math.min(100, Math.round((Number(row.checked) / totalCount) * 100));
}

function progressColor(row) {
  if (row.status === 'FINISHED') {
    return theme.isDark ? '#e4b863' : '#a8742a';
  }
  return theme.isDark ? '#7c9cc4' : '#264e7a';
}

function buildParams() {
  const params = { page: filters.page, pageSize: filters.pageSize };
  if (filters.keyword.trim()) params.keyword = filters.keyword.trim();
  if (filters.status) params.status = filters.status;
  return params;
}

async function load() {
  loading.value = true;
  try {
    const data = await stocktakeApi.list(buildParams());
    rows.value = data.items;
    total.value = data.total;
  } catch (error) {
    ElMessage.error(error.message || '盘点列表加载失败');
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
  filters.status = null;
  filters.page = 1;
  load();
}

function openCreate() {
  Object.assign(form, { name: '', dept_id: null });
  dialogVisible.value = true;
}

async function submit() {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  submitting.value = true;
  try {
    const data = await stocktakeApi.create({
      name: form.name.trim(),
      dept_id: form.dept_id,
    });
    ElMessage.success('盘点任务已创建');
    dialogVisible.value = false;
    router.push(`/stocktakes/${data.task.id}`);
  } catch (error) {
    ElMessage.error(error.message || '创建失败');
  } finally {
    submitting.value = false;
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除盘点任务「${row.name}」吗？已核对的结果会一并删除。`,
      '删除盘点',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    );
    await stocktakeApi.remove(row.id);
    ElMessage.success('盘点任务已删除');
    load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error.message || '删除失败');
    }
  }
}

onMounted(async () => {
  await meta.loadDepartments().catch(() => {});
  load();
});
</script>

<style scoped>
.progress-text {
  display: block;
  color: var(--text-4);
  font-size: 12px;
  margin-top: 3px;
  font-variant-numeric: tabular-nums;
}
</style>
