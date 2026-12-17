/**
 * Returns the URL only if it is an absolute http(s) URL that is safe to place
 * in an anchor `href`. Anything else (javascript:, data:, relative paths,
 * malformed values) returns `null`.
 */
export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}
