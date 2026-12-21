import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppNav } from "@/components/app-nav";
import "./globals.css";
import { Providers } from "./providers";

export const metadata: Metadata = {
  title: "Cherry",
  description:
    "Track Indian government recruitment notifications, check eligibility, and plan your preparation.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-neutral-50 text-neutral-900 antialiased">
        <Providers>
          <AppNav />
          {children}
        </Providers>
      </body>
    </html>
  );
}
