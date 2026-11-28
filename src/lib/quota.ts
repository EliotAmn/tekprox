// Group limits are a per-student budget: each member's instances in the group
// share maxRamMb / maxCpuCores / maxDiskGb / maxSwapMb, and a member can own
// at most maxInstances instances in the group. maxSwapMb = 0 means no swap limit.
// Pure functions: safe to import from client components.

export type Usage = {
  instances: number;
  ramMb: number;
  cpuCores: number;
  diskGb: number;
  swapMb: number;
};

export type Limits = {
  maxInstances: number;
  maxRamMb: number;
  maxCpuCores: number;
  maxDiskGb: number;
  maxSwapMb: number;
};

export type Resources = Omit<Usage, "instances">;

export const EMPTY_USAGE: Usage = { instances: 0, ramMb: 0, cpuCores: 0, diskGb: 0, swapMb: 0 };

/** Quota violations for `used` + `wanted` (one more instance when `isNew`). Empty = OK. */
export function quotaViolations(limits: Limits, used: Usage, wanted: Resources, isNew: boolean): string[] {
  const errors: string[] = [];
  if (isNew && used.instances >= limits.maxInstances)
    errors.push(`Instance limit reached (${limits.maxInstances} per student)`);
  const check = (label: string, unit: string, total: number, max: number) => {
    if (total > max) errors.push(`${label}: ${total}${unit} in total exceeds your budget of ${max}${unit}`);
  };
  check("RAM", " MB", used.ramMb + wanted.ramMb, limits.maxRamMb);
  check("CPU", " cores", used.cpuCores + wanted.cpuCores, limits.maxCpuCores);
  check("Disk", " GB", used.diskGb + wanted.diskGb, limits.maxDiskGb);
  if (limits.maxSwapMb > 0) check("Swap", " MB", used.swapMb + wanted.swapMb, limits.maxSwapMb);
  return errors;
}

/** Budget left for one more instance (or for resizing one, when `used` excludes it). */
export function remaining(limits: Limits, used: Usage): Resources {
  return {
    ramMb: Math.max(0, limits.maxRamMb - used.ramMb),
    cpuCores: Math.max(0, limits.maxCpuCores - used.cpuCores),
    diskGb: Math.max(0, limits.maxDiskGb - used.diskGb),
    swapMb: Math.max(0, limits.maxSwapMb - used.swapMb),
  };
}
