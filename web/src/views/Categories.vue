<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">分类管理</h1>
        <p class="page-sub">资产分类决定默认折旧年限与残值率，删除前需先清空该分类下的资产。</p>
      </div>
      <el-button type="primary" :icon="Plus" @click="openCreate">新增分类</el-button>
    </div>

    <el-card shadow="never">
      <el-table v-loading="loading" :data="meta.categories" row-key="id">
        <el-table-column prop="name" label="分类名称" min-width="150" />
        <el-table-column prop="code" label="编码" width="120" />
        <el-table-column label="默认使用年限" width="130" align="right">
          <template #default="{ row }">{{ row.default_years }} 年</template>
        </el-table-column>
        <el-table-column label="残值率" width="110" align="right">
          <template #default="{ row }">{{ (Number(row.residual_rate) * 100).toFixed(0) }}%</template>
        </el-table-column>
        <el-table-column label="资产数" width="100" align="right">
          <template #default="{ row }">{{ row.asset_count }}</template>
        </el-table-column>
        <el-table-column prop="sort" label="排序" width="80" align="right" />
        <el-table-column label="操作" width="130" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="还没有资产分类" :image-size="70" />
        </template>
      </el-table>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId ? '编辑分类' : '新增分类'"
      width="480px"
      :close-on-click-modal="false"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="110px">
        <el-form-item label="分类名称" prop="name">
          <el-input v-model="form.name" maxlength="50" />
        </el-form-item>
        <el-form-item label="分类编码" prop="code">
          <el-input v-model="form.code" maxlength="30" placeholder="字母、数字、下划线" />
        </el-form-item>
        <el-form-item label="使用年限" prop="default_years">
          <el-input-number v-model="form.default_years" :min="1" :max="50" style="width: 100%" />
        </el-form-item>
        <el-form-item label="残值率" prop="residual_percent">
          <el-input-number
            v-model="form.residual_percent"
            :min="0"
            :max="100"
            :precision="0"
            style="width: 100%"
          />
          <span class="unit">%</span>
        </el-form-item>
        <el-form-item label="排序">
          <el-input-number v-model="form.sort" :min="0" :max="99999" style="width: 100%" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="dialogVisible = false">取消</el-button>
        <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
      </template>
    </el-dialog>

    <el-dialog
      v-model="migrateVisible"
      title="迁移资产后删除分类"
      width="520px"
      :close-on-click-modal="false"
    >
      <p class="migrate-text">
        分类「{{ migrateRow?.name }}」下还有
        <strong>{{ migrateAssetCount }}</strong>
        项资产（含已删除）。删除前请选择要迁移到的目标分类，迁移不会丢失资产数据。
      </p>
      <el-select
        v-model="migrateTarget"
        placeholder="请选择目标分类"
        filterable
        style="width: 100%"
      >
        <el-option
          v-for="item in otherCategories"
          :key="item.id"
          :label="item.name"
          :value="item.id"
        />
      </el-select>
      <p v-if="otherCategories.length === 0" class="migrate-hint">
        没有其他分类可选，请先新增一个分类再删除。
      </p>
      <template #footer>
        <el-button @click="migrateVisible = false">取消</el-button>
        <el-button
          type="danger"
          :loading="migrating"
          :disabled="!migrateTarget"
          @click="confirmMigrate"
        >
          迁移并删除
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>

<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import { categoryApi } from '../api/index.js';
import { useMetaStore } from '../stores/meta.js';

const meta = useMetaStore();
const loading = ref(false);
const submitting = ref(false);
const dialogVisible = ref(false);
const editingId = ref(null);
const formRef = ref(null);
const migrateVisible = ref(false);
const migrating = ref(false);
const migrateRow = ref(null);
const migrateTarget = ref(null);
const migrateAssetCount = ref(0);

const otherCategories = computed(() =>
  meta.categories.filter((item) => item.id !== migrateRow.value?.id),
);

const form = reactive({
  name: '',
  code: '',
  default_years: 5,
  residual_percent: 5,
  sort: 0,
});

const rules = {
  name: [{ required: true, message: '请输入分类名称', trigger: 'blur' }],
  code: [
    { required: true, message: '请输入分类编码', trigger: 'blur' },
    {
      pattern: /^[A-Za-z0-9_-]{1,30}$/,
      message: '只能包含字母、数字、下划线或短横线',
      trigger: 'blur',
    },
  ],
  default_years: [{ required: true, message: '请输入使用年限', trigger: 'blur' }],
  residual_percent: [{ required: true, message: '请输入残值率', trigger: 'blur' }],
};

async function load() {
  loading.value = true;
  try {
    await meta.loadCategories(true);
  } catch (error) {
    ElMessage.error(error.message || '分类加载失败');
  } finally {
    loading.value = false;
  }
}

function openCreate() {
  editingId.value = null;
  Object.assign(form, { name: '', code: '', default_years: 5, residual_percent: 5, sort: 0 });
  dialogVisible.value = true;
}

function openEdit(row) {
  editingId.value = row.id;
  Object.assign(form, {
    name: row.name,
    code: row.code,
    default_years: Number(row.default_years),
    residual_percent: Math.round(Number(row.residual_rate) * 100),
    sort: Number(row.sort),
  });
  dialogVisible.value = true;
}

async function submit() {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  const payload = {
    name: form.name.trim(),
    code: form.code.trim(),
    default_years: Number(form.default_years),
    residual_rate: Number(form.residual_percent) / 100,
    sort: Number(form.sort),
  };

  submitting.value = true;
  try {
    if (editingId.value) await categoryApi.update(editingId.value, payload);
    else await categoryApi.create(payload);
    ElMessage.success(editingId.value ? '分类已更新' : '分类已创建');
    dialogVisible.value = false;
    await load();
  } catch (error) {
    ElMessage.error(error.message || '保存失败');
  } finally {
    submitting.value = false;
  }
}

async function remove(row) {
  try {
    await ElMessageBox.confirm(
      `确定删除分类「${row.name}」吗？如该分类下仍有资产，会先让你选择迁移的目标分类。`,
      '删除分类',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    );
  } catch {
    return;
  }

  try {
    await categoryApi.remove(row.id);
    ElMessage.success('分类已删除');
    await load();
  } catch (error) {
    if (error.status === 409 && error.details?.reason === 'CATEGORY_IN_USE') {
      migrateRow.value = row;
      migrateAssetCount.value = Number(error.details.assetCount ?? row.asset_count ?? 0);
      migrateTarget.value = null;
      migrateVisible.value = true;
      return;
    }
    ElMessage.error(error.message || '删除失败');
  }
}

async function confirmMigrate() {
  if (!migrateTarget.value) {
    ElMessage.warning('请选择目标分类');
    return;
  }

  migrating.value = true;
  try {
    const result = await categoryApi.remove(migrateRow.value.id, migrateTarget.value);
    ElMessage.success(`分类已删除，${result?.migratedAssets ?? 0} 项资产已迁移`);
    migrateVisible.value = false;
    await load();
  } catch (error) {
    ElMessage.error(error.message || '删除失败');
  } finally {
    migrating.value = false;
  }
}

onMounted(load);
</script>

<style scoped>
.unit {
  margin-left: 8px;
  color: var(--text-4);
}

.migrate-text {
  margin: 0 0 14px;
  line-height: 1.7;
  color: var(--text-2);
}

.migrate-hint {
  margin: 10px 0 0;
  color: var(--text-4);
  font-size: 13px;
}
</style>
