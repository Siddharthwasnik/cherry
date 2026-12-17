"use client";

import { profileSchema } from "@cherry/shared";
import { AlertTriangle, ShieldCheck } from "lucide-react";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { SkillsInput } from "@/components/profile/skills-input";
import { Badge } from "@/components/ui/badges";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, SensitiveTag } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/components/ui/toast";
import {
  CANDIDATE_CATEGORY_OPTIONS,
  COMPLETION_STATUS_OPTIONS,
  DPDP_CONSENT_VERSION,
} from "@/lib/constants";
import { formatTimestampInIST, todayInIST } from "@/lib/dates";
import {
  apiErrorMessage,
  apiFieldErrors,
  firstErrorUnder,
  parseWithSchema,
  type FieldErrorMap,
} from "@/lib/forms";
import { useProfile, useUpdateProfile } from "@/lib/hooks/use-profile";
import { useSession } from "@/lib/hooks/use-session";
import {
  formValuesToProfilePayload,
  hasDurationMismatch,
  profileToFormValues,
  type ProfileFormValues,
} from "@/lib/profile-form";
import type { CandidateCategory, CandidateProfile, CompletionStatus, User } from "@/types";

export function ProfileForm() {
  const { data: profile, isLoading, isError, refetch } = useProfile();
  const { data: user } = useSession();

  if (isLoading) {
    return <ProfileSkeleton />;
  }

  if (isError) {
    return (
      <div role="alert" className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
        <Card>
          <CardBody className="flex flex-col items-start gap-3">
            <p className="text-base font-semibold">We couldn&apos;t load your profile.</p>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Check your connection and try again.
            </p>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              Retry
            </Button>
          </CardBody>
        </Card>
      </div>
    );
  }

  const saved = profile ?? null;
  return (
    <ProfileEditor
      key={saved?.updatedAt ?? saved?.id ?? "new-profile"}
      profile={saved}
      user={user ?? null}
    />
  );
}

