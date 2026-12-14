/**
 * WhatsApp Intake — Automatic Customer Account Provisioning (SERVER ONLY)
 *
 * Runs automatically when a WhatsApp intake conversation completes, BEFORE
 * sending the closing message to the customer.
 *
 * Guarantees:
 * - Idempotent: existing customer profiles are linked without duplication.
 * - Safe: non-customer accounts (admin, manager, staff) are never modified.
 * - Resilient: never throws into the conversation flow; failures are recorded
 *   in Arabic on the draft and contact while keeping the intake intact.
 */

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { routes } from "@/config/app";
import { normalizePhone, validateEmailAddress } from "./phone";
import type { WhatsAppDraftAccountStatus } from "./types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/whatsapp/account.ts is server-only.");
}

export const STAFF_EMAIL_CONFLICT_REASON =
  "البريد الإلكتروني مسجل لحساب موظف، لا يمكن ربطه بحساب عميل.";

export const PASSWORD_EMAIL_FAILED_REASON =
  "تم إنشاء الحساب لكن تعذر إرسال بريد تعيين كلمة المرور.";

export const CLOSING_MESSAGE_ACCOUNT_READY =
  "تم استلام طلبك ورفع مستنداته. أنشأنا لك حساباً على منصة OUT، وسيصلك بريد إلكتروني لتعيين كلمة المرور، وبعدها تقدر تتابع شحنتك من الموقع. سيراجع فريقنا الطلب ويتواصل معك.";

export const CLOSING_MESSAGE_NEUTRAL =
  "تم استلام طلبك ورفع مستنداته، وسيراجعه فريقنا ويتواصل معك.";

export interface ProvisionCustomerAccountInput {
  draftId: string;
  contactId?: string | null;
  email: string;
  waId?: string | null;
  profileName?: string | null;
  supplierName?: string | null;
  origin?: string;
}

export interface ProvisionCustomerAccountResult {
  accountStatus: WhatsAppDraftAccountStatus;
  customerId: string | null;
  companyId: string | null;
  accountError: string | null;
  passwordEmailSent: boolean;
}

export interface ProvisionAccountDeps {
  admin?: SupabaseClient;
  sendPasswordSetupEmail?: (
    email: string,
    redirectTo: string,
  ) => Promise<{ error: { message: string } | null }>;
}

interface MatchedProfile {
  id: string;
  email: string;
  phone: string | null;
  role: string;
  company_id: string | null;
  full_name: string | null;
}

function escapeIlike(value: string): string {
  return value.replace(/[%_\\]/g, "\\$&");
}

function resolveSiteOrigin(explicitOrigin?: string): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const base = explicitOrigin?.trim() || fromEnv || "https://out-pi-sable.vercel.app";
  return base.replace(/\/+$/, "");
}

async function defaultSendPasswordSetupEmail(
  email: string,
  redirectTo: string,
): Promise<{ error: { message: string } | null }> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !anonKey) {
    return {
      error: { message: "Missing Supabase URL or anon key for recovery email." },
    };
  }

  /**
   * Why `resetPasswordForEmail` instead of `inviteUserByEmail`:
   * The repo has no custom mail provider and no invite-specific callback route.
   * `resetPasswordForEmail` is already wired end-to-end (including `/auth/callback`
   * token exchange and `/reset-password` at `src/lib/auth/actions.ts:252`), and it
   * works cleanly for users created with `email_confirm: true`.
   */
  const publicClient = createClient(supabaseUrl, anonKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  const { error } = await publicClient.auth.resetPasswordForEmail(email, {
    redirectTo,
  });

  return { error: error ? { message: error.message } : null };
}

async function persistOutcome(
  admin: SupabaseClient,
  draftId: string,
  contactId: string | null | undefined,
  fields: {
    customer_id?: string | null;
    company_id?: string | null;
    account_status: WhatsAppDraftAccountStatus;
    account_error: string | null;
  },
): Promise<void> {
  const draftUpdate: Record<string, unknown> = {
    account_status: fields.account_status,
    account_error: fields.account_error,
  };
  if (fields.customer_id !== undefined) {
    draftUpdate.customer_id = fields.customer_id;
  }
  if (fields.company_id !== undefined) {
    draftUpdate.company_id = fields.company_id;
  }

  await admin
    .from("whatsapp_intake_drafts")
    .update(draftUpdate)
    .eq("id", draftId);

  if (contactId) {
    const contactUpdate: Record<string, unknown> = {
      account_status:
        fields.account_status === "pending" ? "unknown" : fields.account_status,
      account_error: fields.account_error,
    };
    if (fields.customer_id !== undefined) {
      contactUpdate.customer_id = fields.customer_id;
    }

    await admin
      .from("whatsapp_contacts")
      .update(contactUpdate)
      .eq("id", contactId);
  }
}

