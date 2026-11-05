<template>
  <div class="page" v-loading="loading">
    <div class="page-head">
      <div>
        <h1 class="page-title">工作台</h1>
        <p class="page-sub">
          {{ auth.user?.dept_name || '全单位' }}资产概览 · 数据实时汇总
        </p>
      </div>
      <el-button :icon="Refresh" @click="load">刷新</el-button>
    </div>

    <div class="stat-grid">
      <StatCard
        label="资产总数"
        :value="totalCountText"
        suffix="项"
        :hint="`在用 ${overview?.status_counts?.IN_USE ?? 0} 项 · 在库 ${overview?.status_counts?.IN_STOCK ?? 0} 项`"
        icon="Box"
        accent
      />
      <StatCard
        label="资产原值"
        :value="compactMoney(overview?.total_value)"
        suffix="元"
        :hint="formatMoney(overview?.total_value)"
        icon="Money"
      />
      <StatCard
        label="预估净值"
        :value="compactMoney(overview?.net_value)"
        suffix="元"
        hint="按分类使用年限直线法估算，仅供参考"
        icon="TrendCharts"
      />
      <StatCard
        label="在用资产"
        :value="overview?.status_counts?.IN_USE ?? 0"
        suffix="项"
        :hint="`报废 ${overview?.status_counts?.SCRAPPED ?? 0} 项 · 维修 ${overview?.status_counts?.REPAIR ?? 0} 项`"
        icon="Monitor"
      />
    </div>

    <div class="chart-grid">
      <ChartCard
        title="按部门资产数量"
        subtitle="每个部门当前的资产项数"
        :option="deptOption"
        :height="deptChartHeight"
        :columns="deptColumns"
        :rows="deptTableRows"
        empty-text="还没有资产数据"
      />
      <ChartCard
        title="资产分类占比"
        subtitle="按资产项数计算，超过 7 个分类时合并为「其他」"
        :option="categoryOption"
        :height="320"
        :columns="categoryColumns"
        :rows="categoryTableRows"
        note="色块较细处可切换到数据表查看准确数值。"
        empty-text="还没有资产数据"
      />
    </div>

    <div class="chart-grid">
      <ChartCard
        title="资产状态占比"
        subtitle="在用、在库、借用、维修、报废的构成"
        :option="statusOption"
        :height="300"
        :columns="statusColumns"
        :rows="statusTableRows"
        note="色块较细处可切换到数据表查看准确数值。"
        empty-text="还没有资产数据"
      />
      <el-card shadow="never" class="recent-card">
        <div class="chart-head">
          <div>
            <h3>最近变更</h3>
            <p>最近 12 条资产操作记录</p>
          </div>
          <el-button text size="small" @click="router.push('/assets')">查看台账</el-button>
        </div>
        <el-table :data="recent" size="small" class="recent-table">
          <el-table-column label="时间" width="100">
            <template #default="{ row }">{{ formatShortDateTime(row.created_at) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="60">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">{{ ACTION_LABELS[row.action] || row.action }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column label="资产" min-width="180" show-overflow-tooltip>
            <template #default="{ row }">
              <div class="asset-line">
                <span class="asset-no">{{ row.asset_no }}</span>
                <span class="asset-name">{{ row.name }}</span>
              </div>
              <div class="asset-dept">{{ row.dept_name }}</div>
            </template>
          </el-table-column>
          <el-table-column prop="user_name" label="操作人" width="68" />
          <template #empty>
            <el-empty description="暂无变更记录" :image-size="60" />
          </template>
        </el-table>
      </el-card>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import { Refresh } from '@element-plus/icons-vue';
import StatCard from '../components/StatCard.vue';
import ChartCard from '../components/ChartCard.vue';
import { statsApi } from '../api/index.js';
import { useAuthStore } from '../stores/auth.js';
import { useMetaStore } from '../stores/meta.js';
import { useThemeStore } from '../stores/theme.js';
import {
  STATUS_LABELS,
  STATUS_ORDER,
  ACTION_LABELS,
  compactMoney,
  formatMoney,
  formatShortDateTime,
  escapeHtml,
  sharePercent,
} from '../utils/format.js';

