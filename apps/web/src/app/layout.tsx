import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { ThemeProvider } from "@/components/theme-provider";
import { ToastProvider } from "@/components/ui/toast";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Cherry — Exam & Opportunity Tracker",
    template: "%s · Cherry",
  },
  description:
    "Track exam notifications, check eligibility against verified criteria, and plan your preparation.",
};

// Applies the saved theme before first paint so dark-mode users never see a light flash.
const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem('cherry-theme');var d=t==='dark'||((!t||t==='system')&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-screen antialiased">
        <ThemeProvider>
          <Providers>
            <ToastProvider>{children}</ToastProvider>
          </Providers>
        </ThemeProvider>
      </body>
    </html>
  );
}
