"use client";

/**
 * Account Settings View Component
 *
 * Self-service settings for all authenticated users (including customers):
 *  - Display name & phone number
 *  - Email address change with confirmation link & pending state banner
 *  - Password change using the shared PasswordInput component
 *
 * Strictly uses design tokens from globals.css (works in both light & dark themes).
 */

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, PasswordInput } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import {
  changeAccountPasswordAction,
  requestEmailChangeAction,
  updateAccountProfileAction,
} from "@/lib/profile/actions";
import { dispatchProfileNameUpdated } from "@/lib/profile/profile-sync";
import { routes } from "@/config/app";

interface AccountSettingsViewProps {
  initialFullName: string;
  initialPhone: string;
  currentEmail: string;
  initialPendingEmail: string | null;
  emailConfirmedJustNow?: boolean;
}

const PHONE_PATTERN = /^[+\d\s()-]{8,20}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[A-Za-z]{2,}$/;

export function AccountSettingsView({
  initialFullName,
  initialPhone,
  currentEmail,
  initialPendingEmail,
  emailConfirmedJustNow = false,
}: AccountSettingsViewProps) {
  const router = useRouter();
  const toast = useToast();

  // Render-time prop sync for profile and email state
  const [prevInitialFullName, setPrevInitialFullName] = useState(initialFullName);
  const [fullName, setFullName] = useState(initialFullName);
  if (initialFullName !== prevInitialFullName) {
    setPrevInitialFullName(initialFullName);
    setFullName(initialFullName);
  }

  const [prevInitialPhone, setPrevInitialPhone] = useState(initialPhone);
  const [phone, setPhone] = useState(initialPhone);
  if (initialPhone !== prevInitialPhone) {
    setPrevInitialPhone(initialPhone);
    setPhone(initialPhone);
  }

  const [prevInitialPendingEmail, setPrevInitialPendingEmail] = useState(initialPendingEmail);
  const [pendingEmail, setPendingEmail] = useState<string | null>(initialPendingEmail);
  if (initialPendingEmail !== prevInitialPendingEmail) {
    setPrevInitialPendingEmail(initialPendingEmail);
    setPendingEmail(initialPendingEmail);
  }

  // Profile form state
  const [isSavingProfile, startProfileTransition] = useTransition();
  const [profileErrors, setProfileErrors] = useState<{ fullName?: string; phone?: string }>({});

  // Email form state
  const [newEmail, setNewEmail] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [isRequestingEmail, startEmailTransition] = useTransition();

  // Password form state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordErrors, setPasswordErrors] = useState<{
    currentPassword?: string;
    newPassword?: string;
    confirmPassword?: string;
  }>({});
  const [isSavingPassword, startPasswordTransition] = useTransition();

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { fullName?: string; phone?: string } = {};
    const trimmedName = fullName.trim();
    const trimmedPhone = phone.trim();

    if (trimmedName.length < 2) {
      errs.fullName = "يرجى إدخال الاسم الكامل (حرفان على الأقل).";
    }
    if (trimmedPhone && !PHONE_PATTERN.test(trimmedPhone)) {
      errs.phone = "صيغة رقم الهاتف غير صالحة.";
    }

    setProfileErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error(errs.fullName || errs.phone || "يرجى مراجعة البيانات المدخلة.");
      return;
    }

    startProfileTransition(async () => {
      try {
        const res = await updateAccountProfileAction({
          fullName: trimmedName,
          phone: trimmedPhone || null,
        });
        if (!res.success) {
          toast.error(res.error || "تعذر تحديث بيانات الحساب.");
          return;
        }
        if (res.profile) {
          setFullName(res.profile.fullName);
          setPhone(res.profile.phone ?? "");
          dispatchProfileNameUpdated(res.profile.fullName);
        }
        toast.success(res.message || "تم تحديث بيانات الحساب بنجاح.");
        router.refresh();
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر تحديث بيانات الحساب."));
      }
    });
  };

  const handleRequestEmailChange = (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    const trimmed = newEmail.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(trimmed)) {
      const msg = "يرجى إدخال بريد إلكتروني صحيح.";
      setEmailError(msg);
      toast.error(msg);
      return;
    }
    if (trimmed === currentEmail.trim().toLowerCase()) {
      const msg = "البريد الإلكتروني الجديد مطابق لبريدك الحالي.";
      setEmailError(msg);
      toast.error(msg);
      return;
    }

    startEmailTransition(async () => {
      try {
        const res = await requestEmailChangeAction({ newEmail: trimmed });
        if (!res.success) {
          const msg = res.error || "تعذر إرسال رابط تأكيد البريد الإلكتروني الجديد.";
          setEmailError(msg);
          toast.error(msg);
          return;
        }
        setPendingEmail(res.pendingEmail ?? trimmed);
        setNewEmail("");
        toast.success(
          res.message ||
            "تم إرسال رابط التأكيد إلى البريد الإلكتروني الجديد. لن يتم التغيير إلا بعد تأكيد الرابط.",
        );
        router.refresh();
      } catch (err) {
        const msg = formatActionErrorAr(
          err,
          "تعذر إرسال رابط تأكيد البريد الإلكتروني الجديد.",
        );
        setEmailError(msg);
        toast.error(msg);
      }
    });
  };

  const handleChangePassword = (e: React.FormEvent) => {
    e.preventDefault();
    const errs: {
      currentPassword?: string;
      newPassword?: string;
      confirmPassword?: string;
    } = {};

    if (!currentPassword) {
      errs.currentPassword = "يرجى إدخال كلمة المرور الحالية.";
    }
    if (newPassword.length < 8) {
      errs.newPassword = "يجب أن تتكون كلمة المرور الجديدة من 8 أحرف على الأقل.";
    }
    if (confirmPassword !== newPassword) {
      errs.confirmPassword = "تأكيد كلمة المرور غير مطابق لكلمة المرور الجديدة.";
    }
    if (currentPassword && newPassword && currentPassword === newPassword) {
      errs.newPassword = "يجب أن تختلف كلمة المرور الجديدة عن كلمة المرور الحالية.";
    }

    setPasswordErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error(
        errs.currentPassword ||
          errs.newPassword ||
          errs.confirmPassword ||
          "يرجى مراجعة حقول كلمة المرور.",
      );
      return;
    }

    startPasswordTransition(async () => {
      try {
        const res = await changeAccountPasswordAction({
          currentPassword,
          newPassword,
          confirmPassword,
        });
        if (!res.success) {
          const msg = res.error || "تعذر تغيير كلمة المرور.";
          toast.error(msg);
          if (msg.includes("الحالية غير صحيحة")) {
            setPasswordErrors({ currentPassword: msg });
          }
          return;
        }
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        setPasswordErrors({});
        toast.success(res.message || "تم تغيير كلمة المرور بنجاح.");
      } catch (err) {
        toast.error(formatActionErrorAr(err, "تعذر تغيير كلمة المرور."));
      }
    });
  };

  return (
    <div
      className="ship-stack ship-stack--lg"
      style={{ maxWidth: "820px", margin: "0 auto", width: "100%" }}
      dir="rtl"
    >
      {/* Top Breadcrumb & Header */}
      <div className="ship-stack ship-stack--sm">
        <Link
          href={routes.profile}
          className="ship-row ship-row--sm"
          style={{
            color: "var(--color-text-secondary)",
            textDecoration: "none",
            fontSize: "var(--font-size-sm)",
            fontWeight: "var(--font-weight-medium)",
            width: "fit-content",
          }}
        >
          <DynamicIcon name="ArrowRight" size={16} />
          <span>العودة إلى الملف الشخصي</span>
        </Link>

        <div className="ship-list-header">
          <div className="ship-list-header__brand">
            <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
              <DynamicIcon name="Settings" size={22} />
            </div>
            <div>
              <h1 className="ship-list-header__title">إعدادات الحساب</h1>
              <p className="ship-list-header__subtitle">
                تحديث الاسم ورقم الهاتف والبريد الإلكتروني وكلمة المرور الخاصة بحسابك
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmed Email Banner */}
      {emailConfirmedJustNow && (
        <div
          role="status"
          className="ship-alert ship-alert--success"
        >
          <DynamicIcon name="CheckCircle2" size={18} />
          <span>تم تأكيد البريد الإلكتروني الجديد وتحديثه بنجاح.</span>
        </div>
      )}

      {/* 1. Personal Info Card */}
      <section className="card ship-stack ship-stack--md" style={{ padding: "var(--space-6)" }}>
        <div
          className="ship-row ship-row--sm"
          style={{
            paddingBottom: "var(--space-3)",
            borderBottom: "1px solid var(--color-border)",
          }}
        >
          <DynamicIcon name="User" size={18} />
          <div>
            <h2
              style={{
                fontSize: "var(--font-size-lg)",
                fontWeight: "var(--font-weight-semibold)",
                margin: 0,
                color: "var(--color-text-primary)",
              }}
            >
              البيانات الشخصية
            </h2>
            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
                margin: "2px 0 0 0",
              }}
            >
              الاسم الظاهر في المنصة ورقم الهاتف للتواصل بشأن شحناتك
            </p>
          </div>
        </div>

        <form noValidate onSubmit={handleSaveProfile} className="ship-stack ship-stack--md">
          <div className="ship-grid ship-grid--2">
            <div className="ship-field">
              <label htmlFor="account-full-name" className="ship-label">
                الاسم الكامل *
              </label>
              <input
                id="account-full-name"
                type="text"
                className="ship-input"
                value={fullName}
                onChange={(e) => {
                  setFullName(e.target.value);
                  if (profileErrors.fullName) {
                    setProfileErrors((prev) => ({ ...prev, fullName: undefined }));
                  }
                }}
                placeholder="أدخل اسمك الكامل"
                disabled={isSavingProfile}
                aria-invalid={Boolean(profileErrors.fullName)}
              />
              {profileErrors.fullName && (
                <span className="input-group__error" role="alert">
                  {profileErrors.fullName}
                </span>
              )}
            </div>

            <div className="ship-field">
              <label htmlFor="account-phone" className="ship-label">
                رقم الهاتف
              </label>
              <input
                id="account-phone"
                type="tel"
                dir="ltr"
                className="ship-input ship-ltr"
                value={phone}
                onChange={(e) => {
                  setPhone(e.target.value);
                  if (profileErrors.phone) {
                    setProfileErrors((prev) => ({ ...prev, phone: undefined }));
                  }
                }}
                placeholder="+201001234567"
                disabled={isSavingProfile}
                aria-invalid={Boolean(profileErrors.phone)}
              />
              {profileErrors.phone && (
                <span className="input-group__error" role="alert">
                  {profileErrors.phone}
                </span>
              )}
            </div>
          </div>

          <div className="ship-row ship-row--end">
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSavingProfile}
              disabled={isSavingProfile}
            >
              <DynamicIcon name="Save" size={16} />
              <span>{isSavingProfile ? "جاري الحفظ..." : "حفظ البيانات"}</span>
            </Button>
          </div>
        </form>
      </section>

      {/* 2. Email Change Card */}
      <section className="card ship-stack ship-stack--md" style={{ padding: "var(--space-6)" }}>
        <div
          className="ship-row ship-row--sm"
          style={{
            paddingBottom: "var(--space-3)",
            borderBottom: "1px solid var(--color-border)",
          }}
        >
          <DynamicIcon name="Mail" size={18} />
          <div>
            <h2
              style={{
                fontSize: "var(--font-size-lg)",
                fontWeight: "var(--font-weight-semibold)",
                margin: 0,
                color: "var(--color-text-primary)",
              }}
            >
              البريد الإلكتروني
            </h2>
            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
                margin: "2px 0 0 0",
              }}
            >
              يتطلب تغيير البريد الإلكتروني تأكيد الرابط المرسل إلى العنوان الجديد قبل اعتماده
            </p>
          </div>
        </div>

        <div
          style={{
            padding: "var(--space-3) var(--space-4)",
            borderRadius: "var(--radius-md)",
            border: "1px solid var(--color-border)",
            backgroundColor: "var(--color-surface-raised)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: "var(--space-2)",
          }}
        >
          <span style={{ fontSize: "var(--font-size-xs)", color: "var(--color-text-muted)" }}>
            البريد الإلكتروني الحالي المعتمد:
          </span>
          <strong dir="ltr" className="ship-ltr" style={{ color: "var(--color-text-primary)", fontSize: "var(--font-size-sm)" }}>
            {currentEmail}
          </strong>
        </div>

        {pendingEmail && (
          <div role="status" className="ship-alert ship-alert--warning">
            <DynamicIcon name="Clock" size={18} />
            <div className="ship-stack ship-stack--xs">
              <strong>
                بانتظار تأكيد البريد الإلكتروني الجديد:{" "}
                <span dir="ltr" className="ship-ltr">
                  {pendingEmail}
                </span>
              </strong>
              <span>
                يرجى فتح رابط التأكيد المرسل إلى هذا العنوان. سيظل بريدك الحالي نشطًا حتى إتمام التأكيد ولن يتغير الحساب قبل ذلك.
              </span>
            </div>
          </div>
        )}

        <form noValidate onSubmit={handleRequestEmailChange} className="ship-stack ship-stack--md">
          <div className="ship-field">
            <label htmlFor="account-new-email" className="ship-label">
              البريد الإلكتروني الجديد
            </label>
            <input
              id="account-new-email"
              type="email"
              dir="ltr"
              className="ship-input ship-ltr"
              value={newEmail}
              onChange={(e) => {
                setNewEmail(e.target.value);
                if (emailError) setEmailError(null);
              }}
              placeholder="new-email@example.com"
              disabled={isRequestingEmail}
              aria-invalid={Boolean(emailError)}
            />
            {emailError && (
              <span className="input-group__error" role="alert">
                {emailError}
              </span>
            )}
          </div>

          <div className="ship-row ship-row--end">
            <Button
              type="submit"
              variant="secondary"
              size="md"
              isLoading={isRequestingEmail}
              disabled={isRequestingEmail}
            >
              <DynamicIcon name="Send" size={16} />
              <span>
                {isRequestingEmail
                  ? "جاري إرسال رابط التأكيد..."
                  : "إرسال رابط تأكيد البريد الجديد"}
              </span>
            </Button>
          </div>
        </form>
      </section>

      {/* 3. Password Change Card */}
      <section className="card ship-stack ship-stack--md" style={{ padding: "var(--space-6)" }}>
        <div
          className="ship-row ship-row--sm"
          style={{
            paddingBottom: "var(--space-3)",
            borderBottom: "1px solid var(--color-border)",
          }}
        >
          <DynamicIcon name="Lock" size={18} />
          <div>
            <h2
              style={{
                fontSize: "var(--font-size-lg)",
                fontWeight: "var(--font-weight-semibold)",
                margin: 0,
                color: "var(--color-text-primary)",
              }}
            >
              تغيير كلمة المرور
            </h2>
            <p
              style={{
                fontSize: "var(--font-size-xs)",
                color: "var(--color-text-muted)",
                margin: "2px 0 0 0",
              }}
            >
              أدخل كلمة المرور الحالية ثم اختر كلمة مرور جديدة قوية (8 أحرف على الأقل)
            </p>
          </div>
        </div>

        <form noValidate onSubmit={handleChangePassword} className="ship-stack ship-stack--md">
          <PasswordInput
            id="account-current-password"
            name="currentPassword"
            label="كلمة المرور الحالية"
            autoComplete="current-password"
            value={currentPassword}
            onChange={(e) => {
              setCurrentPassword(e.target.value);
              if (passwordErrors.currentPassword) {
                setPasswordErrors((prev) => ({ ...prev, currentPassword: undefined }));
              }
            }}
            error={passwordErrors.currentPassword}
            disabled={isSavingPassword}
          />

          <div className="ship-grid ship-grid--2">
            <PasswordInput
              id="account-new-password"
              name="newPassword"
              label="كلمة المرور الجديدة"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => {
                setNewPassword(e.target.value);
                if (passwordErrors.newPassword) {
                  setPasswordErrors((prev) => ({ ...prev, newPassword: undefined }));
                }
              }}
              error={passwordErrors.newPassword}
              disabled={isSavingPassword}
            />

            <PasswordInput
              id="account-confirm-password"
              name="confirmPassword"
              label="تأكيد كلمة المرور الجديدة"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => {
                setConfirmPassword(e.target.value);
                if (passwordErrors.confirmPassword) {
                  setPasswordErrors((prev) => ({ ...prev, confirmPassword: undefined }));
                }
              }}
              error={passwordErrors.confirmPassword}
              disabled={isSavingPassword}
            />
          </div>

          <div className="ship-row ship-row--end">
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isSavingPassword}
              disabled={isSavingPassword}
            >
              <DynamicIcon name="KeyRound" size={16} />
              <span>{isSavingPassword ? "جاري التحديث..." : "تغيير كلمة المرور"}</span>
            </Button>
          </div>
        </form>
      </section>
    </div>
  );
}
