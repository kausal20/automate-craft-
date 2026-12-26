import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { actionReference, getCreditService } from "@/lib/credits";
import { isAdminGrantAllowed, paymentsNotOpenResponse } from "@/lib/credits/payment-gate";
import { TOP_UP } from "@/lib/plans";


/**
 * POST /api/buy-credits
 *
 * Top-ups are only granted after a VERIFIED payment. Until the Razorpay
 * webhook exists, every normal request gets 501 and nothing is granted. Only
 * a manual admin grant (server env allow-list) passes. The only pack is
 * TOP_UP from src/lib/plans.ts.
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

    // A top-up is applied once per Idempotency-Key: a replayed request is a no-op.
    const referenceId = actionReference("purchase", user.id, request.headers.get("idempotency-key"));
    if (!referenceId) {
      return NextResponse.json({ error: "Missing or invalid Idempotency-Key header." }, { status: 400 });
    }

    // The one top-up pack (src/lib/plans.ts). The browser never sets the amount.
    const { packageId } = (await request.json().catch(() => ({}))) as { packageId?: unknown };
    if (packageId !== TOP_UP.id) {
      return NextResponse.json({ error: "Invalid package" }, { status: 400 });
    }
    const creditsToAdd = TOP_UP.credits;
    const desc = `${TOP_UP.credits} credits top-up (₹${TOP_UP.priceInr})`;

    // Purchases go to the extra purse. Payment handling is unchanged (separate job).
    const granted = await getCreditService().grant({
      userId: user.id,
      amount: creditsToAdd,
      kind: "purchase",
      referenceId,
      description: `Purchased ${desc}`,
      metadata: { package_id: TOP_UP.id, price_inr: TOP_UP.priceInr },
    });

    if (!granted.ok) {
      return NextResponse.json(
        { error: "Failed to process purchase" },
        { status: 500 }
      );
    }

    // A replay of an applied request returns the same answer and adds nothing.
    return NextResponse.json({ success: true, creditsAdded: creditsToAdd, replayed: granted.alreadyGranted });
  } catch (error) {
    console.error("Failed to buy credits:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      { status: 500 }
    );
  }
}
