"use client";

/**
 * Create Manual Task Modal
 *
 * Lets `admin` and `manager` create and assign a manual task alongside
 * the existing derived stage tasks.
 */

import { useState, useTransition } from "react";
import { Button, Modal } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { createManualTaskAction } from "@/lib/tasks/actions";
import { STAFF_ROLES, STAFF_ROLE_LABELS, type StaffRole } from "@/lib/team/types";
import type {
  AdminTaskItem,
  ManualTaskMemberOption,
  ManualTaskShipmentOption,
  TaskPriority,
} from "@/types/task";

interface CreateManualTaskModalProps {
  isOpen: boolean;
  onClose: () => void;
  shipments: ManualTaskShipmentOption[];
  teamMembers: ManualTaskMemberOption[];
  onCreated: (task: AdminTaskItem) => void;
}

export function CreateManualTaskModal({
  isOpen,
  onClose,
  shipments,
  teamMembers,
  onCreated,
}: CreateManualTaskModalProps) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [shipmentId, setShipmentId] = useState("");
  const [assignMode, setAssignMode] = useState<"role" | "member">("role");
  const [assignedRole, setAssignedRole] = useState<StaffRole>("data_entry");
  const [assignedTo, setAssignedTo] = useState("");
  const [priority, setPriority] = useState<TaskPriority>("medium");
  const [dueDate, setDueDate] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const resetForm = () => {
    setTitle("");
    setDescription("");
    setShipmentId("");
    setAssignMode("role");
    setAssignedRole("data_entry");
    setAssignedTo("");
    setPriority("medium");
    setDueDate("");
    setErrorMsg(null);
  };

  const handleClose = () => {
    if (isPending) return;
    setErrorMsg(null);
    onClose();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (title.trim().length < 2) {
      const msg = "يرجى إدخال عنوان المهمة (حرفان على الأقل).";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    if (assignMode === "member" && !assignedTo) {
      const msg = "يرجى اختيار عضو الفريق المسؤول عن المهمة.";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }

    startTransition(async () => {
      try {
        const res = await createManualTaskAction({
          title: title.trim(),
          description: description.trim() || null,
          shipmentId: shipmentId || null,
          assignedRole: assignMode === "role" ? assignedRole : null,
          assignedTo: assignMode === "member" ? assignedTo : null,
          priority,
          dueDate: dueDate || null,
        });

        if (!res.success || !res.task) {
          const msg = res.error || "تعذر إنشاء المهمة اليدوية.";
          setErrorMsg(msg);
          toast.error(msg);
          return;
        }

        toast.success(res.message || "تم إنشاء المهمة اليدوية بنجاح.");
        onCreated(res.task);
        resetForm();
        onClose();
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر إنشاء المهمة اليدوية.");
        setErrorMsg(msg);
        toast.error(msg);
      }
    });
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      size="md"
      headerVariant="light"
      preventClose={isPending}
      badge={<DynamicIcon name="PlusSquare" size={18} />}
      title="إنشاء مهمة يدوية جديدة"
      feedback={errorMsg ? { type: "error", text: errorMsg } : null}
    >
      <form noValidate onSubmit={handleSubmit} className="ship-stack ship-stack--md">
        <div className="ship-field">
          <label htmlFor="manual-task-title" className="ship-label">
            عنوان المهمة *
          </label>
          <input
            id="manual-task-title"
            type="text"
            className="ship-input"
            placeholder="مثال: مراجعة شهادة المنشأ مع المورد"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            disabled={isPending}
            required
          />
        </div>

        <div className="ship-field">
          <label htmlFor="manual-task-description" className="ship-label">
            الوصف والتفاصيل
          </label>
          <textarea
            id="manual-task-description"
            className="ship-textarea"
            rows={3}
            placeholder="اشرح المطلوب تنفيذه بوضوح..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={isPending}
          />
        </div>

        <div className="ship-field">
          <label htmlFor="manual-task-shipment" className="ship-label">
            الشحنة المرتبطة (اختياري)
          </label>
          <select
            id="manual-task-shipment"
            className="ship-select"
            value={shipmentId}
            onChange={(e) => setShipmentId(e.target.value)}
            disabled={isPending}
          >
            <option value="">بدون شحنة مرتبطة</option>
            {shipments.map((s) => (
              <option key={s.id} value={s.id}>
                {s.reference_number}
                {s.company_name ? ` — ${s.company_name}` : ""}
              </option>
            ))}
          </select>
        </div>

        {/* Assignment Mode */}
        <div className="ship-stack ship-stack--xs">
          <span className="ship-label">إسناد المهمة إلى *</span>
          <div className="ship-row ship-row--sm ship-row--wrap">
            <Button
              type="button"
              variant={assignMode === "role" ? "primary" : "secondary"}
              size="sm"
              disabled={isPending}
              onClick={() => setAssignMode("role")}
            >
              <span>دور مسؤول</span>
            </Button>
            <Button
              type="button"
              variant={assignMode === "member" ? "primary" : "secondary"}
              size="sm"
              disabled={isPending}
              onClick={() => setAssignMode("member")}
            >
              <span>عضو فريق محدد</span>
            </Button>
          </div>
        </div>

        {assignMode === "role" ? (
          <div className="ship-field">
            <label htmlFor="manual-task-role" className="ship-label">
              الدور المسؤول *
            </label>
            <select
              id="manual-task-role"
              className="ship-select"
              value={assignedRole}
              onChange={(e) => setAssignedRole(e.target.value as StaffRole)}
              disabled={isPending}
            >
              {STAFF_ROLES.map((r) => (
                <option key={r} value={r}>
                  {STAFF_ROLE_LABELS[r]}
                </option>
              ))}
            </select>
          </div>
        ) : (
          <div className="ship-field">
            <label htmlFor="manual-task-member" className="ship-label">
              عضو الفريق *
            </label>
            <select
              id="manual-task-member"
              className="ship-select"
              value={assignedTo}
              onChange={(e) => setAssignedTo(e.target.value)}
              disabled={isPending}
            >
              <option value="">اختر عضو الفريق...</option>
              {teamMembers.map((m) => (
                <option key={m.id} value={m.id}>
                  {(m.full_name || m.email) + ` — ${STAFF_ROLE_LABELS[m.role] || m.role}`}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="ship-grid ship-grid--2">
          <div className="ship-field">
            <label htmlFor="manual-task-priority" className="ship-label">
              الأولوية *
            </label>
            <select
              id="manual-task-priority"
              className="ship-select"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              disabled={isPending}
            >
              <option value="low">منخفضة</option>
              <option value="medium">متوسطة</option>
              <option value="high">عالية</option>
              <option value="urgent">عاجلة</option>
            </select>
          </div>

          <div className="ship-field">
            <label htmlFor="manual-task-due-date" className="ship-label">
              تاريخ الاستحقاق (اختياري)
            </label>
            <input
              id="manual-task-due-date"
              type="date"
              className="ship-input"
              value={dueDate}
              onChange={(e) => setDueDate(e.target.value)}
              disabled={isPending}
            />
          </div>
        </div>

        <div className="ship-row ship-row--end ship-row--sm">
          <Button
            type="button"
            variant="ghost"
            size="md"
            onClick={handleClose}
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
            <DynamicIcon name="Plus" size={16} />
            <span>{isPending ? "جاري الإنشاء..." : "إنشاء المهمة"}</span>
          </Button>
        </div>
      </form>
    </Modal>
  );
}
