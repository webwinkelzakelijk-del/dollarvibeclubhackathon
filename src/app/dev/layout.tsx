import { notFound } from "next/navigation";

/**
 * /dev/* are lane test harnesses. They are hidden in production unless ENABLE_DEV_PAGES=1,
 * so judges and visitors never land on unfinished tooling.
 */
export default function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === "production" && process.env.ENABLE_DEV_PAGES !== "1") notFound();
  return children;
}
