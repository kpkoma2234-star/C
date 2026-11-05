<template>
  <el-dialog
    :model-value="modelValue"
    title="资产标签打印"
    width="780px"
    @update:model-value="(value) => emit('update:modelValue', value)"
  >
    <div class="label-toolbar">
      <span class="muted">共 {{ assets.length }} 张，每页 21 张（A4 三列七行）</span>
      <el-button type="primary" :loading="printing" @click="printLabels">
        <el-icon><Printer /></el-icon>
        <span>打印</span>
      </el-button>
    </div>

    <div class="label-preview">
      <div class="label-sheet">
        <div v-for="asset in assets" :key="asset.id" class="label">
          <img
            v-if="qrMap[asset.id]"
            :src="qrMap[asset.id]"
            class="label-qr"
            alt=""
          />
          <div class="label-info">
            <div class="label-no">{{ asset.asset_no }}</div>
            <div class="label-name">{{ asset.name }}</div>
            <div class="label-dept">{{ asset.dept_name }}</div>
          </div>
        </div>
      </div>
    </div>
  </el-dialog>
</template>

<script setup>
import { ref, watch } from 'vue';
import QRCode from 'qrcode';
import { ElMessage } from 'element-plus';
import { escapeHtml } from '../utils/format.js';
import { useMetaStore } from '../stores/meta.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  assets: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue']);
const meta = useMetaStore();
const qrMap = ref({});
const printing = ref(false);

async function buildQrCodes() {
  await meta.loadPublicConfig(true).catch(() => {});
  const base = (meta.publicBaseUrl || window.location.origin).replace(/\/+$/, '');
  const map = {};
  await Promise.all(
    props.assets.map(async (asset) => {
      const content = `${base}/s/${asset.qr_token}`;
      map[asset.id] = await QRCode.toDataURL(content, {
        margin: 1,
        width: 220,
        color: { dark: '#0b0b0b', light: '#ffffff' },
      });
    }),
  );
  qrMap.value = map;
}

watch(
  () => [props.modelValue, props.assets],
  ([visible]) => {
    if (visible) buildQrCodes();
  },
  { deep: true },
);

function printLabels() {
  if (!props.assets.length) return;
  printing.value = true;

  const labels = props.assets
    .map(
      (asset) => `
      <div class="label">
        <img class="label-qr" src="${qrMap.value[asset.id] || ''}" alt="" />
        <div class="label-info">
          <div class="label-no">${escapeHtml(asset.asset_no)}</div>
          <div class="label-name">${escapeHtml(asset.name)}</div>
          <div class="label-dept">${escapeHtml(asset.dept_name || '')}</div>
        </div>
      </div>`,
    )
    .join('');

  const win = window.open('', '_blank', 'width=900,height=760');
  if (!win) {
    printing.value = false;
    ElMessage.error('浏览器拦截了打印窗口，请允许弹出窗口后重试');
    return;
  }

  win.document.write(`<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<title>资产标签</title>
<style>
  @page { size: A4; margin: 8mm; }
  * { box-sizing: border-box; }
  body { margin: 0; font-family: system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif; color: #0b0b0b; }
  .sheet { display: grid; grid-template-columns: repeat(3, 60mm); gap: 4mm; }
  .label { width: 60mm; height: 36mm; border: 0.3mm solid #c3c2b7; border-radius: 2.5mm; padding: 3mm; display: flex; gap: 2.5mm; align-items: center; break-inside: avoid; }
  .label-qr { width: 26mm; height: 26mm; flex: none; }
  .label-info { min-width: 0; }
  .label-no { font-size: 8.5pt; font-weight: 700; letter-spacing: 0.02em; word-break: break-all; }
  .label-name { font-size: 8pt; margin-top: 1.5mm; line-height: 1.35; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
  .label-dept { font-size: 7pt; color: #52514e; margin-top: 1.5mm; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
</head>
<body><div class="sheet">${labels}</div></body>
</html>`);
  win.document.close();
  win.focus();
  setTimeout(() => {
    win.print();
    printing.value = false;
  }, 350);
}
</script>

<style scoped>
.label-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.muted {
  color: var(--text-4);
  font-size: 12px;
}

.label-preview {
  max-height: 60vh;
  overflow: auto;
  background: var(--glass-bg);
  border: 1px solid var(--glass-border);
  border-radius: 16px;
  padding: 8px;
  -webkit-backdrop-filter: blur(8px) saturate(160%);
  backdrop-filter: blur(8px) saturate(160%);
}
</style>
