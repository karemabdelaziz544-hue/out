"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui";
import { DynamicIcon } from "@/components/ui/icon";
import { sendWhatsAppMessageToConversationAction } from "@/lib/whatsapp/shipment-messaging";
import type { ContactWhatsAppThread } from "@/lib/whatsapp/queries";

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
  const [isPending, startTransition] = useTransition();
  const [messageText, setMessageText] = useState("");
  const [feedback, setFeedback] = useState<{
    type: "success" | "error";
    text: string;
  } | null>(null);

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

  function handleSend(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);

    if (!reply_conversation_id) {
      setFeedback({
        type: "error",
        text: "النافذة مغلقة — لن يصل إلا قالب معتمد",
      });
      return;
    }

    if (!messageText.trim()) {
      setFeedback({ type: "error", text: "يرجى كتابة نص الرسالة قبل الإرسال." });
      return;
    }

    const targetConversationId = reply_conversation_id;
    startTransition(async () => {
      const res = await sendWhatsAppMessageToConversationAction(
        targetConversationId,
        messageText,
      );
      if (res.success) {
        setMessageText("");
        setFeedback({
          type: "success",
          text: res.message || "تم إرسال الرسالة عبر واتساب بنجاح.",
        });
        router.refresh();
      } else {
        setFeedback({
          type: "error",
          text: res.error || "تعذر إرسال الرسالة عبر واتساب.",
        });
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
                disabled={isPending}
              />
            </div>

            <div className="ship-row ship-row--between ship-row--wrap">
              <span className="ship-muted">
                حالة النافذة (24 ساعة): <strong>{windowStatusLabel}</strong>
              </span>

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
          </form>
        </>
      )}
    </section>
  );
}
