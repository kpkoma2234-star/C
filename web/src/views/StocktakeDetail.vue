<template>
  <div class="page" v-loading="loading">
    <div class="page-head">
      <div>
        <div class="title-line">
          <h1 class="page-title">{{ task?.name || '盘点详情' }}</h1>
          <el-tag v-if="task" :type="TASK_STATUS_TYPES[task.status]" size="small" effect="light">
            {{ TASK_STATUS_LABELS[task.status] }}
          </el-tag>
        </div>
        <p class="page-sub">
          {{ task?.dept_name }} · 发起人 {{ task?.creator_name || '-' }} ·
          {{ formatDateTime(task?.started_at) }}
          <span v-if="task?.finished_at"> · 完成于 {{ formatDateTime(task.finished_at) }}</span>
        </p>
      </div>
      <div class="head-actions">
        <el-button @click="router.push('/stocktakes')">返回列表</el-button>
        <el-button @click="exportReport">导出报告</el-button>
        <el-button v-if="canOperate" @click="addExtra">补录盘盈</el-button>
        <el-button v-if="canOperate" type="primary" @click="finish">完成盘点</el-button>
      </div>
    </div>

    <div class="summary-grid" v-if="task">
      <div class="summary-item glass-panel">
        <span class="summary-label">应盘</span>
        <strong>{{ task.total }}</strong>
      </div>
      <div class="summary-item glass-panel">
        <span class="summary-label">已核对</span>
        <strong>{{ task.checked }}</strong>
      </div>
      <div class="summary-item ok glass-panel">
        <span class="summary-label">正常</span>
        <strong>{{ task.counts.NORMAL }}</strong>
      </div>
      <div class="summary-item danger glass-panel">
        <span class="summary-label">盘亏</span>
        <strong>{{ task.counts.MISSING }}</strong>
      </div>
      <div class="summary-item warn glass-panel">
        <span class="summary-label">差异</span>
        <strong>{{ task.counts.DIFF }}</strong>
      </div>
      <div class="summary-item info glass-panel">
        <span class="summary-label">盘盈</span>
        <strong>{{ task.counts.EXTRA }}</strong>
      </div>
    </div>

    <el-card v-if="task" shadow="never" class="progress-card">
      <div class="progress-line">
        <el-progress
          :percentage="progress"
          :stroke-width="10"
          :color="
            task.status === 'FINISHED'
              ? theme.isDark
                ? '#e4b863'
                : '#a8742a'
              : theme.isDark
                ? '#7c9cc4'
                : '#264e7a'
          "
        />
        <span class="progress-text">
          盘亏原值 {{ formatMoney(task.values.MISSING) }} · 差异原值
          {{ formatMoney(task.values.DIFF) }}
        </span>
      </div>
    </el-card>

    <div class="toolbar">
      <el-input
        v-model="filters.keyword"
        placeholder="搜索资产编号 / 名称 / 地点"
        clearable
        style="width: 260px"
        @keyup.enter="search"
        @clear="search"
      >
        <template #prefix><el-icon><Search /></el-icon></template>
      </el-input>
      <el-select v-model="filters.result" placeholder="全部结果" clearable style="width: 130px">
        <el-option
          v-for="(label, value) in RESULT_LABELS"
          :key="value"
          :label="label"
          :value="value"
        />
      </el-select>
      <el-button type="primary" plain @click="search">查询</el-button>
      <el-button @click="resetFilters">重置</el-button>
    </div>

    <el-card shadow="never">
      <el-table :data="items" row-key="id" size="default">
        <el-table-column label="资产编号" width="128">
          <template #default="{ row }">
            <router-link :to="`/assets/${row.asset_id}`" class="asset-link">
              {{ row.asset_no }}
            </router-link>
          </template>
        </el-table-column>
        <el-table-column prop="name" label="资产名称" min-width="140" show-overflow-tooltip />
        <el-table-column label="应盘部门 / 地点" min-width="150">
          <template #default="{ row }">
            <div>{{ row.expected_dept_name }}</div>
            <div class="sub-text">{{ row.expected_location || '未填写地点' }}</div>
          </template>
        </el-table-column>
        <el-table-column label="当前部门 / 地点" min-width="150">
          <template #default="{ row }">
            <div>{{ row.current_dept_name }}</div>
            <div class="sub-text">{{ row.current_location || '未填写地点' }}</div>
            <el-tag v-if="hasMoved(row)" size="small" type="warning" effect="plain">
              已变动
            </el-tag>
          </template>
        </el-table-column>
        <el-table-column label="原值" width="112" align="right">
          <template #default="{ row }">
            <span class="money">{{ formatMoney(row.price) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="核对结果" width="180">
          <template #default="{ row }">
            <el-tag :type="RESULT_TYPES[row.result]" size="small" effect="light">
              {{ RESULT_LABELS[row.result] }}
            </el-tag>
            <div v-if="row.remark" class="sub-text">{{ row.remark }}</div>
            <div class="sub-text">
              {{ row.checked_by_name || '未核对' }}
              <span v-if="row.checked_at"> · {{ formatDateTime(row.checked_at) }}</span>
            </div>
          </template>
        </el-table-column>
        <el-table-column v-if="canOperate" label="核对" width="180" fixed="right">
          <template #default="{ row }">
            <el-button link type="success" @click="mark(row, 'NORMAL')">正常</el-button>
            <el-button link type="danger" @click="mark(row, 'MISSING')">盘亏</el-button>
            <el-button link type="warning" @click="mark(row, 'DIFF')">差异</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty
            :description="task?.total ? '没有符合条件的明细' : '该部门没有需要盘点的资产'"
            :image-size="70"
          />
        </template>
      </el-table>

      <el-pagination
        v-model:current-page="filters.page"
        v-model:page-size="filters.pageSize"
        :total="total"
        :page-sizes="[20, 50, 100, 200]"
        layout="total, sizes, prev, pager, next"
        @size-change="load"
        @current-change="load"
      />
    </el-card>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Search } from '@element-plus/icons-vue';
import { stocktakeApi, assetApi } from '../api/index.js';
import { downloadBlob } from '../api/http.js';
import { useAuthStore } from '../stores/auth.js';
import { useThemeStore } from '../stores/theme.js';
import {
  TASK_STATUS_LABELS,
  TASK_STATUS_TYPES,
  RESULT_LABELS,
  RESULT_TYPES,
  formatDateTime,
  formatMoney,
} from '../utils/format.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const theme = useThemeStore();

const loading = ref(false);
const task = ref(null);
const items = ref([]);
const total = ref(0);

const filters = reactive({
  keyword: '',
  result: null,
  page: 1,
  pageSize: 50,
});

const ongoing = computed(() => task.value?.status === 'ONGOING');
const canOperate = computed(() => auth.canEdit && ongoing.value);
const progress = computed(() => {
  const totalCount = Number(task.value?.total) || 0;
  if (!totalCount) return 0;
  return Math.min(100, Math.round((Number(task.value.checked) / totalCount) * 100));
});

async function load() {
  loading.value = true;
  try {
    const params = { page: filters.page, pageSize: filters.pageSize };
    if (filters.keyword.trim()) params.keyword = filters.keyword.trim();
    if (filters.result) params.result = filters.result;
    const data = await stocktakeApi.get(route.params.id, params);
    task.value = data.task;
    items.value = data.items;
    total.value = data.total;
  } catch (error) {
    ElMessage.error(error.message || '盘点详情加载失败');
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
  filters.result = null;
  filters.page = 1;
  load();
}

function hasMoved(row) {
  return (
    Number(row.current_dept_id) !== Number(row.expected_dept_id) ||
    (row.current_location || '') !== (row.expected_location || '')
  );
}

async function mark(row, result) {
  let remark = null;

  if (result !== 'NORMAL') {
    try {
      const { value } = await ElMessageBox.prompt(
        `${result === 'MISSING' ? '盘亏' : '差异'}原因（可留空）`,
        result === 'MISSING' ? '标记盘亏' : '标记差异',
        {
          confirmButtonText: '保存',
          cancelButtonText: '取消',
          inputPlaceholder: '例如：实物已调拨、标签缺失',
        },
      );
      remark = value?.trim() || null;
    } catch {
      return;
    }
  }

  try {
    await stocktakeApi.updateItem(route.params.id, row.id, { result, remark });
    ElMessage.success('核对结果已保存');
    await load();
  } catch (error) {
    ElMessage.error(error.message || '保存失败');
  }
}

async function findAsset(input) {
  const text = input.trim();
  const tokenMatch = text.match(/\/s\/([a-f0-9]{32})/i) || text.match(/^([a-f0-9]{32})$/i);
  if (tokenMatch) {
    return assetApi.scan(tokenMatch[1]);
  }

  const data = await assetApi.list({
    keyword: text,
    dept_id: task.value.dept_id,
    pageSize: 50,
  });
  const matched = data.items.find(
    (item) => item.asset_no.toLowerCase() === text.toLowerCase(),
  );
  if (!matched) throw new Error(`没有找到编号为「${text}」的资产`);
  return matched;
}

async function addExtra() {
  try {
    const { value } = await ElMessageBox.prompt(
      '输入资产编号，或粘贴资产二维码链接',
      '补录盘盈资产',
      { confirmButtonText: '查找并补录', cancelButtonText: '取消' },
    );
    if (!value?.trim()) return;

    const asset = await findAsset(value);
    await stocktakeApi.addExtra(route.params.id, {
      asset_id: asset.id,
      remark: '盘点中发现的账外资产',
    });
    ElMessage.success(`已补录「${asset.name}」为盘盈`);
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error.message || '补录失败');
    }
  }
}

