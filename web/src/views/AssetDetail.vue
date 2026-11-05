<template>
  <div class="page" v-loading="loading">
    <div class="page-head">
      <div>
        <div class="title-line">
          <h1 class="page-title">{{ asset?.name || '资产详情' }}</h1>
          <StatusTag v-if="asset" :status="asset.status" />
          <el-tag v-if="asset?.is_deleted" type="info" size="small">已删除</el-tag>
        </div>
        <p class="page-sub">
          资产编号：<span class="mono">{{ asset?.asset_no || '-' }}</span>
        </p>
      </div>
      <div class="head-actions">
        <el-button @click="router.push('/assets')">返回台账</el-button>
        <el-button
          v-if="auth.canEdit && asset && !asset.is_deleted"
          type="primary"
          @click="formVisible = true"
        >
          编辑资产
        </el-button>
      </div>
    </div>

    <el-empty v-if="!loading && !asset" description="资产不存在或无权查看" />

    <template v-else-if="asset">
      <div class="detail-grid">
        <el-card shadow="never">
          <div class="chart-head">
            <div>
              <h3>基本信息</h3>
              <p>台账字段与责任归属</p>
            </div>
          </div>
          <el-descriptions :column="2" border size="default">
            <el-descriptions-item label="资产编号">{{ asset.asset_no }}</el-descriptions-item>
            <el-descriptions-item label="资产名称">{{ asset.name }}</el-descriptions-item>
            <el-descriptions-item label="资产分类">{{ asset.category_name }}</el-descriptions-item>
            <el-descriptions-item label="使用部门">{{ asset.dept_name }}</el-descriptions-item>
            <el-descriptions-item label="规格型号">{{ asset.spec || '-' }}</el-descriptions-item>
            <el-descriptions-item label="存放地点">{{ asset.location || '-' }}</el-descriptions-item>
            <el-descriptions-item label="使用人">{{ asset.custodian_name || '-' }}</el-descriptions-item>
            <el-descriptions-item label="状态">
              <StatusTag :status="asset.status" />
            </el-descriptions-item>
            <el-descriptions-item label="购入日期">{{ formatDate(asset.purchase_date) }}</el-descriptions-item>
            <el-descriptions-item label="原值">{{ formatMoney(asset.price) }}</el-descriptions-item>
            <el-descriptions-item label="供应商">{{ asset.supplier || '-' }}</el-descriptions-item>
            <el-descriptions-item label="保修至">{{ formatDate(asset.warranty_until) }}</el-descriptions-item>
            <el-descriptions-item label="创建时间">{{ formatDateTime(asset.created_at) }}</el-descriptions-item>
            <el-descriptions-item label="更新时间">{{ formatDateTime(asset.updated_at) }}</el-descriptions-item>
            <el-descriptions-item label="备注" :span="2">{{ asset.remark || '-' }}</el-descriptions-item>
          </el-descriptions>
        </el-card>

        <el-card v-if="!asset.is_deleted" shadow="never" class="qr-card">
          <div class="chart-head">
            <div>
              <h3>资产二维码</h3>
              <p>扫码可直接定位到本资产</p>
            </div>
          </div>
          <div class="qr-box">
            <img v-if="qrDataUrl" :src="qrDataUrl" alt="资产二维码" />
            <el-empty v-else description="二维码生成中" :image-size="60" />
          </div>
          <div class="qr-actions">
            <el-button type="primary" @click="labelsVisible = true">
              <el-icon><Printer /></el-icon>
              <span>打印标签</span>
            </el-button>
            <el-button @click="copyLink">复制链接</el-button>
          </div>
          <p class="qr-hint">二维码地址基于当前访问域名生成，正式上线后请重新打印。</p>
        </el-card>

        <el-card v-else shadow="never" class="qr-card">
          <div class="chart-head">
            <div>
              <h3>资产二维码</h3>
              <p>资产已删除，二维码暂不可用</p>
            </div>
          </div>
          <el-empty description="请先在台账中恢复该资产" :image-size="70" />
        </el-card>
      </div>

      <el-card shadow="never" class="log-card">
        <div class="chart-head">
          <div>
            <h3>变更记录</h3>
            <p>最近 50 条操作审计</p>
          </div>
        </div>
        <el-table :data="asset.logs" size="small">
          <el-table-column label="时间" width="150">
            <template #default="{ row }">{{ formatDateTime(row.created_at) }}</template>
          </el-table-column>
          <el-table-column label="操作" width="90">
            <template #default="{ row }">
              <el-tag size="small" effect="plain">{{ ACTION_LABELS[row.action] || row.action }}</el-tag>
            </template>
          </el-table-column>
          <el-table-column prop="user_name" label="操作人" width="110" />
          <el-table-column label="变更内容" min-width="240">
            <template #default="{ row }">
              <span class="change-text">{{ describeLog(row) }}</span>
            </template>
          </el-table-column>
          <template #empty>
            <el-empty description="暂无变更记录" :image-size="60" />
          </template>
        </el-table>
      </el-card>
    </template>

    <AssetForm
      v-model="formVisible"
      :asset="asset"
      :categories="meta.categories"
      @saved="load"
    />
    <QrLabelSheet v-model="labelsVisible" :assets="asset ? [asset] : []" />
  </div>
