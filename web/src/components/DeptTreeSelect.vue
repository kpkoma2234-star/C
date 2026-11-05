<template>
  <el-tree-select
    v-model="value"
    :data="treeData"
    :props="{ value: 'id', label: 'name', children: 'children' }"
    node-key="id"
    check-strictly
    default-expand-all
    filterable
    clearable
    :disabled="disabled"
    :placeholder="placeholder"
    :style="{ width: width }"
    :loading="loading"
  />
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { ElMessage } from 'element-plus';
import { useMetaStore } from '../stores/meta.js';

const props = defineProps({
  modelValue: { type: [Number, String], default: null },
  placeholder: { type: String, default: '全部部门' },
  width: { type: String, default: '180px' },
  disabled: { type: Boolean, default: false },
  data: { type: Array, default: null },
});

const emit = defineEmits(['update:modelValue']);
const meta = useMetaStore();
const loading = ref(false);
const treeData = computed(() => props.data ?? meta.departmentTree);

const value = computed({
  get: () => (props.modelValue === '' ? null : props.modelValue ?? null),
  set: (next) =>
    emit('update:modelValue', next === '' || next === undefined ? null : next),
});

onMounted(async () => {
  if (meta.departments.length > 0) return;
  loading.value = true;
  try {
    await meta.loadDepartments();
  } catch (error) {
    ElMessage.error(error.message || '部门加载失败');
  } finally {
    loading.value = false;
  }
});
</script>
