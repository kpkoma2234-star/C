<template>
  <div class="stat-card glass-card" :class="{ 'stat-card--accent': accent }">
    <div class="stat-top">
      <span class="stat-label">{{ label }}</span>
      <span class="stat-icon">
        <el-icon :size="17"><component :is="icon" /></el-icon>
      </span>
    </div>
    <div class="stat-value">
      {{ value }}<span v-if="suffix" class="stat-suffix">{{ suffix }}</span>
    </div>
    <div v-if="hint" class="stat-hint">{{ hint }}</div>
  </div>
</template>

<script setup>
defineProps({
  label: { type: String, required: true },
  value: { type: [String, Number], default: 0 },
  suffix: { type: String, default: '' },
  hint: { type: String, default: '' },
  icon: { type: String, default: 'Box' },
  accent: { type: Boolean, default: false },
});
</script>

<style scoped>
.stat-card {
  padding: 20px 22px 18px;
  min-height: 128px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.stat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.stat-label {
  color: var(--text-4);
  font-size: 13px;
}

.stat-icon {
  width: 34px;
  height: 34px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  color: var(--champagne-light);
  background: var(--champagne-soft);
  border: 1px solid var(--champagne-border);
  box-shadow: inset 1.5px -1.5px 1px -1px rgba(255, 255, 255, 0.5),
    inset -1.5px 1.5px 1px -1px rgba(255, 255, 255, 0.35);
}

.stat-value {
  font-size: 30px;
  line-height: 1.15;
  font-weight: 600;
  letter-spacing: -0.02em;
  color: var(--text-1);
}

.stat-card--accent .stat-value {
  color: var(--champagne);
  text-shadow: 0 0 24px rgba(228, 184, 99, 0.22);
}

.stat-suffix {
  font-size: 13px;
  font-weight: 500;
  color: var(--text-4);
  margin-left: 4px;
}

.stat-hint {
  font-size: 12px;
  color: var(--text-4);
  line-height: 1.55;
}
</style>
