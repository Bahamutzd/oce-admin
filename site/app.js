import {
  Activity, ArchiveRestore, ArrowUpRight, Check, CheckCircle2, ChevronRight,
  CircleAlert, ClockArrowUp, Copy, Eye, EyeOff, Info, KeyRound,
  LayoutDashboard, ListTodo, ListRestart, LoaderCircle, LogOut, Pencil, Play,
  Plus, RefreshCw, RotateCcw, RotateCw, Save, Search, Server, Settings2,
  ShieldCheck, SlidersHorizontal, Sparkles, Trash2, TriangleAlert, Wrench, X,
  createIcons,
} from "lucide";

const icons = {
  Activity, ArchiveRestore, ArrowUpRight, Check, CheckCircle2, ChevronRight,
  CircleAlert, ClockArrowUp, Copy, Eye, EyeOff, Info, KeyRound,
  LayoutDashboard, ListQueue: ListTodo, ListRestart, LoaderCircle, LogOut, Pencil, Play,
  Plus, RefreshCw, RotateCcw, RotateCw, Save, Search, Server, Settings2,
  ShieldCheck, SlidersHorizontal, Sparkles, Trash2, TriangleAlert, Wrench, X,
};

const STORAGE_KEYS = { url: "oce-admin.url", key: "oce-admin.key", remember: "oce-admin.remember" };

const state = {
  url: "",
  key: "",
  remember: true,
  version: null,
  stats: null,
  queue: null,
  credentials: [],
  activity: [],
  pendingConfirm: null,
  activeView: "overview",
};

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

function refreshIcons() {
  createIcons({ icons });
}

function normalizeUrl(value) {
  let url = value.trim();
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  return url.replace(/\/+$/, "");
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]);
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString("en-US");
}

function formatBytes(bytes) {
  const value = Number(bytes || 0);
  if (!value) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const index = Math.min(Math.floor(Math.log(value) / Math.log(1024)), units.length - 1);
  return `${(value / 1024 ** index).toFixed(index ? 1 : 0)} ${units[index]}`;
}

