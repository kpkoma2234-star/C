<template>
  <el-dialog
    :model-value="modelValue"
    :title="isEdit ? '编辑资产' : '新增资产'"
    width="680px"
    :close-on-click-modal="false"
    @update:model-value="(value) => emit('update:modelValue', value)"
  >
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-width="92px"
      class="asset-form"
    >
      <el-row :gutter="16">
        <el-col :span="12">
          <el-form-item label="资产编号" prop="asset_no">
            <el-input
              v-model="form.asset_no"
              :disabled="isEdit"
              placeholder="留空自动生成"
              maxlength="50"
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="资产名称" prop="name">
            <el-input v-model="form.name" placeholder="例如：联想笔记本" maxlength="100" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="资产分类" prop="category_id">
            <el-select v-model="form.category_id" placeholder="请选择分类" style="width: 100%">
              <el-option
                v-for="category in categories"
                :key="category.id"
                :label="category.name"
                :value="category.id"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="使用部门" prop="dept_id">
            <DeptTreeSelect v-model="form.dept_id" width="100%" placeholder="请选择部门" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="规格型号">
            <el-input v-model="form.spec" maxlength="200" placeholder="选填" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="存放地点">
            <el-input v-model="form.location" maxlength="100" placeholder="选填" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="使用人">
            <el-select
              v-model="form.custodian_id"
              filterable
              clearable
              placeholder="选填"
              style="width: 100%"
            >
              <el-option
                v-for="user in userOptions"
                :key="user.id"
                :label="`${user.name}（${user.dept_name}）`"
                :value="user.id"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="状态" prop="status">
            <el-select v-model="form.status" style="width: 100%">
              <el-option
                v-for="(label, value) in STATUS_LABELS"
                :key="value"
                :label="label"
                :value="value"
              />
            </el-select>
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="购入日期">
            <el-date-picker
              v-model="form.purchase_date"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="原值" prop="price">
            <el-input-number
              v-model="form.price"
              :min="0"
              :max="999999999999.99"
              :precision="2"
              :step="100"
              controls-position="right"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="供应商">
            <el-input v-model="form.supplier" maxlength="100" placeholder="选填" />
          </el-form-item>
        </el-col>
        <el-col :span="12">
          <el-form-item label="保修至">
            <el-date-picker
              v-model="form.warranty_until"
              type="date"
              value-format="YYYY-MM-DD"
              placeholder="选择日期"
              style="width: 100%"
            />
          </el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item label="备注">
            <el-input
              v-model="form.remark"
              type="textarea"
              :rows="2"
              maxlength="500"
              show-word-limit
              placeholder="选填"
            />
          </el-form-item>
        </el-col>
      </el-row>
    </el-form>

    <template #footer>
      <el-button @click="emit('update:modelValue', false)">取消</el-button>
      <el-button type="primary" :loading="submitting" @click="submit">保存</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { ElMessage } from 'element-plus';
import DeptTreeSelect from './DeptTreeSelect.vue';
import { assetApi, userApi } from '../api/index.js';
import { STATUS_LABELS } from '../utils/format.js';

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  asset: { type: Object, default: null },
  categories: { type: Array, default: () => [] },
});

const emit = defineEmits(['update:modelValue', 'saved']);
const formRef = ref(null);
const submitting = ref(false);
const userOptions = ref([]);

const isEdit = computed(() => Boolean(props.asset?.id));

const emptyForm = () => ({
  asset_no: '',
  name: '',
  category_id: null,
  dept_id: null,
  spec: '',
  location: '',
  custodian_id: null,
  status: 'IN_STOCK',
  purchase_date: null,
  price: 0,
  supplier: '',
  warranty_until: null,
  remark: '',
});

const form = reactive(emptyForm());

const rules = {
  name: [{ required: true, message: '请输入资产名称', trigger: 'blur' }],
  category_id: [{ required: true, message: '请选择资产分类', trigger: 'change' }],
  dept_id: [{ required: true, message: '请选择使用部门', trigger: 'change' }],
  status: [{ required: true, message: '请选择状态', trigger: 'change' }],
  price: [{ required: true, message: '请输入原值', trigger: 'blur' }],
  asset_no: [
    {
      pattern: /^[A-Za-z0-9_.\-一-龥]*$/,
      message: '只能包含中文、字母、数字、下划线、点或短横线',
      trigger: 'blur',
    },
  ],
};

async function loadUserOptions() {
  try {
    userOptions.value = await userApi.options();
  } catch {
    userOptions.value = [];
  }
}

function fillForm() {
  const asset = props.asset;
  Object.assign(form, emptyForm());
  if (asset) {
    Object.assign(form, {
      asset_no: asset.asset_no ?? '',
      name: asset.name ?? '',
      category_id: asset.category_id ?? null,
      dept_id: asset.dept_id ?? null,
      spec: asset.spec ?? '',
      location: asset.location ?? '',
      custodian_id: asset.custodian_id ?? null,
      status: asset.status ?? 'IN_STOCK',
      purchase_date: asset.purchase_date ?? null,
      price: Number(asset.price) || 0,
      supplier: asset.supplier ?? '',
      warranty_until: asset.warranty_until ?? null,
      remark: asset.remark ?? '',
    });
  }
  formRef.value?.clearValidate();
}

watch(
  () => props.modelValue,
  (visible) => {
    if (!visible) return;
    fillForm();
    loadUserOptions();
  },
);

async function submit() {
  try {
    await formRef.value?.validate();
  } catch {
    return;
  }

  const payload = {
    name: form.name.trim(),
    category_id: form.category_id,
    dept_id: form.dept_id,
    spec: form.spec?.trim() || null,
    location: form.location?.trim() || null,
    custodian_id: form.custodian_id || null,
    status: form.status,
    purchase_date: form.purchase_date || null,
    price: Number(form.price) || 0,
    supplier: form.supplier?.trim() || null,
    warranty_until: form.warranty_until || null,
    remark: form.remark?.trim() || null,
  };
  if (!isEdit.value) payload.asset_no = form.asset_no?.trim() || null;

  submitting.value = true;
  try {
    const saved = isEdit.value
      ? await assetApi.update(props.asset.id, payload)
      : await assetApi.create(payload);
    ElMessage.success(isEdit.value ? '资产已更新' : '资产已创建');
    emit('saved', saved);
    emit('update:modelValue', false);
  } catch (error) {
    ElMessage.error(error.message || '保存失败');
  } finally {
    submitting.value = false;
  }
}
</script>

<style scoped>
.asset-form {
  padding-top: 4px;
}

@media (max-width: 640px) {
  .asset-form :deep(.el-col-12) {
    max-width: 100%;
    flex: 0 0 100%;
  }
}
</style>
