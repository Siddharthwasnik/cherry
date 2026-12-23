export interface ContentSecurityPolicyOptions {
  isDev?: boolean;
  supabaseUrl?: string | undefined;
  apiUrl?: string | undefined;
}

function toHttpOrigin(raw: string | undefined): string | null {
  if (!raw || raw.trim() === "") {
    return null;
  }

  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

/**
 * Builds the Content-Security-Policy header for the Next.js web app.
 *
 * Pages are statically prerendered on Vercel, so per-request nonces cannot be
 * injected into Next's inline bootstrap scripts. `'unsafe-inline'` is required
 * for scripts/styles, while `connect-src` explicitly allows the Supabase auth
 * origin and the Cherry API origin.
 */
export function buildContentSecurityPolicy(
  options: ContentSecurityPolicyOptions = {},
): string {
  const isDev = options.isDev ?? false;
  const connectSources = new Set<string>(["'self'"]);
  const supabaseOrigin = toHttpOrigin(options.supabaseUrl);
  if (supabaseOrigin) {
    connectSources.add(supabaseOrigin);
  }
  const apiOrigin = toHttpOrigin(options.apiUrl);
  if (apiOrigin) {
    connectSources.add(apiOrigin);
  }
  if (isDev) {
    connectSources.add("ws:");
    connectSources.add("wss:");
  }

  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' blob: data:",
    "font-src 'self'",
    `connect-src ${[...connectSources].join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "frame-ancestors 'none'",
    "form-action 'self'",
    ...(isDev ? [] : ["upgrade-insecure-requests"]),
  ];

  return directives.join("; ");
}
