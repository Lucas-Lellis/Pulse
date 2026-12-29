"use client";

import { AuthScreen } from "@/components/auth-screen";
import { usePulse } from "@/components/pulse-providers";
import { PulseWorkspace } from "@/components/pulse-workspace";

export default function HomePage() {
  const { user, loadingUser } = usePulse();

  if (loadingUser) {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[var(--surface-canvas)]">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-[#0066FF] border-t-transparent" />
      </div>
    );
  }

  return user ? <PulseWorkspace /> : <AuthScreen />;
}
