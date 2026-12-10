<script setup>
import { computed, reactive, ref } from "vue";
import { useI18n } from "vue-i18n";
import { ElMessage, ElMessageBox } from "element-plus";
import { Check, Delete, EditPen, Plus, VideoPause, VideoPlay } from "@element-plus/icons-vue";
import { PATHS, ROLES, pathCoveredWithout, roleOf, rolePatch } from "./channelRoles.js";

// 模型分组区：按嵌入 / 重排分两栏展示分组卡片，含组内渠道与运行时统计。
// 状态（分组、凭据、运行时统计）由 App.vue 持有；本组件只负责展示和分组本身的增删改。
const props = defineProps({
  api: { type: Object, default: null },
  groups: { type: Array, default: () => [] },
  credentials: { type: Array, default: () => [] },
  runtime: { type: Array, default: () => [] },
  groupsError: { type: String, default: "" },
  runtimeError: { type: String, default: "" },
});
const emit = defineEmits(["changed", "add-channel", "edit-channel"]);
const { t } = useI18n();

const columns = [
  { kind: "embed", label: "kindEmbed" },
  { kind: "rerank", label: "kindRerank" },
];
const groupsOf = (kind) => props.groups.filter((g) => g.kind === kind);
const channelsOf = (group) =>
  props.credentials
    .filter((c) => c.group_id === group.id)
    .sort((a, b) => a.priority - b.priority || a.id - b.id);
const runtimeById = computed(() => {
  const map = {};
  for (const item of props.runtime) map[item.credential_id] = item;
  return map;
});

function num(value) {
  return Number(value || 0).toLocaleString();
}
function limitSummary(c) {
  const parts = [];
  if (c.rate_limit) parts.push(`${t("rpmShort")} ${num(c.rate_limit)}`);
  if (c.tpm_limit) parts.push(`${t("tpmShort")} ${num(c.tpm_limit)}`);
  if (c.max_concurrency) parts.push(`${t("concShort")} ${num(c.max_concurrency)}`);
  if (c.max_batch_size) parts.push(`${t("batchShort")} ${num(c.max_batch_size)}`);
  return parts.length ? parts.join(" · ") : t("unlimited");
}
function groupSummary(g) {
  if (g.kind === "embed") return g.dimensions ? `${g.dimensions}d` : "";
  const parts = [];
  if (g.top_n) parts.push(`${t("topNShort")} ${g.top_n}`);
  if (g.min_score !== null && g.min_score !== undefined) parts.push(`≥ ${g.min_score}`);
  return parts.join(" · ");
}
function errorText(error) {
  return error?.message || t("error");
}

// ---- 启用 / 停用 / 删除 ----
const busyId = ref(null);
// 分组变更后自动热加载；热加载失败只提示，不回滚分组状态。
async function reloadAfter(doneKey) {
  try {
    const result = await props.api.reloadCredentials();
    ElMessage.success(`${t(doneKey)} · ${t("autoReloaded", { count: result?.pool_size ?? 0 })}`);
  } catch (error) {
    ElMessage.warning(`${t(doneKey)} · ${t("autoReloadFailed", { error: errorText(error) })}`);
  }
}
async function setActive(group, active) {
  busyId.value = group.id;
  try {
    if (active) await props.api.activateModelGroup(group.id);
    else await props.api.updateModelGroup(group.id, { status: "disabled" });
    await reloadAfter(active ? "groupActivated" : "groupDeactivated");
  } catch (error) {
    ElMessage.error(errorText(error));
  } finally {
    busyId.value = null;
    emit("changed");
  }
}
async function removeGroup(group) {
  if (group.channel_count > 0) {
    ElMessage.warning(t("deleteGroupBlocked"));
    return;
  }
  try {
    await ElMessageBox.confirm(t("confirmDeleteGroup", { name: group.name }), t("confirm"), {
      type: "warning",
      confirmButtonText: t("remove"),
      cancelButtonText: t("cancel"),
    });
    await props.api.deleteModelGroup(group.id);
    ElMessage.success(t("groupDeleted"));
    emit("changed");
  } catch (error) {
    if (error !== "cancel" && error !== "close") ElMessage.error(errorText(error));
  }
}

