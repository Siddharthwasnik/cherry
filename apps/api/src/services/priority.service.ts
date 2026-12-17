import type { TaskPriority, TaskStatus } from "@cherry/shared";

/**
 * Task shape needed to rank planner tasks. Kept structural (instead of a
 * Prisma type) so the ordering rules stay pure and unit-testable.
 */
export interface PriorityTask {
  id: string;
  title: string;
  status: TaskStatus;
  priority: TaskPriority | null;
  plannedFor: string;
  opportunityId: string | null;
}

const STATUS_WEIGHT: Record<TaskStatus, number> = {
  in_progress: 0,
  todo: 0,
  skipped: 1,
  done: 2,
};

const PRIORITY_WEIGHT: Record<TaskPriority | "none", number> = {
  high: 0,
  medium: 1,
  low: 2,
  none: 3,
};

/**
 * Builds the lookup used by deadline-aware ranking: the nearest upcoming
 * deadline (`YYYY-MM-DD`) for each opportunity, or null when none is known.
 */
export function buildDeadlineLookup(
  opportunities: ReadonlyArray<{ id: string; deadline: string | null }>
): Map<string, string | null> {
  const lookup = new Map<string, string | null>();
  for (const opportunity of opportunities) {
    lookup.set(opportunity.id, opportunity.deadline);
  }
  return lookup;
}

/**
 * Ranks tasks by exam/application urgency.
 *
 * Order:
 * 1. Open work (`todo`, `in_progress`) before `skipped` and `done`.
 * 2. Tasks linked to an opportunity with an upcoming deadline before tasks
 *    without one; among deadlines, the nearest date wins.
 * 3. Explicit priority (`high` → `medium` → `low` → unset).
 * 4. Planned date, then title, for a deterministic tie-break.
 *
 * Pure: returns a new array and never mutates the input or the lookup.
 */
export function sortTasksByPriority<T extends PriorityTask>(
  tasks: readonly T[],
  deadlineByOpportunity: ReadonlyMap<string, string | null>
): T[] {
  const deadlineFor = (task: T): string | null => {
    if (!task.opportunityId) return null;
    return deadlineByOpportunity.get(task.opportunityId) ?? null;
  };

  return [...tasks].sort((a, b) => {
    const statusDiff = STATUS_WEIGHT[a.status] - STATUS_WEIGHT[b.status];
    if (statusDiff !== 0) return statusDiff;

    const aDeadline = deadlineFor(a);
    const bDeadline = deadlineFor(b);
    if (aDeadline !== null && bDeadline !== null && aDeadline !== bDeadline) {
      return aDeadline.localeCompare(bDeadline);
    }
    if (aDeadline !== null && bDeadline === null) return -1;
    if (aDeadline === null && bDeadline !== null) return 1;

    const priorityDiff =
      PRIORITY_WEIGHT[a.priority ?? "none"] - PRIORITY_WEIGHT[b.priority ?? "none"];
    if (priorityDiff !== 0) return priorityDiff;

    const plannedDiff = a.plannedFor.localeCompare(b.plannedFor);
    if (plannedDiff !== 0) return plannedDiff;

    return a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
  });
}
