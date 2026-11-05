import { defineStore } from 'pinia';

const STORAGE_KEY = 'asset-platform-theme';

function systemPrefersDark() {
  return Boolean(
    typeof window !== 'undefined' &&
      window.matchMedia &&
      window.matchMedia('(prefers-color-scheme: dark)').matches,
  );
}

export const useThemeStore = defineStore('theme', {
  state: () => ({ mode: 'light' }),
  getters: {
    isDark: (state) => state.mode === 'dark',
  },
  actions: {
    init() {
      let saved = null;
      try {
        saved = localStorage.getItem(STORAGE_KEY);
      } catch {
        // 忽略隐私模式下的存储异常
      }
      this.mode =
        saved === 'light' || saved === 'dark'
          ? saved
          : systemPrefersDark()
            ? 'dark'
            : 'light';
      this.apply();
    },
    apply() {
      if (typeof document === 'undefined') return;
      const root = document.documentElement;
      root.classList.toggle('dark', this.mode === 'dark');
      root.dataset.theme = this.mode;
      root.style.colorScheme = this.mode;
      try {
        localStorage.setItem(STORAGE_KEY, this.mode);
      } catch {
        // 忽略存储异常
      }
      const meta = document.querySelector('meta[name="theme-color"]');
      if (meta) {
        meta.setAttribute('content', this.mode === 'dark' ? '#0B1322' : '#EEF2F7');
      }
    },
    toggle() {
      this.mode = this.mode === 'dark' ? 'light' : 'dark';
      this.apply();
    },
    setMode(mode) {
      if (mode !== 'light' && mode !== 'dark') return;
      this.mode = mode;
      this.apply();
    },
  },
});
