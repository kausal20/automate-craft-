/**
 * Payment gate for every credit grant a user can trigger (plans, top-ups).
 *
 * There is no verified payment flow yet (Razorpay webhook is later work), so
 * the only answer for a normal user is "payments are not open yet" (HTTP 501),
 * and nothing is granted. The one exception is a server-side admin list for
 * manual grants: a signed-in user whose verified email is in
 * CREDIT_ADMIN_GRANT_EMAILS (comma-separated, env only). Nothing in a request
 * can turn this on.
 */

export const PAYMENTS_NOT_OPEN_MESSAGE =
  "Payments are opening soon. Nothing was charged and no credits were added.";

export type GateUser = { email?: string | null; emailVerified?: boolean | null };

export function isAdminGrantAllowed(user: GateUser, env: NodeJS.ProcessEnv = process.env): boolean {
  const list = (env.CREDIT_ADMIN_GRANT_EMAILS ?? "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  const email = (user.email ?? "").trim().toLowerCase();
  return list.length > 0 && email.length > 0 && user.emailVerified === true && list.includes(email);
}

export function paymentsNotOpenResponse(): Response {
  return Response.json({ error: PAYMENTS_NOT_OPEN_MESSAGE, code: "payments_not_open" }, { status: 501 });
}
