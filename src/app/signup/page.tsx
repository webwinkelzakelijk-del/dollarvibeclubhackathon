import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { AuthShell } from "@/components/ui/AuthShell";
import { SignupForm } from "@/components/ui/AuthForms";
import { safeNext } from "@/components/ui/safe-next";

export const metadata: Metadata = { title: "Sign up · Vibe Tribe" };

export default async function SignupPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const next = safeNext((await searchParams).next);
  if (await getCurrentUser()) redirect(next);
  return (
    <AuthShell
      title="Open your storefront"
      subtitle={
        <>
          Create an account, pay the <span className="text-[#5FB6FF]">$10 listing fee</span> (simulated), connect your agent and build.
        </>
      }
    >
      <SignupForm next={next} />
    </AuthShell>
  );
}
