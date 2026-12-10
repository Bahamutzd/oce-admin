// 嵌入渠道在两条路径上的角色：检索（算查询向量）与建索引，各自是「主用 / 备用 / 不用」。
// 后端字段：建索引按 priority 分层，检索按 query_priority（空 = 同 priority）分层，
// purpose 决定渠道参与哪条路径（all / query / index）。这里把角色与这三个字段互相换算。

export const ROLE_PRIORITY = { primary: 100, backup: 200 };
export const ROLES = ["primary", "backup", "off"];
export const PATHS = ["query", "index"];

function usesPath(channel, path) {
  const purpose = channel.purpose || "all";
  return path === "query" ? purpose !== "index" : purpose !== "query";
}

function effectivePriority(channel, path) {
  if (path === "query" && channel.query_priority) return Number(channel.query_priority);
  return Number(channel.priority ?? ROLE_PRIORITY.primary);
}

// 优先级 ≤ 100 视为主用，更大视为备用；不参与该路径为不用。
export function roleOf(channel, path) {
  if (!usesPath(channel, path)) return "off";
  return effectivePriority(channel, path) <= ROLE_PRIORITY.primary ? "primary" : "backup";
}

// 把某条路径改成 role 需要写回的字段；两条路径都会变成「不用」时返回 null（应改用停用）。
export function rolePatch(channel, path, role) {
  const nextUses = {
    query: path === "query" ? role !== "off" : usesPath(channel, "query"),
    index: path === "index" ? role !== "off" : usesPath(channel, "index"),
  };
  if (!nextUses.query && !nextUses.index) return null;
  const patch = {
    purpose: nextUses.query && nextUses.index ? "all" : nextUses.query ? "query" : "index",
  };
  if (role === "off") return patch;
  const value = ROLE_PRIORITY[role];
  if (path === "query") {
    patch.query_priority = value;
  } else {
    patch.priority = value;
    // 检索优先级为空时随 priority 变化：先把检索角色固定下来，改建索引角色不影响检索。
    if (!channel.query_priority) patch.query_priority = ROLE_PRIORITY[roleOf(channel, "query") === "backup" ? "backup" : "primary"];
  }
  return patch;
}

// 组内除 channel 外，是否还有启用的渠道用于该路径（防止把某条路径的渠道全部设成不用）。
export function pathCoveredWithout(channels, channel, path) {
  return channels.some((c) => c.id !== channel.id && c.status === "active" && usesPath(c, path));
}
