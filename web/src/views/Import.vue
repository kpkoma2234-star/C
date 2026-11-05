<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">数据导入</h1>
        <p class="page-sub">
          先下载模板，按格式填写后上传预览；只有校验通过的行会被导入。
        </p>
      </div>
      <el-button @click="router.push('/assets')">返回台账</el-button>
    </div>

    <el-card shadow="never" class="step-card">
      <el-steps :active="step - 1" finish-status="success" align-center>
        <el-step title="下载模板" description="按列填写资产数据" />
        <el-step title="上传预览" description="逐行校验并查看错误" />
        <el-step title="确认导入" description="只导入无错误的行" />
      </el-steps>
    </el-card>

    <div class="import-grid">
      <el-card shadow="never">
        <div class="chart-head">
          <div>
            <h3>1. 下载模板</h3>
            <p>模板包含字段说明与状态取值，请勿修改表头</p>
          </div>
        </div>
        <el-button type="primary" plain @click="downloadTemplate">
          <el-icon><Download /></el-icon>
          <span>下载导入模板</span>
        </el-button>
        <ul class="tips">
          <li>必填：资产名称、资产分类、使用部门（或部门编码）。</li>
          <li>资产编号留空时由系统自动生成；填写则不能与现有活跃资产重复。</li>
          <li>日期使用 YYYY-MM-DD；原值填写非负数字。</li>
          <li>单次最多 5000 行，文件不超过 5MB。</li>
        </ul>
      </el-card>

      <el-card shadow="never">
        <div class="chart-head">
          <div>
            <h3>2. 上传并预览</h3>
            <p>预览不会写入数据库，可放心反复校验</p>
          </div>
        </div>

        <el-upload
          v-model:file-list="fileList"
          drag
          :auto-upload="false"
          :limit="1"
          accept=".xlsx"
          :on-change="onFileChange"
          :on-remove="onFileRemove"
        >
          <el-icon class="el-icon--upload"><UploadFilled /></el-icon>
          <div class="el-upload__text">
            拖拽 .xlsx 文件到此处，或 <em>点击选择</em>
          </div>
          <template #tip>
            <div class="el-upload__tip">仅支持 .xlsx 格式</div>
          </template>
        </el-upload>

        <div class="preview-actions">
          <el-button
            type="primary"
            :disabled="!selectedFile"
            :loading="previewing"
            @click="previewFile"
          >
            预览校验
          </el-button>
          <el-button
            v-if="preview && !result"
            type="success"
            :disabled="preview.validCount === 0"
            :loading="committing"
            @click="commitFile"
          >
            确认导入 {{ preview.validCount }} 条
          </el-button>
        </div>

        <el-alert
          v-if="preview"
          class="preview-alert"
          :type="preview.errorCount > 0 ? 'warning' : 'success'"
          :closable="false"
          show-icon
          :title="`共 ${preview.totalRows} 行，可导入 ${preview.validCount} 行，${preview.errorCount} 个错误`"
        />

        <el-alert
          v-if="result"
          class="preview-alert"
          type="success"
          :closable="false"
          show-icon
          :title="`导入完成：成功 ${result.imported} 条，跳过 ${result.skipped} 条`"
        />
      </el-card>
    </div>

    <el-card v-if="preview && preview.sample?.length" shadow="never" class="result-card">
      <div class="chart-head">
        <div>
          <h3>可导入数据预览</h3>
          <p>仅展示前 5 行，确认无误后再导入</p>
        </div>
      </div>
      <el-table :data="preview.sample" size="small">
        <el-table-column prop="row" label="行号" width="64" />
        <el-table-column prop="asset_no" label="资产编号" width="140">
          <template #default="{ row }">{{ row.asset_no || '自动生成' }}</template>
        </el-table-column>
        <el-table-column prop="name" label="资产名称" min-width="140" />
        <el-table-column prop="category_name" label="分类" width="100" />
        <el-table-column prop="dept_name" label="部门" width="110" />
        <el-table-column prop="custodian_name" label="使用人" width="90" />
        <el-table-column prop="price" label="原值" width="110" align="right">
          <template #default="{ row }">{{ formatMoney(row.price) }}</template>
        </el-table-column>
      </el-table>
    </el-card>

    <el-card v-if="preview && preview.errors?.length" shadow="never" class="result-card">
      <div class="chart-head">
        <div>
          <h3>错误明细</h3>
          <p>
            共 {{ preview.errorCount }} 个错误
            <span v-if="preview.errorCount > preview.errors.length">
              （仅显示前 {{ preview.errors.length }} 个）
            </span>
          </p>
        </div>
      </div>
      <el-table :data="preview.errors" size="small" max-height="340">
        <el-table-column prop="row" label="行号" width="72" />
        <el-table-column prop="field" label="字段" width="140" />
        <el-table-column prop="message" label="错误原因" min-width="240" />
      </el-table>
    </el-card>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Download, UploadFilled } from '@element-plus/icons-vue';
