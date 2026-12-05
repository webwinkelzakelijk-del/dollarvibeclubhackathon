import { z } from "zod";
import { authenticate, createSession, createUser, destroySession, HttpError } from "@/lib/auth";
import { loginGate, loginResult, signupGate } from "@/lib/rate-limit";
import { authorizeQuery, pickAuthorizeParams } from "@/lib/oauth";

export const dynamic = "force-dynamic";

const seeOther = (location: string) => new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });

const SignupSchema = z.object({
  username: z.string().regex(/^[a-z0-9-]{3,24}$/i, "Username: 3-24 letters, numbers or dashes"),
  email: z.string().email("Enter a valid email"),
  displayName: z.string().min(1, "Enter your name").max(60),
  password: z.string().min(8, "Password: at least 8 characters").max(200, "Password: at most 200 characters"),
});

/**
 * Inline sign-in for the consent screen, so a judge can link their agent without leaving the
 * OAuth flow. intent = login | signup | logout. Always 303s back to /oauth/authorize with the
 * original request parameters.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const p = pickAuthorizeParams(form);
  const back = (extra: Record<string, string> = {}) => seeOther(`/oauth/authorize?${authorizeQuery(p, extra)}`);
  const intent = String(form.get("intent") ?? "login");

  if (intent === "logout") {
    await destroySession();
    return back();
  }
  if (intent === "signup") {
    // SECURITY (lane S): same sign-up throttle as /api/auth/signup.
    try {
      signupGate(req);
    } catch (e) {
      if (e instanceof HttpError) return back({ auth_error: e.message, mode: "signup" });
      throw e;
    }
    const parsed = SignupSchema.safeParse({
      username: String(form.get("username") ?? "").trim(),
      email: String(form.get("email") ?? "").trim(),
      displayName: String(form.get("displayName") ?? "").trim(),
      password: String(form.get("password") ?? ""),
    });
    if (!parsed.success) return back({ auth_error: parsed.error.issues[0]?.message ?? "Check the form", mode: "signup" });
    try {
      const user = await createUser(parsed.data);
      await createSession(user.id);
      return back();
    } catch (e) {
      const msg = String((e as Error)?.message ?? e) + String((e as { cause?: unknown })?.cause ?? "");
      if (/unique|duplicate/i.test(msg)) return back({ auth_error: "That username is taken", mode: "signup" });
      console.error("[oauth/session] signup", e);
      return back({ auth_error: "Could not create the account", mode: "signup" });
    }
  }
  const username = String(form.get("username") ?? "").trim();
  const password = String(form.get("password") ?? "");
  if (!username || !password || username.length > 100 || password.length > 200) return back({ auth_error: "Wrong username or password" });
  // SECURITY (lane S): brute-force limits shared with /api/auth/login.
  try {
    loginGate(req, username);
  } catch (e) {
    if (e instanceof HttpError) return back({ auth_error: e.message });
    throw e;
  }
  const user = await authenticate(username, password);
  loginResult(username, !!user);
  if (!user) return back({ auth_error: "Wrong username or password" });
  await createSession(user.id);
  return back();
}
