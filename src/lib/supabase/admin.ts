/**
 * Supabase Service-Role Admin Client — SERVER ONLY
 *
 * Bypasses Row Level Security (RLS) for server-side workflows such as
 * WhatsApp intake webhooks, automatic account provisioning, and operator
 * intake conversion.
 *
 * SECURITY:
 * - NEVER import this module into any Client Component ("use client").
 * - NEVER return this client or SUPABASE_SERVICE_ROLE_KEY in any response.
 * - NEVER log SUPABASE_SERVICE_ROLE_KEY.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";

if (typeof window !== "undefined") {
  throw new Error(
    "src/lib/supabase/admin.ts is server-only and cannot be imported in browser code.",
  );
}

let cachedAdminClient: SupabaseClient | null = null;

/**
 * Returns a server-side Supabase client authenticated with SUPABASE_SERVICE_ROLE_KEY.
 */
export function createAdminClient(): SupabaseClient {
  if (typeof window !== "undefined") {
    throw new Error("createAdminClient() must only be called on the server.");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY for server admin client.",
    );
  }

  if (!cachedAdminClient) {
    cachedAdminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return cachedAdminClient;
}
