/**
 * Compares a browser-supplied `Origin` or `Referer` header against the allowed
 * web origin (`CLIENT_URL`). A missing header is allowed so non-browser clients
 * (curl, same-origin navigations) keep working; when a header is present it
 * must resolve to exactly the allowed origin.
 */
export function isAllowedOrigin(
  value: string | undefined | null,
  allowedClientUrl: string
): boolean {
  let allowed: string;
  try {
    allowed = new URL(allowedClientUrl).origin;
  } catch {
    return false;
  }

  if (value === undefined || value === null || value.trim() === "") {
    return true;
  }

  try {
    return new URL(value).origin === allowed;
  } catch {
    // Includes the literal "null" origin sent by sandboxed documents.
    return false;
  }
}