function formatDate(value) {
  if (!value) return "Never";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown";
  return new Intl.DateTimeFormat("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

function nowTime() {
  return new Intl.DateTimeFormat("zh-CN", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(new Date());
}

function showToast(message, type = "success") {
  const item = document.createElement("div");
  item.className = `toast ${type === "error" ? "error" : ""}`;
  item.textContent = message;
  $("#toast-region").append(item);
  setTimeout(() => item.remove(), 4300);
}

function setNotice(message, type = "success") {
  const item = document.createElement("div");
  item.className = `notice ${type === "error" ? "error" : ""}`;
  item.innerHTML = `<i data-lucide="${type === "error" ? "circle-alert" : "check-circle-2"}"></i><span>${escapeHtml(message)}</span>`;
  $("#notice-region").append(item);
  refreshIcons();
  setTimeout(() => item.remove(), 5000);
}

function saveConnection() {
  if (state.remember) {
    localStorage.setItem(STORAGE_KEYS.url, state.url);
    localStorage.setItem(STORAGE_KEYS.key, state.key);
    localStorage.setItem(STORAGE_KEYS.remember, "true");
  } else {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
  }
}

function loadConnection() {
  state.url = localStorage.getItem(STORAGE_KEYS.url) || "";
  state.key = localStorage.getItem(STORAGE_KEYS.key) || "";
  state.remember = localStorage.getItem(STORAGE_KEYS.remember) !== "false";
  $("#connect-url").value = state.url;
  $("#connect-key").value = state.key;
  $("#connect-remember").checked = state.remember;
}

async function request(path, options = {}) {
  const response = await fetch(`${state.url}${path}`, {
    ...options,
    headers: { Accept: "application/json", ...(options.body ? { "Content-Type": "application/json" } : {}), Authorization: `Bearer ${state.key}`, ...(options.headers || {}) },
  });
  const raw = await response.text();
  let body = null;
  try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
  if (!response.ok) {
    const detail = typeof body?.detail === "string" ? body.detail : body?.detail?.error?.message || body?.message || `HTTP ${response.status}`;
    const error = new Error(detail);
    error.status = response.status;
    throw error;
  }
  return body;
}

async function verifyConnection(url, key) {
  const previous = { url: state.url, key: state.key };
  state.url = normalizeUrl(url);
  state.key = key.trim();
  try {
    const [, version] = await Promise.all([request("/health"), request("/version")]);
    await request("/admin/credentials");
    return version;
  } catch (error) {
    state.url = previous.url;
    state.key = previous.key;
    if (error.status === 401) throw new Error("admin key 无效，或后端未配置对应的 ADMIN_API_KEY。");
    if (error instanceof TypeError) throw new Error("无法连接后端。请检查地址、HTTPS 和后端的 CORS_ORIGINS 配置。");
    throw error;
  }
}

function setBusy(button, busy, label) {
  if (!button) return;
  if (busy) {
    button.dataset.originalLabel = button.innerHTML;
    button.disabled = true;
    button.innerHTML = `<i data-lucide="loader-circle" class="spin"></i>${label || "处理中"}`;
  } else {
    button.disabled = false;
    button.innerHTML = button.dataset.originalLabel || button.innerHTML;
  }
  refreshIcons();
}

async function handleConnect(event, formUrl = "#connect-url", formKey = "#connect-key", rememberInput = "#connect-remember") {
  event?.preventDefault();
  const url = normalizeUrl($(formUrl).value);
  const key = $(formKey).value.trim();
  const errorBox = formUrl === "#connect-url" ? $("#connect-error") : null;
  const button = event?.submitter || $(formUrl === "#connect-url" ? "#connect-form button[type=submit]" : "#settings-form button[type=submit]");
  if (!url || !key) return;
  if (errorBox) errorBox.hidden = true;
  setBusy(button, true, "连接中");
  try {
    const version = await verifyConnection(url, key);
    state.url = url;
    state.key = key;
    state.remember = $(rememberInput).checked;
    saveConnection();
    state.version = version;
    showWorkspace();
    await refreshAll();
    if (formUrl !== "#connect-url") setNotice("连接设置已更新");
  } catch (error) {
    if (errorBox) { errorBox.textContent = error.message; errorBox.hidden = false; }
    else setNotice(error.message, "error");
  } finally { setBusy(button, false); }
}

function showWorkspace() {
  $("#connection-screen").hidden = true;
  $("#workspace").hidden = false;
  $("#instance-label").textContent = new URL(state.url).host;
  $("#runtime-url").textContent = state.url;
  $("#settings-url").value = state.url;
  $("#settings-key").value = state.key;
  $("#settings-remember").checked = state.remember;
  $("#page-origin").textContent = window.location.origin;
  $("#runtime-service").textContent = "Online";
  $("#runtime-version").textContent = `版本 ${state.version?.version || "--"}`;
  $("#sidebar-version").textContent = `oce ${state.version?.version || "--"}`;
}

function showConnectionScreen() {
  $("#workspace").hidden = true;
  $("#connection-screen").hidden = false;
  $("#connect-error").hidden = true;
  $("#connect-url").value = state.url;
  $("#connect-key").value = state.key;
}

function activateView(view) {
  state.activeView = view;
  $$(".nav-item[data-view]").forEach((item) => item.classList.toggle("active", item.dataset.view === view));
  $$(".view").forEach((item) => item.classList.toggle("active-view", item.id === `view-${view}`));
  const title = view[0].toUpperCase() + view.slice(1);
  $("#page-title").textContent = title;
  if (view === "credentials") renderCredentials();
}

async function refreshAll() {
  $("#sync-label").textContent = "同步中...";
  const results = await Promise.allSettled([loadStats(), loadQueue(), loadCredentials()]);
  const failed = results.filter((item) => item.status === "rejected");
  $("#sync-label").textContent = `同步于 ${nowTime()}`;
  if (failed.length) setNotice(`${failed.length} 个数据源读取失败：${failed[0].reason.message}`, "error");
  updateOverview();
}

async function loadStats() { state.stats = await request("/admin/stats?window_hours=24"); }
async function loadQueue() { state.queue = await request("/admin/queue"); }
async function loadCredentials() { state.credentials = (await request("/admin/credentials"))?.credentials || []; }

function updateOverview() {
  const stats = state.stats || {};
  const calls = stats.api_calls || {};
  const retrieval = stats.retrieval || {};
  const queue = state.queue || {};
  $("#stat-api-calls").textContent = formatNumber(calls.count);
  $("#stat-api-errors").textContent = `${formatNumber(calls.error_count)} 错误`;
  $("#stat-api-latency").textContent = `${Number(calls.avg_latency_ms || 0).toFixed(1)} ms avg`;
  $("#stat-retrieval").textContent = formatNumber(retrieval.count);
  $("#stat-empty-rate").textContent = `${(Number(retrieval.empty_rate || 0) * 100).toFixed(1)}% 空结果率`;
  $("#stat-tokens").textContent = formatNumber(stats.tokens_total);
  $("#stat-token-kinds").textContent = `${(stats.tokens || []).length} 类别`;
  $("#stat-queue").textContent = formatNumber((queue.main_size || 0) + (queue.inflight || 0) + (queue.db_pending || 0));
  $("#stat-queue-state").textContent = queue.enabled ? "worker enabled" : "worker disabled";
  $("#runtime-worker").textContent = queue.enabled ? "Enabled" : "Disabled";
  $("#runtime-queue").textContent = `${formatNumber(queue.main_size || 0)} main queue`;
  $("#runtime-credentials").textContent = formatNumber(state.credentials.filter((item) => item.status === "active").length);
  $("#runtime-checked").textContent = nowTime();
  $("#runtime-endpoint").textContent = `HTTP / ${state.version?.version || "--"}`;
  $("#overview-window").textContent = `${stats.window_hours || 24}H`;
  ["main", "inflight", "db"].forEach((name) => { $( `#queue-${name}`).textContent = formatNumber(queue[name === "main" ? "main_size" : name === "db" ? "db_pending" : name] || 0); $( `#ops-queue-${name}`).textContent = $( `#queue-${name}`).textContent; });
  const pending = Number(queue.main_size || 0) + Number(queue.inflight || 0) + Number(queue.db_pending || 0);
  $("#queue-foot").textContent = queue.enabled ? "worker is accepting tasks" : "worker is not running";
  $("#queue-bar-fill").style.width = `${Math.min(pending ? 100 : 0, 100)}%`;
  const resource = stats.resource;
  if (resource) {
    const memory = Number(resource.mem_percent || 0);
    const diskUsed = Number(resource.disk_total_bytes || 0) ? (1 - Number(resource.disk_free_bytes || 0) / Number(resource.disk_total_bytes)) * 100 : 0;
    $("#resource-memory").textContent = `${memory.toFixed(1)}%`; $("#resource-memory-bar").style.width = `${Math.min(memory, 100)}%`;
    $("#resource-cpu").textContent = `${Number(resource.cpu_percent || 0).toFixed(1)}%`; $("#resource-cpu-bar").style.width = `${Math.min(Number(resource.cpu_percent || 0), 100)}%`;
    $("#resource-disk").textContent = `${Math.max(diskUsed, 0).toFixed(1)}%`; $("#resource-disk-bar").style.width = `${Math.min(Math.max(diskUsed, 0), 100)}%`;
    $("#resource-updated").textContent = resource.ts ? `sampled ${formatDate(resource.ts)}` : "采样时间未知";
  }
  renderTokenChart(stats.tokens || [], stats.tokens_total || 0);
  $("#credential-count").textContent = `${state.credentials.length} ROWS`;
}

function renderTokenChart(tokens, total) {
  $("#token-total-caption").textContent = `总计 ${formatNumber(total)}`;
  if (!tokens.length) { $("#token-chart").innerHTML = '<div class="empty-state compact">暂无 token 数据</div>'; return; }
  $("#token-chart").innerHTML = tokens.map((token) => {
    const share = total ? (Number(token.total_tokens || 0) / total) * 100 : 0;
    return `<div class="token-row"><span class="token-row-label">${escapeHtml(token.kind)}</span><strong class="token-row-value">${formatNumber(token.total_tokens)}</strong><div class="meter"><span style="width:${Math.max(share, 1)}%"></span></div></div>`;
  }).join("");
}

function filteredCredentials() {
  const search = $("#credential-search").value.trim().toLowerCase();
  const status = $("#credential-status").value;
  return state.credentials.filter((item) => {
    const matchesSearch = !search || [item.name, item.provider, item.embed_model, item.rerank_model].some((value) => String(value || "").toLowerCase().includes(search));
    return matchesSearch && (status === "all" || item.status === status);
  });
}

function renderCredentials() {
  const rows = filteredCredentials();
  $("#credential-count").textContent = `${state.credentials.length} ROWS`;
  $("#credential-updated").textContent = `${rows.length} matching`;
  $("#credential-empty").hidden = rows.length > 0;
  $("#credential-rows").innerHTML = rows.map((item) => `<tr>
    <td><div class="credential-name"><span class="credential-avatar">${escapeHtml((item.name || "?").slice(0, 1).toUpperCase())}</span><div><strong>${escapeHtml(item.name)}</strong><small>key ••••${escapeHtml(item.api_key_last4 || "----")}</small></div></div></td>
    <td><div class="model-cell"><strong>${escapeHtml(item.provider || "Custom provider")}</strong><small>${escapeHtml(item.embed_model || item.rerank_model || "model not set")}</small></div></td>
    <td><span class="status-pill ${item.status === "active" ? "status-active" : "status-disabled"}">${escapeHtml(item.status)}</span></td>
    <td><code>${escapeHtml(item.priority)}</code></td>
    <td><span class="config-copy">${escapeHtml(item.dimensions)}d · ${escapeHtml(item.timeout_seconds)}s</span></td>
    <td><span class="muted">${escapeHtml(formatDate(item.last_used_at))}</span></td>
    <td><div class="actions-cell"><button class="table-action" type="button" data-credential-action="edit" data-id="${item.id}" aria-label="编辑 ${escapeHtml(item.name)}" title="编辑"><i data-lucide="pencil"></i></button><button class="table-action" type="button" data-credential-action="duplicate" data-id="${item.id}" aria-label="复制 ${escapeHtml(item.name)}" title="复制"><i data-lucide="copy"></i></button><button class="table-action danger" type="button" data-credential-action="delete" data-id="${item.id}" aria-label="删除 ${escapeHtml(item.name)}" title="删除"><i data-lucide="trash-2"></i></button></div></td>
  </tr>`).join("");
  refreshIcons();
}

function openModal(id) { const modal = $(`#${id}`); modal.hidden = false; document.body.style.overflow = "hidden"; const focusable = modal.querySelector("input:not([type=hidden]), button"); focusable?.focus(); }
function closeModal(id) { $(`#${id}`).hidden = true; if (!$$(".modal-backdrop:not([hidden])").length) document.body.style.overflow = ""; }

function populateCredentialForm(item = null) {
  $("#credential-form").reset();
  $("#credential-id").value = item?.id || "";
  $("#credential-modal-eyebrow").textContent = item ? "EDIT PROVIDER" : "NEW PROVIDER";
  $("#credential-modal-title").textContent = item ? "编辑凭据" : "添加凭据";
  $("#credential-submit-label").textContent = item ? "保存修改" : "保存凭据";
  $("#credential-key").required = !item;
  $("#credential-key-hint").textContent = item ? "留空则保留原 key" : "创建后只显示尾 4 位";
  const fields = { name: "name", provider: "provider", state: "status", priority: "priority", "embed-model": "embed_model", "rerank-model": "rerank_model", "embed-endpoint": "embed_endpoint", "rerank-endpoint": "rerank_endpoint", dimensions: "dimensions", "batch-size": "max_batch_size", "batch-chars": "max_batch_chars", "input-chars": "max_input_chars", overlap: "input_overlap_chars", timeout: "timeout_seconds", "rate-limit": "rate_limit", note: "note" };
  Object.entries(fields).forEach(([input, key]) => { if (item?.[key] !== null && item?.[key] !== undefined) $(`#credential-${input}`).value = item[key]; });
  openModal("credential-modal");
}

function credentialPayload(form, isUpdate = false) {
  const value = (id) => $(`#credential-${id}`).value.trim();
  const number = (id) => { const raw = value(id); return raw === "" ? null : Number(raw); };
  const payload = { name: value("name"), provider: value("provider") || null, status: $("#credential-state").value, priority: number("priority"), api_key: value("key") || null, embed_model: value("embed-model") || null, rerank_model: value("rerank-model") || null, embed_endpoint: value("embed-endpoint") || null, rerank_endpoint: value("rerank-endpoint") || null, dimensions: number("dimensions"), max_batch_size: number("batch-size"), max_batch_chars: number("batch-chars"), max_input_chars: number("input-chars"), input_overlap_chars: number("overlap"), timeout_seconds: number("timeout"), rate_limit: number("rate-limit"), note: value("note") || null };
  if (isUpdate && !payload.api_key) delete payload.api_key;
  return Object.fromEntries(Object.entries(payload).filter(([key, item]) => item !== null || key === "provider" || key === "note" || key === "rate_limit"));
}

async function saveCredential(event) {
  event.preventDefault();
  const id = $("#credential-id").value;
  const button = event.submitter;
  const errorBox = $("#credential-form-error"); errorBox.hidden = true;
  setBusy(button, true, "保存中");
  try {
    await request(id ? `/admin/credentials/${id}` : "/admin/credentials", { method: id ? "PATCH" : "POST", body: JSON.stringify(credentialPayload(event.target, Boolean(id))) });
    closeModal("credential-modal"); await loadCredentials(); updateOverview(); renderCredentials(); logActivity(id ? "更新凭据" : "创建凭据"); showToast(id ? "凭据已更新" : "凭据已创建");
  } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; } finally { setBusy(button, false); }
}

function openDuplicate(id) { const item = state.credentials.find((credential) => credential.id === id); if (!item) return; $("#duplicate-id").value = id; $("#duplicate-name").value = `${item.name} copy`; $("#duplicate-key").value = ""; $("#duplicate-form-error").hidden = true; openModal("duplicate-modal"); }

async function duplicateCredential(event) {
  event.preventDefault(); const id = $("#duplicate-id").value; const button = event.submitter; const errorBox = $("#duplicate-form-error"); errorBox.hidden = true; setBusy(button, true, "创建中");
  try { await request(`/admin/credentials/${id}/duplicate`, { method: "POST", body: JSON.stringify({ name: $("#duplicate-name").value.trim(), api_key: $("#duplicate-key").value }) }); closeModal("duplicate-modal"); await loadCredentials(); updateOverview(); renderCredentials(); logActivity("复制凭据"); showToast("凭据副本已创建"); } catch (error) { errorBox.textContent = error.message; errorBox.hidden = false; } finally { setBusy(button, false); }
}

function askConfirm(copy, action, dangerLabel = "确认执行") { $("#confirm-copy").textContent = copy; $("#confirm-action").textContent = dangerLabel; state.pendingConfirm = action; openModal("confirm-modal"); }
async function runConfirmed() { const action = state.pendingConfirm; state.pendingConfirm = null; closeModal("confirm-modal"); if (action) await action(); }

async function deleteCredential(id) { const item = state.credentials.find((credential) => credential.id === id); askConfirm(`确定要删除“${item?.name || "此凭据"}”吗？已保存的 provider secret 不可恢复。`, async () => { try { await request(`/admin/credentials/${id}`, { method: "DELETE" }); await loadCredentials(); updateOverview(); renderCredentials(); logActivity(`删除凭据 · ${item?.name || id}`); showToast("凭据已删除"); } catch (error) { showToast(error.message, "error"); } }, "删除凭据"); }

async function reloadCredentials() { const button = $("#reload-credentials"); setBusy(button, true, "加载中"); try { const result = await request("/admin/credentials/reload", { method: "POST" }); logActivity("热加载凭据"); showToast(`凭据池已刷新 · ${result.pool_size ?? 0} active`); await loadCredentials(); updateOverview(); renderCredentials(); } catch (error) { showToast(error.message, "error"); } finally { setBusy(button, false); } }

async function resetQueue() { askConfirm("重置队列会改变待处理任务状态。确认继续吗？", async () => { const button = $("#queue-reset"); setBusy(button, true, "执行中"); try { const result = await request("/admin/queue/reset", { method: "POST", body: JSON.stringify({ mode: $("#queue-reset-mode").value, requeue: $("#queue-reset-requeue").checked }) }); logActivity(`重置队列 · removed ${result.removed}`); showToast(`队列已重置，重新入队 ${result.requeued || 0} 项`); await loadQueue(); updateOverview(); } catch (error) { showToast(error.message, "error"); } finally { setBusy(button, false); } }); }

async function requeueStale() { const button = $("#requeue-stale"); setBusy(button, true, "执行中"); try { const result = await request("/admin/queue/requeue-stale", { method: "POST", body: JSON.stringify({ stale_hours: Number($("#stale-hours").value), limit: Number($("#stale-limit").value) }) }); logActivity(`重新入队 stale · ${result.requeued_count || 0}`); showToast(`已重新入队 ${result.requeued_count || 0} 项`); await loadQueue(); updateOverview(); } catch (error) { showToast(error.message, "error"); } finally { setBusy(button, false); } }

async function runGc() { const dryRun = $("#gc-dry-run").checked; const action = async () => { const button = $("#run-gc"); setBusy(button, true, "执行中"); try { const result = await request("/admin/gc", { method: "POST", body: JSON.stringify({ ttl_days: Number($("#gc-ttl").value), dry_run: dryRun, limit: Number($("#gc-limit").value) }) }); $("#gc-result").hidden = false; $("#gc-result").innerHTML = `${result.dry_run ? "预览完成" : "清理完成"} · expired chains ${result.expired_chains || 0} · expired blobs ${result.expired_blobs || 0} · ${result.dry_run ? `可删除 ${result.deletable_blobs || 0}` : `已删除 ${result.deleted_blobs || 0}`} · skipped inflight ${result.skipped_inflight || 0}`; logActivity(`${result.dry_run ? "GC 预览" : "执行 GC"} · TTL ${result.ttl_days}d`); showToast(result.dry_run ? "GC dry-run 完成" : "GC 已执行"); } catch (error) { showToast(error.message, "error"); } finally { setBusy(button, false); } }; if (dryRun) await action(); else askConfirm("这会删除超过 TTL 且不再被引用的 chain/blob，确认执行吗？", action, "执行删除"); }

function logActivity(label, error = false) { state.activity.unshift({ label, error, time: nowTime() }); state.activity = state.activity.slice(0, 12); renderActivity(); }
function renderActivity() { $("#activity-log").innerHTML = state.activity.length ? state.activity.map((item) => `<div class="activity-item ${item.error ? "error" : ""}"><span class="activity-dot"></span><div><strong>${escapeHtml(item.label)}</strong><small>admin session</small></div><time>${escapeHtml(item.time)}</time></div>`).join("") : '<div class="empty-state compact">尚无操作记录</div>'; }

function bindEvents() {
  $("#connect-form").addEventListener("submit", handleConnect);
  $("#settings-form").addEventListener("submit", (event) => handleConnect(event, "#settings-url", "#settings-key", "#settings-remember"));
  $("#credential-form").addEventListener("submit", saveCredential);
  $("#duplicate-form").addEventListener("submit", duplicateCredential);
  $("#confirm-action").addEventListener("click", runConfirmed);
  $("#refresh-button").addEventListener("click", refreshAll);
  $("#disconnect-button").addEventListener("click", () => { state.url = ""; state.key = ""; showConnectionScreen(); });
  $("#top-settings-button").addEventListener("click", () => activateView("settings"));
  $("#new-credential").addEventListener("click", () => populateCredentialForm());
  $("#reload-credentials").addEventListener("click", reloadCredentials);
  $("#queue-reset").addEventListener("click", resetQueue);
  $("#requeue-stale").addEventListener("click", requeueStale);
  $("#run-gc").addEventListener("click", runGc);
  $("#clear-log").addEventListener("click", () => { state.activity = []; renderActivity(); });
  $("#settings-clear").addEventListener("click", () => { Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key)); state.url = ""; state.key = ""; showConnectionScreen(); });
  $("#credential-search").addEventListener("input", renderCredentials); $("#credential-status").addEventListener("change", renderCredentials);
  document.addEventListener("click", (event) => {
    const nav = event.target.closest("[data-view]"); if (nav) activateView(nav.dataset.view);
    const target = event.target.closest("[data-view-target]"); if (target) activateView(target.dataset.viewTarget);
    const action = event.target.closest("[data-action]"); if (action?.dataset.action === "new-credential") populateCredentialForm();
    const close = event.target.closest("[data-close-modal]"); if (close) closeModal(close.dataset.closeModal);
    const toggle = event.target.closest("[data-toggle-password]"); if (toggle) { const input = $(toggle.dataset.togglePassword); input.type = input.type === "password" ? "text" : "password"; const icon = document.createElement("i"); icon.setAttribute("data-lucide", input.type === "password" ? "eye" : "eye-off"); toggle.querySelector("svg")?.replaceWith(icon); refreshIcons(); }
    const credentialAction = event.target.closest("[data-credential-action]"); if (credentialAction) { const id = Number(credentialAction.dataset.id); if (credentialAction.dataset.credentialAction === "edit") populateCredentialForm(state.credentials.find((item) => item.id === id)); if (credentialAction.dataset.credentialAction === "duplicate") openDuplicate(id); if (credentialAction.dataset.credentialAction === "delete") deleteCredential(id); }
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents(); loadConnection(); renderActivity();
  refreshIcons();
  if (state.url && state.key) { verifyConnection(state.url, state.key).then((version) => { state.version = version; showWorkspace(); refreshAll(); }).catch(() => showConnectionScreen()); }
});
