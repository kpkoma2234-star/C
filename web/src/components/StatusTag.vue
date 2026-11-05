<template>
  <span class="status-chip" :class="statusClass">
    <span class="status-dot" aria-hidden="true" />
    <span>{{ label }}</span>
  </span>
</template>

<script setup>
import { computed } from 'vue';
import { STATUS_LABELS } from '../utils/format.js';

const props = defineProps({
  status: { type: String, required: true },
});

const label = computed(() => STATUS_LABELS[props.status] ?? props.status);
const statusClass = computed(() => `status-${props.status.toLowerCase()}`);
</script>

<style scoped>
.status-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  padding: 2px 8px;
  border-radius: 999px;
  background: var(--chip-bg);
  border: 1px solid var(--chip-border);
  color: var(--text-3);
  font-size: 11.5px;
  line-height: 1.6;
  white-space: nowrap;
  -webkit-backdrop-filter: blur(8px) saturate(160%);
  backdrop-filter: blur(8px) saturate(160%);
}

.status-dot {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.4);
  box-shadow: 0 0 8px currentColor;
}

.status-in_stock .status-dot {
  background: var(--status-info);
  color: var(--status-info);
}

.status-in_use .status-dot {
  background: var(--status-ok);
  color: var(--status-ok);
}

.status-borrowed .status-dot {
  background: var(--status-warn);
  color: var(--status-warn);
}

.status-repair .status-dot {
  background: var(--champagne);
  color: var(--champagne);
}

.status-scrapped .status-dot {
  background: var(--status-danger);
  color: var(--status-danger);
}
</style>
