<template>
  <button
    class="theme-toggle"
    type="button"
    :title="label"
    :aria-label="label"
    @click="theme.toggle()"
  >
    <el-icon :size="16">
      <Sunny v-if="theme.isDark" />
      <Moon v-else />
    </el-icon>
  </button>
</template>

<script setup>
import { computed } from 'vue';
import { Moon, Sunny } from '@element-plus/icons-vue';
import { useThemeStore } from '../stores/theme.js';

const theme = useThemeStore();
const label = computed(() =>
  theme.isDark ? '切换到浅色模式' : '切换到深色模式',
);
</script>

<style scoped>
.theme-toggle {
  position: relative;
  width: 36px;
  height: 36px;
  border-radius: 999px;
  display: grid;
  place-items: center;
  background: linear-gradient(
      180deg,
      var(--btn-highlight),
      transparent 55%
    ),
    var(--btn-bg);
  border: 1px solid var(--btn-border);
  color: var(--text-3);
  -webkit-backdrop-filter: blur(8px) saturate(160%);
  backdrop-filter: blur(8px) saturate(160%);
  box-shadow: var(--btn-shadow);
  cursor: pointer;
  overflow: hidden;
  isolation: isolate;
  transition: background-color 0.5s var(--spring),
    border-color 0.5s var(--spring), color 0.5s var(--spring),
    box-shadow 0.5s var(--spring), transform 0.5s var(--spring);
}

.theme-toggle::before {
  content: "";
  position: absolute;
  inset: 3px;
  border: 1px double var(--liquid-border);
  border-radius: inherit;
  filter: blur(3px);
  opacity: var(--liquid-opacity);
  pointer-events: none;
}

.theme-toggle :deep(.el-icon) {
  position: relative;
  z-index: 1;
}

.theme-toggle:hover {
  background: linear-gradient(
      180deg,
      var(--btn-highlight),
      transparent 55%
    ),
    var(--btn-hover-bg);
  border-color: var(--btn-hover-border);
  color: var(--text-1);
  box-shadow: var(--btn-hover-shadow);
  transform: translateY(-1px);
}

.theme-toggle:active {
  transform: scale(0.97);
}

.theme-toggle:focus-visible {
  outline: 2px solid var(--focus-ring);
  outline-offset: 2px;
}
</style>
