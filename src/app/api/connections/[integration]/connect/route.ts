/**
 * POST /api/connections/[integration]/connect
 *
 * Begin OAuth flow for a provider. Returns the authorization URL.
 * Frontend redirects the user there; provider redirects back to
 * /api/oauth/callback/[provider] which finishes the flow.
 *
 * For `grantType: "api_key"` providers (WhatsApp) — the body should
 * include `credentialPayload`; this endpoint upserts the connection
 * inline without an OAuth dance.
 */

import { z } from "zod";
import { handleRouteError, jsonError } from "@/lib/api";
import { getCurrentUser } from "@/lib/auth";
import { createLogger } from "@/lib/logger";
import {
  enforceRateLimit,
  RateLimitError,
} from "@/lib/security";
import {
  beginConnection,
  getOAuthProvider,
  isOAuthError,
} from "@/lib/oauth";
import { connect, listConnectionsForUser, type ConnectInput } from "@/lib/connections";
import { getUserCredits } from "@/lib/credit-store";
import { planLimits } from "@/lib/plans";
import { accountFor } from "@/lib/connections/store";
import { ApiKeyProvider } from "@/lib/oauth/providers/configured";
import {
  integrationSchema,
} from "@/lib/workflow";

const log = createLogger("api/connections/connect");

const apiKeyBodySchema = z
  .object({
    credentialPayload: z.record(z.string(), z.unknown()),
    displayName: z.string().optional(),
  })
  .optional();

export async function POST(
  request: Request,
  context: { params: Promise<{ integration: string }> },
) {
  try {
    const user = await getCurrentUser();
    if (!user) {
      return handleRouteError(
        new Error("Authentication required."),
        "Authentication required.",
        401,
      );
    }

    try {
      await enforceRateLimit({
        name: "connections-mutate",
        identifier: user.id,
      });
    } catch (error) {
      if (error instanceof RateLimitError) {
        return Response.json(error.toApiPayload(), { status: 429 });
      }
      throw error;
    }

    const { integration: requested } = await context.params;
    // Connecting an app (gmail, sheets, outlook...) connects its ONE account (google, microsoft...).
    const integration = accountFor(requested);
    const provider = getOAuthProvider(integration);

    /* ── Plan limit (Free: 2 app connections) — reconnecting one you have is always fine ── */
    const { maxConnectedAccounts } = planLimits((await getUserCredits(user.id)).planId);
    if (Number.isFinite(maxConnectedAccounts)) {
      const others = (await listConnectionsForUser(user.id)).filter(
        (c) => c.integration !== integration && (c.status === "connected" || c.status === "expired"),
      ).length;
      if (others >= maxConnectedAccounts) {
        return jsonError(
          `The Free plan connects up to ${maxConnectedAccounts} apps. Disconnect one, or upgrade your plan, to connect this one.`,
          403,
        );
      }
    }

    /* ── API-key providers (WhatsApp) — store inline ───────────── */
    if (provider.capabilities.grantType === "api_key") {
      const body = apiKeyBodySchema.parse(
        await request.json().catch(() => undefined),
      );
      if (!body?.credentialPayload) {
        return jsonError(
          "API-key provider requires a `credentialPayload` body.",
          400,
        );
      }
      if (provider instanceof ApiKeyProvider) {
        const missing = provider.missingFields(body.credentialPayload);
        if (missing.length > 0) {
          return jsonError(`Please fill in: ${missing.join(", ")}.`, 400);
        }
      }
      const integrationSlug = integrationSchema.parse(
        provider.capabilities.integration,
      );
      const input: ConnectInput = {
        userId: user.id,
        integration: integrationSlug,
        credentialPayload: body.credentialPayload,
        displayName: body.displayName ?? provider.capabilities.displayName,
      };
      const connection = await connect(input);
      return Response.json({
        kind: "api_key",
        connection,
      });
    }

    /* ── OAuth providers ─────────────────────────────────────── */
    if (!provider.isReady()) {
      return jsonError(
        `Provider "${integration}" is not configured. Add its env vars.`,
        503,
      );
    }

    const out = await beginConnection({
      userId: user.id,
      providerSlug: integration,
    });

    return Response.json({
      kind: "oauth",
      authorizationUrl: out.authorizationUrl,
    });
  } catch (error) {
    log.error("Begin connection failed.", error);
    if (isOAuthError(error)) {
      return Response.json(error.toApiPayload(), { status: error.httpStatus });
    }
    return handleRouteError(error, "Could not start connection.");
  }
}