function ProfileEditor({
  profile,
  user,
}: {
  profile: CandidateProfile | null;
  user: User | null;
}) {
  const { toast } = useToast();
  const updateProfile = useUpdateProfile();
  const initialValues = useMemo(() => profileToFormValues(profile), [profile]);

  const [values, setValues] = useState<ProfileFormValues>(initialValues);
  const [baseline, setBaseline] = useState<ProfileFormValues>(initialValues);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);

  const isDirty = JSON.stringify(values) !== JSON.stringify(baseline);
  const durationWarning = hasDurationMismatch(values);
  const skillsError = firstErrorUnder(fieldErrors, "skills");
  const pending = updateProfile.isPending;

  useEffect(() => {
    if (!isDirty) return;
    function handleBeforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = "";
    }
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  function update<K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setFormError(null);
    setFieldErrors((current) => {
      let changed = false;
      const next: FieldErrorMap = {};
      for (const [path, message] of Object.entries(current)) {
        if (path === key || path.startsWith(`${key}.`)) {
          changed = true;
          continue;
        }
        next[path] = message;
      }
      return changed ? next : current;
    });
  }

  function describedBy(htmlFor: string, key: string, hasHint = false): string | undefined {
    if (fieldErrors[key]) return `${htmlFor}-error`;
    return hasHint ? `${htmlFor}-hint` : undefined;
  }

  function focusFirstInvalid() {
    window.requestAnimationFrame(() => {
      document.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
    });
  }

  function handleDiscard() {
    setValues(initialValues);
    setFieldErrors({});
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = parseWithSchema(profileSchema, formValuesToProfilePayload(values));
    if (!parsed.ok) {
      setFieldErrors(parsed.errors);
      focusFirstInvalid();
      return;
    }
    setFieldErrors({});

    try {
      const result = await updateProfile.mutateAsync(parsed.data);
      const savedValues = profileToFormValues(result.profile);
      setValues(savedValues);
      setBaseline(savedValues);
      toast({
        title: "Profile saved",
        description: "Eligibility checks will use your updated details.",
        variant: "success",
      });
    } catch (error) {
      const serverErrors = apiFieldErrors(error);
      setFieldErrors(serverErrors);
      setFormError(apiErrorMessage(error));
      if (Object.keys(serverErrors).length > 0) focusFirstInvalid();
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight">Profile</h1>
            {isDirty ? (
              <Badge tone="amber">Unsaved changes</Badge>
            ) : profile ? (
              <Badge tone="green">Saved</Badge>
            ) : null}
          </div>
          <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
            Kept current so Cherry can check your eligibility against each notification&apos;s
            verified criteria. Fields marked Sensitive are protected personal data under the DPDP
            Act 2023.
          </p>
        </div>
      </div>

      <Card>
        <CardHeader
          title="Personal"
          description="Your date of birth is used to calculate age exactly as on each notification's cutoff date."
        />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Date of birth"
            htmlFor="profile-dob"
            error={fieldErrors.dateOfBirth}
            sensitive
            hint="Stored only for age eligibility calculations and never written to logs."
          >
            <Input
              id="profile-dob"
              name="dateOfBirth"
              type="date"
              autoComplete="bday"
              max={todayInIST()}
              value={values.dateOfBirth}
              onChange={(event) => update("dateOfBirth", event.target.value)}
              aria-invalid={Boolean(fieldErrors.dateOfBirth)}
              aria-describedby={describedBy("profile-dob", "dateOfBirth", true)}
            />
          </Field>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Education"
          description="Academic details are matched against each notification's qualification rules."
        />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field label="Degree" htmlFor="profile-degree" error={fieldErrors.degree}>
            <Input
              id="profile-degree"
              name="degree"
              type="text"
              maxLength={80}
              placeholder="B.Tech"
              value={values.degree}
              onChange={(event) => update("degree", event.target.value)}
              aria-invalid={Boolean(fieldErrors.degree)}
              aria-describedby={describedBy("profile-degree", "degree")}
            />
          </Field>

          <Field label="Branch / specialisation" htmlFor="profile-branch" error={fieldErrors.branch}>
            <Input
              id="profile-branch"
              name="branch"
              type="text"
              maxLength={80}
              placeholder="CSE"
              value={values.branch}
              onChange={(event) => update("branch", event.target.value)}
              aria-invalid={Boolean(fieldErrors.branch)}
              aria-describedby={describedBy("profile-branch", "branch")}
            />
          </Field>

          <Field
            label="Graduation percentage"
            htmlFor="profile-graduation-percentage"
            error={fieldErrors.graduationPercentage}
          >
            <Input
              id="profile-graduation-percentage"
              name="graduationPercentage"
              type="number"
              inputMode="decimal"
              min={0}
              max={100}
              step={0.01}
              placeholder="e.g. 72.5"
              value={values.graduationPercentage}
              onChange={(event) => update("graduationPercentage", event.target.value)}
              aria-invalid={Boolean(fieldErrors.graduationPercentage)}
              aria-describedby={describedBy(
                "profile-graduation-percentage",
                "graduationPercentage"
              )}
            />
          </Field>

          <Field
            label="Completion status"
            htmlFor="profile-completion-status"
            error={fieldErrors.completionStatus}
          >
            <Select
              id="profile-completion-status"
              name="completionStatus"
              value={values.completionStatus}
              onChange={(event) =>
                update("completionStatus", event.target.value as CompletionStatus)
              }
              aria-invalid={Boolean(fieldErrors.completionStatus)}
              aria-describedby={describedBy("profile-completion-status", "completionStatus")}
            >
              {COMPLETION_STATUS_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Course duration (years)"
            htmlFor="profile-course-duration"
            error={fieldErrors.courseDurationYears}
            hint="Actual duration of your degree (or expected duration, if pursuing)."
          >
            <Input
              id="profile-course-duration"
              name="courseDurationYears"
              type="number"
              inputMode="numeric"
              min={1}
              max={10}
              step={1}
              value={values.courseDurationYears}
              onChange={(event) => update("courseDurationYears", event.target.value)}
              aria-invalid={Boolean(fieldErrors.courseDurationYears)}
              aria-describedby={describedBy("profile-course-duration", "courseDurationYears", true)}
            />
          </Field>

          <Field
            label="Standard duration (years)"
            htmlFor="profile-standard-duration"
            error={fieldErrors.standardDurationYears}
            hint="Usually 4 years for B.Tech."
          >
            <Input
              id="profile-standard-duration"
              name="standardDurationYears"
              type="number"
              inputMode="numeric"
              min={1}
              max={10}
              step={1}
              value={values.standardDurationYears}
              onChange={(event) => update("standardDurationYears", event.target.value)}
              aria-invalid={Boolean(fieldErrors.standardDurationYears)}
              aria-describedby={describedBy(
                "profile-standard-duration",
                "standardDurationYears",
                true
              )}
            />
          </Field>

          {durationWarning ? (
            <div
              role="status"
              className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900 sm:col-span-2 dark:border-amber-900 dark:bg-amber-950/50 dark:text-amber-200"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <span>
                Your course duration is longer than the standard duration. Eligibility checks that
                rely on standard course duration will need manual review instead of an automatic
                pass.
              </span>
            </div>
          ) : null}

          <Field
            label="Completion year"
            htmlFor="profile-completion-year"
            error={fieldErrors.completionYear}
          >
            <Input
              id="profile-completion-year"
              name="completionYear"
              type="number"
              inputMode="numeric"
              min={1980}
              max={2100}
              step={1}
              placeholder="e.g. 2025"
              value={values.completionYear}
              onChange={(event) => update("completionYear", event.target.value)}
              aria-invalid={Boolean(fieldErrors.completionYear)}
              aria-describedby={describedBy("profile-completion-year", "completionYear")}
            />
          </Field>

          <Field
            label="Active backlogs"
            htmlFor="profile-active-backlogs"
            error={fieldErrors.activeBacklogs}
          >
            <Input
              id="profile-active-backlogs"
              name="activeBacklogs"
              type="number"
              inputMode="numeric"
              min={0}
              max={100}
              step={1}
              value={values.activeBacklogs}
              onChange={(event) => update("activeBacklogs", event.target.value)}
              aria-invalid={Boolean(fieldErrors.activeBacklogs)}
              aria-describedby={describedBy("profile-active-backlogs", "activeBacklogs")}
            />
          </Field>

          <div className="space-y-1.5 sm:col-span-2">
            <label
              htmlFor="profile-skills"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300"
            >
              Skills{" "}
              <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                (optional)
              </span>
            </label>
            <SkillsInput
              id="profile-skills"
              value={values.skills}
              onChange={(next) => update("skills", next)}
              error={skillsError}
              hint="Type a skill and press Enter or comma to add it. Useful for private IT opportunities."
            />
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Reservation & relaxations"
          description="Sensitive personal data under the DPDP Act 2023. Used only to apply the reservation and relaxation rules you are entitled to, and never written to logs or error payloads."
        />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field
            label="Category"
            htmlFor="profile-category"
            error={fieldErrors.category}
            sensitive
          >
            <Select
              id="profile-category"
              name="category"
              value={values.category}
              onChange={(event) => update("category", event.target.value as CandidateCategory)}
              aria-invalid={Boolean(fieldErrors.category)}
              aria-describedby={describedBy("profile-category", "category")}
            >
              {CANDIDATE_CATEGORY_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </Select>
          </Field>

          <Field
            label="Annual family income (₹)"
            htmlFor="profile-income"
            error={fieldErrors.annualFamilyIncomeInr}
            sensitive
            hint="Used for income-based eligibility criteria only."
          >
            <Input
              id="profile-income"
              name="annualFamilyIncomeInr"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              placeholder="e.g. 800000"
              value={values.annualFamilyIncomeInr}
              onChange={(event) => update("annualFamilyIncomeInr", event.target.value)}
              aria-invalid={Boolean(fieldErrors.annualFamilyIncomeInr)}
              aria-describedby={describedBy("profile-income", "annualFamilyIncomeInr", true)}
            />
          </Field>

          <div className="space-y-1.5 sm:col-span-2">
            <div className="flex items-start gap-2.5">
              <input
                id="profile-pwbd"
                name="pwbdApplicable"
                type="checkbox"
                checked={values.pwbdApplicable}
                onChange={(event) => update("pwbdApplicable", event.target.checked)}
                aria-describedby="profile-pwbd-hint"
                className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 accent-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-slate-600"
              />
              <label
                htmlFor="profile-pwbd"
                className="text-sm text-slate-700 dark:text-slate-300"
              >
                I am a person with benchmark disability (PwBD) <SensitiveTag />
              </label>
            </div>
            <p id="profile-pwbd-hint" className="text-xs text-slate-500 dark:text-slate-400">
              Leave unchecked if not applicable. PwBD details are used only for age relaxations and
              eligibility rules.
            </p>
          </div>

          {values.pwbdApplicable ? (
            <Field
              label="PwBD percentage"
              htmlFor="profile-pwbd-percentage"
              error={fieldErrors.pwbdPercentage}
              sensitive
              hint="Benchmark disability percentage recorded in your certificate."
            >
              <Input
                id="profile-pwbd-percentage"
                name="pwbdPercentage"
                type="number"
                inputMode="numeric"
                min={0}
                max={100}
                step={1}
                value={values.pwbdPercentage}
                onChange={(event) => update("pwbdPercentage", event.target.value)}
                aria-invalid={Boolean(fieldErrors.pwbdPercentage)}
                aria-describedby={describedBy("profile-pwbd-percentage", "pwbdPercentage", true)}
              />
            </Field>
          ) : null}
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="Domicile & experience"
          description="Some notifications require state domicile or prior work experience."
        />
        <CardBody className="grid gap-4 sm:grid-cols-2">
          <Field
            label="State domicile"
            htmlFor="profile-state-domicile"
            error={fieldErrors.stateDomicile}
          >
            <Input
              id="profile-state-domicile"
              name="stateDomicile"
              type="text"
              maxLength={80}
              placeholder="e.g. Madhya Pradesh"
              value={values.stateDomicile}
              onChange={(event) => update("stateDomicile", event.target.value)}
              aria-invalid={Boolean(fieldErrors.stateDomicile)}
              aria-describedby={describedBy("profile-state-domicile", "stateDomicile")}
            />
          </Field>

          <Field
            label="Work experience (months)"
            htmlFor="profile-work-experience"
            error={fieldErrors.workExperienceMonths}
          >
            <Input
              id="profile-work-experience"
              name="workExperienceMonths"
              type="number"
              inputMode="numeric"
              min={0}
              max={720}
              step={1}
              value={values.workExperienceMonths}
              onChange={(event) => update("workExperienceMonths", event.target.value)}
              aria-invalid={Boolean(fieldErrors.workExperienceMonths)}
              aria-describedby={describedBy("profile-work-experience", "workExperienceMonths")}
            />
          </Field>
        </CardBody>
      </Card>

      <footer className="flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4 dark:border-slate-800 dark:bg-slate-900/60">
        <ShieldCheck
          className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600 dark:text-emerald-400"
          aria-hidden="true"
        />
        <div className="space-y-1 text-sm">
          <p className="font-medium">Consent &amp; privacy</p>
          <p className="text-slate-600 dark:text-slate-400">
            DPDP Act 2023 consent recorded{" "}
            {user?.dpdpConsentAt ? `on ${formatTimestampInIST(user.dpdpConsentAt)}` : "—"} (version{" "}
            {user?.dpdpConsentVersion ?? DPDP_CONSENT_VERSION}).
          </p>
          <p className="text-slate-600 dark:text-slate-400">
            Date of birth, category, disability details and family income are stored only to
            evaluate eligibility against notification rules and are never written to logs.
          </p>
        </div>
      </footer>

      <div className="space-y-3">
        {formError ? (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950/50 dark:text-red-300"
          >
            {formError}
          </div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-sm text-slate-600 dark:text-slate-400" aria-live="polite">
            {pending
              ? "Saving your profile…"
              : isDirty
                ? "You have unsaved changes."
                : profile
                  ? "All changes saved."
                  : "Your profile has not been saved yet."}
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleDiscard}
              disabled={!isDirty || pending}
            >
              Discard changes
            </Button>
            <Button type="submit" loading={pending} disabled={pending}>
              Save profile
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}

function ProfileSkeleton() {
  return (
    <div className="space-y-6" role="status" aria-live="polite">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-full max-w-xl" />
      </div>
      {[0, 1, 2, 3].map((section) => (
        <Card key={section}>
          <div className="space-y-2 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
            <Skeleton className="h-5 w-44" />
            <Skeleton className="h-3 w-full max-w-md" />
          </div>
          <CardBody className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10 w-full" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-4 w-28" />
              <Skeleton className="h-10 w-full" />
            </div>
          </CardBody>
        </Card>
      ))}
      <span className="sr-only">Loading your profile…</span>
    </div>
  );
}
