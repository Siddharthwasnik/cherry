"use client";

import { loginSchema } from "@cherry/shared";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { AuthShell } from "@/components/auth/auth-shell";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  apiErrorMessage,
  apiFieldErrors,
  parseWithSchema,
  type FieldErrorMap,
} from "@/lib/forms";
import { useLogin, useSession } from "@/lib/hooks/use-session";
import { safeNextPath } from "@/lib/navigation";

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextParam = searchParams.get("next");
  const nextPath = safeNextPath(nextParam);
  const registerHref =
    nextParam && nextPath !== "/dashboard"
      ? `/register?next=${encodeURIComponent(nextPath)}`
      : "/register";

  const { data: user } = useSession();
  const login = useLogin();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (user) router.replace(nextPath);
  }, [user, nextPath, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = parseWithSchema(loginSchema, { email, password });
    if (!parsed.ok) {
      setFieldErrors(parsed.errors);
      return;
    }
    setFieldErrors({});

    try {
      await login.mutateAsync(parsed.data);
      router.replace(nextPath);
    } catch (error) {
      setFieldErrors(apiFieldErrors(error));
      setFormError(apiErrorMessage(error));
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      description="Sign in to track opportunities, eligibility and deadlines."
      footer={
        <>
          New to Cherry?{" "}
          <Link
            href={registerHref}
            className="font-medium text-red-600 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600 dark:text-red-400"
          >
            Create an account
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

        <Field label="Email" htmlFor="login-email" error={fieldErrors.email} required>
          <Input
            id="login-email"
            name="email"
            type="email"
            autoComplete="email"
            autoFocus
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-invalid={Boolean(fieldErrors.email)}
            aria-describedby={fieldErrors.email ? "login-email-error" : undefined}
            placeholder="you@example.com"
          />
        </Field>

        <Field label="Password" htmlFor="login-password" error={fieldErrors.password} required>
          <Input
            id="login-password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            aria-invalid={Boolean(fieldErrors.password)}
            aria-describedby={fieldErrors.password ? "login-password-error" : undefined}
          />
        </Field>

        <Button type="submit" className="w-full" loading={login.isPending}>
          Sign in
        </Button>
      </form>
    </AuthShell>
  );
}
