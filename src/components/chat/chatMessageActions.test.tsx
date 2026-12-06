import React, { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const {
  mockMaybeSingle,
  mockSelect,
  mockEqSender,
  mockEqId,
  mockUpdate,
  mockFrom,
  toastSuccessSpy,
  toastErrorSpy,
} = vi.hoisted(() => {
  const mockMaybeSingle = vi.fn();
  const mockSelect = vi.fn(() => ({ maybeSingle: mockMaybeSingle }));
  const mockEqSender = vi.fn(() => ({ select: mockSelect }));
  const mockEqId = vi.fn(() => ({ eq: mockEqSender }));
  const mockUpdate = vi.fn(() => ({ eq: mockEqId }));
  const mockFrom = vi.fn(() => ({ update: mockUpdate }));
  return {
    mockMaybeSingle,
    mockSelect,
    mockEqSender,
    mockEqId,
    mockUpdate,
    mockFrom,
    toastSuccessSpy: vi.fn(),
    toastErrorSpy: vi.fn(),
  };
});

vi.mock("@/integrations/supabase/client", () => ({
  supabase: {
    from: mockFrom,
  },
}));

vi.mock("sonner", () => ({
  toast: {
    success: toastSuccessSpy,
    error: toastErrorSpy,
  },
}));

import {
  buildEditedActionPayload,
  canCopyChatMessage,
  canEditChatMessage,
  copyTextToClipboard,
  getMessageEditedAt,
  isMessageEdited,
  updateP2PMessageText,
} from "@/lib/chatMessageActions";
import {
  InlineMessageEditor,
  MessageActionButtons,
} from "@/components/chat/MessageEditAndCopyControls";
import ChatMessage from "@/components/chat/ChatMessage";
import type { Message } from "@/types/chat";

describe("chatMessageActions utilities", () => {
  const writeTextMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock.mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  it("validates which messages can be copied vs edited", () => {
    const ownTextMsg = {
      id: "msg-101",
      sender_id: "user-1",
      kind: "text",
      message: "Hello buyer!",
    };
    const receivedTextMsg = {
      id: "msg-102",
      sender_id: "user-2",
      kind: "text",
      message: "Interested in this item",
    };
    const tempSendingMsg = {
      id: "tmp-1234",
      sender_id: "user-1",
      kind: "text",
      message: "Sending now",
    };
    const voiceMsg = {
      id: "msg-103",
      sender_id: "user-1",
      kind: "voice",
      message: "audio://voice.webm",
    };
    const systemMsg = {
      id: "msg-104",
      sender_id: "user-1",
      kind: "system",
      message: "Ticket resolved",
    };
    const blankMsg = {
      id: "msg-105",
      sender_id: "user-1",
      kind: "text",
      message: "   ",
    };

    expect(canCopyChatMessage(ownTextMsg)).toBe(true);
    expect(canCopyChatMessage(receivedTextMsg)).toBe(true);
    expect(canCopyChatMessage(voiceMsg)).toBe(false);
    expect(canCopyChatMessage(blankMsg)).toBe(false);

    expect(canEditChatMessage(ownTextMsg, "user-1")).toBe(true);
    expect(canEditChatMessage(receivedTextMsg, "user-1")).toBe(false);
    expect(canEditChatMessage(tempSendingMsg, "user-1")).toBe(false);
    expect(canEditChatMessage(voiceMsg, "user-1")).toBe(false);
    expect(canEditChatMessage(systemMsg, "user-1")).toBe(false);
    expect(canEditChatMessage(blankMsg, "user-1")).toBe(false);
    expect(canEditChatMessage(ownTextMsg, null)).toBe(false);
  });

  it("preserves existing action_payload metadata when building edited payload", () => {
    const existing = {
      reply_to: { id: "msg-1", senderName: "Ada", snippet: "Price?" },
      urgent: true,
    };
    const editedAt = "2026-12-06T12:00:00.000Z";
    const nextPayload = buildEditedActionPayload(existing, editedAt);

    expect(nextPayload).toEqual({
      reply_to: { id: "msg-1", senderName: "Ada", snippet: "Price?" },
      urgent: true,
      edited: true,
      edited_at: editedAt,
    });
    expect(isMessageEdited({ action_payload: nextPayload })).toBe(true);
    expect(getMessageEditedAt({ action_payload: nextPayload })).toBe(editedAt);
    expect(isMessageEdited({ action_payload: {} })).toBe(false);
  });

  it("enforces sender ownership and non-empty text in updateP2PMessageText", async () => {
    const emptyRes = await updateP2PMessageText({
      messageId: "msg-1",
      senderId: "user-1",
      nextText: "   ",
    });
    expect(emptyRes.success).toBe(false);
    expect(mockFrom).not.toHaveBeenCalled();

    const tmpRes = await updateP2PMessageText({
      messageId: "tmp-99",
      senderId: "user-1",
      nextText: "Updated",
    });
    expect(tmpRes.success).toBe(false);
    expect(mockFrom).not.toHaveBeenCalled();

    mockMaybeSingle.mockResolvedValueOnce({
      data: {
        id: "msg-1",
        message: "Updated text",
        action_payload: { urgent: true, edited: true, edited_at: "2026-12-06T12:00:00.000Z" },
      },
      error: null,
    });

    const okRes = await updateP2PMessageText({
      messageId: "msg-1",
      senderId: "user-1",
      nextText: "  Updated text  ",
      existingPayload: { urgent: true },
    });

    expect(okRes.success).toBe(true);
    expect(okRes.message).toBe("Updated text");
    expect(okRes.action_payload?.edited).toBe(true);
    expect(okRes.action_payload?.urgent).toBe(true);
    expect(mockFrom).toHaveBeenCalledWith("p2p_messages");
    expect(mockEqId).toHaveBeenCalledWith("id", "msg-1");
    expect(mockEqSender).toHaveBeenCalledWith("sender_id", "user-1");

    mockMaybeSingle.mockResolvedValueOnce({ data: null, error: null });
    const deniedRes = await updateP2PMessageText({
      messageId: "msg-2",
      senderId: "other-user",
      nextText: "Hijack attempt",
    });
    expect(deniedRes.success).toBe(false);
    expect(deniedRes.error).toMatch(/permission|not found/i);
  });

  it("copies non-empty text to clipboard and rejects empty text", async () => {
    expect(await copyTextToClipboard("   ")).toBe(false);
    expect(writeTextMock).not.toHaveBeenCalled();

    expect(await copyTextToClipboard("Copy this chat message")).toBe(true);
    expect(writeTextMock).toHaveBeenCalledWith("Copy this chat message");
  });
});

describe("MessageActionButtons & InlineMessageEditor components", () => {
  const writeTextMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock.mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  it("shows Copy button on received messages without Edit, and shows both Copy + Edit + Edited on own edited messages", async () => {
    const startEditSpy = vi.fn();

    const { rerender } = render(
      <MessageActionButtons
        messageText="Received message text"
        canCopy={true}
        canEdit={false}
        isEdited={false}
      />
    );

    const copyBtn = screen.getByRole("button", { name: "Copy message" });
    expect(copyBtn).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Edit message" })).toBeNull();

    fireEvent.click(copyBtn);
    await waitFor(() => {
      expect(writeTextMock).toHaveBeenCalledWith("Received message text");
      expect(toastSuccessSpy).toHaveBeenCalledWith("Message copied");
    });

    rerender(
      <MessageActionButtons
        messageText="My sent message"
        canCopy={true}
        canEdit={true}
        isEdited={true}
        onStartEdit={startEditSpy}
      />
    );

    expect(screen.getByText("Edited")).toBeTruthy();
    const editBtn = screen.getByRole("button", { name: "Edit message" });
    fireEvent.click(editBtn);
    expect(startEditSpy).toHaveBeenCalledTimes(1);
  });

  it("supports keyboard Enter save, Escape cancel, and blocks empty submission in InlineMessageEditor", async () => {
    const onSave = vi.fn().mockResolvedValue(true);
    const onCancel = vi.fn();

    render(
      <InlineMessageEditor
        initialText="Original text"
        onSave={onSave}
        onCancel={onCancel}
      />
    );

    const textarea = screen.getByRole("textbox", { name: "Edit message" }) as HTMLTextAreaElement;
    const saveBtn = screen.getByRole("button", { name: "Save" }) as HTMLButtonElement;

    // Empty draft disables Save
    fireEvent.change(textarea, { target: { value: "   " } });
    expect(saveBtn.disabled).toBe(true);

    // Unchanged draft closes editor without calling onSave
    fireEvent.change(textarea, { target: { value: "Original text" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    expect(onSave).not.toHaveBeenCalled();

    // Changed draft saves on Enter
    onCancel.mockClear();
    fireEvent.change(textarea, { target: { value: "Edited message content" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith("Edited message content");
      expect(onCancel).toHaveBeenCalledTimes(1);
    });

    // Escape cancels
    onCancel.mockClear();
    fireEvent.keyDown(textarea, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

describe("GGD AI ChatMessage copy & edit integration", () => {
  const writeTextMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: writeTextMock.mockResolvedValue(undefined) },
      configurable: true,
    });
  });

  it("allows editing a sent user AI chat message and copying AI replies", async () => {
    const Harness = () => {
      const [msgs, setMsgs] = useState<Message[]>([
        {
          id: "u-1",
          sender: "user",
          text: "Draft an advert headline",
          timestamp: new Date("2026-12-06T10:00:00Z"),
        },
        {
          id: "a-1",
          sender: "ai",
          text: "Boost your sales across Lagos today!",
          timestamp: new Date("2026-12-06T10:00:05Z"),
        },
      ]);

      const handleEdit = (id: string, nextText: string) => {
        setMsgs((prev) =>
          prev.map((m) => (m.id === id ? { ...m, text: nextText, edited: true } : m))
        );
        return true;
      };

      return (
        <div>
          {msgs.map((m) => (
            <ChatMessage key={m.id} message={m} onEditMessage={handleEdit} />
          ))}
        </div>
      );
    };

    render(<Harness />);

    // Both messages have Copy; only user message has Edit
    const copyButtons = screen.getAllByRole("button", { name: "Copy message" });
    expect(copyButtons).toHaveLength(2);
    const editButtons = screen.getAllByRole("button", { name: "Edit message" });
    expect(editButtons).toHaveLength(1);

    // Copy AI reply
    fireEvent.click(copyButtons[1]);
    await waitFor(() =>
      expect(writeTextMock).toHaveBeenCalledWith("Boost your sales across Lagos today!")
    );

    // Edit user message
    fireEvent.click(editButtons[0]);
    const editor = screen.getByRole("textbox", { name: "Edit message" });
    fireEvent.change(editor, { target: { value: "Draft 3 advert headlines for Lagos" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(screen.getByText("Draft 3 advert headlines for Lagos")).toBeTruthy();
      expect(screen.getByText("Edited")).toBeTruthy();
    });
  });
});