async function findExistingProfile(
  admin: SupabaseClient,
  normalizedEmail: string,
  waId: string,
  e164: string,
): Promise<MatchedProfile | null> {
  // 1. Exact case-insensitive email match first
  const { data: emailRows } = await admin
    .from("profiles")
    .select("id, email, phone, role, company_id, full_name")
    .ilike("email", escapeIlike(normalizedEmail))
    .limit(5);

  if (Array.isArray(emailRows)) {
    const exact = (emailRows as MatchedProfile[]).find(
      (p) => (p.email || "").trim().toLowerCase() === normalizedEmail,
    );
    if (exact) return exact;
  }

  // 2. Match by normalized phone (either wa_id digits or E.164 with +)
  if (!waId && !e164) return null;

  const phoneCandidates = Array.from(new Set([e164, waId].filter(Boolean)));
  const { data: exactPhoneRows } = await admin
    .from("profiles")
    .select("id, email, phone, role, company_id, full_name")
    .in("phone", phoneCandidates)
    .limit(5);

  if (Array.isArray(exactPhoneRows) && exactPhoneRows.length > 0) {
    return exactPhoneRows[0] as MatchedProfile;
  }

  // Fallback for formatted stored phones (e.g. "+20 100-123-4567"): match trailing digits
  const tail = waId.slice(-9);
  if (tail.length >= 7) {
    const { data: fuzzyRows } = await admin
      .from("profiles")
      .select("id, email, phone, role, company_id, full_name")
      .ilike("phone", `%${tail}`)
      .limit(20);

    if (Array.isArray(fuzzyRows)) {
      const normalizedMatch = (fuzzyRows as MatchedProfile[]).find((p) => {
        if (!p.phone) return false;
        const norm = normalizePhone(p.phone);
        return norm.waId === waId || (e164 && norm.e164 === e164);
      });
      if (normalizedMatch) return normalizedMatch;
    }
  }

  return null;
}

/**
 * Automatically link or provision a customer account for a WhatsApp intake draft.
 * Never throws; always records status and Arabic error reason on failure.
 */
