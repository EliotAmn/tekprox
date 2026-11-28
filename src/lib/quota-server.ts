import { db } from "@/lib/db";
import type { Usage } from "@/lib/quota";

/** What a user already uses in a group, optionally ignoring one instance (when resizing it). */
export async function getUserGroupUsage(
  userId: string,
  groupId: string,
  excludeInstanceId?: string
): Promise<Usage> {
  const agg = await db.instance.aggregate({
    where: { userId, groupId, ...(excludeInstanceId && { id: { not: excludeInstanceId } }) },
    _count: true,
    _sum: { ramMb: true, cpuCores: true, diskGb: true, swapMb: true },
  });
  return {
    instances: agg._count,
    ramMb: agg._sum.ramMb ?? 0,
    cpuCores: agg._sum.cpuCores ?? 0,
    diskGb: agg._sum.diskGb ?? 0,
    swapMb: agg._sum.swapMb ?? 0,
  };
}

/** Usage of every (user, group) pair, keyed "userId:groupId". */
export async function getUsageMap(where: { userId?: string; groupId?: { in: string[] } } = {}) {
  const rows = await db.instance.groupBy({
    by: ["userId", "groupId"],
    where,
    _count: true,
    _sum: { ramMb: true, cpuCores: true, diskGb: true, swapMb: true },
  });
  const map: Record<string, Usage> = {};
  for (const r of rows) {
    map[`${r.userId}:${r.groupId}`] = {
      instances: r._count,
      ramMb: r._sum.ramMb ?? 0,
      cpuCores: r._sum.cpuCores ?? 0,
      diskGb: r._sum.diskGb ?? 0,
      swapMb: r._sum.swapMb ?? 0,
    };
  }
  return map;
}
