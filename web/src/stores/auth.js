import { defineStore } from 'pinia';
import { authApi } from '../api/index.js';

export const useAuthStore = defineStore('auth', {
  state: () => ({
    user: null,
    ready: false,
  }),
  getters: {
    isSuper: (state) => state.user?.role === 'SUPER_ADMIN',
    isDeptAdmin: (state) => state.user?.role === 'DEPT_ADMIN',
    canEdit: (state) =>
      state.user?.role === 'SUPER_ADMIN' || state.user?.role === 'DEPT_ADMIN',
    displayRole: (state) => {
      if (state.user?.role === 'SUPER_ADMIN') return '超级管理员';
      if (state.user?.role === 'DEPT_ADMIN') return '部门管理员';
      return '普通员工';
    },
  },
  actions: {
    async fetchMe() {
      try {
        this.user = await authApi.me();
      } catch (error) {
        this.user = null;
        throw error;
      } finally {
        this.ready = true;
      }
      return this.user;
    },
    async login(payload) {
      const user = await authApi.login(payload);
      this.user = user;
      this.ready = true;
      return user;
    },
    async logout() {
      try {
        await authApi.logout();
      } finally {
        this.user = null;
      }
    },
  },
});
