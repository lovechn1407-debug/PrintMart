import { adminDb } from "@/lib/firebaseAdmin";
import {
  DEFAULT_MESSAGE_TEMPLATES,
  renderMessageTemplate,
} from "@/lib/templateService";
import { MessageTemplateKey, StoredMessageTemplate } from "@printmart/shared";

export async function getAllMessageTemplates(): Promise<
  Record<MessageTemplateKey, StoredMessageTemplate>
> {
  const merged: Record<MessageTemplateKey, StoredMessageTemplate> = {
    PAPER_JAM: { ...DEFAULT_MESSAGE_TEMPLATES.PAPER_JAM },
    OUT_OF_PAPER: { ...DEFAULT_MESSAGE_TEMPLATES.OUT_OF_PAPER },
    NO_INK: { ...DEFAULT_MESSAGE_TEMPLATES.NO_INK },
    UNKNOWN_ERROR: { ...DEFAULT_MESSAGE_TEMPLATES.UNKNOWN_ERROR },
    REFUND_SUCCESS: { ...DEFAULT_MESSAGE_TEMPLATES.REFUND_SUCCESS },
    CUSTOM_MESSAGE: { ...DEFAULT_MESSAGE_TEMPLATES.CUSTOM_MESSAGE },
    ADMIN_ALERT: { ...DEFAULT_MESSAGE_TEMPLATES.ADMIN_ALERT },
  };

  try {
    const snap = await Promise.race([
      adminDb.ref("systemSettings/messageTemplates").get(),
      new Promise<null>((r) => setTimeout(() => r(null), 1500)),
    ]);
    if (snap && snap.exists()) {
      const val = snap.val() || {};
      (Object.keys(merged) as MessageTemplateKey[]).forEach((k) => {
        if (val[k] && typeof val[k] === "object") {
          merged[k] = {
            ...merged[k],
            subject:
              typeof val[k].subject === "string" && val[k].subject.trim()
                ? val[k].subject
                : merged[k].subject,
            body:
              typeof val[k].body === "string" && val[k].body.trim()
                ? val[k].body
                : merged[k].body,
            updatedAt: val[k].updatedAt || merged[k].updatedAt,
          };
        }
      });
    }
  } catch (err) {
    console.warn("[Templates] Failed loading custom templates, using defaults:", err);
  }

  return merged;
}

export async function renderStoredTemplate(
  key: MessageTemplateKey,
  values: Record<string, string | number | undefined | null>
): Promise<{ subject: string; body: string }> {
  const all = await getAllMessageTemplates();
  const tpl = all[key] || DEFAULT_MESSAGE_TEMPLATES[key];
  return {
    subject: renderMessageTemplate(tpl.subject, values),
    body: renderMessageTemplate(tpl.body, values),
  };
}
