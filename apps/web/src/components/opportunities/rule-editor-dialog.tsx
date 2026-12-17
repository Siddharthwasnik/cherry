"use client";

import { ruleVersionSchema, type CandidateCategory } from "@cherry/shared";
import { Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import { CANDIDATE_CATEGORY_OPTIONS } from "@/lib/constants";
import {
  apiErrorMessage,
  apiFieldErrors,
  clearFieldErrorsFor,
  firstErrorUnder,
  parseWithSchema,
  type FieldErrorMap,
} from "@/lib/forms";
import { useCreateRuleVersion } from "@/lib/hooks/use-eligibility";
import { useSession } from "@/lib/hooks/use-session";
import {
  emptyRelaxationRow,
  emptyRuleFormValues,
  ruleFormValuesToPayload,
  ruleToFormValues,
  type RelaxationRowValues,
  type RuleFormValues,
} from "@/lib/rule-form";
import type { RuleVersion } from "@/types";

interface RuleEditorDialogProps {
  opportunityId: string;
  /** Active rule to prefill from when publishing a new version. */
  activeRule?: RuleVersion | null;
  onClose: () => void;
}

/**
 * Publishes a new eligibility rule version. Mounted only while open, so the
 * form starts from the active rule (or blank defaults) every time.
 */
export function RuleEditorDialog({
  opportunityId,
  activeRule,
  onClose,
}: RuleEditorDialogProps) {
  const { toast } = useToast();
  const { data: user } = useSession();
  const userEmail = user?.email ?? null;
  const createRule = useCreateRuleVersion(opportunityId);

  const [values, setValues] = useState<RuleFormValues>(() =>
    ruleToFormValues(activeRule ?? null)
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = createRule.isPending;

  const relaxationsError = firstErrorUnder(fieldErrors, "relaxations");
  const degreesError = firstErrorUnder(fieldErrors, "allowedDegrees");
  const branchesError = firstErrorUnder(fieldErrors, "allowedBranches");

  function update<K extends keyof RuleFormValues>(key: K, value: RuleFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
    setFieldErrors((current) => clearFieldErrorsFor(current, key));
  }

  function updateRelaxation(index: number, patch: Partial<RelaxationRowValues>) {
    setValues((current) => ({
      ...current,
      relaxations: current.relaxations.map((row, rowIndex) =>
        rowIndex === index ? { ...row, ...patch } : row
      ),
    }));
    setFormError(null);
    setFieldErrors((current) => clearFieldErrorsFor(current, "relaxations"));
  }

  function addRelaxation() {
    setValues((current) => ({
      ...current,
      relaxations: [...current.relaxations, emptyRelaxationRow()],
    }));
    setFormError(null);
  }

  function removeRelaxation(index: number) {
    setValues((current) => ({
      ...current,
      relaxations: current.relaxations.filter((_, rowIndex) => rowIndex !== index),
    }));
    setFormError(null);
    setFieldErrors((current) => clearFieldErrorsFor(current, "relaxations"));
  }

  function describedBy(id: string, key: string, hasHint = false): string | undefined {
    if (fieldErrors[key]) return `${id}-error`;
    return hasHint ? `${id}-hint` : undefined;
  }

  function listDescribedBy(id: string, error: string | null, hasHint: boolean): string | undefined {
    if (error) return `${id}-error`;
    return hasHint ? `${id}-hint` : undefined;
  }

  function focusFirstInvalid() {
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[role="dialog"] [aria-invalid="true"]')?.focus();
    });
  }

  function handleClose() {
    if (!pending) onClose();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (values.verified && !userEmail) {
      setFormError(
        "We couldn't read your account email to record verification. Refresh the page and try again."
      );
      return;
    }

    const parsed = parseWithSchema(
      ruleVersionSchema,
      ruleFormValuesToPayload(values, userEmail)
    );
    if (!parsed.ok) {
      setFieldErrors(parsed.errors);
      focusFirstInvalid();
      return;
    }
    setFieldErrors({});

    try {
      const { ruleVersion } = await createRule.mutateAsync(parsed.data);
      toast({
        title: `Rule version ${ruleVersion.version} published`,
        description: ruleVersion.verifiedBy
          ? "Marked as verified against the official notification."
          : "Saved without verification — eligibility will show needs review.",
        variant: "success",
      });
      onClose();
    } catch (error) {
      const serverErrors = apiFieldErrors(error);
      setFieldErrors(serverErrors);
      setFormError(apiErrorMessage(error));
      if (Object.keys(serverErrors).length > 0) focusFirstInvalid();
    }
  }

  return (
    <Dialog
      open
      onClose={handleClose}
      size="lg"
      title={activeRule ? "New rule version" : "Add eligibility rule"}
      description={
        activeRule
          ? `Publishing creates version ${activeRule.version + 1} and deactivates version ${activeRule.version}.`
          : "Rules are versioned per opportunity. Only verified rules drive automatic eligibility results."
      }
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-5">
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            {formError}
          </div>
        ) : null}

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Notification
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Notification reference"
              htmlFor="rule-notification-ref"
              error={fieldErrors.notificationRef}
            >
              <Input
                id="rule-notification-ref"
                name="notificationRef"
                type="text"
                maxLength={200}
                data-dialog-autofocus
                placeholder="e.g. SSC-CGL-2027-01"
                value={values.notificationRef}
                onChange={(event) => update("notificationRef", event.target.value)}
                aria-invalid={Boolean(fieldErrors.notificationRef)}
                aria-describedby={describedBy("rule-notification-ref", "notificationRef")}
              />
            </Field>

            <Field
              label="Age cutoff date"
              htmlFor="rule-cutoff-date"
              error={fieldErrors.ageCutoffDate}
              hint="Age is calculated exactly as on this date."
            >
              <Input
                id="rule-cutoff-date"
                name="ageCutoffDate"
                type="date"
                value={values.ageCutoffDate}
                onChange={(event) => update("ageCutoffDate", event.target.value)}
                aria-invalid={Boolean(fieldErrors.ageCutoffDate)}
                aria-describedby={describedBy("rule-cutoff-date", "ageCutoffDate", true)}
              />
            </Field>

            <Field
              label="Source"
              htmlFor="rule-source"
              error={fieldErrors.source}
              hint="Official notification link or where these criteria came from."
              className="sm:col-span-2"
            >
              <Input
                id="rule-source"
                name="source"
                type="text"
                maxLength={500}
                placeholder="e.g. https://ssc.gov.in/notice.pdf"
                value={values.source}
                onChange={(event) => update("source", event.target.value)}
                aria-invalid={Boolean(fieldErrors.source)}
                aria-describedby={describedBy("rule-source", "source", true)}
              />
            </Field>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Age criteria
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Minimum age"
              htmlFor="rule-min-age"
              error={fieldErrors.minAge}
              hint="Leave blank if there is no minimum."
            >
              <Input
                id="rule-min-age"
                name="minAge"
                type="number"
                inputMode="numeric"
                min={14}
                max={80}
                step={1}
                placeholder="e.g. 18"
                value={values.minAge}
                onChange={(event) => update("minAge", event.target.value)}
                aria-invalid={Boolean(fieldErrors.minAge)}
                aria-describedby={describedBy("rule-min-age", "minAge", true)}
              />
            </Field>

            <Field
              label="Maximum age"
              htmlFor="rule-max-age"
              error={fieldErrors.maxAge}
              hint="Before relaxations are added."
            >
              <Input
                id="rule-max-age"
                name="maxAge"
                type="number"
                inputMode="numeric"
                min={14}
                max={80}
                step={1}
                placeholder="e.g. 32"
                value={values.maxAge}
                onChange={(event) => update("maxAge", event.target.value)}
                aria-invalid={Boolean(fieldErrors.maxAge)}
                aria-describedby={describedBy("rule-max-age", "maxAge", true)}
              />
            </Field>
          </div>

          <div className="space-y-2 rounded-lg border border-slate-200 p-3 dark:border-slate-800">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-sm font-medium text-slate-800 dark:text-slate-200">
                  Age relaxations
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  A relaxation applies when every condition in its row matches. Matching
                  relaxations add up (e.g. OBC-NCL +3 and PwBD +10 = +13 years).
                </p>
              </div>
              <Button type="button" variant="outline" size="sm" onClick={addRelaxation}>
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add relaxation
              </Button>
            </div>

            {values.relaxations.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No age relaxations for this rule.
              </p>
            ) : (
              <div className="space-y-2">
                {values.relaxations.map((row, index) => {
                  const rowError =
                    fieldErrors[`relaxations.age.${index}`] ??
                    fieldErrors[`relaxations.age.${index}.years`];
                  const rowErrorId = `rule-relaxation-${index}-error`;
                  return (
                  <div
                    key={index}
                    className="grid gap-2 rounded-lg border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem_auto] sm:items-end dark:border-slate-800 dark:bg-slate-900/50"
                  >
                    <div className="space-y-1">
                      <label
                        htmlFor={`rule-relaxation-${index}-category`}
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Category
                      </label>
                      <Select
                        id={`rule-relaxation-${index}-category`}
                        value={row.category}
                        onChange={(event) =>
                          updateRelaxation(index, {
                            category: event.target.value as "" | CandidateCategory,
                          })
                        }
                      >
                        <option value="">Any category</option>
                        {CANDIDATE_CATEGORY_OPTIONS.map((option) => (
                          <option key={option.value} value={option.value}>
                            {option.label}
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`rule-relaxation-${index}-pwbd`}
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        PwBD status
                      </label>
                      <Select
                        id={`rule-relaxation-${index}-pwbd`}
                        value={row.pwbd}
                        onChange={(event) =>
                          updateRelaxation(index, {
                            pwbd: event.target.value as "" | "true" | "false",
                          })
                        }
                      >
                        <option value="">Any candidate</option>
                        <option value="true">PwBD candidates only</option>
                        <option value="false">Non-PwBD candidates only</option>
                      </Select>
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`rule-relaxation-${index}-years`}
                        className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                      >
                        Years
                      </label>
                      <Input
                        id={`rule-relaxation-${index}-years`}
                        type="number"
                        inputMode="numeric"
                        min={0}
                        max={30}
                        step={1}
                        value={row.years}
                        aria-invalid={Boolean(rowError)}
                        aria-describedby={rowError ? rowErrorId : undefined}
                        onChange={(event) =>
                          updateRelaxation(index, { years: event.target.value })
                        }
                      />
                    </div>

                    <Button
                      type="button"
                      variant="ghost"
                      size="md"
                      onClick={() => removeRelaxation(index)}
                      aria-label={`Remove relaxation ${index + 1}`}
                      title="Remove relaxation"
                      className="h-10 w-10 px-0 text-red-600 hover:bg-red-50 hover:text-red-700 dark:text-red-400 dark:hover:bg-red-950/50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </Button>

                    {rowError ? (
                      <p
                        id={rowErrorId}
                        role="alert"
                        className="text-xs font-medium text-red-600 sm:col-span-4 dark:text-red-400"
                      >
                        {rowError}
                      </p>
                    ) : null}
                  </div>
                  );
                })}
              </div>
            )}

            {relaxationsError ? (
              <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
                {relaxationsError}
              </p>
            ) : null}

            <Field
              label="Relaxation notes"
              htmlFor="rule-relaxation-notes"
              error={fieldErrors["relaxations.notes"]}
            >
              <Input
                id="rule-relaxation-notes"
                type="text"
                maxLength={500}
                placeholder="e.g. As per notification para 4"
                value={values.relaxationNotes}
                onChange={(event) => update("relaxationNotes", event.target.value)}
                aria-invalid={Boolean(fieldErrors["relaxations.notes"])}
                aria-describedby={
                  fieldErrors["relaxations.notes"] ? "rule-relaxation-notes-error" : undefined
                }
              />
            </Field>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Education &amp; other criteria
          </h3>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label="Allowed degrees"
              htmlFor="rule-allowed-degrees"
              error={degreesError}
              hint="Comma-separated, e.g. B.Tech, B.E. Leave blank if any degree is accepted."
              className="sm:col-span-2"
            >
              <Input
                id="rule-allowed-degrees"
                name="allowedDegrees"
                type="text"
                maxLength={2500}
                placeholder="B.Tech, B.E."
                value={values.allowedDegrees}
                onChange={(event) => update("allowedDegrees", event.target.value)}
                aria-invalid={Boolean(degreesError)}
                aria-describedby={listDescribedBy(
                  "rule-allowed-degrees",
                  degreesError,
                  true
                )}
              />
            </Field>

            <Field
              label="Allowed branches"
              htmlFor="rule-allowed-branches"
              error={branchesError}
              hint="Comma-separated, e.g. CSE, IT, ECE. Leave blank if any branch is accepted."
              className="sm:col-span-2"
            >
              <Input
                id="rule-allowed-branches"
                name="allowedBranches"
                type="text"
                maxLength={2500}
                placeholder="CSE, IT"
                value={values.allowedBranches}
                onChange={(event) => update("allowedBranches", event.target.value)}
                aria-invalid={Boolean(branchesError)}
                aria-describedby={listDescribedBy(
                  "rule-allowed-branches",
                  branchesError,
                  true
                )}
              />
            </Field>

            <Field
              label="Minimum graduation percentage (%)"
              htmlFor="rule-min-percentage"
              error={fieldErrors.minPercentage}
            >
              <Input
                id="rule-min-percentage"
                name="minPercentage"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.01}
                placeholder="e.g. 60"
                value={values.minPercentage}
                onChange={(event) => update("minPercentage", event.target.value)}
                aria-invalid={Boolean(fieldErrors.minPercentage)}
                aria-describedby={describedBy("rule-min-percentage", "minPercentage")}
              />
            </Field>

            <Field
              label="Max active backlogs"
              htmlFor="rule-max-backlogs"
              error={fieldErrors.maxActiveBacklogs}
            >
              <Input
                id="rule-max-backlogs"
                name="maxActiveBacklogs"
                type="number"
                inputMode="numeric"
                min={0}
                max={50}
                step={1}
                placeholder="e.g. 0"
                value={values.maxActiveBacklogs}
                onChange={(event) => update("maxActiveBacklogs", event.target.value)}
                aria-invalid={Boolean(fieldErrors.maxActiveBacklogs)}
                aria-describedby={describedBy("rule-max-backlogs", "maxActiveBacklogs")}
              />
            </Field>

            <Field
              label="Minimum work experience (months)"
              htmlFor="rule-min-experience"
              error={fieldErrors.minExperienceMonths}
            >
              <Input
                id="rule-min-experience"
                name="minExperienceMonths"
                type="number"
                inputMode="numeric"
                min={0}
                max={720}
                step={1}
                placeholder="e.g. 0"
                value={values.minExperienceMonths}
                onChange={(event) => update("minExperienceMonths", event.target.value)}
                aria-invalid={Boolean(fieldErrors.minExperienceMonths)}
                aria-describedby={describedBy("rule-min-experience", "minExperienceMonths")}
              />
            </Field>

            <Field
              label="Required domicile"
              htmlFor="rule-domicile"
              error={fieldErrors.domicileRequired}
              hint="State name; leave blank if open to all states."
            >
              <Input
                id="rule-domicile"
                name="domicileRequired"
                type="text"
                maxLength={80}
                placeholder="e.g. Madhya Pradesh"
                value={values.domicileRequired}
                onChange={(event) => update("domicileRequired", event.target.value)}
                aria-invalid={Boolean(fieldErrors.domicileRequired)}
                aria-describedby={describedBy("rule-domicile", "domicileRequired", true)}
              />
            </Field>

            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-start gap-2.5">
                <input
                  id="rule-allow-final-year"
                  name="allowFinalYear"
                  type="checkbox"
                  checked={values.allowFinalYear}
                  onChange={(event) => update("allowFinalYear", event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-slate-600"
                />
                <label
                  htmlFor="rule-allow-final-year"
                  className="text-sm text-slate-700 dark:text-slate-300"
                >
                  Final-year students may apply
                </label>
              </div>
            </div>

            <div className="space-y-1 sm:col-span-2">
              <div className="flex items-start gap-2.5">
                <input
                  id="rule-strict-duration"
                  name="requiresStrictDuration"
                  type="checkbox"
                  checked={values.requiresStrictDuration}
                  onChange={(event) => update("requiresStrictDuration", event.target.checked)}
                  aria-describedby="rule-strict-duration-hint"
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-slate-600"
                />
                <label
                  htmlFor="rule-strict-duration"
                  className="text-sm text-slate-700 dark:text-slate-300"
                >
                  Require standard course duration
                </label>
              </div>
              <p id="rule-strict-duration-hint" className="pl-6 text-xs text-slate-500 dark:text-slate-400">
                Candidates whose degree took longer than the standard duration are flagged for
                manual review instead of an automatic pass.
              </p>
            </div>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
            Verification &amp; notes
          </h3>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-900/60">
            <label htmlFor="rule-verified" className="flex items-start gap-2.5 text-sm font-medium">
              <input
                id="rule-verified"
                name="verified"
                type="checkbox"
                checked={values.verified}
                onChange={(event) => update("verified", event.target.checked)}
                aria-describedby="rule-verified-hint"
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-slate-600"
              />
              <span>I verified these criteria against the official notification</span>
            </label>
            <p id="rule-verified-hint" className="mt-1.5 pl-6 text-xs text-slate-500 dark:text-slate-400">
              {values.verified
                ? userEmail
                  ? `This rule version will be recorded as verified by ${userEmail}.`
                  : "Your account email will be recorded as the verifier."
                : "Leave unchecked if you have not checked the official notification — eligibility will show “Needs review” until a verified version is published."}
            </p>
          </div>

          <Field label="Rule notes" htmlFor="rule-notes" error={fieldErrors.notes}>
            <Textarea
              id="rule-notes"
              name="notes"
              rows={3}
              maxLength={2000}
              placeholder="Optional context for this version, e.g. what changed and why…"
              value={values.notes}
              onChange={(event) => update("notes", event.target.value)}
              aria-invalid={Boolean(fieldErrors.notes)}
              aria-describedby={describedBy("rule-notes", "notes")}
            />
          </Field>
        </section>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={handleClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" loading={pending} disabled={pending}>
            Publish rule version
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
