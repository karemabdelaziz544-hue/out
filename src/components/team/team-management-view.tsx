"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, ConfirmDialog, Modal, RoleBadge } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import { formatDateAr } from "@/lib/utils";
import {
  changeTeamMemberRoleAction,
  createTeamMemberAction,
  deleteTeamMemberAction,
  toggleTeamMemberActiveAction,
} from "@/lib/team/actions";
import {
  STAFF_ROLES,
  STAFF_ROLE_LABELS,
  TEAM_AUDIT_ACTION_LABELS,
  type StaffRole,
  type TeamActivityLogItem,
  type TeamAuditAction,
  type TeamMember,
} from "@/lib/team/types";

interface TeamManagementViewProps {
  members: TeamMember[];
  activityLogs: TeamActivityLogItem[];
  currentAdminId: string;
}

export function TeamManagementView({
  members,
  activityLogs,
  currentAdminId,
}: TeamManagementViewProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  // Render-time prop sync so role changes, toggles, adds & deletes reflect immediately without reload
  const [prevMembersProp, setPrevMembersProp] = useState(members);
  const [memberList, setMemberList] = useState<TeamMember[]>(members);
  if (members !== prevMembersProp) {
    setPrevMembersProp(members);
    setMemberList(members);
  }

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<StaffRole | "all">("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // Feedback Banner State
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

  // Add Member Modal State
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [newFullName, setNewFullName] = useState("");
  const [newEmail, setNewEmail] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [newRole, setNewRole] = useState<StaffRole>("scout");
  const [modalError, setModalError] = useState<string | null>(null);
  const [deleteTargetMember, setDeleteTargetMember] = useState<TeamMember | null>(null);

  const activeAdminCount = useMemo(
    () => memberList.filter((m) => m.role === "admin" && m.is_active).length,
    [memberList],
  );
  const totalAdminCount = useMemo(
    () => memberList.filter((m) => m.role === "admin").length,
    [memberList],
  );

  const filteredMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memberList.filter((m) => {
      if (roleFilter !== "all" && m.role !== roleFilter) return false;
      if (statusFilter === "active" && !m.is_active) return false;
      if (statusFilter === "inactive" && m.is_active) return false;
      if (q) {
        const hay = `${m.full_name || ""} ${m.email} ${m.phone || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [memberList, roleFilter, searchQuery, statusFilter]);

  function resetAddModal() {
    setNewFullName("");
    setNewEmail("");
    setNewPhone("");
    setNewRole("scout");
    setModalError(null);
  }

  function handleOpenAdd() {
    resetAddModal();
    setIsAddOpen(true);
  }

  function handleCloseAdd() {
    if (isPending) return;
    setIsAddOpen(false);
  }

  function handleCreateMember(e: React.FormEvent) {
    e.preventDefault();
    setModalError(null);

    if (!newFullName.trim()) {
      const msg = "يرجى كتابة الاسم الكامل للعضو.";
      setModalError(msg);
      toast.error(msg);
      return;
    }
    if (!newEmail.trim()) {
      const msg = "يرجى كتابة البريد الإلكتروني للعضو.";
      setModalError(msg);
      toast.error(msg);
      return;
    }

    startTransition(async () => {
      try {
        const res = await createTeamMemberAction({
          full_name: newFullName,
          email: newEmail,
          phone: newPhone || null,
          role: newRole,
        });

        if (!res.success) {
          const msg = res.error || "تعذر إضافة العضو الجديد.";
          setModalError(msg);
          toast.error(msg);
          return;
        }

        if (res.createdMember) {
          setMemberList((prev) => [res.createdMember!, ...prev]);
        }
        setIsAddOpen(false);
        resetAddModal();
        toast.success(
          res.message ||
            "تم إضافة عضو الفريق بنجاح. يدخل العضو عبر /forgot-password لتعيين كلمة المرور الخاصة به.",
        );
        router.refresh();
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر إضافة العضو الجديد.");
        setModalError(msg);
        toast.error(msg);
      }
    });
  }

  function handleRoleChange(member: TeamMember, nextRole: StaffRole) {
    if (nextRole === member.role) return;
    setFeedback(null);

    startTransition(async () => {
      try {
        const res = await changeTeamMemberRoleAction(member.id, nextRole);
        if (!res.success) {
          const msg = res.error || "تعذر تغيير الدور.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
          return;
        }
        const nextAppliedRole = res.updatedMember?.role ?? nextRole;
        setMemberList((prev) =>
          prev.map((m) =>
            m.id === member.id ? { ...m, role: nextAppliedRole } : m,
          ),
        );
        toast.success(res.message || "تم تغيير الدور الوظيفي بنجاح.");
        router.refresh();
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر تغيير الدور.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  function handleToggleActive(member: TeamMember) {
    const nextIsActive = !member.is_active;
    setFeedback(null);

    startTransition(async () => {
      try {
        const res = await toggleTeamMemberActiveAction(member.id, nextIsActive);
        if (!res.success) {
          const msg = res.error || "تعذر تحديث حالة الحساب.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
          return;
        }
        const nextAppliedActive = res.updatedMember?.is_active ?? nextIsActive;
        setMemberList((prev) =>
          prev.map((m) =>
            m.id === member.id ? { ...m, is_active: nextAppliedActive } : m,
          ),
        );
        toast.success(res.message || "تم تحديث حالة الحساب بنجاح.");
        router.refresh();
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر تحديث حالة الحساب.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  function handleConfirmDeleteMember() {
    if (!deleteTargetMember) return;
    setFeedback(null);

    startTransition(async () => {
      try {
        const res = await deleteTeamMemberAction(deleteTargetMember.id);
        if (!res.success) {
          const msg = res.error || "تعذر حذف عضو الفريق.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
          return;
        }
        const removedId =
          res.deletedMemberId ?? res.memberId ?? deleteTargetMember.id;
        setMemberList((prev) => prev.filter((m) => m.id !== removedId));
        setDeleteTargetMember(null);
        toast.success(res.message || "تم حذف عضو الفريق بنجاح.");
        router.refresh();
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر حذف عضو الفريق.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  return (
    <div className="dashboard-content ship-stack ship-stack--md" dir="rtl">
      {/* Header */}
      <div className="ship-list-header">
        <div className="ship-list-header__brand">
          <div className="ship-icon-box ship-icon-box--lg ship-icon-box--accent">
            <DynamicIcon name="UsersRound" size={22} />
          </div>
          <div>
            <h1 className="ship-list-header__title">إدارة فريق العمل</h1>
            <p className="ship-list-header__subtitle">
              إضافة أعضاء الفريق وتعيين الأدوار الوظيفية والتحكم في حالة الحسابات
            </p>
          </div>
        </div>

        <div className="ship-list-header__actions">
          <span className="ship-badge ship-badge--pill ship-badge--neutral">
            إجمالي الفريق: {memberList.length}
          </span>
          <Button type="button" variant="primary" size="md" onClick={handleOpenAdd}>
            <DynamicIcon name="UserPlus" size={16} />
            <span>إضافة عضو</span>
          </Button>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          role="alert"
          className={`ship-box ${
            feedback.type === "error" ? "ship-box--accent" : "ship-box--white"
          }`}
        >
          <div className="ship-row ship-row--between ship-row--wrap">
            <div className="ship-row ship-row--sm">
              <DynamicIcon
                name={feedback.type === "error" ? "AlertCircle" : "CheckCircle2"}
                size={18}
              />
              <span>{feedback.text}</span>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => setFeedback(null)}
            >
              إغلاق
            </Button>
          </div>
        </div>
      )}

      {/* Search & Filters */}
      <div className="ship-card ship-stack ship-stack--md">
        <div className="ship-row ship-row--sm ship-row--wrap">
          <div style={{ flex: "1 1 260px", maxWidth: "420px", width: "100%" }}>
            <div className="customers-search-box">
              <span className="customers-search-box__icon" aria-hidden="true">
                <DynamicIcon name="Search" size={16} />
              </span>
              <input
                type="search"
                aria-label="بحث في فريق العمل"
                placeholder="ابحث بالاسم أو البريد أو الهاتف..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="customers-search-input"
              />
            </div>
          </div>

          <select
            aria-label="تصفية حسب الدور"
            className="ship-select"
            style={{ width: "auto", minWidth: "170px" }}
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value as StaffRole | "all")}
          >
            <option value="all">كل الأدوار</option>
            {STAFF_ROLES.map((r) => (
              <option key={r} value={r}>
                {STAFF_ROLE_LABELS[r]}
              </option>
            ))}
          </select>

          <select
            aria-label="تصفية حسب الحالة"
            className="ship-select"
            style={{ width: "auto", minWidth: "150px" }}
            value={statusFilter}
            onChange={(e) =>
              setStatusFilter(e.target.value as "all" | "active" | "inactive")
            }
          >
            <option value="all">كل الحالات</option>
            <option value="active">نشط</option>
            <option value="inactive">معطّل</option>
          </select>
        </div>

        {/* Team Members Table */}
        {filteredMembers.length === 0 ? (
          <div className="customers-state-box">
            <h3 className="customers-state-box__title">لا يوجد أعضاء مطابقون</h3>
            <p className="customers-state-box__desc">
              جرّب تغيير كلمات البحث أو أضف عضواً جديداً للفريق.
            </p>
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className="customers-table">
              <thead>
                <tr>
                  <th>الاسم</th>
                  <th>البريد الإلكتروني</th>
                  <th>الهاتف</th>
                  <th>الدور</th>
                  <th>الحالة</th>
                  <th>تاريخ الإنشاء</th>
                  <th>إجراءات</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((member) => {
                  const isSelf = member.id === currentAdminId;
                  const isLastActiveAdmin =
                    member.role === "admin" &&
                    member.is_active &&
                    activeAdminCount <= 1;
                  const isLastAdmin =
                    member.role === "admin" && totalAdminCount <= 1;
                  const cannotDelete = isSelf || isLastAdmin || isLastActiveAdmin;

                  return (
                    <tr key={member.id}>
                      <td>
                        <strong>{member.full_name || "بدون اسم"}</strong>
                        {isSelf && (
                          <span
                            className="ship-muted"
                            style={{ marginInlineStart: "0.375rem", fontSize: "11px" }}
                          >
                            (أنت)
                          </span>
                        )}
                      </td>
                      <td>
                        <span className="ship-ltr" dir="ltr">
                          {member.email}
                        </span>
                      </td>
                      <td>
                        {member.phone ? (
                          <span className="ship-ltr" dir="ltr">
                            {member.phone}
                          </span>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td>
                        <RoleBadge role={member.role} />
                      </td>
                      <td>
                        <span
                          className={`ship-badge ${
                            member.is_active
                              ? "ship-badge--dark"
                              : "ship-badge--outline"
                          }`}
                        >
                          {member.is_active ? "نشط" : "معطّل"}
                        </span>
                      </td>
                      <td>{formatDateAr(member.created_at)}</td>
                      <td>
                        <div className="ship-row ship-row--sm ship-row--wrap">
                          <select
                            aria-label={`تغيير دور ${member.full_name || member.email}`}
                            className="ship-select"
                            style={{ width: "auto", minWidth: "135px" }}
                            value={member.role}
                            disabled={isPending || isSelf || isLastActiveAdmin}
                            title={
                              isSelf
                                ? "لا يمكنك تغيير دورك"
                                : isLastActiveAdmin
                                  ? "لا يمكن تغيير دور آخر مدير نشط"
                                  : undefined
                            }
                            onChange={(e) =>
                              handleRoleChange(member, e.target.value as StaffRole)
                            }
                          >
                            {STAFF_ROLES.map((r) => (
                              <option key={r} value={r}>
                                {STAFF_ROLE_LABELS[r]}
                              </option>
                            ))}
                          </select>

                          <Button
                            type="button"
                            variant={member.is_active ? "danger" : "secondary"}
                            size="sm"
                            disabled={
                              isPending ||
                              (isSelf && member.is_active) ||
                              isLastActiveAdmin
                            }
                            onClick={() => handleToggleActive(member)}
                          >
                            <span>{member.is_active ? "تعطيل" : "تفعيل"}</span>
                          </Button>

                          <Button
                            type="button"
                            variant="danger"
                            size="sm"
                            disabled={isPending || cannotDelete}
                            title={
                              isSelf
                                ? "لا يمكنك حذف حسابك الخاص"
                                : isLastAdmin || isLastActiveAdmin
                                  ? "لا يمكن حذف آخر مدير نظام"
                                  : `حذف ${member.full_name || member.email}`
                            }
                            onClick={() => setDeleteTargetMember(member)}
                          >
                            <DynamicIcon name="Trash2" size={14} />
                            <span>حذف</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Team Activity Log */}
      <div className="ship-card ship-stack ship-stack--sm">
        <div className="ship-row ship-row--sm">
          <DynamicIcon name="Clock" size={16} />
          <h2 className="ship-section-title">سجل نشاط فريق العمل</h2>
        </div>

        {activityLogs.length === 0 ? (
          <p className="ship-muted">لا توجد أحداث مسجلة في سجل الفريق بعد.</p>
        ) : (
          <div className="ship-stack ship-stack--xs">
            {activityLogs.map((log) => {
              const actionLabel =
                TEAM_AUDIT_ACTION_LABELS[log.action as TeamAuditAction] ||
                log.action;
              return (
                <div
                  key={log.id}
                  className="ship-box ship-box--white ship-row ship-row--between ship-row--wrap"
                >
                  <div className="ship-stack ship-stack--xs">
                    <div className="ship-row ship-row--sm">
                      <strong>{actionLabel}</strong>
                      {log.target_name && (
                        <span className="ship-muted">({log.target_name})</span>
                      )}
                    </div>
                    {log.note && <span className="ship-muted">{log.note}</span>}
                  </div>
                  <div className="ship-muted" style={{ fontSize: "var(--font-size-xs)" }}>
                    <span>بواسطة: {log.actor_name || "مدير النظام"}</span>
                    <span> • </span>
                    <span>{formatDateAr(log.created_at)}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Team Member Modal */}
      <Modal
        isOpen={isAddOpen}
        onClose={handleCloseAdd}
        size="md"
        headerVariant="light"
        preventClose={isPending}
        badge={<DynamicIcon name="UserPlus" size={18} />}
        title="إضافة عضو فريق جديد"
        feedback={modalError ? { type: "error", text: modalError } : null}
      >
        <form
          noValidate
          onSubmit={handleCreateMember}
          className="ship-stack ship-stack--md"
        >
          <p className="ship-section-subtitle">
            يتم إنشاء الحساب مفعّلاً ومؤكد البريد مباشرة دون إرسال رسائل بريد تلقائية. بعد الإنشاء، يستخدم العضو صفحة «نسيت كلمة المرور» لتعيين كلمة مروره.
          </p>

          <div className="ship-field">
            <label htmlFor="team-full-name" className="ship-label">
              الاسم الكامل *
            </label>
            <input
              id="team-full-name"
              type="text"
              className="ship-input"
              placeholder="مثال: أحمد محمد"
              value={newFullName}
              onChange={(e) => setNewFullName(e.target.value)}
              disabled={isPending}
              required
            />
          </div>

          <div className="ship-field">
            <label htmlFor="team-email" className="ship-label">
              البريد الإلكتروني *
            </label>
            <input
              id="team-email"
              type="email"
              dir="ltr"
              className="ship-input ship-ltr"
              placeholder="member@out.eg"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              disabled={isPending}
              required
            />
          </div>

          <div className="ship-field">
            <label htmlFor="team-phone" className="ship-label">
              رقم الهاتف
            </label>
            <input
              id="team-phone"
              type="tel"
              dir="ltr"
              className="ship-input ship-ltr"
              placeholder="+201001234567"
              value={newPhone}
              onChange={(e) => setNewPhone(e.target.value)}
              disabled={isPending}
            />
          </div>

          <div className="ship-field">
            <label htmlFor="team-role" className="ship-label">
              الدور الوظيفي *
            </label>
            <select
              id="team-role"
              className="ship-select"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value as StaffRole)}
              disabled={isPending}
            >
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {STAFF_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>

          <div className="ship-row ship-row--end ship-row--sm">
            <Button
              type="button"
              variant="ghost"
              size="md"
              onClick={handleCloseAdd}
              disabled={isPending}
            >
              إلغاء
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="md"
              isLoading={isPending}
              disabled={isPending}
            >
              <DynamicIcon name="UserPlus" size={16} />
              <span>{isPending ? "جاري الإضافة..." : "إنشاء حساب العضو"}</span>
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Team Member Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTargetMember)}
        onClose={() => {
          if (!isPending) setDeleteTargetMember(null);
        }}
        onConfirm={handleConfirmDeleteMember}
        variant="danger"
        isLoading={isPending}
        title="تأكيد حذف عضو الفريق"
        description={
          deleteTargetMember
            ? `سيتم حذف حساب العضو «${deleteTargetMember.full_name || deleteTargetMember.email}» (${deleteTargetMember.email}) نهائيًا من النظام. لا يمكن التراجع عن هذا الإجراء.`
            : ""
        }
        confirmText="تأكيد الحذف النهائي"
      />
    </div>
  );
}