// ---- 嵌入渠道的用途：检索 / 建索引各选「主用 / 备用 / 不用」，改了立即保存并热加载 ----
const pathLabel = { query: "roleQuery", index: "roleIndex" };
const roleLabel = { primary: "rolePrimary", backup: "roleBackup", off: "roleOff" };
const roleBusyId = ref(null);
async function setRole(group, channel, path, role) {
  if (role === roleOf(channel, path)) return;
  if (role === "off" && channel.status === "active" && !pathCoveredWithout(channelsOf(group), channel, path)) {
    ElMessage.warning(t("pathNeedsChannel", { path: t(pathLabel[path]) }));
    return;
  }
  const patch = rolePatch(channel, path, role);
  if (!patch) {
    ElMessage.warning(t("roleBothOff"));
    return;
  }
  roleBusyId.value = channel.id;
  try {
    await props.api.updateCredential(channel.id, patch);
    await reloadAfter("roleSaved");
  } catch (error) {
    ElMessage.error(errorText(error));
  } finally {
    roleBusyId.value = null;
    emit("changed");
  }
}

// ---- 分组对话框 ----
function defaultGroup(kind = "embed") {
  return {
    kind,
    name: "",
    model: "",
    dimensions: null,
    max_input_chars: null,
    input_overlap_chars: null,
    query_instruction: "",
    top_n: null,
    min_score: null,
    note: "",
  };
}
const groupDialog = ref(false);
const editingGroup = ref(null);
const groupFormRef = ref(null);
const groupSubmitting = ref(false);
const groupForm = reactive(defaultGroup());
const groupRules = computed(() => ({
  name: [{ required: true, message: t("required"), trigger: "blur" }],
  model: [{ required: true, message: t("required"), trigger: "blur" }],
  dimensions: [
    {
      validator: (_rule, value, callback) =>
        groupForm.kind === "embed" && !(Number(value) > 0)
          ? callback(new Error(t("dimensionsRequired")))
          : callback(),
      trigger: "change",
    },
  ],
}));
function openGroup(kind, group = null) {
  editingGroup.value = group;
  Object.assign(groupForm, defaultGroup(kind), group || {}, {
    query_instruction: group?.query_instruction || "",
    note: group?.note || "",
  });
  groupDialog.value = true;
}
const EMBED_FIELDS = ["dimensions", "max_input_chars", "input_overlap_chars", "query_instruction"];
const RERANK_FIELDS = ["top_n", "min_score"];
function groupPayload(isUpdate) {
  const payload = { name: groupForm.name.trim(), model: groupForm.model.trim(), note: groupForm.note };
  if (!isUpdate) payload.kind = groupForm.kind;
  // 只发送本类型用得上的字段；空串 / null 在创建时省略，更新时保持原样不改。
  for (const key of groupForm.kind === "embed" ? EMBED_FIELDS : RERANK_FIELDS) {
    const value = groupForm[key];
    if (value === "" || value === null || value === undefined) {
      // 编辑时清空查询指令需要显式发空串；数值字段无法清空（后端 None = 不改）
      if (isUpdate && key === "query_instruction") payload[key] = "";
      continue;
    }
    payload[key] = typeof value === "string" ? value.trim() : value;
  }
  return payload;
}
async function saveGroup() {
  try {
    await groupFormRef.value.validate();
  } catch {
    return;
  }
  groupSubmitting.value = true;
  try {
    if (editingGroup.value) await props.api.updateModelGroup(editingGroup.value.id, groupPayload(true));
    else await props.api.createModelGroup(groupPayload(false));
    ElMessage.success(editingGroup.value ? t("groupUpdated") : t("groupCreated"));
    groupDialog.value = false;
    emit("changed");
  } catch (error) {
    ElMessage.error(errorText(error));
  } finally {
    groupSubmitting.value = false;
  }
}
</script>