async function finish() {
  try {
    await ElMessageBox.confirm(
      '完成盘点后将锁定所有核对结果，不能再修改。确定继续吗？',
      '完成盘点',
      { type: 'warning', confirmButtonText: '完成盘点', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }

  try {
    await stocktakeApi.finish(route.params.id, { force: false });
    ElMessage.success('盘点已完成');
    await load();
  } catch (error) {
    if (error.status === 409 && error.details?.pending) {
      try {
        await ElMessageBox.confirm(
          `还有 ${error.details.pending} 项未核对，强制完成后将自动标记为「差异」。是否继续？`,
          '强制完成',
          { type: 'warning', confirmButtonText: '强制完成', cancelButtonText: '返回核对' },
        );
        await stocktakeApi.finish(route.params.id, { force: true });
        ElMessage.success('盘点已强制完成');
        await load();
      } catch (inner) {
        if (inner !== 'cancel' && inner !== 'close') {
          ElMessage.error(inner.message || '完成失败');
        }
      }
      return;
    }
    ElMessage.error(error.message || '完成失败');
  }
}

async function exportReport() {
  try {
    await downloadBlob(
      `/stocktakes/${route.params.id}/export`,
      `盘点报告-${task.value?.name || route.params.id}.xlsx`,
    );
  } catch (error) {
    ElMessage.error(error.message || '导出失败');
  }
}

onMounted(load);
</script>

<style scoped>
.title-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.head-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.summary-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 16px;
}

.summary-item {
  padding: 14px 16px;
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.summary-label {
  color: var(--text-4);
  font-size: 12px;
}

.summary-item strong {
  font-size: 24px;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text-1);
}

.summary-item.ok strong {
  color: var(--status-ok);
}

.summary-item.danger strong {
  color: var(--status-danger);
}

.summary-item.warn strong {
  color: var(--status-warn);
}

.summary-item.info strong {
  color: var(--status-info);
}

.progress-card {
  margin-bottom: 16px;
}

.progress-line {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.progress-text {
  color: var(--text-4);
  font-size: 12px;
}

.asset-link {
  color: var(--champagne-light);
  font-weight: 600;
  text-decoration: none;
  font-variant-numeric: tabular-nums;
}

.asset-link:hover {
  text-decoration: underline;
}

.sub-text {
  color: var(--text-4);
  font-size: 12px;
  margin-top: 2px;
}

.money {
  font-variant-numeric: tabular-nums;
  font-size: 13px;
  white-space: nowrap;
  color: var(--text-2);
}

@media (max-width: 1100px) {
  .summary-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}

@media (max-width: 640px) {
  .summary-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
