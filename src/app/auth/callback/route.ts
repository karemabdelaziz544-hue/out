/**
 * Auth Callback Route Handler
 *
 * Handles exchange of authorization code or recovery token_hash for user session.
 * Used for email confirmation, magic links, and password reset flows.
 * Strictly validates redirect destinations to prevent Open Redirect attacks.
 */

import { handleAuthCallback } from "@/lib/auth/callback-handler";

export async function GET(request: Request) {
  return handleAuthCallback(request);
}
