"use client";

import { AlertCircle, CheckCircle2, XCircle } from "lucide-react";
import { CheckStatusBadge } from "@/components/ui/badges";
import { cn } from "@/lib/cn";
import type { EligibilityCheck } from "@/types";

const STATUS_ICONS = {
  pass: CheckCircle2,
  fail: XCircle,
  unverified: AlertCircle,
} as const;

const STATUS_ICON_CLASSES: Record<EligibilityCheck["status"], string> = {
  pass: "text-emerald-600 dark:text-emerald-400",
  fail: "text-red-600 dark:text-red-400",
  unverified: "text-amber-600 dark:text-amber-400",
};

function formatDetailKey(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function formatDetailValue(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) {
    if (value.length === 0) return "None";
    return value
      .map((item) =>
        typeof item === "object" && item !== null
          ? Object.entries(item as Record<string, unknown>)
              .map(([key, entry]) => `${formatDetailKey(key)}: ${formatDetailValue(entry)}`)
              .join(", ")
          : String(item)
      )
      .join("; ");
  }
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

interface EligibilityChecksProps {
  checks: EligibilityCheck[];
  className?: string;
}

/**
 * Per-rule explanations returned by the eligibility evaluator. Each check
 * shows a status icon, label, message and any supporting `details` values.
 */
export function EligibilityChecks({ checks, className }: EligibilityChecksProps) {
  if (checks.length === 0) {
    return (
      <p className={cn("text-sm text-slate-500 dark:text-slate-400", className)}>
        No checks to show yet.
      </p>
    );
  }

  return (
    <ul className={cn("space-y-2", className)}>
      {checks.map((check, index) => {
        const Icon = STATUS_ICONS[check.status];
        const details = check.details
          ? Object.entries(check.details).filter(([, value]) => value !== undefined)
          : [];

        return (
          <li
            key={`${check.rule}-${index}`}
            className="flex items-start gap-2.5 rounded-lg border border-slate-200 bg-slate-50/60 p-3 dark:border-slate-800 dark:bg-slate-950/30"
          >
            <Icon
              className={cn("mt-0.5 h-4 w-4 shrink-0", STATUS_ICON_CLASSES[check.status])}
              aria-hidden="true"
            />
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                  {check.label}
                </span>
                <CheckStatusBadge status={check.status} />
              </div>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">{check.message}</p>

              {details.length > 0 ? (
                <details className="group mt-2 text-xs text-slate-500 dark:text-slate-400">
                  <summary className="cursor-pointer select-none font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-slate-300 dark:hover:text-slate-100">
                    Details
                  </summary>
                  <dl className="mt-1.5 grid gap-x-4 gap-y-1.5 sm:grid-cols-2">
                    {details.map(([key, value]) => (
                      <div key={key} className="min-w-0">
                        <dt className="font-medium text-slate-600 dark:text-slate-300">
                          {formatDetailKey(key)}
                        </dt>
                        <dd className="break-words">{formatDetailValue(value)}</dd>
                      </div>
                    ))}
                  </dl>
                </details>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
