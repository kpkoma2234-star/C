<template>
  <el-card shadow="never" class="chart-card">
    <div class="chart-head">
      <div>
        <h3>{{ title }}</h3>
        <p v-if="subtitle">{{ subtitle }}</p>
      </div>
      <el-button
        v-if="columns.length"
        text
        size="small"
        class="table-toggle"
        @click="showTable = !showTable"
      >
        {{ showTable ? '图表' : '数据表' }}
      </el-button>
    </div>

    <div v-show="!showTable" class="chart-wrap">
      <div
        v-show="rows.length > 0"
        ref="chartEl"
        class="chart-body"
        role="img"
        :aria-label="title"
        :style="{ height: `${height}px` }"
      />
      <el-empty v-if="rows.length === 0" :description="emptyText" :image-size="70" />
    </div>

    <div v-if="showTable" class="chart-table">
      <table>
        <caption class="sr-only">{{ title }}数据表</caption>
        <thead>
          <tr>
            <th
              v-for="column in columns"
              :key="column.key"
              :class="{ num: column.num }"
            >
              {{ column.label }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(row, index) in rows" :key="index">
            <td
              v-for="column in columns"
              :key="column.key"
              :class="{ num: column.num }"
            >
              {{ row[column.key] }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p v-if="note" class="chart-note">{{ note }}</p>
  </el-card>
</template>

<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import * as echarts from 'echarts';

const props = defineProps({
  title: { type: String, required: true },
  subtitle: { type: String, default: '' },
  option: { type: Object, default: null },
  height: { type: Number, default: 300 },
  columns: { type: Array, default: () => [] },
  rows: { type: Array, default: () => [] },
  note: { type: String, default: '' },
  emptyText: { type: String, default: '暂无数据' },
});

const chartEl = ref(null);
const showTable = ref(false);
let chart = null;
let observer = null;

function render() {
  if (!chartEl.value || !props.option || !props.rows.length) return;
  if (!chart) chart = echarts.init(chartEl.value);
  chart.setOption(props.option, true);
  chart.resize();
}

function scheduleRender() {
  nextTick(() => {
    if (!showTable.value) render();
  });
}

onMounted(() => {
  if (chartEl.value) {
    observer = new ResizeObserver(() => chart?.resize());
    observer.observe(chartEl.value);
  }
  scheduleRender();
});

watch(() => props.option, scheduleRender, { deep: true });
watch(
  () => props.rows,
  () => {
    if (!props.rows.length && chart) {
      chart.dispose();
      chart = null;
    }
    scheduleRender();
  },
  { deep: true },
);
watch(showTable, (value) => {
  if (!value) scheduleRender();
});

onBeforeUnmount(() => {
  observer?.disconnect();
  observer = null;
  chart?.dispose();
  chart = null;
});
</script>

<style scoped>
.chart-wrap {
  min-height: 160px;
}

.table-toggle {
  color: var(--text-4);
}

.table-toggle:hover {
  color: var(--champagne-light);
}

.chart-table {
  max-height: 320px;
}
</style>
