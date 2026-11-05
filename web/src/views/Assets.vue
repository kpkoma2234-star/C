<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">资产台账</h1>
        <p class="page-sub">
          {{ auth.canEdit ? '维护本单位固定资产，支持筛选、导出与标签打印。' : '查看本部门固定资产。' }}
        </p>
      </div>
      <div class="head-actions">
        <el-button v-if="auth.canEdit" :icon="Upload" @click="router.push('/import')">
          批量导入
        </el-button>
        <el-button v-if="auth.canEdit" :disabled="loading" @click="exportData">
          导出
        </el-button>
        <el-button v-if="auth.canEdit" type="primary" :icon="Plus" @click="openCreate">
          新增资产
        </el-button>
      </div>
    </div>

    <div class="toolbar">
      <el-input
        v-model="filters.keyword"
        placeholder="搜索编号 / 名称 / 规格"
        clearable
        style="width: 240px"
        @keyup.enter="search"
        @clear="search"
      >
        <template #prefix>
          <el-icon><Search /></el-icon>
        </template>
      </el-input>
      <DeptTreeSelect v-model="filters.dept_id" width="170px" />
      <el-select
        v-model="filters.category_id"
        placeholder="全部分类"
        clearable
        style="width: 140px"
      >
        <el-option
          v-for="category in meta.categories"
          :key="category.id"
          :label="category.name"
          :value="category.id"
        />
      </el-select>
      <el-select
        v-model="filters.status"
        placeholder="全部状态"
        clearable
        style="width: 120px"
      >
        <el-option
          v-for="(label, value) in STATUS_LABELS"
          :key="value"
          :label="label"
          :value="value"
        />
      </el-select>
      <el-button type="primary" plain @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
      <span v-if="auth.isSuper" class="deleted-switch">
        <el-switch v-model="filters.include_deleted" active-text="含已删除" @change="search" />
      </span>
      <span class="spacer" />
      <el-button :disabled="selectedRows.length === 0" @click="openLabels">
        <el-icon><Printer /></el-icon>
        <span>打印标签{{ selectedRows.length ? `（${selectedRows.length}）` : '' }}</span>
      </el-button>
    </div>

    <el-card shadow="never">
      <el-table
        v-loading="loading"
        :data="rows"
        row-key="id"
        size="default"
        @selection-change="handleSelection"
      >
        <el-table-column type="selection" width="40" :selectable="canSelect" />
        <el-table-column label="资产编号" width="128">
          <template #default="{ row }">
            <router-link :to="`/assets/${row.id}`" class="asset-link">
              {{ row.asset_no }}
            </router-link>
            <el-tag v-if="row.is_deleted" size="small" type="info" class="deleted-tag">
              已删除
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="资产名称" min-width="130" show-overflow-tooltip />
        <el-table-column prop="category_name" label="分类" width="86" />
        <el-table-column prop="dept_name" label="使用部门" width="100" show-overflow-tooltip />
        <el-table-column prop="location" label="存放地点" width="84" show-overflow-tooltip />
        <el-table-column prop="custodian_name" label="使用人" width="74" />
        <el-table-column label="状态" width="84">
          <template #default="{ row }">
            <StatusTag :status="row.status" />
          </template>
        </el-table-column>
        <el-table-column label="原值" width="112" align="right">
          <template #default="{ row }">
            <span class="money">{{ formatMoney(row.price) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="购入日期" width="104">
          <template #default="{ row }">{{ formatDate(row.purchase_date) }}</template>
        </el-table-column>
        <el-table-column label="操作" width="164" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="router.push(`/assets/${row.id}`)">
              查看
            </el-button>
            <template v-if="auth.canEdit && !row.is_deleted">
              <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            </template>
            <template v-if="auth.isSuper">
              <el-button
                v-if="row.is_deleted"
                link
                type="success"
                @click="restore(row)"
              >
                恢复
              </el-button>
              <el-button v-else link type="danger" @click="remove(row)">删除</el-button>
            </template>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="没有找到符合条件的资产" :image-size="80" />
        </template>
      </el-table>

      <el-pagination
        v-model:current-page="filters.page"
        v-model:page-size="filters.pageSize"
        :total="total"
        :page-sizes="[10, 20, 50, 100]"
        layout="total, sizes, prev, pager, next, jumper"
        @size-change="load"
        @current-change="load"
      />
    </el-card>

    <AssetForm
      v-model="formVisible"
      :asset="editing"
      :categories="meta.categories"
      @saved="load"
    />

    <QrLabelSheet v-model="labelsVisible" :assets="labelAssets" />
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus, Search, Upload, Printer } from '@element-plus/icons-vue';
import DeptTreeSelect from '../components/DeptTreeSelect.vue';
import StatusTag from '../components/StatusTag.vue';
import AssetForm from '../components/AssetForm.vue';
import QrLabelSheet from '../components/QrLabelSheet.vue';
import { assetApi } from '../api/index.js';
import { downloadBlob } from '../api/http.js';
import { useAuthStore } from '../stores/auth.js';
import { useMetaStore } from '../stores/meta.js';
import { STATUS_LABELS, formatDate, formatMoney } from '../utils/format.js';
import dayjs from 'dayjs';

const router = useRouter();
const auth = useAuthStore();
const meta = useMetaStore();

const loading = ref(false);
const rows = ref([]);
const total = ref(0);
const selectedRows = ref([]);
const formVisible = ref(false);
const editing = ref(null);
const labelsVisible = ref(false);
const labelAssets = ref([]);

const filters = reactive({
  keyword: '',
  dept_id: null,
  category_id: null,
  status: null,
  include_deleted: false,
  page: 1,
  pageSize: 20,
});

function buildParams(includePaging = true) {
  const params = {};
  if (filters.keyword.trim()) params.keyword = filters.keyword.trim();
  if (filters.dept_id) params.dept_id = filters.dept_id;
  if (filters.category_id) params.category_id = filters.category_id;
  if (filters.status) params.status = filters.status;
  if (auth.isSuper && filters.include_deleted) params.include_deleted = true;
  if (includePaging) {
    params.page = filters.page;
    params.pageSize = filters.pageSize;
  }
  return params;
}

async function load() {
  loading.value = true;
  try {
    const data = await assetApi.list(buildParams());
    rows.value = data.items;
    total.value = data.total;
  } catch (error) {
    ElMessage.error(error.message || '资产列表加载失败');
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
  filters.category_id = null;
  filters.status = null;
  filters.include_deleted = false;
  filters.page = 1;
  load();
}

function handleSelection(selection) {
  selectedRows.value = selection;
}

function canSelect(row) {
  return !row.is_deleted;
}

function openCreate() {
  editing.value = null;
  formVisible.value = true;
}

function openEdit(row) {
  editing.value = row;
  formVisible.value = true;
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除资产「${row.name}」吗？删除后由超级管理员可恢复。`,
      '删除资产',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    );
    await assetApi.remove(row.id);
    ElMessage.success('资产已删除');
    load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error.message || '删除失败');
    }
  }
}

async function restore(row) {
  try {
    await ElMessageBox.confirm(
      `确定恢复资产「${row.name}」吗？同一编号不允许存在两个活跃资产。`,
      '恢复资产',
      { type: 'info', confirmButtonText: '恢复', cancelButtonText: '取消' },
    );
    await assetApi.restore(row.id);
    ElMessage.success('资产已恢复');
    load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error.message || '恢复失败');
    }
  }
}

function openLabels() {
  if (selectedRows.value.length === 0) {
    ElMessage.warning('请先勾选要打印标签的资产');
    return;
  }
  if (selectedRows.value.length > 300) {
    ElMessage.warning('单次最多打印 300 张标签，请分批选择');
    return;
  }
  labelAssets.value = selectedRows.value;
  labelsVisible.value = true;
}

async function exportData() {
  try {
    await downloadBlob(
      '/assets/export',
      `资产台账-${dayjs().format('YYYY-MM-DD')}.xlsx`,
      buildParams(false),
    );
    ElMessage.success('导出已开始');
  } catch (error) {
    ElMessage.error(error.message || '导出失败');
  }
}

onMounted(async () => {
  try {
    await meta.ensureLoaded();
  } catch (error) {
    ElMessage.error(error.message || '基础数据加载失败');
  }
  load();
});
</script>

<style scoped>
.head-actions {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.asset-link {
  color: var(--champagne-light);
  font-weight: 600;
  text-decoration: none;
  font-variant-numeric: tabular-nums;
}

.asset-link:hover {
  color: var(--champagne);
  text-decoration: underline;
}

.deleted-tag {
  margin-left: 6px;
}

.money {
  font-variant-numeric: tabular-nums;
  font-size: 13px;
  white-space: nowrap;
  color: var(--text-2);
}

.deleted-switch {
  display: inline-flex;
  align-items: center;
}
</style>
