import { z } from "zod";
import { loginGate, loginResult, signupGate } from "@/lib/rate-limit";
import { authenticate, createSession, createUser, destroySession, errorResponse, getCurrentUser, HttpError, simulateListingPayment, requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";

const SignupSchema = z.object({
  username: z.string().regex(/^[a-z0-9-]{3,24}$/i, "3-24 letters, numbers or dashes"),
  email: z.string().email(),
  displayName: z.string().min(1).max(60),
  // SECURITY (lane S): cap length so a multi-MB password can't burn scrypt CPU.
  password: z.string().min(8).max(200),
});
const LoginSchema = z.object({ username: z.string().min(1).max(100), password: z.string().min(1).max(200) });

async function body(req: Request): Promise<unknown> {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) return req.json();
  return Object.fromEntries((await req.formData()).entries());
}

/**
 * POST /api/auth/signup   {username,email,displayName,password}
 * POST /api/auth/login    {username,password}
 * POST /api/auth/logout
 * POST /api/auth/pay      simulated one-time $10 listing payment
 * GET  /api/auth/me
 */
export async function POST(req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  try {
    switch (action) {
      case "signup": {
        signupGate(req); // SECURITY (lane S): no unlimited account farming (votes, guestbook, chat)
        const input = SignupSchema.parse(await body(req));
        const user = await createUser(input).catch((e) => {
          if (String(e?.message ?? e).includes("unique") || String(e?.cause ?? "").includes("unique")) throw new HttpError(409, "Username taken");
          throw e;
        });
        await createSession(user.id);
        return Response.json({ user: publicUser(user) });
      }
      case "login": {
        const { username, password } = LoginSchema.parse(await body(req));
        loginGate(req, username); // SECURITY (lane S): per-username + per-client brute-force limits
        const user = await authenticate(username, password);
        loginResult(username, !!user);
        if (!user) throw new HttpError(401, "Wrong username or password");
        await createSession(user.id);
        return Response.json({ user: publicUser(user) });
      }
      case "logout":
        await destroySession();
        return Response.json({ ok: true });
      case "pay": {
        const user = await requireUser();
        if (!user.membershipPaidAt) await simulateListingPayment(user.id);
        return Response.json({ ok: true, simulated: true, amount: "$10.00" });
      }
      default:
        return Response.json({ error: "Unknown action" }, { status: 404 });
    }
  } catch (e) {
    return errorResponse(e);
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ action: string }> }) {
  const { action } = await params;
  if (action !== "me") return Response.json({ error: "Unknown action" }, { status: 404 });
  const user = await getCurrentUser();
  return Response.json({ user: user ? publicUser(user) : null });
}

function publicUser(u: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  return {
    id: u.id,
    username: u.username,
    displayName: u.displayName,
    role: u.role,
    membershipPaid: !!u.membershipPaidAt,
    agentConnected: !!u.agentConnectedAt,
  };
}
