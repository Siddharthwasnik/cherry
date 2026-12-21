"use client";

import {
  CandidateCategorySchema,
  CompletionStatusSchema,
  DPDP_CONSENT_VERSION,
  GenderSchema,
  type CandidateCategory,
  type CandidateProfile,
  type CandidateProfilePatch,
  type CompletionStatus,
  type Gender,
} from "@cherry/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { fetchMe, fetchProfile, grantConsent, patchProfile } from "@/lib/api";
import { useSession } from "@/lib/use-session";

function ProfileForm({
  initialProfile,
  accessToken,
}: {
  initialProfile: CandidateProfile | null;
  accessToken: string;
}) {
  const queryClient = useQueryClient();

  const [dateOfBirth, setDateOfBirth] = useState(
    initialProfile?.dateOfBirth ?? "",
  );
  const [gender, setGender] = useState<string>(initialProfile?.gender ?? "");
  const [category, setCategory] = useState<string>(
    initialProfile?.category ?? "",
  );
  const [degree, setDegree] = useState(initialProfile?.degree ?? "");
  const [branch, setBranch] = useState(initialProfile?.branch ?? "");
  const [graduationPercentage, setGraduationPercentage] = useState(
    initialProfile?.graduationPercentage !== null &&
      initialProfile?.graduationPercentage !== undefined
      ? String(initialProfile.graduationPercentage)
      : "",
  );
  const [completionStatus, setCompletionStatus] = useState<string>(
    initialProfile?.completionStatus ?? "",
  );
  const [courseDurationYears, setCourseDurationYears] = useState(
    initialProfile?.courseDurationYears !== null &&
      initialProfile?.courseDurationYears !== undefined
      ? String(initialProfile.courseDurationYears)
      : "",
  );
  const [standardDurationYears, setStandardDurationYears] = useState(
    initialProfile?.standardDurationYears !== null &&
      initialProfile?.standardDurationYears !== undefined
      ? String(initialProfile.standardDurationYears)
      : "",
  );
  const [completionYear, setCompletionYear] = useState(
    initialProfile?.completionYear !== null &&
      initialProfile?.completionYear !== undefined
      ? String(initialProfile.completionYear)
      : "",
  );
  const [activeBacklogs, setActiveBacklogs] = useState(
    initialProfile?.activeBacklogs !== null &&
      initialProfile?.activeBacklogs !== undefined
      ? String(initialProfile.activeBacklogs)
      : "",
  );
  const [stateDomicile, setStateDomicile] = useState(
    initialProfile?.stateDomicile ?? "",
  );
  const [pwbdApplicable, setPwbdApplicable] = useState(
    initialProfile?.pwbdApplicable ?? false,
  );
  const [pwbdPercentage, setPwbdPercentage] = useState(
    initialProfile?.pwbdPercentage !== null &&
      initialProfile?.pwbdPercentage !== undefined
      ? String(initialProfile.pwbdPercentage)
      : "",
  );
  const [annualFamilyIncomeInr, setAnnualFamilyIncomeInr] = useState(
    initialProfile?.annualFamilyIncomeInr !== null &&
      initialProfile?.annualFamilyIncomeInr !== undefined
      ? String(initialProfile.annualFamilyIncomeInr)
      : "",
  );
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: (payload: CandidateProfilePatch) =>
      patchProfile(accessToken, payload),
    onSuccess: () => {
      setFormError(null);
      setSavedNotice("Profile saved.");
      void queryClient.invalidateQueries({ queryKey: ["profile"] });
    },
    onError: (err) => {
      setSavedNotice(null);
      setFormError(err.message);
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setSavedNotice(null);

    const payload: CandidateProfilePatch = {
      dateOfBirth: dateOfBirth.trim() ? dateOfBirth.trim() : null,
      gender: gender ? (gender as Gender) : null,
      category: category ? (category as CandidateCategory) : null,
      degree: degree.trim() ? degree.trim() : null,
      branch: branch.trim() ? branch.trim() : null,
      graduationPercentage: graduationPercentage.trim()
        ? Number(graduationPercentage)
        : null,
      completionStatus: completionStatus
        ? (completionStatus as CompletionStatus)
        : null,
      courseDurationYears: courseDurationYears.trim()
        ? Number(courseDurationYears)
        : null,
      standardDurationYears: standardDurationYears.trim()
        ? Number(standardDurationYears)
        : null,
      completionYear: completionYear.trim() ? Number(completionYear) : null,
      activeBacklogs: activeBacklogs.trim() ? Number(activeBacklogs) : null,
      stateDomicile: stateDomicile.trim() ? stateDomicile.trim() : null,
      pwbdApplicable,
      pwbdPercentage:
        pwbdApplicable && pwbdPercentage.trim()
          ? Number(pwbdPercentage)
          : null,
      annualFamilyIncomeInr: annualFamilyIncomeInr.trim()
        ? Number(annualFamilyIncomeInr)
        : null,
    };

    saveMutation.mutate(payload);
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
      {initialProfile === null ? (
        <p className="rounded-lg border border-neutral-200 bg-neutral-50 p-3 text-sm text-neutral-600">
          No profile details saved yet. Fill in what you have below.
        </p>
      ) : null}

      {formError ? (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
        >
          {formError}
        </div>
      ) : null}

      {savedNotice ? (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          {savedNotice}
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="prof-dob"
            className="block text-sm font-medium text-neutral-800"
          >
            Date of birth
          </label>
          <input
            id="prof-dob"
            type="date"
            value={dateOfBirth}
            onChange={(e) => setDateOfBirth(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-category"
            className="block text-sm font-medium text-neutral-800"
          >
            Category
          </label>
          <select
            id="prof-category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          >
            <option value="">Select category</option>
            {CandidateCategorySchema.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="prof-gender"
            className="block text-sm font-medium text-neutral-800"
          >
            Gender
          </label>
          <select
            id="prof-gender"
            value={gender}
            onChange={(e) => setGender(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          >
            <option value="">Select gender</option>
            {GenderSchema.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="prof-state"
            className="block text-sm font-medium text-neutral-800"
          >
            State domicile
          </label>
          <input
            id="prof-state"
            type="text"
            placeholder="e.g. Karnataka"
            value={stateDomicile}
            onChange={(e) => setStateDomicile(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-degree"
            className="block text-sm font-medium text-neutral-800"
          >
            Degree
          </label>
          <input
            id="prof-degree"
            type="text"
            placeholder="e.g. B.Tech"
            value={degree}
            onChange={(e) => setDegree(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-branch"
            className="block text-sm font-medium text-neutral-800"
          >
            Branch
          </label>
          <input
            id="prof-branch"
            type="text"
            placeholder="e.g. Computer Science"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-pct"
            className="block text-sm font-medium text-neutral-800"
          >
            Graduation percentage
          </label>
          <input
            id="prof-pct"
            type="number"
            step="0.01"
            min="0"
            max="100"
            value={graduationPercentage}
            onChange={(e) => setGraduationPercentage(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-completion-status"
            className="block text-sm font-medium text-neutral-800"
          >
            Completion status
          </label>
          <select
            id="prof-completion-status"
            value={completionStatus}
            onChange={(e) => setCompletionStatus(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          >
            <option value="">Select status</option>
            {CompletionStatusSchema.options.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="prof-course-dur"
            className="block text-sm font-medium text-neutral-800"
          >
            Course duration (years)
          </label>
          <input
            id="prof-course-dur"
            type="number"
            min="1"
            max="10"
            value={courseDurationYears}
            onChange={(e) => setCourseDurationYears(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-std-dur"
            className="block text-sm font-medium text-neutral-800"
          >
            Standard duration (years)
          </label>
          <input
            id="prof-std-dur"
            type="number"
            min="1"
            max="10"
            value={standardDurationYears}
            onChange={(e) => setStandardDurationYears(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-comp-year"
            className="block text-sm font-medium text-neutral-800"
          >
            Completion year
          </label>
          <input
            id="prof-comp-year"
            type="number"
            min="1980"
            max="2100"
            value={completionYear}
            onChange={(e) => setCompletionYear(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-backlogs"
            className="block text-sm font-medium text-neutral-800"
          >
            Active backlogs
          </label>
          <input
            id="prof-backlogs"
            type="number"
            min="0"
            max="100"
            value={activeBacklogs}
            onChange={(e) => setActiveBacklogs(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>

        <div>
          <label
            htmlFor="prof-income"
            className="block text-sm font-medium text-neutral-800"
          >
            Annual family income (INR)
          </label>
          <input
            id="prof-income"
            type="number"
            min="0"
            value={annualFamilyIncomeInr}
            onChange={(e) => setAnnualFamilyIncomeInr(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
          />
        </div>
      </div>

      <div className="space-y-3 border-t border-neutral-200 pt-4">
        <label className="flex items-center gap-2 text-sm font-medium text-neutral-800">
          <input
            type="checkbox"
            checked={pwbdApplicable}
            onChange={(e) => {
              setPwbdApplicable(e.target.checked);
              if (!e.target.checked) {
                setPwbdPercentage("");
              }
            }}
            className="h-4 w-4 rounded border-neutral-300"
          />
          PwBD (Persons with Benchmark Disabilities) applicable
        </label>

        {pwbdApplicable ? (
          <div className="max-w-xs">
            <label
              htmlFor="prof-pwbd-pct"
              className="block text-sm font-medium text-neutral-800"
            >
              PwBD disability percentage
            </label>
            <input
              id="prof-pwbd-pct"
              type="number"
              min="0"
              max="100"
              value={pwbdPercentage}
              onChange={(e) => setPwbdPercentage(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-neutral-300 px-3 py-2 text-sm"
            />
          </div>
        ) : null}
      </div>

      <button
        type="submit"
        disabled={saveMutation.isPending}
        className="rounded-lg bg-neutral-900 px-5 py-2.5 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
      >
        {saveMutation.isPending ? "Saving..." : "Save profile"}
      </button>
    </form>
  );
}

export default function ProfilePage() {
  const session = useSession();
  const queryClient = useQueryClient();
  const [consentError, setConsentError] = useState<string | null>(null);

  const meQuery = useQuery({
    queryKey: ["me", session.accessToken],
    queryFn: () => fetchMe(session.accessToken!),
    enabled: Boolean(session.accessToken),
  });

  const consentAccepted = meQuery.data?.consent.accepted ?? false;

  const profileQuery = useQuery({
    queryKey: ["profile", session.accessToken],
    queryFn: () => fetchProfile(session.accessToken!),
    enabled: Boolean(session.accessToken) && consentAccepted,
  });

  const consentMutation = useMutation({
    mutationFn: () =>
      grantConsent(session.accessToken!, {
        version: DPDP_CONSENT_VERSION,
        accepted: true,
      }),
    onSuccess: () => {
      setConsentError(null);
      void queryClient.invalidateQueries({ queryKey: ["me"] });
    },
    onError: (err) => setConsentError(err.message),
  });

  if (session.loading) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Loading profile...
        </div>
      </main>
    );
  }

  if (!session.accessToken) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6">
          <h1 className="text-lg font-semibold text-neutral-900">
            Candidate Profile
          </h1>
          <p className="mt-2 text-sm text-neutral-600">
            Sign in to save your DOB, category, degree, and state for future
            eligibility checks.
          </p>
          <Link
            href="/login"
            className="mt-4 inline-block rounded-lg bg-neutral-900 px-4 py-2 text-sm font-medium text-white"
          >
            Sign in
          </Link>
        </div>
      </main>
    );
  }

  if (meQuery.isPending) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6 text-sm text-neutral-600">
          Checking DPDP consent status...
        </div>
      </main>
    );
  }

  if (meQuery.isError) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800"
        >
          {meQuery.error.message}
        </div>
      </main>
    );
  }

  if (!consentAccepted) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-8">
        <div className="rounded-xl border border-neutral-200 bg-white p-6">
          <h1 className="text-xl font-semibold text-neutral-900">
            Consent required (DPDP Act 2023)
          </h1>
          <p className="mt-2 text-sm leading-6 text-neutral-600">
            Before Cherry stores sensitive profile fields (date of birth,
            category, PwBD status/percentage, annual family income), we need
            your explicit consent (version{" "}
            <span className="font-mono">{DPDP_CONSENT_VERSION}</span>). You can
            withdraw consent at any time in Account settings.
          </p>

          {consentError ? (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
            >
              {consentError}
            </div>
          ) : null}

          <button
            type="button"
            disabled={consentMutation.isPending}
            onClick={() => consentMutation.mutate()}
            className="mt-5 rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-neutral-800 disabled:opacity-60"
          >
            {consentMutation.isPending
              ? "Recording consent..."
              : "Grant consent & continue"}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-8">
      <div className="rounded-xl border border-neutral-200 bg-white p-6">
        <h1 className="text-xl font-semibold text-neutral-900">
          Candidate Profile
        </h1>
        <p className="mt-1 text-sm text-neutral-600">
          Used for eligibility checks. Sensitive fields are protected under
          DPDP Act 2023.
        </p>

        {profileQuery.isPending ? (
          <p className="mt-4 text-sm text-neutral-600">Loading saved profile...</p>
        ) : profileQuery.isError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800"
          >
            {profileQuery.error.message}
          </div>
        ) : (
          <ProfileForm
            key={profileQuery.data.profile?.updatedAt ?? "new"}
            initialProfile={profileQuery.data.profile}
            accessToken={session.accessToken}
          />
        )}
      </div>
    </main>
  );
}
