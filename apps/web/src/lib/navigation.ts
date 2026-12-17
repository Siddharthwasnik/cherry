const DEFAULT_AFTER_AUTH = "/dashboard";

/**
 * Only allows same-site relative paths after authentication. Anything that
 * could leave the site (absolute URLs, protocol-relative `//host`, backslash
 * tricks) falls back to the dashboard.
 */
export function safeNextPath(value: string | null | undefined): string {
  if (!value) return DEFAULT_AFTER_AUTH;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) {
    return DEFAULT_AFTER_AUTH;
  }
  return value;
}