const auth = useAuthStore();
const meta = useMetaStore();
const theme = useThemeStore();
const router = useRouter();

/* 图表颜色随浅色/深色模式切换：月光蓝阶 + 唯一香槟金高亮 */
const LIGHT_CHART = {
  series: ['#264e7a', '#3d6a9c', '#527faf', '#6b93be', '#86a7cc'],
  other: '#4a5f7a',
  accent: '#7a5518',
  surface: '#eef2f7',
  ink: 'rgba(15, 23, 42, 0.88)',
  ink2: 'rgba(15, 23, 42, 0.65)',
  muted: 'rgba(15, 23, 42, 0.48)',
  grid: 'rgba(15, 23, 42, 0.08)',
  tooltipBg: 'rgba(255, 255, 255, 0.96)',
  tooltipBorder: 'rgba(15, 23, 42, 0.12)',
  axisShadow: 'rgba(15, 23, 42, 0.05)',
};

const DARK_CHART = {
  series: ['#7c9cc4', '#6b89ae', '#5a7698', '#496382', '#3a5068'],
  other: '#2e4159',
  accent: '#e4b863',
  surface: '#0b1322',
  ink: 'rgba(255, 255, 255, 0.85)',
  ink2: 'rgba(255, 255, 255, 0.6)',
  muted: 'rgba(255, 255, 255, 0.5)',
  grid: 'rgba(255, 255, 255, 0.08)',
  tooltipBg: 'rgba(11, 19, 34, 0.92)',
  tooltipBorder: 'rgba(255, 255, 255, 0.15)',
  axisShadow: 'rgba(255, 255, 255, 0.04)',
};

const chartColors = computed(() =>
  theme.isDark ? DARK_CHART : LIGHT_CHART,
);

function chartLabelColor(color) {
  const value = String(color).toLowerCase();
  if (theme.isDark) {
    return ['#7c9cc4', '#6b89ae', '#5a7698', '#e4b863'].includes(value)
      ? '#0b1322'
      : '#ffffff';
  }
  return value === '#86a7cc' ? '#0f172a' : '#ffffff';
}

const loading = ref(false);
const overview = ref(null);
const deptRows = ref([]);
const categoryRows = ref([]);
const statusRows = ref([]);
const recent = ref([]);

const totalCountText = computed(() =>
  Number(overview.value?.total_count ?? 0).toLocaleString('zh-CN'),
);

async function load() {
  loading.value = true;
  try {
    const [overviewData, deptData, categoryData, statusData, recentData] =
      await Promise.all([
        statsApi.overview(),
        statsApi.byDept(),
        statsApi.byCategory(),
        statsApi.byStatus(),
        statsApi.recent(),
      ]);
    overview.value = overviewData;
    deptRows.value = deptData;
    categoryRows.value = categoryData;
    statusRows.value = statusData;
    recent.value = recentData;
    await meta.loadCategories();
  } catch (error) {
    ElMessage.error(error.message || '数据加载失败');
  } finally {
    loading.value = false;
  }
}

onMounted(load);

/* 部门图：单一序列，固定使用分类色板第 1 位，不做数值渐变 */
const deptChartHeight = computed(() =>
  Math.min(520, Math.max(280, deptRows.value.length * 34 + 76)),
);

