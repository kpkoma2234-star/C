import { defineStore } from 'pinia';
import { departmentApi, categoryApi, systemApi } from '../api/index.js';
import { buildTree } from '../utils/format.js';

export const useMetaStore = defineStore('meta', {
  state: () => ({
    departments: [],
    departmentTree: [],
    categories: [],
    publicBaseUrl: '',
    loaded: false,
  }),
  actions: {
    async loadDepartments(force = false) {
      if (this.departments.length > 0 && !force) return this.departments;
      this.departments = await departmentApi.list();
      this.departmentTree = buildTree(this.departments);
      return this.departments;
    },
    async loadCategories(force = false) {
      if (this.categories.length > 0 && !force) return this.categories;
      this.categories = await categoryApi.list();
      return this.categories;
    },
    async loadPublicConfig(force = false) {
      if (this.publicBaseUrl && !force) return this.publicBaseUrl;
      try {
        const data = await systemApi.meta();
        this.publicBaseUrl = data.publicBaseUrl || window.location.origin;
      } catch {
        this.publicBaseUrl = window.location.origin;
      }
      return this.publicBaseUrl;
    },
    async ensureLoaded() {
      await Promise.all([
        this.loadDepartments(),
        this.loadCategories(),
        this.loadPublicConfig(),
      ]);
      this.loaded = true;
    },
    reset() {
      this.departments = [];
      this.departmentTree = [];
      this.categories = [];
      this.publicBaseUrl = '';
      this.loaded = false;
    },
  },
});
