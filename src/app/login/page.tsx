import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthShell } from "@/components/ui/AuthShell";
import { LoginForm } from "@/components/ui/AuthForms";
import { safeNext } from "@/components/ui/safe-next";

export const metadata: Metadata = { title: "Sign in · Vibe Tribe" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  const showDemo = process.env.SHOW_DEMO_LOGINS === "1";
  return (
    <AuthShell title="Welcome back" subtitle="Sign in to build your room and check on your drafts.">
      <LoginForm next={next} showDemo={showDemo} demoPassword={showDemo ? process.env.SEED_PASSWORD || "vibetribe-demo" : ""} />
    </AuthShell>
  );
}