const deptOption = computed(() => {
  if (!deptRows.value.length) return null;
  return {
    animationDuration: 500,
    grid: { left: 8, right: 52, top: 12, bottom: 28, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
        shadowStyle: { color: chartColors.value.axisShadow },
      },
      backgroundColor: chartColors.value.tooltipBg,
      borderColor: chartColors.value.tooltipBorder,
      textStyle: { color: chartColors.value.ink, fontSize: 12 },
      extraCssText:
        'backdrop-filter: blur(20px); border-radius: 12px; box-shadow: 0 16px 40px rgba(3,7,18,.5);',
      formatter: (params) => {
        const item = params[0];
        const row = deptRows.value[item.dataIndex];
        if (!row) return '';
        return `${escapeHtml(row.dept_name)}<br/>数量：${row.count} 项<br/>原值：${formatMoney(row.total_value)}`;
      },
    },
    xAxis: {
      type: 'value',
      axisLabel: { color: chartColors.value.muted, fontSize: 11 },
      splitLine: { lineStyle: { color: chartColors.value.grid, width: 1 } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      inverse: true,
      data: deptRows.value.map((row) => row.dept_name),
      axisLabel: {
        color: chartColors.value.ink2,
        fontSize: 12,
        width: 116,
        overflow: 'truncate',
      },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: [
      {
        type: 'bar',
        data: deptRows.value.map((row, index) => ({
          value: row.count,
          itemStyle: {
            color:
              index === 0
                ? chartColors.value.accent
                : chartColors.value.series[0],
            borderRadius: [0, 4, 4, 0],
          },
        })),
        barWidth: 16,
        itemStyle: { borderRadius: [0, 4, 4, 0] },
        label: {
          show: true,
          position: 'right',
          color: chartColors.value.ink2,
          fontSize: 12,
          formatter: (params) => params.value,
        },
      },
    ],
  };
});

const deptTableRows = computed(() =>
  deptRows.value.map((row) => ({
    dept_name: row.dept_name,
    count: row.count,
    total_value: formatMoney(row.total_value),
  })),
);

const deptColumns = [
  { key: 'dept_name', label: '部门' },
  { key: 'count', label: '数量', num: true },
  { key: 'total_value', label: '原值', num: true },
];

/* 分类图：颜色跟随分类本身（按分类排序固定），不按当期排名重新着色 */
const categorySeries = computed(() => {
  const ordered = meta.categories.slice(0, 7);
  const rowById = new Map(
    categoryRows.value.map((row) => [Number(row.category_id), row]),
  );

  const defs = ordered.map((category, index) => ({
    id: Number(category.id),
    name: category.name,
    color: chartColors.value.series[index],
    row: rowById.get(Number(category.id)),
  }));

  const known = new Set(defs.map((item) => item.id));
  let otherCount = 0;
  let otherValue = 0;
  for (const row of categoryRows.value) {
    if (!known.has(Number(row.category_id))) {
      otherCount += row.count;
      otherValue += row.total_value;
    }
  }

  const visible = defs.filter((item) => item.row && item.row.count > 0);
  if (otherCount > 0) {
    visible.push({
      id: 'other',
      name: '其他',
      color: chartColors.value.other,
      row: { count: otherCount, total_value: otherValue },
    });
  }
  return visible;
});

function buildShareSeries(seriesDefs, yLabel) {
  const total = seriesDefs.reduce((sum, item) => sum + item.row.count, 0);
  if (!total) return null;

  return {
    animationDuration: 500,
    grid: { left: 12, right: 16, top: 12, bottom: 58, containLabel: true },
    tooltip: {
      trigger: 'axis',
      axisPointer: {
        type: 'shadow',
        shadowStyle: { color: chartColors.value.axisShadow },
      },
      backgroundColor: chartColors.value.tooltipBg,
      borderColor: chartColors.value.tooltipBorder,
      textStyle: { color: chartColors.value.ink, fontSize: 12 },
      extraCssText:
        'backdrop-filter: blur(20px); border-radius: 12px; box-shadow: 0 16px 40px rgba(3,7,18,.5);',
      formatter: (params) => {
        return params
          .map((param) => {
            const item = seriesDefs[param.seriesIndex];
            if (!item) return '';
            const share = sharePercent(item.row.count, total);
            return `${escapeHtml(item.name)}：${item.row.count} 项（${share}%）`;
          })
          .join('<br/>');
      },
    },
    legend:
      seriesDefs.length > 1
        ? {
            bottom: 0,
            left: 'center',
            icon: 'circle',
            itemWidth: 10,
            itemHeight: 10,
            itemGap: 14,
            textStyle: { color: chartColors.value.ink2, fontSize: 12 },
            inactiveColor: 'rgba(127, 127, 127, 0.35)',
          }
        : { show: false },
    xAxis: {
      type: 'value',
      max: 100,
      axisLabel: {
        color: chartColors.value.muted,
        fontSize: 11,
        formatter: '{value}%',
      },
      splitLine: { lineStyle: { color: chartColors.value.grid, width: 1 } },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    yAxis: {
      type: 'category',
      data: [yLabel],
      axisLabel: { color: chartColors.value.ink2, fontSize: 12 },
      axisLine: { show: false },
      axisTick: { show: false },
    },
    series: seriesDefs.map((item, index) => {
      const share = sharePercent(item.row.count, total);
      const isOnly = seriesDefs.length === 1;
      const borderRadius = isOnly
        ? [4, 4, 4, 4]
        : index === 0
          ? [4, 0, 0, 4]
          : index === seriesDefs.length - 1
            ? [0, 4, 4, 0]
            : 0;
      return {
        name: item.name,
        type: 'bar',
        color: item.color,
        stack: 'total',
        barWidth: 34,
        data: [share],
        itemStyle: {
          color: item.color,
          borderColor: chartColors.value.surface,
          borderWidth: 2,
          borderRadius,
        },
        label: {
          show: share >= 15,
          position: 'inside',
          color: chartLabelColor(item.color),
          fontSize: 11,
          formatter: share >= 15 ? `${share}%` : '',
        },
        emphasis: { focus: 'series' },
      };
    }),
  };
}

const categoryOption = computed(() => buildShareSeries(categorySeries.value, '分类占比'));

const categoryTableRows = computed(() => {
  const total = categorySeries.value.reduce((sum, item) => sum + item.row.count, 0);
  return categorySeries.value.map((item) => ({
    name: item.name,
    count: item.row.count,
    share: `${sharePercent(item.row.count, total)}%`,
    total_value: formatMoney(item.row.total_value),
  }));
});

const categoryColumns = [
  { key: 'name', label: '分类' },
  { key: 'count', label: '数量', num: true },
  { key: 'share', label: '占比', num: true },
  { key: 'total_value', label: '原值', num: true },
];

/* 状态图：状态是固定实体，颜色按固定状态顺序分配 */
const statusSeries = computed(() => {
  const rowByStatus = new Map(statusRows.value.map((row) => [row.status, row]));
  return STATUS_ORDER.map((status, index) => ({
    status,
    name: STATUS_LABELS[status],
    color:
      status === 'IN_USE'
        ? chartColors.value.accent
        : chartColors.value.series[index],
    row: rowByStatus.get(status),
  })).filter((item) => item.row && item.row.count > 0);
});

const statusOption = computed(() => buildShareSeries(statusSeries.value, '状态占比'));

const statusTableRows = computed(() => {
  const total = statusSeries.value.reduce((sum, item) => sum + item.row.count, 0);
  return statusSeries.value.map((item) => ({
    name: item.name,
    count: item.row.count,
    share: `${sharePercent(item.row.count, total)}%`,
    total_value: formatMoney(item.row.total_value),
  }));
});

const statusColumns = [
  { key: 'name', label: '状态' },
  { key: 'count', label: '数量', num: true },
  { key: 'share', label: '占比', num: true },
  { key: 'total_value', label: '原值', num: true },
];
</script>

<style scoped>
.recent-table {
  margin-top: 4px;
}

.asset-line {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.asset-no {
  font-variant-numeric: tabular-nums;
  color: var(--text-4);
  flex: none;
}

.asset-name {
  color: var(--text-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.asset-dept {
  color: var(--text-4);
  font-size: 11px;
  margin-top: 2px;
}

@media (max-width: 640px) {
  .recent-card {
    display: none;
  }
}

:deep(.el-card__body) {
  padding: 16px 18px;
}
</style>
