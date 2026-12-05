import { getCurrentUser } from "@/lib/auth";
import { authorizeQuery, checkAuthorizeRequest, issueAuthorizationCode, pickAuthorizeParams, redirectWithParams } from "@/lib/oauth";

export const dynamic = "force-dynamic";

const seeOther = (location: string) => new Response(null, { status: 303, headers: { Location: location, "Cache-Control": "no-store" } });

/**
 * Consent form target. Approve -> one-time code (PKCE-bound) back to the agent's redirect_uri.
 * The session cookie is SameSite=Lax, so a cross-site form cannot approve on the member's behalf.
 */
export async function POST(req: Request) {
  const form = await req.formData();
  const p = pickAuthorizeParams(form);
  const check = await checkAuthorizeRequest(p);
  if (!check.ok) {
    if (check.fatal) return seeOther(`/oauth/authorize?${authorizeQuery(p)}`);
    return seeOther(check.redirectTo);
  }
  const user = await getCurrentUser();
  if (!user) return seeOther(`/oauth/authorize?${authorizeQuery(p)}`);

  if (form.get("decision") !== "approve") {
    return seeOther(redirectWithParams(check.redirectUri, { error: "access_denied", error_description: "The member declined to link this agent.", state: check.state }));
  }
  const code = await issueAuthorizationCode({
    clientId: check.client.clientId,
    userId: user.id,
    redirectUri: check.redirectUri,
    codeChallenge: check.codeChallenge,
    scope: check.scope,
    resource: check.resource,
  });
  return seeOther(redirectWithParams(check.redirectUri, { code, state: check.state }));
}
