"use client";

import {
  recruitmentDateInput,
  updateDateSchema,
  type DateStatus,
  type DateType,
} from "@cherry/shared";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { DATE_STATUS_OPTIONS, DATE_TYPE_OPTIONS } from "@/lib/constants";
import {
  apiErrorMessage,
  apiFieldErrors,
  clearFieldErrorsFor,
  parseWithSchema,
  type FieldErrorMap,
} from "@/lib/forms";
import { useAddDate, useUpdateDate } from "@/lib/hooks/use-opportunities";
import { useSession } from "@/lib/hooks/use-session";
import type { RecruitmentDate } from "@/types";

interface DateFormValues {
  dateType: DateType;
  label: string;
  dateValue: string;
  status: DateStatus;
  source: string;
  verifiedBy: string;
}

function emptyDateFormValues(): DateFormValues {
  return {
    dateType: "notification_release",
    label: "",
    dateValue: "",
    status: "expected",
    source: "",
    verifiedBy: "",
  };
}

function dateToFormValues(date: RecruitmentDate): DateFormValues {
  return {
    dateType: date.dateType,
    label: date.label,
    dateValue: date.dateValue ?? "",
    status: date.status,
    source: date.source ?? "",
    verifiedBy: date.verifiedBy ?? "",
  };
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

interface DateFormDialogProps {
  opportunityId: string;
  /** When provided the dialog edits this date; otherwise it adds a new one. */
  date?: RecruitmentDate | null;
  onClose: () => void;
}

/** Mounted only while open, so form state always starts from the current date. */
export function DateFormDialog({ opportunityId, date, onClose }: DateFormDialogProps) {
  const isEditing = Boolean(date);
  const { toast } = useToast();
  const { data: user } = useSession();
  const userEmail = user?.email ?? null;
  const addDate = useAddDate(opportunityId);
  const updateDate = useUpdateDate(opportunityId);

  const [values, setValues] = useState<DateFormValues>(() =>
    date ? dateToFormValues(date) : emptyDateFormValues()
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = addDate.isPending || updateDate.isPending;

  function update<K extends keyof DateFormValues>(key: K, value: DateFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
    setFieldErrors((current) => clearFieldErrorsFor(current, key));
  }

  function changeStatus(next: DateStatus) {
    setValues((current) => ({
      ...current,
      status: next,
      // Selecting "Confirmed" auto-fills the verifier with the signed-in user's
      // email when none has been entered yet.
      verifiedBy:
        next === "confirmed" && current.verifiedBy.trim() === "" && userEmail
          ? userEmail
          : current.verifiedBy,
    }));
    setFormError(null);
    setFieldErrors((current) =>
      clearFieldErrorsFor(clearFieldErrorsFor(current, "status"), "verifiedBy")
    );
  }

  function describedBy(id: string, key: string, hasHint = false): string | undefined {
    if (fieldErrors[key]) return `${id}-error`;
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

    const confirmed = values.status === "confirmed";
    let verifiedBy = textOrNull(values.verifiedBy);
    if (confirmed && verifiedBy === null && userEmail) {
      // Fallback in case the auto-fill did not run (e.g. session loaded late).
      verifiedBy = userEmail;
    }
    if (confirmed && verifiedBy === null) {
      setFieldErrors((current) => ({
        ...current,
        verifiedBy: "Enter who confirmed this date",
      }));
      focusFirstInvalid();
      return;
    }

    const payload = {
      dateType: values.dateType,
      label: values.label.trim(),
      dateValue: textOrNull(values.dateValue),
      status: values.status,
      source: textOrNull(values.source),
      verifiedBy,
    };

    let request: Promise<unknown>;
    if (date) {
      const parsed = parseWithSchema(updateDateSchema, payload);
      if (!parsed.ok) {
        setFieldErrors(parsed.errors);
        focusFirstInvalid();
        return;
      }
      setFieldErrors({});
      request = updateDate.mutateAsync({ dateId: date.id, input: parsed.data });
    } else {
      const parsed = parseWithSchema(recruitmentDateInput, payload);
      if (!parsed.ok) {
        setFieldErrors(parsed.errors);
        focusFirstInvalid();
        return;
      }
      setFieldErrors({});
      request = addDate.mutateAsync(parsed.data);
    }

    try {
      await request;
      toast({
        title: isEditing ? "Date updated" : "Date added",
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
      title={isEditing ? "Edit date" : "Add date"}
      description="Record a notification, application or exam milestone."
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            {formError}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Date type" htmlFor="date-type" error={fieldErrors.dateType} required>
            <Select
              id="date-type"
              name="dateType"
              value={values.dateType}
              onChange={(event) => update("dateType", event.target.value as DateType)}
              aria-invalid={Boolean(fieldErrors.dateType)}
              aria-describedby={describedBy("date-type", "dateType")}
            >
              {DATE_TYPE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Status"
            htmlFor="date-status"
            error={fieldErrors.status}
            required
            hint="Only mark confirmed after checking the official notification."
          >
            <Select
              id="date-status"
              name="status"
              value={values.status}
              onChange={(event) => changeStatus(event.target.value as DateStatus)}
              aria-invalid={Boolean(fieldErrors.status)}
              aria-describedby={describedBy("date-status", "status", true)}
            >
              {DATE_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Label"
            htmlFor="date-label"
            error={fieldErrors.label}
            required
            className="sm:col-span-2"
          >
            <Input
              id="date-label"
              name="label"
              type="text"
              maxLength={120}
              required
              data-dialog-autofocus
              placeholder="e.g. Last date to apply"
              value={values.label}
              onChange={(event) => update("label", event.target.value)}
              aria-invalid={Boolean(fieldErrors.label)}
              aria-describedby={describedBy("date-label", "label")}
            />
          </Field>

          <Field
            label="Date"
            htmlFor="date-value"
            error={fieldErrors.dateValue}
            hint="Leave blank if not announced yet."
          >
            <Input
              id="date-value"
              name="dateValue"
              type="date"
              value={values.dateValue}
              onChange={(event) => update("dateValue", event.target.value)}
              aria-invalid={Boolean(fieldErrors.dateValue)}
              aria-describedby={describedBy("date-value", "dateValue", true)}
            />
          </Field>

          <Field
            label="Verified by"
            htmlFor="date-verified-by"
            error={fieldErrors.verifiedBy}
            required={values.status === "confirmed"}
            hint={
              values.status === "confirmed"
                ? userEmail
                  ? `Auto-filled from ${userEmail}. Edit if someone else verified it.`
                  : "Required when status is Confirmed."
                : "Optional unless status is Confirmed."
            }
          >
            <Input
              id="date-verified-by"
              name="verifiedBy"
              type="text"
              maxLength={200}
              placeholder={
                values.status === "confirmed" ? "Verifier name or email" : "Optional"
              }
              value={values.verifiedBy}
              onChange={(event) => update("verifiedBy", event.target.value)}
              aria-invalid={Boolean(fieldErrors.verifiedBy)}
              aria-describedby={describedBy("date-verified-by", "verifiedBy", true)}
            />
          </Field>

          <Field
            label="Source"
            htmlFor="date-source"
            error={fieldErrors.source}
            hint="Official notification link or other source for this date."
            className="sm:col-span-2"
          >
            <Input
              id="date-source"
              name="source"
              type="text"
              maxLength={500}
              placeholder="e.g. https://ssc.gov.in/notice.pdf"
              value={values.source}
              onChange={(event) => update("source", event.target.value)}
              aria-invalid={Boolean(fieldErrors.source)}
              aria-describedby={describedBy("date-source", "source", true)}
            />
          </Field>
        </div>

        {values.status === "expected" ? (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200">
            Expected dates are estimates. They are always labelled as estimates wherever Cherry
            shows them.
          </p>
        ) : null}

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={handleClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" loading={pending} disabled={pending}>
            {isEditing ? "Save date" : "Add date"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
