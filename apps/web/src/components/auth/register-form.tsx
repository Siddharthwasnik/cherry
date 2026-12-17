"use client";

import { DPDP_CONSENT_VERSION, registerSchema } from "@cherry/shared";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useToast } from "@/components/ui/toast";
import { ApiClientError } from "@/lib/api";
import {
  apiErrorMessage,
  apiFieldErrors,
  parseWithSchema,
  type FieldErrorMap,
} from "@/lib/forms";
import { useRegister, useSession } from "@/lib/hooks/use-session";
import { safeNextPath } from "@/lib/navigation";

export function RegisterForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { toast } = useToast();
  const nextParam = searchParams.get("next");
  const nextPath = safeNextPath(nextParam);
  const loginHref =
    nextParam && nextPath !== "/dashboard"
      ? `/login?next=${encodeURIComponent(nextPath)}`
      : "/login";

  const { data: user } = useSession();
  const register = useRegister();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [consent, setConsent] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (user) router.replace(nextPath);
  }, [user, nextPath, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = parseWithSchema(registerSchema, {
      name,
      email,
      password,
      dpdpConsent: consent,
      dpdpConsentVersion: DPDP_CONSENT_VERSION,
    });

    const nextErrors: FieldErrorMap = parsed.ok ? {} : { ...parsed.errors };
    if (password !== confirmPassword) {
      nextErrors.confirmPassword = "Passwords do not match";
    }

    if (!parsed.ok || Object.keys(nextErrors).length > 0) {
      setFieldErrors(nextErrors);
      return;
    }
    setFieldErrors({});

    try {
      await register.mutateAsync(parsed.data);
      toast({ title: "Account created", description: "Welcome to Cherry!", variant: "success" });
      router.replace(nextPath);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === "EMAIL_IN_USE") {
        setFieldErrors({ email: error.message });
        return;
      }
      const serverErrors = apiFieldErrors(error);
      if (Object.keys(serverErrors).length > 0) {
        setFieldErrors(serverErrors);
      }
      setFormError(apiErrorMessage(error));
    }
  }

  return (
    <AuthShell
      title="Create your account"
      description="Track exam notifications and check eligibility in one place."
      footer={
        <>
          Already have an account?{" "}
          <Link
            href={loginHref}
            className="font-medium text-red-600 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400"
          >
            Sign in
          </Link>
        </>
      }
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

        <Field label="Full name" htmlFor="register-name" error={fieldErrors.name} required>
          <Input
            id="register-name"
            name="name"
            autoComplete="name"
            autoFocus
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(fieldErrors.name)}
            aria-describedby={fieldErrors.name ? "register-name-error" : undefined}
            placeholder="Your name"
          />
        </Field>

        <Field label="Email" htmlFor="register-email" error={fieldErrors.email} required>
          <Input
            id="register-email"
            name="email"
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "register-email-error" : undefined}
            placeholder="you@example.com"
          />
        </Field>

        <Field
          label="Password"
          htmlFor="register-password"
          error={fieldErrors.password}
          hint="At least 8 characters, including a letter and a number."
          required
        >
          <Input
            id="register-password"
            name="password"
            type="password"
            autoComplete="new-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={
              fieldErrors.password ? "register-password-error" : "register-password-hint"
            }
          />
        </Field>

        <Field
          label="Confirm password"
          htmlFor="register-confirm-password"
          error={fieldErrors.confirmPassword}
          required
        >
          <Input
            id="register-confirm-password"
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            required
            value={confirmPassword}
            onChange={(event) => setConfirmPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors.confirmPassword)}
            aria-describedby={
              fieldErrors.confirmPassword ? "register-confirm-password-error" : undefined
            }
          />
        </Field>

        <div className="space-y-1.5">
          <div className="flex items-start gap-2.5">
            <input
              id="register-consent"
              name="dpdpConsent"
              type="checkbox"
              checked={consent}
              onChange={(event) => setConsent(event.target.checked)}
              aria-invalid={Boolean(fieldErrors.dpdpConsent)}
              aria-describedby={
                fieldErrors.dpdpConsent ? "register-consent-error" : "register-consent-hint"
              }
              className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300 text-red-600 accent-red-600 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:border-slate-600"
            />
            <label htmlFor="register-consent" className="text-sm text-slate-700 dark:text-slate-300">
              I consent to Cherry storing sensitive profile details I choose to add (date of
              birth, category, disability status, family income and certificates) to check my
              eligibility under the DPDP Act 2023. I can delete my account and data at any time.
            </label>
          </div>
          <p id="register-consent-hint" className="text-xs text-slate-500 dark:text-slate-400">
            Required to create an account. These fields are never written to logs.
          </p>
          {fieldErrors.dpdpConsent || fieldErrors.dpdpConsentVersion ? (
            <p
              id="register-consent-error"
              role="alert"
              className="text-xs font-medium text-red-600 dark:text-red-400"
            >
              {fieldErrors.dpdpConsent ?? fieldErrors.dpdpConsentVersion}
            </p>
          ) : null}
        </div>

        <Button type="submit" className="w-full" loading={register.isPending}>
          Create account
        </Button>
      </form>
    </AuthShell>
  );
}
