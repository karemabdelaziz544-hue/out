/**
 * WhatsApp Intake — Automatic Customer Account Provisioning (SERVER ONLY)
 *
 * Runs automatically when a WhatsApp intake conversation completes, BEFORE
 * sending the closing message to the customer.
 *
 * Uses `admin.auth.admin.generateLink({ type: 'recovery' })` to mint a
 * password-setup link server-side and returns it to the WhatsApp session
 * so the link is delivered directly in the customer's chat (bypassing
 * Supabase's org-restricted built-in mailer).
 *
 * SECURITY:
 * - Never log the minted action_link, any token, or any message body.
 * - Never modify non-customer accounts (admin, manager, staff).
 * - Never throw into the conversation flow; failures are recorded in Arabic
 *   on the draft and contact while keeping the intake intact.
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";
import { routes } from "@/config/app";
import { normalizePhone, validateEmailAddress } from "./phone";
import type { WhatsAppDraftAccountStatus } from "./types";

if (typeof window !== "undefined") {
  throw new Error("src/lib/whatsapp/account.ts is server-only.");
}

export const STAFF_EMAIL_CONFLICT_REASON =
  "البريد الإلكتروني مسجل لحساب موظف، لا يمكن ربطه بحساب عميل.";

export const PASSWORD_LINK_FAILED_REASON =
  "تم إنشاء الحساب لكن تعذر إنشاء رابط تعيين كلمة المرور.";

export const CLOSING_MESSAGE_ACCOUNT_READY =
  "تم استلام طلبك ورفع مستنداته، وتم ربط الطلب بحسابك على منصة OUT لمتابعة شحنتك. سيراجع فريقنا الطلب ويتواصل معك.";

export const CLOSING_MESSAGE_NEUTRAL =
  "تم استلام طلبك ورفع مستنداته، وسيراجعه فريقنا ويتواصل معك.";

export function buildAccountReadyClosingMessage(
  passwordSetupLink: string | null,
): string {
  if (passwordSetupLink) {
    return `تم استلام طلبك ورفع مستنداته. حسابك جاهز على منصة OUT، لتعيين كلمة المرور ومتابعة شحنتك:\n${passwordSetupLink}\nسيراجع فريقنا الطلب ويتواصل معك.`;
  }
  return CLOSING_MESSAGE_ACCOUNT_READY;
}

export interface MintPasswordSetupLinkResult {
  actionLink: string | null;
  error: { message: string; code?: string } | null;
}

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
  passwordSetupLink: string | null;
}

export interface ProvisionAccountDeps {
  admin?: SupabaseClient;
  generatePasswordSetupLink?: (
    email: string,
    redirectTo: string,
  ) => Promise<MintPasswordSetupLinkResult>;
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

export function resolveSiteOrigin(explicitOrigin?: string): string {
  const fromEnv = process.env.NEXT_PUBLIC_APP_URL?.trim();
  const base =
    explicitOrigin?.trim() || fromEnv || "https://out-pi-sable.vercel.app";
  return base.replace(/\/+$/, "");
}

export function buildPasswordResetRedirectUrl(explicitOrigin?: string): string {
  const origin = resolveSiteOrigin(explicitOrigin);
  return `${origin}/auth/callback?next=${encodeURIComponent(routes.resetPassword)}`;
}

function extractShortErrorCode(error: unknown): string {
  if (error && typeof error === "object") {
    const maybeCode = (error as { code?: unknown }).code;
    if (typeof maybeCode === "string" && maybeCode.trim()) {
      return maybeCode.trim().replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 40);
    }
    const maybeName = (error as { name?: unknown }).name;
    if (typeof maybeName === "string" && maybeName.trim() && maybeName !== "Error") {
      return maybeName.trim().replace(/[^a-zA-Z0-9_.:-]/g, "_").slice(0, 40);
    }
  }
  return "unexpected_error";
}

/**
 * Mint a Supabase Auth recovery `hashed_token` using the service-role admin client
 * and build our own `/auth/callback` URL so verification runs in the Route Handler
 * (where session cookies can be persisted) instead of an implicit URL fragment.
 * NEVER log the returned link or hashed token.
 */
