/**
 * Task Statistics Helpers
 */

import type { TaskStats } from "@/types/task";

/**
 * Compute the number of active (non-completed) operational tasks.
 * Never counts completed tasks as active.
 */
export function computeActiveTasksCount(stats: Pick<TaskStats, "totalTasks" | "completedTasks">): number {
  return Math.max(0, stats.totalTasks - stats.completedTasks);
}
