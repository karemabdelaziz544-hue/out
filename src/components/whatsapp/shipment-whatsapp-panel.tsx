"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button, Modal } from "@/components/ui";
import { useToast } from "@/components/ui/toast";
import { formatActionErrorAr } from "@/lib/ui/action-error";
import { DynamicIcon } from "@/components/ui/icon";
import {
  sendWhatsAppMessageToConversationAction,
  sendWhatsAppTemplateToConversationAction,
} from "@/lib/whatsapp/shipment-messaging";
import type { ContactWhatsAppThread } from "@/lib/whatsapp/queries";
import {
  renderWhatsAppTemplateBody,
  SHIPMENT_WHATSAPP_TEMPLATES,
  type WhatsAppTemplateKey,
} from "@/config/whatsapp-templates";

interface ShipmentWhatsAppPanelProps {
  shipmentId: string;
  thread: ContactWhatsAppThread;
}

function formatMessageDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("ar-EG", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Africa/Cairo",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatWindowExpiryHHMM(iso: string): string {
  try {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: "Africa/Cairo",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

export function ShipmentWhatsAppPanel({
  shipmentId,
  thread,
}: ShipmentWhatsAppPanelProps) {
  const router = useRouter();
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [messageText, setMessageText] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);
  const [isTemplateOpen, setIsTemplateOpen] = useState(false);
  const [selectedTemplateKey, setSelectedTemplateKey] =
    useState<WhatsAppTemplateKey>(SHIPMENT_WHATSAPP_TEMPLATES[0].key);
  const [selectedConversationId, setSelectedConversationId] =
    useState<string>("");
  const [templateError, setTemplateError] = useState<string | null>(null);

  const {
    conversations,
    messages,
    reply_conversation_id,
    is_window_open,
    contact,
  } = thread;
  const hasConversations = conversations.length > 0;
  const replyConversation = reply_conversation_id
    ? (conversations.find((c) => c.id === reply_conversation_id) ?? null)
    : null;
  const isWindowOpen = Boolean(reply_conversation_id && is_window_open);

  const contactDisplay =
    contact?.phone_e164 ||
    (contact?.wa_id ? `+${contact.wa_id}` : contact?.wa_user_id || null);

  const windowStatusLabel =
    isWindowOpen && replyConversation?.window_expires_at
      ? `مفتوحة حتى ${formatWindowExpiryHHMM(replyConversation.window_expires_at)}`
      : "النافذة مغلقة — لن يصل إلا قالب معتمد";

  const defaultTemplateConversation =
    conversations.find((c) => c.shipment_id === shipmentId) ??
    conversations[0] ??
    null;

  const activeTemplateConversation =
    conversations.find((c) => c.id === selectedConversationId) ??
    defaultTemplateConversation;

  const hasValidTemplateTarget = Boolean(
    activeTemplateConversation &&
      activeTemplateConversation.shipment_id &&
      activeTemplateConversation.shipment_reference?.trim(),
  );

  function openTemplateModal() {
    setFeedback(null);
    setTemplateError(null);
    setSelectedConversationId(defaultTemplateConversation?.id ?? "");
    setSelectedTemplateKey(SHIPMENT_WHATSAPP_TEMPLATES[0].key);
    setIsTemplateOpen(true);
  }

  function closeTemplateModal() {
    if (isPending) return;
    setIsTemplateOpen(false);
  }

  function handleSendTemplate() {
    setTemplateError(null);
    if (!activeTemplateConversation || !activeTemplateConversation.shipment_id) {
      setTemplateError(
        "لا يمكن إرسال قالب تحديث شحنة لأن المحادثة المحددة غير مرتبطة بشحنة.",
      );
      return;
    }
    if (!activeTemplateConversation.shipment_reference?.trim()) {
      setTemplateError(
        "لا يمكن إرسال قالب تحديث شحنة بدون رقم مرجعي صالح للشحنة.",
      );
      return;
    }

    const targetId = activeTemplateConversation.id;
    startTransition(async () => {
      try {
        const res = await sendWhatsAppTemplateToConversationAction(
          targetId,
          selectedTemplateKey,
        );
        if (res.success) {
          setIsTemplateOpen(false);
          toast.success(res.message || "تم إرسال القالب المعتمد عبر واتساب بنجاح.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر إرسال القالب عبر واتساب.";
          setTemplateError(msg);
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر إرسال القالب عبر واتساب.");
        setTemplateError(msg);
        toast.error(msg);
      }
    });
  }

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (!reply_conversation_id) {
      const msg = "النافذة مغلقة — لن يصل إلا قالب معتمد";
      setFeedback({ type: "error", text: msg });
      toast.error(msg);
      return;
    }

    if (!messageText.trim()) {
      const msg = "يرجى كتابة نص الرسالة قبل الإرسال.";
      setFeedback({ type: "error", text: msg });
      toast.error(msg);
      return;
    }

    const targetConversationId = reply_conversation_id;
    startTransition(async () => {
      try {
        const res = await sendWhatsAppMessageToConversationAction(
          targetConversationId,
          messageText,
        );
        if (res.success) {
          setMessageText("");
          toast.success(res.message || "تم إرسال الرسالة عبر واتساب بنجاح.");
          router.refresh();
        } else {
          const msg = res.error || "تعذر إرسال الرسالة عبر واتساب.";
          setFeedback({ type: "error", text: msg });
          toast.error(msg);
        }
      } catch (err) {
        const msg = formatActionErrorAr(err, "تعذر إرسال الرسالة عبر واتساب.");
        setFeedback({ type: "error", text: msg });
        toast.error(msg);
      }
    });
  }

  return (
    <section
      className="ship-card ship-stack ship-stack--md max-w-5xl mx-auto"
      dir="rtl"
      aria-label="مراسلة واتساب"
      data-shipment-id={shipmentId}
    >
      {/* Header & Honest 24h Window Status */}
      <div className="ship-row ship-row--between ship-row--wrap">
        <div className="ship-stack ship-stack--xs">
          <div className="ship-row ship-row--sm">
            <DynamicIcon name="Phone" size={18} />
            <h2 className="ship-section-title">مراسلة واتساب</h2>
          </div>
          {!hasConversations ? (
            <p className="ship-muted">
              لا توجد محادثة واتساب مرتبطة بهذه الشحنة بعد.
            </p>
          ) : contactDisplay ? (
            <p className="ship-muted">
              العميل:{" "}
              <strong className="ship-ltr" dir="ltr">
                {contactDisplay}
              </strong>
              {contact?.profile_name ? ` — ${contact.profile_name}` : ""}
            </p>
          ) : (
            <p className="ship-muted">سجل محادثات العميل عبر واتساب</p>
          )}
        </div>

        {hasConversations && (
          <span
            className={`ship-badge ${
              isWindowOpen ? "ship-badge--dark" : "ship-badge--accent"
            }`}
          >
            <DynamicIcon name={isWindowOpen ? "Clock" : "Lock"} size={13} />
            <span>{windowStatusLabel}</span>
          </span>
        )}
      </div>

      {/* Transcript */}
      {hasConversations && (
        <>
          {messages.length === 0 ? (
            <p className="ship-muted">لا توجد رسائل مسجلة في هذه المحادثة بعد.</p>
          ) : (
            <div
              className="ship-stack ship-stack--xs"
              style={{ maxHeight: "360px", overflowY: "auto" }}
            >
              {messages.map((m) => {
                const isImage =
                  m.type === "image" ||
                  (m.mime_type || "").toLowerCase().startsWith("image/");
                const hasSignedAttachment = Boolean(m.signed_url);

                return (
                  <div
                    key={m.id}
                    className={`ship-box ${
                      m.direction === "inbound"
                        ? "ship-box--white"
                        : "ship-box--accent"
                    }`}
                  >
                    <div className="ship-row ship-row--between ship-row--wrap">
                      <div className="ship-row ship-row--sm">
                        <strong>
                          {m.direction === "inbound" ? "العميل" : "فريق OUT"}
                        </strong>
                        {m.shipment_reference ? (
                          <span
                            className="ship-muted ship-ltr"
                            dir="ltr"
                            style={{ fontSize: "var(--font-size-xs)" }}
                          >
                            {m.shipment_reference}
                          </span>
                        ) : (
                          <span
                            className="ship-muted"
                            style={{ fontSize: "var(--font-size-xs)" }}
                          >
                            بدون شحنة
                          </span>
                        )}
                      </div>
                      <span
                        className="ship-muted"
                        style={{ fontSize: "var(--font-size-xs)" }}
                      >
                        {formatMessageDate(m.created_at)}
                      </span>
                    </div>

                    {hasSignedAttachment && m.signed_url && isImage && (
                      <div style={{ marginTop: "var(--space-2)" }}>
                        <a
                          href={m.signed_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: "inline-block" }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={m.signed_url}
                            alt={m.file_name || "مرفق العميل"}
                            style={{
                              maxWidth: "240px",
                              maxHeight: "180px",
                              objectFit: "cover",
                              display: "block",
                              borderRadius: "var(--radius-md)",
                              border: "1px solid var(--color-border)",
                            }}
                          />
                        </a>
                      </div>
                    )}

                    {hasSignedAttachment && m.signed_url && !isImage && (
                      <div
                        className="ship-row ship-row--sm ship-row--wrap"
                        style={{ marginTop: "var(--space-2)" }}
                      >
                        <a
                          href={m.signed_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn--secondary btn--sm"
                        >
                          <DynamicIcon name="ExternalLink" size={14} />
                          <span>فتح المرفق</span>
                        </a>
                        {m.file_name && (
                          <span
                            className="ship-muted ship-ltr"
                            dir="ltr"
                            style={{ fontSize: "var(--font-size-xs)" }}
                          >
                            {m.file_name}
                          </span>
                        )}
                      </div>
                    )}

                    {m.body ? (
                      <p
                        style={{
                          margin: "var(--space-1) 0 0",
                          whiteSpace: "pre-line",
                        }}
                      >
                        {m.body}
                      </p>
                    ) : !hasSignedAttachment ? (
                      <p
                        style={{
                          margin: "var(--space-1) 0 0",
                          whiteSpace: "pre-line",
                        }}
                      >
                        {m.type === "document" || m.type === "image"
                          ? `[مرفق: ${m.file_name || m.mime_type || m.type}]`
                          : `[${m.type || "رسالة"}]`}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          )}

          {/* Feedback Alert */}
          {feedback && (
            <div
              role="alert"
              className={`ship-box ${
                feedback.type === "error"
                  ? "ship-box--accent"
                  : "ship-box--white"
              }`}
            >
              <div className="ship-row ship-row--sm">
                <DynamicIcon
                  name={
                    feedback.type === "error" ? "AlertCircle" : "CheckCircle2"
                  }
                  size={16}
                />
                <span>{feedback.text}</span>
              </div>
            </div>
          )}

          {/* Composer Form */}
          <form
            noValidate
            onSubmit={handleSend}
            className="ship-stack ship-stack--sm"
          >
            <div className="ship-field">
              <label htmlFor="shipment-whatsapp-message" className="ship-label">
                رسالة جديدة للعميل عبر واتساب
              </label>
              <textarea
                id="shipment-whatsapp-message"
                rows={3}
                className="ship-textarea"
                placeholder={
                  isWindowOpen
                    ? "اكتب رسالتك للعميل..."
                    : "النافذة مغلقة — لن يصل إلا قالب معتمد"
                }
                value={messageText}
                onChange={(e) => setMessageText(e.target.value)}
                disabled={isPending || !reply_conversation_id}
              />
            </div>

            <div className="ship-row ship-row--between ship-row--wrap">
              <span className="ship-muted">
                حالة النافذة (24 ساعة): <strong>{windowStatusLabel}</strong>
              </span>

              <div className="ship-row ship-row--sm ship-row--wrap">
                <Button
                  type="button"
                  variant={isWindowOpen ? "secondary" : "primary"}
                  size="md"
                  disabled={isPending}
                  onClick={openTemplateModal}
                >
                  <DynamicIcon name="FileText" size={15} />
                  <span>إرسال قالب</span>
                </Button>

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  disabled={isPending || !reply_conversation_id}
                >
                  <DynamicIcon name="Phone" size={15} />
                  <span>{isPending ? "جارٍ الإرسال..." : "إرسال عبر واتساب"}</span>
                </Button>
              </div>
            </div>
          </form>

          {/* Approved Template Selection & Confirmation Dialog */}
          <Modal
            isOpen={isTemplateOpen}
            onClose={closeTemplateModal}
            title="إرسال قالب واتساب معتمد"
            subtitle="اختر المحادثة المستهدفة والقالب المعتمد لإعادة فتح التواصل مع العميل."
            size="md"
            preventClose={isPending}
            feedback={
              templateError ? { type: "error", text: templateError } : null
            }
            footer={
              <div className="ship-row ship-row--end ship-row--sm">
                <Button
                  type="button"
                  variant="secondary"
                  size="md"
                  disabled={isPending}
                  onClick={closeTemplateModal}
                >
                  إلغاء
                </Button>
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  isLoading={isPending}
                  disabled={isPending || !hasValidTemplateTarget}
                  onClick={handleSendTemplate}
                >
                  تأكيد وإرسال القالب
                </Button>
              </div>
            }
          >
            <div className="ship-stack ship-stack--md">
              {/* Target Conversation Selection / Display */}
              <div className="ship-box">
                <div className="ship-row ship-row--between ship-row--wrap">
                  <strong style={{ fontSize: "var(--font-size-xs)" }}>
                    المحادثة المستهدفة
                  </strong>
                  {activeTemplateConversation && (
                    <span
                      className={`ship-badge ${
                        activeTemplateConversation.is_window_open
                          ? "ship-badge--dark"
                          : "ship-badge--accent"
                      }`}
                    >
                      {activeTemplateConversation.is_window_open
                        ? "نافذة مفتوحة"
                        : "نافذة مغلقة"}
                    </span>
                  )}
                </div>

                {conversations.length > 1 ? (
                  <div className="ship-field">
                    <label
                      htmlFor="whatsapp-template-conversation"
                      className="ship-label"
                    >
                      اختر المحادثة التي سيُرسَل إليها القالب
                    </label>
                    <select
                      id="whatsapp-template-conversation"
                      className="ship-select"
                      value={activeTemplateConversation?.id ?? ""}
                      onChange={(e) => {
                        setTemplateError(null);
                        setSelectedConversationId(e.target.value);
                      }}
                      disabled={isPending}
                    >
                      {conversations.map((conv) => (
                        <option key={conv.id} value={conv.id}>
                          {conv.shipment_reference
                            ? `شحنة ${conv.shipment_reference}`
                            : "محادثة بدون شحنة"}{" "}
                          — {conv.is_window_open ? "مفتوحة" : "مغلقة"}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : activeTemplateConversation ? (
                  <p style={{ margin: 0, fontSize: "var(--font-size-sm)" }}>
                    سيتم الإرسال في محادثة:{" "}
                    {activeTemplateConversation.shipment_reference ? (
                      <strong className="ship-ltr" dir="ltr">
                        {activeTemplateConversation.shipment_reference}
                      </strong>
                    ) : (
                      <strong>بدون شحنة</strong>
                    )}
                  </p>
                ) : null}

                {!hasValidTemplateTarget && (
                  <div className="ship-alert ship-alert--accent" role="alert">
                    <DynamicIcon name="AlertTriangle" size={16} />
                    <span>
                      لا يمكن إرسال قالب تحديث شحنة لأن المحادثة المحددة غير
                      مرتبطة بشحنة. اختر محادثة مرتبطة بشحنة لإتمام الإرسال.
                    </span>
                  </div>
                )}
              </div>

              {/* Approved Templates List with Rendered Preview */}
              <div className="ship-stack ship-stack--sm">
                <strong style={{ fontSize: "var(--font-size-xs)" }}>
                  القوالب المعتمدة المتاحة
                </strong>
                {SHIPMENT_WHATSAPP_TEMPLATES.map((tpl) => {
                  const isSelected = tpl.key === selectedTemplateKey;
                  const previewText = hasValidTemplateTarget
                    ? renderWhatsAppTemplateBody(tpl, {
                        reference_number:
                          activeTemplateConversation?.shipment_reference,
                      })
                    : tpl.bodyTemplate;

                  return (
                    <button
                      key={tpl.key}
                      type="button"
                      onClick={() => setSelectedTemplateKey(tpl.key)}
                      disabled={isPending}
                      className={`ship-box ${
                        isSelected ? "ship-box--accent" : "ship-box--white"
                      }`}
                      style={{ textAlign: "start", cursor: "pointer" }}
                    >
                      <div className="ship-row ship-row--between ship-row--wrap">
                        <strong>{tpl.labelAr}</strong>
                        <span
                          className="ship-muted ship-ltr"
                          dir="ltr"
                          style={{ fontSize: "var(--font-size-xs)" }}
                        >
                          {tpl.metaName} • {tpl.languageCode}
                        </span>
                      </div>
                      <p
                        className="ship-muted"
                        style={{ margin: 0, fontSize: "var(--font-size-xs)" }}
                      >
                        {tpl.descriptionAr}
                      </p>
                      <div
                        className="ship-box ship-box--white"
                        style={{ width: "100%" }}
                      >
                        <span
                          className="ship-muted"
                          style={{ fontSize: "var(--font-size-xs)" }}
                        >
                          نص الرسالة للعميل:
                        </span>
                        <p
                          style={{
                            margin: 0,
                            whiteSpace: "pre-line",
                            fontSize: "var(--font-size-sm)",
                          }}
                        >
                          {previewText}
                        </p>
                        {tpl.quickReplyButtons.length > 0 && (
                          <div className="ship-row ship-row--tight ship-row--wrap">
                            <span
                              className="ship-muted"
                              style={{ fontSize: "var(--font-size-xs)" }}
                            >
                              زر الرد السريع:
                            </span>
                            {tpl.quickReplyButtons.map((btnLabel) => (
                              <span key={btnLabel} className="badge badge--default">
                                {btnLabel}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </Modal>
        </>
      )}
    </section>
  );
}