</template>

<script setup>
import { onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { ElMessage } from 'element-plus';
import QRCode from 'qrcode';
import { Printer } from '@element-plus/icons-vue';
import StatusTag from '../components/StatusTag.vue';
import AssetForm from '../components/AssetForm.vue';
import QrLabelSheet from '../components/QrLabelSheet.vue';
import { assetApi } from '../api/index.js';
import { useAuthStore } from '../stores/auth.js';
import { useMetaStore } from '../stores/meta.js';
import {
  ACTION_LABELS,
  formatDate,
  formatDateTime,
  formatMoney,
} from '../utils/format.js';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const meta = useMetaStore();

const loading = ref(false);
const asset = ref(null);
const qrDataUrl = ref('');
const formVisible = ref(false);
const labelsVisible = ref(false);

const FIELD_LABELS = {
  asset_no: '编号',
  name: '名称',
  category_id: '分类',
  spec: '规格型号',
  dept_id: '使用部门',
  location: '存放地点',
  custodian_id: '使用人',
  status: '状态',
  purchase_date: '购入日期',
  price: '原值',
  supplier: '供应商',
  warranty_until: '保修至',
  remark: '备注',
};

function describeLog(log) {
  if (log.action === 'CREATE') return '创建资产';
  if (log.action === 'DELETE') return '删除资产';
  if (log.action === 'RESTORE') return '恢复资产';
  if (log.action === 'IMPORT') return '通过 Excel 导入创建';
  const before = log.before_json || {};
  const after = log.after_json || {};
  const keys = new Set([...Object.keys(before), ...Object.keys(after)]);
  const changed = [...keys]
    .filter((key) => FIELD_LABELS[key] && before[key] !== after[key])
    .map((key) => FIELD_LABELS[key]);
  return changed.length ? `修改：${changed.join('、')}` : '无字段变化';
}

async function buildQr() {
  if (!asset.value) return;
  await meta.loadPublicConfig(true).catch(() => {});
  const base = (meta.publicBaseUrl || window.location.origin).replace(/\/+$/, '');
  const content = `${base}/s/${asset.value.qr_token}`;
  qrDataUrl.value = await QRCode.toDataURL(content, {
    margin: 1,
    width: 240,
    color: { dark: '#0b0b0b', light: '#ffffff' },
  });
}

async function load() {
  loading.value = true;
  try {
    asset.value = await assetApi.get(route.params.id);
    await buildQr();
  } catch (error) {
    asset.value = null;
    ElMessage.error(error.message || '资产加载失败');
  } finally {
    loading.value = false;
  }
}

async function copyLink() {
  if (!asset.value) return;
  if (!meta.publicBaseUrl) await meta.loadPublicConfig().catch(() => {});
  const base = (meta.publicBaseUrl || window.location.origin).replace(/\/+$/, '');
  const link = `${base}/s/${asset.value.qr_token}`;
  try {
    await navigator.clipboard.writeText(link);
    ElMessage.success('链接已复制');
  } catch {
    ElMessage.warning(`请手动复制：${link}`);
  }
}

watch(() => route.params.id, load);
onMounted(async () => {
  await meta.loadCategories().catch(() => {});
  load();
});
</script>

<style scoped>
.title-line {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}

.mono {
  font-variant-numeric: tabular-nums;
  font-weight: 600;
}

.detail-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 300px;
  gap: 16px;
  margin-bottom: 16px;
}

.qr-card {
  height: fit-content;
}

.qr-box {
  display: grid;
  place-items: center;
  min-height: 190px;
  background: var(--qrbox-bg);
  border: 1px dashed var(--qrbox-border);
  border-radius: 16px;
  margin: 8px 0 14px;
}

.qr-box img {
  width: 180px;
  height: 180px;
  padding: 6px;
  border-radius: 14px;
  background: #fff;
}

.qr-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.qr-hint {
  margin-top: 12px;
  color: var(--text-4);
  font-size: 12px;
  line-height: 1.7;
}

.change-text {
  color: var(--text-3);
}

.log-card {
  margin-bottom: 20px;
}

@media (max-width: 1000px) {
  .detail-grid {
    grid-template-columns: 1fr;
  }
}
</style>
