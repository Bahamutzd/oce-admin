// 嵌入渠道在两条路径上的优先级：检索（算查询向量）与建索引，各自一个数字，空 = 这条路径不用该渠道。
// 后端字段：建索引按 priority 分层，检索按 query_priority（空 = 同 priority）分层，
// purpose 决定渠道参与哪条路径（all / query / index）。这里把「每条路径一个数字或空」与这三个字段互相换算。
// 注意 PATCH 里 query_priority 写 0 表示清空（回到同 priority），所以检索优先级 0 只有在建索引优先级也为 0 时才能表达。

export const PATHS = ["query", "index"];

export function usesPath(channel, path) {
  const purpose = channel.purpose || "all";
  return path === "query" ? purpose !== "index" : purpose !== "query";
}

// 该路径上的生效优先级；不参与该路径时为 null。
export function pathPriority(channel, path) {
  if (!usesPath(channel, path)) return null;
  if (path === "query" && channel.query_priority) return Number(channel.query_priority);
  return Number(channel.priority ?? 100);
}

export function isEmptyPriority(value) {
  return value === null || value === undefined || value === "";
}

// 把某条路径的优先级改成 value（空 = 不用）。返回 { patch }（要写回的字段）或 { error }（i18n 键，应拦下）。
// 只改这一条路径：另一条路径的生效值保持不变，无法无损表达时返回错误而不是悄悄改值。
export function pathPatch(channel, path, value) {
  const off = isEmptyPriority(value);
  const nextUses = {
    query: path === "query" ? !off : usesPath(channel, "query"),
    index: path === "index" ? !off : usesPath(channel, "index"),
  };
  if (!nextUses.query && !nextUses.index) return { error: "pathBothOff" };
  const patch = {
    purpose: nextUses.query && nextUses.index ? "all" : nextUses.query ? "query" : "index",
  };
  if (off) return { patch };
  const number = Number(value);
  if (!Number.isInteger(number) || number < 0) return { error: "pathInvalid" };
  const indexPriority = Number(channel.priority ?? 100);
  if (path === "query") {
    if (number === 0 && indexPriority !== 0) {
      // 检索 0 只能写成「query_priority 清空 + priority 为 0」：只有不参与建索引时改 priority 才无副作用。
      if (nextUses.index) return { error: "pathZeroQuery" };
      patch.priority = 0;
    }
    patch.query_priority = number;
    return { patch };
  }
  patch.priority = number;
  // 检索优先级为空时随 priority 变化：先把检索的当前值固定下来，改建索引不影响检索。
  if (!channel.query_priority && usesPath(channel, "query") && number !== indexPriority) {
    if (indexPriority === 0) return { error: "pathZeroPinned" };
    patch.query_priority = indexPriority;
  }
  return { patch };
}

// 组内除 channel 外，是否还有启用的渠道用于该路径（防止把某条路径的渠道全部设成不用）。
export function pathCoveredWithout(channels, channel, path) {
  return channels.some((c) => c.id !== channel.id && c.status === "active" && usesPath(c, path));
}
