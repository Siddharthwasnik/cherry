"use client";

import { createOpportunitySchema, updateOpportunitySchema } from "@cherry/shared";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/components/ui/toast";
import {
  OPPORTUNITY_CATEGORY_OPTIONS,
  RECRUITMENT_STATUS_OPTIONS,
} from "@/lib/constants";
import {
  apiErrorMessage,
  apiFieldErrors,
  clearFieldErrorsFor,
  parseWithSchema,
  type FieldErrorMap,
} from "@/lib/forms";
import {
  useCreateOpportunity,
  useUpdateOpportunity,
} from "@/lib/hooks/use-opportunities";
import {
  emptyOpportunityFormValues,
  opportunityFormValuesToPayload,
  opportunityToFormValues,
  type OpportunityFormValues,
} from "@/lib/opportunity-form";
import type { Opportunity, OpportunityCategory, RecruitmentStatus } from "@/types";

interface OpportunityFormDialogProps {
  onClose: () => void;
  /** When provided the dialog edits this opportunity; otherwise it creates one. */
  opportunity?: Opportunity | null;
}

/** Mounted only while open, so form state always starts fresh. */
export function OpportunityFormDialog({ onClose, opportunity }: OpportunityFormDialogProps) {
  const isEditing = Boolean(opportunity);
  const { toast } = useToast();
  const createOpportunity = useCreateOpportunity();
  const updateOpportunity = useUpdateOpportunity();

  const [values, setValues] = useState<OpportunityFormValues>(() =>
    opportunity ? opportunityToFormValues(opportunity) : emptyOpportunityFormValues()
  );
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);
  const pending = createOpportunity.isPending || updateOpportunity.isPending;

  function update<K extends keyof OpportunityFormValues>(key: K, value: OpportunityFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
    setFieldErrors((current) => clearFieldErrorsFor(current, key));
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

    const payload = opportunityFormValuesToPayload(values);
    let request: Promise<unknown>;

    if (opportunity) {
      const parsed = parseWithSchema(updateOpportunitySchema, payload);
      if (!parsed.ok) {
        setFieldErrors(parsed.errors);
        focusFirstInvalid();
        return;
      }
      setFieldErrors({});
      request = updateOpportunity.mutateAsync({ id: opportunity.id, input: parsed.data });
    } else {
      const parsed = parseWithSchema(createOpportunitySchema, payload);
      if (!parsed.ok) {
        setFieldErrors(parsed.errors);
        focusFirstInvalid();
        return;
      }
      setFieldErrors({});
      request = createOpportunity.mutateAsync(parsed.data);
    }

    try {
      await request;
      toast({
        title: isEditing ? "Opportunity updated" : "Opportunity created",
        description: isEditing
          ? undefined
          : "Add important dates and eligibility criteria from its page.",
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
      title={isEditing ? "Edit opportunity" : "New opportunity"}
      description={
        isEditing
          ? "Update the details for this exam or role."
          : "Track an exam or role you want to apply for."
      }
      size="lg"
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
          <Field
            label="Title"
            htmlFor="opportunity-title"
            error={fieldErrors.title}
            required
            className="sm:col-span-2"
          >
            <Input
              id="opportunity-title"
              name="title"
              type="text"
              maxLength={200}
              required
              data-dialog-autofocus
              placeholder="e.g. SSC CGL 2027"
              value={values.title}
              onChange={(event) => update("title", event.target.value)}
              aria-invalid={Boolean(fieldErrors.title)}
              aria-describedby={describedBy("opportunity-title", "title")}
            />
          </Field>

          <Field
            label="Organization"
            htmlFor="opportunity-organization"
            error={fieldErrors.organization}
            required
            className="sm:col-span-2"
          >
            <Input
              id="opportunity-organization"
              name="organization"
              type="text"
              maxLength={200}
              required
              placeholder="e.g. Staff Selection Commission"
              value={values.organization}
              onChange={(event) => update("organization", event.target.value)}
              aria-invalid={Boolean(fieldErrors.organization)}
              aria-describedby={describedBy("opportunity-organization", "organization")}
            />
          </Field>

          <Field label="Category" htmlFor="opportunity-category" error={fieldErrors.category} required>
            <Select
              id="opportunity-category"
              name="category"
              value={values.category}
              onChange={(event) => update("category", event.target.value as OpportunityCategory)}
              aria-invalid={Boolean(fieldErrors.category)}
              aria-describedby={describedBy("opportunity-category", "category")}
            >
              {OPPORTUNITY_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Recruitment status"
            htmlFor="opportunity-status"
            error={fieldErrors.recruitmentStatus}
          >
            <Select
              id="opportunity-status"
              name="recruitmentStatus"
              value={values.recruitmentStatus}
              onChange={(event) =>
                update("recruitmentStatus", event.target.value as RecruitmentStatus)
              }
              aria-invalid={Boolean(fieldErrors.recruitmentStatus)}
              aria-describedby={describedBy("opportunity-status", "recruitmentStatus")}
            >
              {RECRUITMENT_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Total vacancies"
            htmlFor="opportunity-vacancies"
            error={fieldErrors.totalVacancies}
          >
            <Input
              id="opportunity-vacancies"
              name="totalVacancies"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              placeholder="e.g. 1727"
              value={values.totalVacancies}
              onChange={(event) => update("totalVacancies", event.target.value)}
              aria-invalid={Boolean(fieldErrors.totalVacancies)}
              aria-describedby={describedBy("opportunity-vacancies", "totalVacancies")}
            />
          </Field>

          <Field
            label="Vacancy note"
            htmlFor="opportunity-vacancy-note"
            error={fieldErrors.vacancyNote}
          >
            <Input
              id="opportunity-vacancy-note"
              name="vacancyNote"
              type="text"
              maxLength={500}
              placeholder="e.g. Tentative; check corrigendum"
              value={values.vacancyNote}
              onChange={(event) => update("vacancyNote", event.target.value)}
              aria-invalid={Boolean(fieldErrors.vacancyNote)}
              aria-describedby={describedBy("opportunity-vacancy-note", "vacancyNote")}
            />
          </Field>

          <Field
            label="Notification PDF URL"
            htmlFor="opportunity-notification-url"
            error={fieldErrors.officialNotificationPdf}
            hint="Must start with http:// or https://"
            className="sm:col-span-2"
          >
            <Input
              id="opportunity-notification-url"
              name="officialNotificationPdf"
              type="url"
              inputMode="url"
              placeholder="https://example.gov.in/notification.pdf"
              value={values.officialNotificationPdf}
              onChange={(event) => update("officialNotificationPdf", event.target.value)}
              aria-invalid={Boolean(fieldErrors.officialNotificationPdf)}
              aria-describedby={describedBy(
                "opportunity-notification-url",
                "officialNotificationPdf",
                true
              )}
            />
          </Field>

          <Field
            label="Application portal URL"
            htmlFor="opportunity-application-url"
            error={fieldErrors.officialApplicationUrl}
            className="sm:col-span-2"
          >
            <Input
              id="opportunity-application-url"
              name="officialApplicationUrl"
              type="url"
              inputMode="url"
              placeholder="https://example.gov.in/apply"
              value={values.officialApplicationUrl}
              onChange={(event) => update("officialApplicationUrl", event.target.value)}
              aria-invalid={Boolean(fieldErrors.officialApplicationUrl)}
              aria-describedby={describedBy("opportunity-application-url", "officialApplicationUrl")}
            />
          </Field>

          <Field
            label="Official website"
            htmlFor="opportunity-website"
            error={fieldErrors.officialWebsite}
            className="sm:col-span-2"
          >
            <Input
              id="opportunity-website"
              name="officialWebsite"
              type="url"
              inputMode="url"
              placeholder="https://example.gov.in"
              value={values.officialWebsite}
              onChange={(event) => update("officialWebsite", event.target.value)}
              aria-invalid={Boolean(fieldErrors.officialWebsite)}
              aria-describedby={describedBy("opportunity-website", "officialWebsite")}
            />
          </Field>

          <Field
            label="Notes"
            htmlFor="opportunity-notes"
            error={fieldErrors.notes}
            hint="Optional private notes — not shared with anyone."
            className="sm:col-span-2"
          >
            <Textarea
              id="opportunity-notes"
              name="notes"
              rows={3}
              maxLength={5000}
              placeholder="Anything else worth remembering about this opportunity…"
              value={values.notes}
              onChange={(event) => update("notes", event.target.value)}
              aria-invalid={Boolean(fieldErrors.notes)}
              aria-describedby={describedBy("opportunity-notes", "notes", true)}
            />
          </Field>
        </div>

        <div className="flex flex-wrap justify-end gap-2 pt-1">
          <Button type="button" variant="outline" onClick={handleClose} disabled={pending}>
            Cancel
          </Button>
          <Button type="submit" loading={pending} disabled={pending}>
            {isEditing ? "Save changes" : "Create opportunity"}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}
