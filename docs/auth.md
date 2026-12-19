# Cherry Authentication Documentation

## Cookies are NOT HttpOnly

Supabase cookies are **not** HttpOnly by default. This means JavaScript on the page can read the session cookie. This is a deliberate Supabase design choice for web flexibility.

**Security implication:** Since the session cookie is accessible to JavaScript, you must rely on CSP (Content Security Policy) as your primary defense against XSS attacks. Do not depend on HttpOnly cookies for session protection.

**Mitigation:** 
- Implement strict CSP with `'unsafe-eval'` only in development
- Use nonce-based `script-src` and `style-src` directives
- Never evaluate arbitrary JavaScript in production
- The API uses JWKS token verification (Bearer tokens in Authorization header), which are inherently more secure than cookie-based sessions

## CSP (Content Security Policy)

A Content Security Policy is **mandatory** for any production deployment. Without CSP, your application is vulnerable to XSS attacks, especially since Supabase cookies are not HttpOnly.

### Development CSP

```http
default-src 'self';
script-src 'self' 'unsafe-eval' 'unsafe-inline';
style-src 'self' 'unsafe-inline';
img-src 'self' data: blob:;
font-src 'self';
object-src 'none';
base-uri 'self';
frame-ancestors 'none';
form-action 'self';
upgrade-insecure-requests;
```

### Production CSP (nonce-based)

```http
default-src 'self';
script-src 'self' 'nonce-<nonce>' 'strict-dynamic';
style-src 'self' 'nonce-<nonce>';
img-src 'self' blob: data:;
font-src 'self';
object-src 'none';
base-uri 'self';
frame-ancestors 'none';
form-action 'self';
upgrade-insecure-requests;
```

**How nonces work:**
1. On each request, the `proxy.ts` generates a unique random nonce
2. The nonce is set in the `x-nonce` response header and as the `Content-Security-Policy` header
3. Next.js automatically applies the nonce to framework scripts and page bundles
4. Inline scripts/styles must include the matching nonce attribute

### Production CSP without nonces (SRI-based - experimental)

If you cannot use nonces, you can use Subresource Integrity (SRI) hashes:

```http
default-src 'self';
script-src 'self';
style-src 'self';
img-src 'self' data:;
font-src 'self';
object-src 'none';
base-uri 'self';
frame-ancestors 'none';
form-action 'self';
upgrade-insecure-requests;
```

**Note:** SRI is experimental and only available in Next.js 16+ App Router applications.

## Supabase Access Token Hook

The `custom_access_token_hook` function adds an `email_verified` claim to Supabase access tokens. This is required for the API to enforce confirmed email requirements.

### How the hook works

1. **Guard condition:** The migration is guarded with `IF to_regclass('auth.users') IS NOT NULL AND EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'supabase_auth_admin')` - it is a no-op on plain PostgreSQL (CI, local development) where the Supabase `auth` schema does not exist.

2. **Function logic:** When enabled in the Supabase dashboard, the function runs on every access token request:
   - Reads `auth.users.email_confirmed_at` for the user ID from the token
   - Sets `claims.email_verified` to `true` if `email_confirmed_at` is not null, `false` otherwise
   - Returns the modified JSON with the `email_verified` claim at the top level

3. **Grants:** Only `supabase_auth_admin` role has EXECUTE permission on the function. `PUBLIC`, `anon`, and `authenticated` roles have their EXECUTE privilege revoked.

### How to enable the hook

After applying the Prisma migration, enable the hook in the Supabase Dashboard:

1. Go to **Authentication → Hooks → Custom Access Token**
2. Select **`public.custom_access_token_hook`** from the dropdown
3. Save the configuration

**Until the hook is enabled:**
- Access tokens have no `email_verified` claim
- The API `/me` endpoint allows all permanent users (confirmed and unconfirmed)
- The `requireConfirmedEmail` middleware will fail for all users since `auth.email_verified` is undefined/false
- Profile and tracker routes that require confirmed email will deny everyone

**After the hook is enabled:**
- Access tokens include `email_verified: true` or `email_verified: false`
- The `/me` endpoint works for both confirmed and unconfirmed users reading their own account
- The `requireConfirmedEmail` middleware returns 403 only for users with `email_verified: false`
- Profile/tracker routes can enforce confirmed email requirements

### API Token Verification

The API verifies Supabase access tokens using the `jose` library with JWKS:

```typescript
const { payload } = await jwtVerify(token, jwks, {
  issuer: supabaseJwtIssuer,
  audience: "authenticated",
  algorithms: ["ES256", "RS256"],
  clockTolerance: 5,
});
```

**Verification rejects:**
- Missing or non-UUID `sub` claim → 401
- Wrong `issuer` → 401
- Wrong `audience` → 401
- Expired token (beyond clockTolerance) → 401
- Token signed by a different key → 401
- Malformed token → 401 (no secret echoed in response)

### Rate Limits

- **Global:** 120 requests per 15 minutes per IP
- **Consent:** 10 requests per 15 minutes per IP
- **Export:** 5 requests per hour per IP
- **Delete:** 3 requests per hour per IP

Uses the standard 429 error envelope: `{ error: { code: "RATE_LIMITED", message: "Too many requests" } }`

### CORS Allowlist

Exact-origin allowlist from `CORS_ORIGINS` environment variable, comma-separated. No wildcards, paths, or credentials in allowed origins.

**Rejected origins → 403 envelope:**
```json
{ "error": { "code": "FORBIDDEN", "message": "Origin not allowed" } }
```

### Login/Register Flow (Phase 1)

1. **GET /login** - Public route, shows login form
2. **POST /login** - Authenticates user, creates permanent account if needed, sets session
3. **GET /register** - Public route, shows registration form with DPDP consent checkbox
4. **POST /register** - Creates user profile with sensitive fields after explicit consent
5. **GET /auth/confirm** - Email confirmation route (Supabase handles this)
6. **GET /logout** - Clears session, redirects to home
7. **GET /account** - Protected route showing consent state and logout

### Loading/Empty/Error States (Web)

All screens must have loading, empty, and error states and work at 360px width.

### Test Safety

- Never log tokens, emails, or profile fields in server logs
- Error envelopes never leak secret values
- Request logger only records: `METHOD PATH STATUS DURATION`