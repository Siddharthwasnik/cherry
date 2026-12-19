import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  headers() {
    return [
      {
        source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: process.env.NODE_ENV === "development"
              ? `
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
              `.replace(/\s{2,}/g, " ").trim()
              : `
                default-src 'self';
                script-src 'self' 'nonce-__NONCE__' 'strict-dynamic';
                style-src 'self' 'nonce-__NONCE__';
                img-src 'self' blob: data:;
                font-src 'self';
                object-src 'none';
                base-uri 'self';
                frame-ancestors 'none';
                form-action 'self';
                upgrade-insecure-requests;
              `.replace(/\s{2,}/g, " ").trim(),
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains; preload",
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
