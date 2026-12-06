import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export const MAX_CHAT_MESSAGE_LENGTH = 4000;

export interface EditableChatMessageLike {
  id?: string | null;
  sender_id?: string | null;
  kind?: string | null;
  message?: string | null;
  action_payload?: unknown;
}

export function isPlainObjectRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

export function isMessageEdited(msg: { action_payload?: unknown } | null | undefined): boolean {
  if (!msg || !isPlainObjectRecord(msg.action_payload)) return false;
  return msg.action_payload.edited === true;
}

export function getMessageEditedAt(msg: { action_payload?: unknown } | null | undefined): string | null {
  if (!msg || !isPlainObjectRecord(msg.action_payload)) return null;
  return typeof msg.action_payload.edited_at === "string" ? msg.action_payload.edited_at : null;
}

export function canCopyChatMessage(msg: EditableChatMessageLike | null | undefined): boolean {
  if (!msg) return false;
  if (msg.kind === "voice") return false;
  return typeof msg.message === "string" && msg.message.trim().length > 0;
}

export function canEditChatMessage(
  msg: EditableChatMessageLike | null | undefined,
  currentUserId: string | null | undefined,
): boolean {
  if (!msg || !currentUserId) return false;
  if (!msg.id || String(msg.id).startsWith("tmp-")) return false;
  if (msg.sender_id !== currentUserId) return false;
  if (msg.kind === "voice" || msg.kind === "system") return false;
  return typeof msg.message === "string" && msg.message.trim().length > 0;
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  const value = typeof text === "string" ? text : "";
  if (!value.trim()) return false;

  if (typeof navigator !== "undefined" && navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fall through to execCommand fallback
    }
  }

  if (typeof document !== "undefined") {
    try {
      const textarea = document.createElement("textarea");
      textarea.value = value;
      textarea.setAttribute("readonly", "");
      textarea.style.position = "fixed";
      textarea.style.left = "-9999px";
      textarea.style.top = "0";
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  }

  return false;
}

export function buildEditedActionPayload(existingPayload: unknown, editedAtIso = new Date().toISOString()): Record<string, unknown> {
  const base = isPlainObjectRecord(existingPayload) ? { ...existingPayload } : {};
  return {
    ...base,
    edited: true,
    edited_at: editedAtIso,
  };
}

export interface UpdateP2PMessageTextParams {
  messageId: string;
  senderId: string;
  nextText: string;
  existingPayload?: unknown;
}

export interface UpdateP2PMessageTextResult {
  success: boolean;
  message?: string;
  action_payload?: Record<string, unknown>;
  error?: string;
}

export async function updateP2PMessageText({
  messageId,
  senderId,
  nextText,
  existingPayload,
}: UpdateP2PMessageTextParams): Promise<UpdateP2PMessageTextResult> {
  const trimmed = nextText.trim().slice(0, MAX_CHAT_MESSAGE_LENGTH);
  if (!trimmed) {
    return { success: false, error: "Message cannot be empty." };
  }
  if (!messageId || messageId.startsWith("tmp-")) {
    return { success: false, error: "Please wait until the message finishes sending." };
  }
  if (!senderId) {
    return { success: false, error: "Sign in required to edit messages." };
  }

  const nextPayload = buildEditedActionPayload(existingPayload);

  const { data, error } = await supabase
    .from("p2p_messages")
    .update({
      message: trimmed,
      action_payload: nextPayload as unknown as Json,
    })
    .eq("id", messageId)
    .eq("sender_id", senderId)
    .select("id, message, action_payload")
    .maybeSingle();

  if (error) {
    return { success: false, error: error.message || "Failed to update message." };
  }

  if (!data) {
    return { success: false, error: "Message not found or you do not have permission to edit it." };
  }

  return {
    success: true,
    message: data.message ?? trimmed,
    action_payload: isPlainObjectRecord(data.action_payload) ? data.action_payload : nextPayload,
  };
}