export async function mintPasswordSetupLink(
  admin: SupabaseClient,
  email: string,
  redirectTo: string,
): Promise<MintPasswordSetupLinkResult> {
  const { data, error } = await admin.auth.admin.generateLink({
    type: "recovery",
    email,
    options: { redirectTo },
  });

  if (error) {
    return {
      actionLink: null,
      error: {
        message: error.message,
        code: (error as { code?: string }).code,
      },
    };
  }

  const hashedToken = data?.properties?.hashed_token?.trim() || null;
  if (!hashedToken) {
    return {
      actionLink: null,
      error: {
        message: "generateLink succeeded without properties.hashed_token",
        code: "missing_hashed_token",
      },
    };
  }

  const actionLink = `${resolveSiteOrigin()}/auth/callback?token_hash=${encodeURIComponent(hashedToken)}&type=recovery&next=${encodeURIComponent(routes.resetPassword)}`;
  return { actionLink, error: null };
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
 * Returns the minted recovery link when a new account is created so the caller
 * delivers it over WhatsApp. Never throws.
 */
export async function provisionCustomerAccount(
  input: ProvisionCustomerAccountInput,
  deps: ProvisionAccountDeps = {},
): Promise<ProvisionCustomerAccountResult> {
  const admin = deps.admin ?? createAdminClient();
  const generateLink =
    deps.generatePasswordSetupLink ??
    ((email: string, redirectTo: string) =>
      mintPasswordSetupLink(admin, email, redirectTo));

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
        passwordSetupLink: null,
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
          passwordSetupLink: null,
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
        passwordSetupLink: null,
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
      const code = extractShortErrorCode(createUserError);
      console.error("[whatsapp/account] createUser failed", {
        draftId: input.draftId,
        code,
        error: createUserError?.message || "missing_user_id",
      });

      const reason = `تعذر إنشاء حساب العميل تلقائياً (${code})، يرجى المراجعة والربط يدوياً.`;
      await persistOutcome(admin, input.draftId, input.contactId, {
        account_status: "failed",
        account_error: reason,
      });

      return {
        accountStatus: "failed",
        customerId: null,
        companyId: null,
        accountError: reason,
        passwordSetupLink: null,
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
      const code = extractShortErrorCode(profileError);
      console.error("[whatsapp/account] profiles upsert failed", {
        draftId: input.draftId,
        userId: newUserId,
        code,
        error: profileError.message,
      });

      // Leave auth user in place; do not retry blindly
      const reason = `تم إنشاء مستخدم المصادقة لكن تعذر حفظ ملف العميل (${code})، يرجى المراجعة.`;
      await persistOutcome(admin, input.draftId, input.contactId, {
        account_status: "failed",
        account_error: reason,
      });

      return {
        accountStatus: "failed",
        customerId: null,
        companyId: null,
        accountError: reason,
        passwordSetupLink: null,
      };
    }

    // Link draft and contact to the newly created customer profile
    await persistOutcome(admin, input.draftId, input.contactId, {
      customer_id: newUserId,
      account_status: "created",
      account_error: null,
    });

    // Step 4: Mint recovery link via service-role admin API (delivered over WhatsApp)
    const redirectTo = buildPasswordResetRedirectUrl(input.origin);
    const { actionLink, error: linkError } = await generateLink(
      normalizedEmail,
      redirectTo,
    );

    if (linkError || !actionLink) {
      const code = linkError?.code || extractShortErrorCode(linkError);
      console.error("[whatsapp/account] generateLink failed", {
        draftId: input.draftId,
        userId: newUserId,
        code,
        error: linkError?.message || "missing_action_link",
      });

      // Keep the created account linked, but mark account_status='failed' so
      // the bot falls back to the neutral closing message and the operator sees why.
      const reason = `${PASSWORD_LINK_FAILED_REASON} (${code})`;
      await persistOutcome(admin, input.draftId, input.contactId, {
        customer_id: newUserId,
        account_status: "failed",
        account_error: reason,
      });

      return {
        accountStatus: "failed",
        customerId: newUserId,
        companyId: null,
        accountError: reason,
        passwordSetupLink: null,
      };
    }

    return {
      accountStatus: "created",
      customerId: newUserId,
      companyId: null,
      accountError: null,
      passwordSetupLink: actionLink,
    };
  } catch (error: unknown) {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const shortCode = extractShortErrorCode(error);
    console.error("[whatsapp/account] unexpected provisioning failure", {
      draftId: input.draftId,
      code: shortCode,
      error: rawMessage,
    });

    const reason = `حدث خطأ أثناء إنشاء حساب العميل (${shortCode})، يرجى المراجعة والربط يدوياً.`;
    try {
      await persistOutcome(admin, input.draftId, input.contactId, {
        account_status: "failed",
        account_error: reason,
      });
    } catch (persistErr) {
      console.error("[whatsapp/account] failed to persist error status", {
        draftId: input.draftId,
        error:
          persistErr instanceof Error ? persistErr.message : String(persistErr),
      });
    }

    return {
      accountStatus: "failed",
      customerId: null,
      companyId: null,
      accountError: reason,
      passwordSetupLink: null,
    };
  }
}
