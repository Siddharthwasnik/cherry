"use client";

import { X } from "lucide-react";
import { useState, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";
import { mergeSkillTokens } from "@/lib/profile-form";

interface SkillsInputProps {
  id: string;
  value: string[];
  onChange: (next: string[]) => void;
  error?: string | null;
  hint?: string;
}

/**
 * Tag-style input: type a skill and press Enter or comma to turn it into a
 * removable tag. Duplicate/over-long entries are rejected with a message.
 */
export function SkillsInput({ id, value, onChange, error, hint }: SkillsInputProps) {
  const [draft, setDraft] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const displayError = error ?? localError;
  const describedBy = displayError ? `${id}-error` : hint ? `${id}-hint` : undefined;

  function commit(raw: string) {
    if (raw.trim() === "") {
      setDraft("");
      return;
    }
    const { skills, rejected } = mergeSkillTokens(value, raw);
    setLocalError(rejected);
    if (skills.length !== value.length) onChange(skills);
    // Keep a rejected token in the input so the user can edit it; otherwise clear.
    setDraft(rejected && skills.length === value.length ? raw.trim() : "");
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      commit(draft);
      return;
    }
    if (event.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(value.slice(0, -1));
      setLocalError(null);
    }
  }

  return (
    <div className="space-y-1.5">
      <div
        className={cn(
          "flex min-h-10 w-full flex-wrap items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5 text-sm transition-colors focus-within:border-red-500 focus-within:ring-2 focus-within:ring-red-500/30 dark:bg-slate-900",
          displayError
            ? "border-red-400 dark:border-red-700"
            : "border-slate-300 dark:border-slate-700"
        )}
      >
        {value.map((skill) => (
          <span
            key={skill}
            className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-100 py-0.5 pl-2 pr-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {skill}
            <button
              type="button"
              onClick={() => {
                onChange(value.filter((item) => item !== skill));
                setLocalError(null);
              }}
              aria-label={`Remove ${skill}`}
              className="rounded-full p-0.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-red-600 dark:text-slate-400 dark:hover:bg-slate-700 dark:hover:text-slate-100"
            >
              <X className="h-3 w-3" aria-hidden="true" />
            </button>
          </span>
        ))}
        <input
          id={id}
          value={draft}
          onChange={(event) => {
            setDraft(event.target.value);
            if (localError) setLocalError(null);
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (draft.trim() !== "") commit(draft);
          }}
          aria-invalid={Boolean(displayError)}
          aria-describedby={describedBy}
          placeholder={value.length === 0 ? "e.g. React, SQL" : undefined}
          className="min-w-24 flex-1 bg-transparent px-1 py-0.5 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
      </div>
      {hint && !displayError ? (
        <p id={`${id}-hint`} className="text-xs text-slate-500 dark:text-slate-400">
          {hint}
        </p>
      ) : null}
      {displayError ? (
        <p id={`${id}-error`} role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {displayError}
        </p>
      ) : null}
    </div>
  );
}