import { assetApi } from '../api/index.js';
import { downloadBlob } from '../api/http.js';
import { formatMoney } from '../utils/format.js';

const router = useRouter();
const fileList = ref([]);
const preview = ref(null);
const result = ref(null);
const previewing = ref(false);
const committing = ref(false);

const selectedFile = computed(() => fileList.value[0]?.raw ?? null);
const step = computed(() => {
  if (result.value) return 3;
  if (preview.value) return 2;
  return 1;
});

async function downloadTemplate() {
  try {
    await downloadBlob('/assets/template', '资产台账导入模板.xlsx');
  } catch (error) {
    ElMessage.error(error.message || '模板下载失败');
  }
}

function onFileChange(uploadFile, uploadFiles) {
  fileList.value = uploadFiles.slice(-1);
  preview.value = null;
  result.value = null;
}

function onFileRemove() {
  fileList.value = [];
  preview.value = null;
  result.value = null;
}

async function previewFile() {
  if (!selectedFile.value) return;
  if (!/\.xlsx$/i.test(selectedFile.value.name)) {
    ElMessage.warning('请选择 .xlsx 格式的文件');
    return;
  }
  previewing.value = true;
  result.value = null;
  try {
    preview.value = await assetApi.previewImport(selectedFile.value);
    if (preview.value.errorCount > 0) {
      ElMessage.warning('部分行存在错误，请先修正后再导入');
    } else {
      ElMessage.success('校验通过，可以导入');
    }
  } catch (error) {
    preview.value = null;
    ElMessage.error(error.message || '预览失败');
  } finally {
    previewing.value = false;
  }
}

async function commitFile() {
  if (!selectedFile.value || !preview.value) return;
  try {
    await ElMessageBox.confirm(
      `将导入 ${preview.value.validCount} 条资产，${preview.value.errorCount} 个错误行会被跳过。导入后资产编号不可修改。`,
      '确认导入',
      { type: 'warning', confirmButtonText: '确认导入', cancelButtonText: '再检查一下' },
    );
  } catch {
    return;
  }

  committing.value = true;
  try {
    result.value = await assetApi.commitImport(selectedFile.value);
    ElMessage.success(`成功导入 ${result.value.imported} 条`);
  } catch (error) {
    ElMessage.error(error.message || '导入失败，所有数据已回滚');
  } finally {
    committing.value = false;
  }
}
</script>

<style scoped>
.step-card {
  margin-bottom: 16px;
}

.import-grid {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
  gap: 16px;
  margin-bottom: 16px;
}

.tips {
  margin: 14px 0 0;
  padding-left: 18px;
  color: var(--text-3);
  font-size: 13px;
  line-height: 1.9;
}

.preview-actions {
  display: flex;
  gap: 10px;
  margin-top: 14px;
  flex-wrap: wrap;
}

.preview-alert {
  margin-top: 14px;
}

.result-card {
  margin-bottom: 16px;
}

@media (max-width: 1000px) {
  .import-grid {
    grid-template-columns: 1fr;
  }
}
</style>