export async function provisionCustomerAccount(
  input: ProvisionCustomerAccountInput,
  deps: ProvisionAccountDeps = {},
): Promise<ProvisionCustomerAccountResult> {
  const admin = deps.admin ?? createAdminClient();
  const sendResetEmail =
    deps.sendPasswordSetupEmail ?? defaultSendPasswordSetupEmail;

  try {
    const { waId, e164 } = normalizePhone(input.waId || "");
    const emailCheck = validateEmailAddress(input.email);

    if (!emailCheck.valid) {
      const reason = "البريد الإلكتروني غير صالح لإنشاء حساب عميل.";
      await persistOutcome(admin, input.draftId, input.contactId, {
        account_status: "failed",
        account_error: reason,
      });
      return {
        accountStatus: "failed",
        customerId: null,
        companyId: null,
        accountError: reason,
        passwordEmailSent: false,
      };
    }

    const normalizedEmail = emailCheck.normalized;

    // Step 2: Check for an existing profile by email first, then normalized phone
    const existingProfile = await findExistingProfile(
      admin,
      normalizedEmail,
      waId,
      e164,
    );

    if (existingProfile) {
      if (existingProfile.role === "customer") {
        await persistOutcome(admin, input.draftId, input.contactId, {
          customer_id: existingProfile.id,
          company_id: existingProfile.company_id ?? null,
          account_status: "linked_existing",
          account_error: null,
        });

        return {
          accountStatus: "linked_existing",
          customerId: existingProfile.id,
          companyId: existingProfile.company_id ?? null,
          accountError: null,
          passwordEmailSent: false,
        };
      }

      // Non-customer account (admin, manager, staff): never touch it
      await persistOutcome(admin, input.draftId, input.contactId, {
        customer_id: null,
        account_status: "failed",
        account_error: STAFF_EMAIL_CONFLICT_REASON,
      });

      return {
        accountStatus: "failed",
        customerId: null,
        companyId: null,
        accountError: STAFF_EMAIL_CONFLICT_REASON,
        passwordEmailSent: false,
      };
    }

    // Step 3: Create new confirmed auth user and customer profile
    const resolvedFullName =
      input.profileName?.trim() ||
      input.supplierName?.trim() ||
      normalizedEmail.split("@")[0];

    const { data: createdAuth, error: createUserError } =
      await admin.auth.admin.createUser({
        email: normalizedEmail,
        phone: e164 || undefined,
        email_confirm: true,
        user_metadata: {
          full_name: resolvedFullName,
          phone: e164 || undefined,
          source: "whatsapp_intake",
        },
      });

    if (createUserError || !createdAuth?.user?.id) {
      console.error("[whatsapp/account] createUser failed", {
        draftId: input.draftId,
        error: createUserError?.message || "missing_user_id",
      });

      const reason =
        "تعذر إنشاء حساب العميل تلقائياً، يرجى المراجعة والربط يدوياً.";
      await persistOutcome(admin, input.draftId, input.contactId, {
        account_status: "failed",
        account_error: reason,
      });

      return {
        accountStatus: "failed",
        customerId: null,
        companyId: null,
        accountError: reason,
        passwordEmailSent: false,
      };
    }

    const newUserId = createdAuth.user.id;

    // Ensure profile row exists with role='customer' and normalized E.164 phone.
    // Note: `handle_new_user` trigger in 0001_create_profiles may already have inserted
    // the row, so upsert by id preserves idempotency without deleting the auth user on error.
    const { error: profileError } = await admin.from("profiles").upsert(
      {
        id: newUserId,
        email: normalizedEmail,
        phone: e164 || null,
        full_name: resolvedFullName,
        role: "customer",
        is_active: true,
      },
      { onConflict: "id" },
    );

    if (profileError) {
      console.error("[whatsapp/account] profiles upsert failed", {
        draftId: input.draftId,
        userId: newUserId,
        error: profileError.message,
      });

      // Leave auth user in place; do not retry blindly
      const reason =
        "تم إنشاء مستخدم المصادقة لكن تعذر حفظ ملف العميل، يرجى المراجعة.";
      await persistOutcome(admin, input.draftId, input.contactId, {
        account_status: "failed",
        account_error: reason,
      });

      return {
        accountStatus: "failed",
        customerId: null,
        companyId: null,
        accountError: reason,
        passwordEmailSent: false,
      };
    }

    // Link draft and contact to the newly created customer profile
    await persistOutcome(admin, input.draftId, input.contactId, {
      customer_id: newUserId,
      account_status: "created",
      account_error: null,
    });

    // Step 4: Trigger password-set email via Supabase recovery flow
    const origin = resolveSiteOrigin(input.origin);
    const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent(routes.resetPassword)}`;

    const { error: mailError } = await sendResetEmail(
      normalizedEmail,
      redirectTo,
    );

    if (mailError) {
      console.error("[whatsapp/account] resetPasswordForEmail failed", {
        draftId: input.draftId,
        userId: newUserId,
        error: mailError.message,
      });

      // Keep the created account linked, but mark account_status='failed' so
      // the bot does NOT send the "account is ready" closing message.
      await persistOutcome(admin, input.draftId, input.contactId, {
        customer_id: newUserId,
        account_status: "failed",
        account_error: PASSWORD_EMAIL_FAILED_REASON,
      });

      return {
        accountStatus: "failed",
        customerId: newUserId,
        companyId: null,
        accountError: PASSWORD_EMAIL_FAILED_REASON,
        passwordEmailSent: false,
      };
    }

    return {
      accountStatus: "created",
      customerId: newUserId,
      companyId: null,
      accountError: null,
      passwordEmailSent: true,
    };
  } catch (error: unknown) {
    console.error("[whatsapp/account] unexpected provisioning failure", {
      draftId: input.draftId,
      error: error instanceof Error ? error.message : "unknown_error",
    });

    const reason =
      "حدث خطأ غير متوقع أثناء إنشاء حساب العميل، يرجى المراجعة والربط يدوياً.";
    try {
      await persistOutcome(admin, input.draftId, input.contactId, {
        account_status: "failed",
        account_error: reason,
      });
    } catch (persistErr) {
      console.error("[whatsapp/account] failed to persist error status", {
        draftId: input.draftId,
        error:
          persistErr instanceof Error ? persistErr.message : "unknown_error",
      });
    }

    return {
      accountStatus: "failed",
      customerId: null,
      companyId: null,
      accountError: reason,
      passwordEmailSent: false,
    };
  }
}
