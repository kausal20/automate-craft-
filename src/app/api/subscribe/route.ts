import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { applyPlanGrant } from "@/lib/credit-store";
import { isAdminGrantAllowed, paymentsNotOpenResponse } from "@/lib/credits/payment-gate";
import { planGrant } from "@/lib/plans";

/**
 * POST /api/subscribe
 *
 * Plans are only granted after a VERIFIED payment. Until the Razorpay webhook
 * exists, every normal request gets 501 "payments opening soon" and nothing
 * is granted. The only exception is a manual admin grant (server env allow-list,
 * see src/lib/credits/payment-gate.ts).
 */
export async function POST(request: Request) {
  try {
    const user = await getCurrentUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!isAdminGrantAllowed(user)) {
      return paymentsNotOpenResponse();
    }

    const { planId } = await request.json();
    const config = typeof planId === "string" ? planGrant(planId) : null;
    if (!config) {
      return NextResponse.json({ error: "Invalid plan" }, { status: 400 });
    }

    // Never stacks within a month: full grant once, upgrades add the difference,
    // same plan / downgrade add nothing now. Replays change nothing.
    const outcome = await applyPlanGrant(user.id, planId);
    if (!outcome.ok) {
      return NextResponse.json({ error: "Subscription failed" }, { status: 400 });
    }
    const d = outcome.decision;

    return NextResponse.json({
      success: true,
      planId,
      planName: config.name,
      creditsGranted: d.action === "none" ? 0 : d.amount,
      ...(d.action === "none" && d.reason === "downgrade_next_cycle"
        ? { message: "Your plan changes at the start of your next billing cycle. No credits were added now." }
        : {}),
    });
  } catch (error) {
    console.error("Failed to subscribe to plan:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}
