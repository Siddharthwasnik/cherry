import { describe, expect, it } from "vitest";
import {
  buildDeadlineLookup,
  sortTasksByPriority,
  type PriorityTask,
} from "../services/priority.service";

function task(overrides: Partial<PriorityTask> & { id: string }): PriorityTask {
  return {
    title: overrides.id,
    status: "todo",
    priority: null,
    plannedFor: "2026-12-17",
    opportunityId: null,
    ...overrides,
  };
}

describe("buildDeadlineLookup", () => {
  it("maps opportunity ids to their nearest deadline or null", () => {
    const lookup = buildDeadlineLookup([
      { id: "opp-a", deadline: "2027-01-10" },
      { id: "opp-b", deadline: null },
    ]);
    expect(lookup.get("opp-a")).toBe("2027-01-10");
    expect(lookup.get("opp-b")).toBeNull();
    expect(lookup.get("missing")).toBeUndefined();
  });
});

describe("sortTasksByPriority", () => {
  const deadlines = buildDeadlineLookup([
    { id: "sbi", deadline: "2027-01-05" },
    { id: "upsc", deadline: "2027-01-20" },
    { id: "nosoon", deadline: null },
  ]);

  it("ranks tasks linked to the nearest deadline first", () => {
    const tasks = [
      task({ id: "far", opportunityId: "upsc", title: "Far exam" }),
      task({ id: "no-deadline", opportunityId: "nosoon", title: "No deadline" }),
      task({ id: "near", opportunityId: "sbi", title: "Near exam" }),
      task({ id: "unlinked", opportunityId: null, title: "Unlinked" }),
    ];

    expect(sortTasksByPriority(tasks, deadlines).map((t) => t.id)).toEqual([
      "near",
      "far",
      "no-deadline",
      "unlinked",
    ]);
  });

  it("keeps open work ahead of skipped and done tasks even when deadlines differ", () => {
    const tasks = [
      task({ id: "done-near", status: "done", opportunityId: "sbi" }),
      task({ id: "skipped-far", status: "skipped", opportunityId: "upsc" }),
      task({ id: "todo-late", status: "todo", opportunityId: "upsc" }),
      task({ id: "doing-near", status: "in_progress", opportunityId: "sbi" }),
    ];

    expect(sortTasksByPriority(tasks, deadlines).map((t) => t.id)).toEqual([
      "doing-near",
      "todo-late",
      "skipped-far",
      "done-near",
    ]);
  });

  it("breaks ties between equal deadlines by explicit priority, then planned date, then title", () => {
    const tasks = [
      task({ id: "low", opportunityId: "sbi", priority: "low", title: "Alpha" }),
      task({ id: "high", opportunityId: "sbi", priority: "high", title: "Zeta" }),
      task({ id: "medium", opportunityId: "sbi", priority: "medium", title: "Beta" }),
      task({ id: "none", opportunityId: "sbi", priority: null, title: "Aardvark" }),
      task({ id: "high-early", opportunityId: "sbi", priority: "high", plannedFor: "2026-12-16", title: "Zeta" }),
      task({ id: "high-titled", opportunityId: "sbi", priority: "high", title: "Alpha" }),
    ];

    expect(sortTasksByPriority(tasks, deadlines).map((t) => t.id)).toEqual([
      "high-early",
      "high-titled",
      "high",
      "medium",
      "low",
      "none",
    ]);
  });

  it("ignores idle priority when no deadline is attached and uses priority as the main key", () => {
    const tasks = [
      task({ id: "low", priority: "low" }),
      task({ id: "high", priority: "high" }),
      task({ id: "none", priority: null }),
      task({ id: "medium", priority: "medium" }),
    ];
    expect(sortTasksByPriority(tasks, new Map()).map((t) => t.id)).toEqual([
      "high",
      "medium",
      "low",
      "none",
    ]);
  });

  it("treats opportunities missing from the lookup as having no deadline", () => {
    const tasks = [
      task({ id: "unknown", opportunityId: "unknown-opp", priority: "high" }),
      task({ id: "known", opportunityId: "sbi", priority: "low" }),
      task({ id: "none", opportunityId: "nosoon", priority: "low" }),
    ];
    expect(sortTasksByPriority(tasks, deadlines).map((t) => t.id)).toEqual([
      "known",
      "unknown",
      "none",
    ]);
  });

  it("does not mutate the input array", () => {
    const tasks = [
      task({ id: "b", opportunityId: "upsc" }),
      task({ id: "a", opportunityId: "sbi" }),
    ];
    const snapshot = tasks.map((t) => t.id);
    const sorted = sortTasksByPriority(tasks, deadlines);
    expect(sorted).not.toBe(tasks);
    expect(tasks.map((t) => t.id)).toEqual(snapshot);
  });
});
