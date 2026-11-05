<template>
  <div class="page">
    <div class="page-head">
      <div>
        <h1 class="page-title">部门管理</h1>
        <p class="page-sub">
          部门决定用户能看到的数据范围。删除部门前需先移走人员、资产和盘点任务。
        </p>
      </div>
      <el-button type="primary" :icon="Plus" @click="openCreate()">新增部门</el-button>
    </div>

    <el-card shadow="never">
      <el-table
        v-loading="loading"
        :data="meta.departmentTree"
        row-key="id"
        default-expand-all
        :tree-props="{ children: 'children' }"
      >
        <el-table-column prop="name" label="部门名称" min-width="200" />
        <el-table-column prop="code" label="编码" width="120" />
        <el-table-column prop="leader" label="负责人" width="110">
          <template #default="{ row }">{{ row.leader || '-' }}</template>
        </el-table-column>
        <el-table-column label="用户数" width="90" align="right">
          <template #default="{ row }">{{ row.user_count }}</template>
        </el-table-column>
        <el-table-column label="资产数" width="90" align="right">
          <template #default="{ row }">{{ row.asset_count }}</template>
        </el-table-column>
        <el-table-column prop="sort" label="排序" width="80" align="right" />
        <el-table-column label="操作" width="230" fixed="right">
          <template #default="{ row }">
            <el-button link type="primary" @click="openCreate(row)">新增下级</el-button>
            <el-button link type="primary" @click="openEdit(row)">编辑</el-button>
            <el-button link type="danger" @click="remove(row)">删除</el-button>
          </template>
        </el-table-column>
        <template #empty>
          <el-empty description="还没有部门" :image-size="70" />
        </template>
      </el-table>
    </el-card>

    <el-dialog
      v-model="dialogVisible"
      :title="editingId ? '编辑部门' : '新增部门'"
      width="520px"
      :close-on-click-modal="false"
    >
      <el-form ref="formRef" :model="form" :rules="rules" label-width="92px">
        <el-form-item label="上级部门">
          <DeptTreeSelect v-model="form.parent_id" width="100%" placeholder="不选则为顶级部门" />
        </el-form-item>
        <el-form-item label="部门名称" prop="name">
          <el-input v-model="form.name" maxlength="100" />
        </el-form-item>
        <el-form-item label="部门编码" prop="code">
          <el-input v-model="form.code" maxlength="50" placeholder="字母、数字、下划线或短横线" />
        </el-form-item>
        <el-form-item label="负责人">
          <el-input v-model="form.leader" maxlength="50" placeholder="选填" />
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
  </div>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue';
import { ElMessage, ElMessageBox } from 'element-plus';
import { Plus } from '@element-plus/icons-vue';
import DeptTreeSelect from '../components/DeptTreeSelect.vue';
import { departmentApi } from '../api/index.js';
import { useMetaStore } from '../stores/meta.js';

const meta = useMetaStore();
const loading = ref(false);
const submitting = ref(false);
const dialogVisible = ref(false);
const editingId = ref(null);
const formRef = ref(null);

const form = reactive({
  parent_id: null,
  name: '',
  code: '',
  leader: '',
  sort: 0,
});

const rules = {
  name: [{ required: true, message: '请输入部门名称', trigger: 'blur' }],
  code: [
    { required: true, message: '请输入部门编码', trigger: 'blur' },
    {
      pattern: /^[A-Za-z0-9_-]{1,50}$/,
      message: '只能包含字母、数字、下划线或短横线',
      trigger: 'blur',
    },
  ],
};

async function load() {
  loading.value = true;
  try {
    await meta.loadDepartments(true);
  } catch (error) {
    ElMessage.error(error.message || '部门加载失败');
  } finally {
    loading.value = false;
  }
}

function openCreate(parent) {
  editingId.value = null;
  Object.assign(form, {
    parent_id: parent?.id ?? null,
    name: '',
    code: '',
    leader: '',
    sort: 0,
  });
  dialogVisible.value = true;
}

function openEdit(row) {
  editingId.value = row.id;
  Object.assign(form, {
    parent_id: row.parent_id ?? null,
    name: row.name,
    code: row.code,
    leader: row.leader ?? '',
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
    parent_id: form.parent_id || null,
    name: form.name.trim(),
    code: form.code.trim(),
    leader: form.leader?.trim() || null,
    sort: Number(form.sort),
  };

  submitting.value = true;
  try {
    if (editingId.value) await departmentApi.update(editingId.value, payload);
    else await departmentApi.create(payload);
    ElMessage.success(editingId.value ? '部门已更新' : '部门已创建');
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
      `确定删除部门「${row.name}」吗？如仍有下级部门、用户或资产将无法删除。`,
      '删除部门',
      { type: 'warning', confirmButtonText: '删除', cancelButtonText: '取消' },
    );
    await departmentApi.remove(row.id);
    ElMessage.success('部门已删除');
    await load();
  } catch (error) {
    if (error !== 'cancel' && error !== 'close') {
      ElMessage.error(error.message || '删除失败');
    }
  }
}

onMounted(async () => {
  await meta.loadDepartments().catch(() => {});
  load();
});
</script>
