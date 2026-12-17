import type { Metadata } from "next";
import { AppShell } from "@/components/layout/app-shell";
import { ProfileForm } from "@/components/profile/profile-form";

export const metadata: Metadata = {
  title: "Profile",
};

export default function ProfilePage() {
  return (
    <AppShell>
      <ProfileForm />
    </AppShell>
  );
}