<template>
  <el-card class="panel-card group-board" shadow="never">
    <template #header>
      <div class="panel-header">
        <div>
          <div class="overline">{{ $t("modelGroups") }} / {{ groups.length }}</div>
          <h3>{{ $t("modelGroups") }}</h3>
          <p class="group-hint">{{ $t("modelGroupsHint") }}</p>
        </div>
      </div>
    </template>
    <el-alert v-if="groupsError" type="warning" :closable="false" show-icon :title="`${$t('groupsUnavailable')}：${groupsError}`" />
    <el-alert v-if="runtimeError && !groupsError" class="group-alert" type="info" :closable="false" show-icon :title="`${$t('runtimeUnavailable')}：${runtimeError}`" />
    <el-row :gutter="16">
      <el-col v-for="col in columns" :key="col.kind" :xs="24" :md="12">
        <div class="group-column-head">
          <strong>{{ $t(col.label) }}</strong>
          <el-button text size="small" :icon="Plus" @click="openGroup(col.kind)">{{ $t("addGroup") }}</el-button>
        </div>
        <el-empty v-if="!groupsOf(col.kind).length" :description="$t('noGroups')" :image-size="48" />
        <div v-for="group in groupsOf(col.kind)" :key="group.id" class="group-card" :class="{ 'is-active': group.status === 'active' }">
          <div class="group-card-head">
            <div class="group-title">
              <strong>{{ group.name }}</strong>
              <small>{{ group.model }}<template v-if="groupSummary(group)"> · {{ groupSummary(group) }}</template></small>
            </div>
            <el-tag :type="group.status === 'active' ? 'success' : 'info'" effect="light">{{ group.status === "active" ? $t("groupActive") : $t("groupDisabled") }}</el-tag>
          </div>
          <div class="group-meta">{{ $t("channelCount", { count: group.channel_count, active: group.active_channel_count }) }}</div>
          <div v-if="group.kind === 'embed'" class="group-meta">{{ $t("rolesHint") }}</div>
          <div class="group-actions">
            <el-button v-if="group.status !== 'active'" size="small" type="primary" plain :icon="VideoPlay" :loading="busyId === group.id" @click="setActive(group, true)">{{ $t("activate") }}</el-button>
            <el-button v-else size="small" plain :icon="VideoPause" :loading="busyId === group.id" @click="setActive(group, false)">{{ $t("deactivate") }}</el-button>
            <el-button size="small" plain :icon="Plus" @click="emit('add-channel', group)">{{ $t("addChannel") }}</el-button>
            <span class="toolbar-spacer"></span>
            <el-button text circle size="small" :icon="EditPen" :aria-label="$t('edit')" @click="openGroup(group.kind, group)" />
            <el-tooltip :disabled="group.channel_count === 0" :content="$t('deleteGroupBlocked')" placement="top">
              <span>
                <el-button text circle size="small" type="danger" :icon="Delete" :aria-label="$t('remove')" :disabled="group.channel_count > 0" @click="removeGroup(group)" />
              </span>
            </el-tooltip>
          </div>
          <div class="group-channels">
            <div v-if="!channelsOf(group).length" class="muted">{{ $t("noChannels") }}</div>
            <div v-for="c in channelsOf(group)" :key="c.id" class="group-channel" :class="{ 'is-off': c.status !== 'active' }">
              <div class="group-channel-main">
                <a class="group-channel-name" href="#" @click.prevent="emit('edit-channel', c)">{{ c.name }}</a>
                <el-tag v-if="c.status !== 'active'" size="small" type="info" effect="plain">{{ $t("disabled") }}</el-tag>
                <small>{{ c.provider || $t("customProvider") }} · {{ c.model || $t("modelNotSet") }}<template v-if="group.kind !== 'embed'"> · P{{ c.priority }}</template></small>
              </div>
              <div v-if="group.kind === 'embed'" class="group-channel-roles">
                <label v-for="path in PATHS" :key="path">
                  <span>{{ $t(pathLabel[path]) }}</span>
                  <el-select
                    :model-value="roleOf(c, path)"
                    size="small"
                    :loading="roleBusyId === c.id"
                    :disabled="roleBusyId === c.id"
                    :aria-label="`${c.name} ${$t(pathLabel[path])}`"
                    @change="(role) => setRole(group, c, path, role)"
                  >
                    <el-option v-for="role in ROLES" :key="role" :value="role" :label="$t(roleLabel[role])" />
                  </el-select>
                </label>
              </div>
              <small class="group-channel-limits">{{ limitSummary(c) }}</small>
              <small v-if="runtimeById[c.id]" class="group-channel-stats">
                {{ $t("statRequests") }} {{ num(runtimeById[c.id].requests) }} ·
                {{ $t("statSuccess") }} {{ num(runtimeById[c.id].successes) }} ·
                {{ $t("statRateLimited") }} {{ num(runtimeById[c.id].rate_limited) }} ·
                {{ $t("statFailures") }} {{ num(runtimeById[c.id].failures) }} ·
                {{ $t("statInFlight") }} {{ num(runtimeById[c.id].in_flight) }}
                <template v-if="runtimeById[c.id].cooldown_seconds > 0"> · <span class="group-cooldown">{{ $t("statCooldown") }} {{ Math.ceil(runtimeById[c.id].cooldown_seconds) }}{{ $t("seconds") }}</span></template>
              </small>
            </div>
          </div>
        </div>
      </el-col>
    </el-row>
  </el-card>

  <el-dialog v-model="groupDialog" :title="editingGroup ? $t('editGroup') : $t('addGroup')" width="min(640px, calc(100vw - 30px))" destroy-on-close>
    <el-form ref="groupFormRef" :model="groupForm" :rules="groupRules" label-position="top" class="credential-form">
      <el-row :gutter="14">
        <el-col :xs="24" :sm="12">
          <el-form-item :label="$t('kind')">
            <el-select v-model="groupForm.kind" :disabled="!!editingGroup">
              <el-option value="embed" :label="$t('kindEmbed')" />
              <el-option value="rerank" :label="$t('kindRerank')" />
            </el-select>
            <div v-if="editingGroup" class="field-hint">{{ $t("kindImmutable") }}</div>
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12">
          <el-form-item :label="$t('name')" prop="name"><el-input v-model="groupForm.name" /></el-form-item>
        </el-col>
        <el-col :span="24">
          <el-form-item :label="$t('modelClass')" prop="model">
            <el-input v-model="groupForm.model" placeholder="Qwen3-Embedding-0.6B" />
            <div class="field-hint">{{ $t("modelClassHint") }}</div>
          </el-form-item>
        </el-col>
        <template v-if="groupForm.kind === 'embed'">
          <el-col :xs="24" :sm="8">
            <el-form-item :label="$t('dimensions')" prop="dimensions">
              <el-input-number v-model="groupForm.dimensions" :min="1" controls-position="right" />
              <div class="field-hint">{{ $t("groupDimensionsHint") }}</div>
            </el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8">
            <el-form-item :label="$t('maxInputChars')"><el-input-number v-model="groupForm.max_input_chars" :min="0" controls-position="right" /></el-form-item>
          </el-col>
          <el-col :xs="12" :sm="8">
            <el-form-item :label="$t('inputOverlapChars')"><el-input-number v-model="groupForm.input_overlap_chars" :min="0" controls-position="right" /></el-form-item>
          </el-col>
          <el-col :span="24">
            <el-form-item :label="$t('queryInstruction')">
              <el-input v-model="groupForm.query_instruction" type="textarea" :rows="2" :placeholder="$t('queryInstructionHint')" />
            </el-form-item>
          </el-col>
        </template>
        <template v-else>
          <el-col :xs="12" :sm="12">
            <el-form-item :label="$t('topN')"><el-input-number v-model="groupForm.top_n" :min="0" controls-position="right" /></el-form-item>
          </el-col>
          <el-col :xs="12" :sm="12">
            <el-form-item :label="$t('minScore')"><el-input-number v-model="groupForm.min_score" :min="0" :max="1" :step="0.01" controls-position="right" /></el-form-item>
          </el-col>
        </template>
        <el-col :span="24">
          <el-form-item :label="$t('note')"><el-input v-model="groupForm.note" type="textarea" :rows="2" /></el-form-item>
        </el-col>
      </el-row>
    </el-form>
    <template #footer>
      <el-button @click="groupDialog = false">{{ $t("cancel") }}</el-button>
      <el-button type="primary" :loading="groupSubmitting" :icon="Check" @click="saveGroup">{{ editingGroup ? $t("saveChanges") : $t("save") }}</el-button>
    </template>
  </el-dialog>
</template>
