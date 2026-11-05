import { createApp } from 'vue';
import ElementPlus from 'element-plus';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import * as ElementPlusIconsVue from '@element-plus/icons-vue';
import 'element-plus/dist/index.css';
import 'element-plus/theme-chalk/dark/css-vars.css';
import './styles/main.css';
import App from './App.vue';
import router from './router/index.js';
import { pinia } from './stores/index.js';
import { permission } from './directives/permission.js';
import { useThemeStore } from './stores/theme.js';

const app = createApp(App);

for (const [key, component] of Object.entries(ElementPlusIconsVue)) {
  app.component(key, component);
}

app.use(pinia);
useThemeStore(pinia).init();
app.use(router);
app.use(ElementPlus, { locale: zhCn });
app.directive('permission', permission);
app.mount('#app');
