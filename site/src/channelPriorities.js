// 嵌入渠道在两条路径上的优先级：检索（算查询向量）与建索引，各自一个数字，空 = 这条路径不用该渠道。
// 后端字段：建索引按 priority 分层，检索按 query_priority（空 = 同 priority）分层，
// purpose 决定渠道参与哪条路径（all / query / index）。这里把「每条路径一个数字或空」与这三个字段互相换算。

export const PATHS = ["query", "index"];

function usesPath(channel, path) {
  const purpose = channel.purpose || "all";
  return path === "query" ? purpose !== "index" : purpose !== "query";
}

// 该路径上的生效优先级；不参与该路径时为 null。
export function pathPriority(channel, path) {
  if (!usesPath(channel, path)) return null;
  if (path === "query" && channel.query_priority) return Number(channel.query_priority);
  return Number(channel.priority ?? 100);
}

function isEmpty(value) {
  return value === null || value === undefined || value === "";
}

// 把某条路径的优先级改成 value（空 = 不用）需要写回的字段；两条路径都会变成不用时返回 null（应改用停用）。
export function pathPatch(channel, path, value) {
  const off = isEmpty(value);
  const nextUses = {
    query: path === "query" ? !off : usesPath(channel, "query"),
    index: path === "index" ? !off : usesPath(channel, "index"),
  };
  if (!nextUses.query && !nextUses.index) return null;
  const patch = {
    purpose: nextUses.query && nextUses.index ? "all" : nextUses.query ? "query" : "index",
  };
  if (off) return patch;
  const number = Math.max(1, Math.round(Number(value)));
  if (path === "query") {
    patch.query_priority = number;
  } else {
    patch.priority = number;
    // 检索优先级为空时随 priority 变化：先把检索的当前值固定下来，改建索引不影响检索。
    // （query_priority 写 0 表示清空，所以固定值至少为 1。）
    if (!channel.query_priority) patch.query_priority = Math.max(1, Number(channel.priority ?? 100));
  }
  return patch;
}

// 组内除 channel 外，是否还有启用的渠道用于该路径（防止把某条路径的渠道全部设成不用）。
export function pathCoveredWithout(channels, channel, path) {
  return channels.some((c) => c.id !== channel.id && c.status === "active" && usesPath(c, path));
}
