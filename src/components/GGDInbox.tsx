import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { toast } from "sonner";
import {
  Send, Search, ArrowLeft, User, MessageCircle, Copy, ExternalLink,
  CheckCircle2, Pin, Briefcase, Users, Globe, ShoppingBag, Store, Zap, Sparkles, X, AlertTriangle,
} from "lucide-react";
import { buildWhatsAppLink } from "@/lib/whatsapp";
import EmojiReactionBar from "@/components/EmojiReactionBar";
import { useFeatureToggles } from "@/hooks/useFeatureToggles";
import VoiceNoteRecorder from "@/components/chat/VoiceNoteRecorder";
import VoiceNotePlayer from "@/components/chat/VoiceNotePlayer";
import WhatsAppSlideMessage from "@/components/chat/WhatsAppSlideMessage";
import BusinessConnectMargin from "@/components/chat/BusinessConnectMargin";
import { playMessageReceivedSound, playMessageSentSound, playAttentionSound } from "@/utils/audio";
import {
  sendQuickMessageNotification,
  notifyUrgentMessagePush,
} from "@/services/pushNotificationService";
import { notifyNewEnquiry } from "@/services/automatedEmailNotificationService";
import { getCurrentUser } from "@/services/authService";
import { safeStorage } from "@/utils/safeStorage";
import { CallButton } from "@/components/call/CallButton";
import { CallHistoryList } from "@/components/call/CallHistoryList";
import { MessageStatusIndicator } from "@/components/chat/MessageStatusIndicator";
import { StructuredChatMessage } from "@/components/chat/StructuredChatMessage";
import { p2pImageTransfer } from "@/services/webrtcDataChannel";
import { getEphemeralImagesForPeer, EphemeralImageRecord } from "@/utils/ephemeralImageDB";
import { EphemeralImageBubble } from "@/components/chat/EphemeralImageBubble";
import { Phone, PhoneCall, Radio } from "lucide-react";
import { usePresence } from "@/contexts/PresenceContext";
import { OnlineStatusDot, OnlineStatusPill } from "@/components/presence/OnlineStatusBadge";
import { OnlineNavigatorPanel } from "@/components/presence/OnlineNavigator";
import {
  canCopyChatMessage,
  canEditChatMessage,
  copyTextToClipboard,
  isMessageEdited,
  updateP2PMessageText,
} from "@/lib/chatMessageActions";
import {
  InlineMessageEditor,
  MessageActionButtons,
} from "@/components/chat/MessageEditAndCopyControls";

type Kind = "text" | "proof" | "system" | "action" | "voice" | "image";

interface Msg {
  id: string;
  sender_id: string;
  receiver_id: string;
  task_id: string | null;
  assignment_id: string | null;
  kind: Kind;
  message: string | null;
  image_url: string | null;
  action_type: string | null;
  action_payload: any;
  is_read: boolean;
  created_at: string;
}

interface Thread {
  otherId: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  lastMessage: string;
  lastAt: string;
  lastMessageSenderId?: string;
  lastMessageIsRead?: boolean;
  unread: number;
  taskId?: string | null;
  scope: "business" | "syndicate" | "global";
}


interface Profile {
  user_id: string;
  email?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
  business_name?: string | null;
  business_phone?: string | null;
  whatsapp_number?: string | null;
}

interface AssignmentMeta {
  id: string;
  task_id: string;
  syndicate_user_id: string;
  bank_name?: string | null;
  bank_account_name?: string | null;
  bank_account_number?: string | null;
  proof_url?: string | null;
  status: string;
}

const tabTitles = {
  business: "As a Business",
  syndicate: "As a Syndicate",
  global: "Global Network",
} as const;

const GGDInbox: React.FC = () => {
  const { isEnabled } = useFeatureToggles();
  const { isUserOnline, onlineCount } = usePresence();
  const globalChatEnabled = isEnabled("global_network_chat");
  const [me, setMe] = useState<string>("");
  const [myProfile, setMyProfile] = useState<Profile | null>(null);
  const [inboxView, setInboxView] = useState<"messages" | "online" | "calls">("messages");
  const [tab, setTab] = useState<"business" | "syndicate" | "global">("global");
  const [threads, setThreads] = useState<Thread[]>([]);
  const [activeOther, setActiveOther] = useState<string | null>(null);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [otherProfile, setOtherProfile] = useState<Profile | null>(null);
  const [messages, setMessages] = useState<Msg[]>([]);
  const [ephemeralImages, setEphemeralImages] = useState<EphemeralImageRecord[]>([]);
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [globalResults, setGlobalResults] = useState<Profile[]>([]);
  const [assignment, setAssignment] = useState<AssignmentMeta | null>(null);
  const [taskTitle, setTaskTitle] = useState<string>("");
  const [isSending, setIsSending] = useState(false);
  const [isUrgentMessage, setIsUrgentMessage] = useState(false);
  const [replyingTo, setReplyingTo] = useState<Msg | null>(null);
  const [editingMsgId, setEditingMsgId] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const sendingRef = useRef(false);
  const endRef = useRef<HTMLDivElement>(null);

  const [searchParams] = useSearchParams();
  const [activeInquiryTag, setActiveInquiryTag] = useState<{
    type: string;
    title: string;
    price?: string;
    id?: string;
    image_url?: string;
  } | null>(null);

  // Parse search params & pending chat targets for direct seller/call-log chat
  useEffect(() => {
    const targetUid = searchParams.get("chatWith") || searchParams.get("chat") || searchParams.get("userId") || searchParams.get("u");
    const targetName = searchParams.get("chatName") || undefined;
    const targetAvatar = searchParams.get("chatAvatar") || undefined;
    const tType = searchParams.get("tagType");
    const tTitle = searchParams.get("tagTitle");
    const tPrice = searchParams.get("tagPrice");
    const tId = searchParams.get("tagId");
    const tImg = searchParams.get("tagImage");

    if (tType && tTitle) {
      setActiveInquiryTag({
        type: tType,
        title: tTitle,
        price: tPrice || undefined,
        id: tId || undefined,
        image_url: tImg || undefined,
      });
      setInput(
        `Hello! I would like to inquire about your ${
          tType === "service" ? "service" : "product"
        } "${tTitle}"${tPrice ? ` (₦${Number(tPrice).toLocaleString()})` : ""}. Is this available?`
      );
    }

    let pendingFromStorage: { userId?: string; name?: string; avatar?: string } | null = null;
    try {
      const raw = localStorage.getItem("ggd_pending_chat_target");
      if (raw) {
        pendingFromStorage = JSON.parse(raw);
        localStorage.removeItem("ggd_pending_chat_target");
      }
    } catch {}

    const resolvedUid = targetUid || pendingFromStorage?.userId || "";
    const resolvedHint =
      targetName || targetAvatar || pendingFromStorage?.name || pendingFromStorage?.avatar
        ? {
            display_name: targetName || pendingFromStorage?.name,
            avatar_url: targetAvatar || pendingFromStorage?.avatar,
          }
        : undefined;

    if (resolvedUid) {
      setInboxView("messages");
      if (me) {
        if (resolvedUid !== me) {
          void openThread(resolvedUid, null, resolvedHint);
        }
      } else {
        getCurrentUser().then((currentUser) => {
          if (currentUser?.id && resolvedUid !== currentUser.id) {
            setMe(currentUser.id);
            void openThread(resolvedUid, null, resolvedHint);
          }
        });
      }
    }
  }, [searchParams, me]);

  // Listen for direct chat open events from anywhere (CallHistoryList, Notifications, etc.)
  useEffect(() => {
    const handleOpenDirectChatEvent = (e: Event) => {
      const detail = (e as CustomEvent<{ userId?: string; name?: string; avatar?: string }>).detail;
      if (!detail?.userId) return;
      try {
        localStorage.removeItem("ggd_pending_chat_target");
      } catch {}
      setInboxView("messages");
      if (!me || detail.userId !== me) {
        void openThread(detail.userId, null, {
          display_name: detail.name,
          avatar_url: detail.avatar,
        });
      }
    };
    window.addEventListener("ggd-open-chat", handleOpenDirectChatEvent);
    return () => window.removeEventListener("ggd-open-chat", handleOpenDirectChatEvent);
  }, [me]);

  // ---- Init & load threads ----
  useEffect(() => {
    (async () => {
      let uid = "";
      const currentUser = await getCurrentUser();
      if (currentUser?.id) {
        uid = currentUser.id;
      } else {
        const { data } = await supabase.auth.getUser();
        if (data.user?.id) {
          uid = data.user.id;
        }
      }
      if (!uid) return;
      setMe(uid);
      
      const { data: myProf } = await supabase
        .from("profiles")
        .select("user_id, email, display_name, avatar_url, business_name")
        .eq("user_id", uid)
        .maybeSingle();
      if (myProf) setMyProfile(myProf as Profile);

      await loadThreads(uid);
    })();
  }, []);

  // Realtime subscription for the current user (handles both new messages and seen/read updates)
  useEffect(() => {
    if (!me) return;
    const ch = supabase
      .channel(`inbox-${me}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "p2p_messages" }, (payload) => {
        if (payload.eventType === "INSERT") {
          const m = payload.new as Msg;
          if (m.sender_id !== me && m.receiver_id !== me) return;

          // Trigger audio chime & notification if message is addressed to me
          if (m.receiver_id === me && m.sender_id !== me) {
            playMessageReceivedSound();
            if ('vibrate' in navigator) {
              try { navigator.vibrate([30, 50, 30]); } catch {}
            }
            const preview = m.kind === "voice"
              ? "🎤 Sent you a voice note"
              : (m.image_url || m.kind === "image"
                ? "📷 Sent an image"
                : (m.message?.slice(0, 75) || "New message"));
            toast.info("💬 New Message", {
              description: preview,
            });
          }

          if (activeOther && (m.sender_id === activeOther || m.receiver_id === activeOther)) {
            setMessages((prev) => {
              // If already present by real DB id, ignore
              if (prev.some((x) => x.id === m.id)) return prev;

              // If we sent this, replace any matching optimistic tmp- message
              if (m.sender_id === me) {
                const tmpIdx = prev.findIndex(
                  (x) =>
                    x.id.startsWith("tmp-") &&
                    x.sender_id === m.sender_id &&
                    (x.message === m.message || (m.kind === "voice" && x.kind === "voice"))
                );
                if (tmpIdx !== -1) {
                  const next = [...prev];
                  next[tmpIdx] = m;
                  return next;
                }
              }

              return [...prev, m];
            });
            if (m.receiver_id === me) {
              supabase.from("p2p_messages").update({ is_read: true }).eq("id", m.id);
            }
          }
          loadThreads(me);
        } else if (payload.eventType === "UPDATE") {
          const updated = payload.new as Msg;
          if (updated.sender_id === me || updated.receiver_id === me) {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === updated.id
                  ? {
                      ...m,
                      message: updated.message,
                      action_payload: updated.action_payload,
                      is_read: updated.is_read,
                    }
                  : m
              )
            );
            loadThreads(me);
          }
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me, activeOther]);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages]);

  const loadThreads = async (uid: string) => {
    const { data } = await supabase
      .from("p2p_messages")
      .select("*")
      .or(`sender_id.eq.${uid},receiver_id.eq.${uid}`)
      .order("created_at", { ascending: false })
      .limit(300);
    const map = new Map<string, Msg>();
    (data || []).forEach((m: any) => {
      const other = m.sender_id === uid ? m.receiver_id : m.sender_id;
      const key = `${other}:${m.task_id || ""}`;
      if (!map.has(key)) map.set(key, m);
    });
    const otherIds = Array.from(new Set(Array.from(map.values()).map((m) => (m.sender_id === uid ? m.receiver_id : m.sender_id))));
    let profileMap = new Map<string, Profile>();
    if (otherIds.length > 0) {
      const { data: profs } = await supabase
        .from("profiles")
        .select("user_id, email, display_name, avatar_url, business_name")
        .in("user_id", otherIds);
      (profs || []).forEach((p: any) => profileMap.set(p.user_id, p));
    }

    // Classify: is `other` a business owner of the task, or syndicate?
    const taskIds = Array.from(new Set(Array.from(map.values()).map((m) => m.task_id).filter(Boolean))) as string[];
    let creatorByTask = new Map<string, string>();
    if (taskIds.length > 0) {
      const { data: ts } = await supabase.from("tasks").select("id, creator_id, title").in("id", taskIds);
      (ts || []).forEach((t: any) => creatorByTask.set(t.id, t.creator_id));
      const { data: sts } = await supabase.from("syndicate_tasks").select("id, creator_id, title").in("id", taskIds);
      (sts || []).forEach((t: any) => creatorByTask.set(t.id, t.creator_id));
    }

    // Unread counts per other
    const { data: unread } = await supabase
      .from("p2p_messages")
      .select("sender_id")
      .eq("receiver_id", uid)
      .eq("is_read", false);
    const unreadByOther = new Map<string, number>();
    (unread || []).forEach((u: any) => unreadByOther.set(u.sender_id, (unreadByOther.get(u.sender_id) || 0) + 1));

    const built: Thread[] = [];
    for (const [key, m] of map.entries()) {
      const other = m.sender_id === uid ? m.receiver_id : m.sender_id;
      const prof = profileMap.get(other);
      const creator = m.task_id ? creatorByTask.get(m.task_id) : null;
      let scope: Thread["scope"] = "global";
      if (creator) scope = creator === uid ? "business" : "syndicate";
      built.push({
        otherId: other,
        displayName: prof?.business_name || prof?.display_name || prof?.email?.split("@")[0] || "Member",
        email: prof?.email || undefined,
        avatarUrl: prof?.avatar_url || undefined,
        lastMessage: m.kind === "proof"
          ? "📎 Proof screenshot"
          : (m.image_url || m.kind === "image"
            ? "📷 Image"
            : (m.message || "")),
        lastAt: m.created_at,
        lastMessageSenderId: m.sender_id,
        lastMessageIsRead: m.is_read,
        unread: unreadByOther.get(other) || 0,
        taskId: m.task_id,
        scope,
      });
    }


    // If chatWith was provided via searchParams, ensure it appears in thread list
    const targetUid = searchParams.get("chatWith") || searchParams.get("chat") || searchParams.get("userId") || searchParams.get("u");
    if (targetUid && targetUid !== uid && !built.some((t) => t.otherId === targetUid)) {
      const { data: targetProf } = await supabase
        .from("profiles")
        .select("user_id, email, display_name, avatar_url, business_name")
        .eq("user_id", targetUid)
        .maybeSingle();
      if (targetProf) {
        built.unshift({
          otherId: targetUid,
          displayName: (targetProf as any).business_name || (targetProf as any).display_name || "Business Member",
          email: (targetProf as any).email || undefined,
          avatarUrl: (targetProf as any).avatar_url || undefined,
          lastMessage: "Product / Business Inquiry",
          lastAt: new Date().toISOString(),
          unread: 0,
          taskId: null,
          scope: "business",
        });
      }
    }

    setThreads(built);
  };

  // ---- Global network search ----
  useEffect(() => {
    if (tab !== "global" || !search.trim()) { setGlobalResults([]); return; }
    const q = search.trim();
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, email, display_name, avatar_url, business_name")
        .or(`display_name.ilike.%${q}%,email.ilike.%${q}%,business_name.ilike.%${q}%`)
        .limit(20);
      setGlobalResults((data || []).filter((p: any) => p.user_id !== me));
    }, 250);
    return () => clearTimeout(t);
  }, [search, tab, me]);

  // ---- Open conversation ----
  const openThread = async (
    otherId: string,
    taskId?: string | null,
    contactHint?: { display_name?: string; avatar_url?: string }
  ) => {
    if (!otherId) return;
    let currentUid = me;
    if (!currentUid) {
      const u = await getCurrentUser();
      currentUid = u?.id || "";
      if (currentUid) setMe(currentUid);
    }
    if (!currentUid) return;

    setInboxView("messages");
    setActiveOther(otherId);
    setActiveTaskId(taskId || null);
    setAssignment(null);
    setTaskTitle("");

    if (contactHint?.display_name || contactHint?.avatar_url) {
      setOtherProfile({
        user_id: otherId,
        email: "",
        display_name: contactHint.display_name || "Member",
        avatar_url: contactHint.avatar_url || null,
        business_name: null,
      });
    }

    const { data: prof } = await supabase
      .from("profiles")
      .select("user_id, email, display_name, avatar_url, business_name, business_phone, whatsapp_number")
      .eq("user_id", otherId)
      .maybeSingle();
    if (prof) {
      setOtherProfile(prof as any);
    } else if (!contactHint?.display_name && !contactHint?.avatar_url) {
      setOtherProfile(null);
    }

    // Load ephemeral peer images from local IndexedDB (zero cloud storage)
    try {
      const p2pImgs = await getEphemeralImagesForPeer(otherId);
      setEphemeralImages(p2pImgs);
    } catch (e) {
      console.warn("Could not load ephemeral images:", e);
    }

    let initialMsgs: any[] = [];
    try {
      let msgQuery = supabase
        .from("p2p_messages")
        .select("*")
        .or(`and(sender_id.eq.${currentUid},receiver_id.eq.${otherId}),and(sender_id.eq.${otherId},receiver_id.eq.${currentUid})`)
        .order("created_at", { ascending: true });
      if (taskId) msgQuery = msgQuery.eq("task_id", taskId);
      const { data: msgs } = await msgQuery;
      initialMsgs = (msgs as any) || [];
    } catch (msgErr) {
      console.warn("Notice fetching p2p messages:", msgErr);
    }

    // Also fetch Cloud SQL messages to guarantee all shared images are present
    try {
      const { getSupabaseAuthHeaders } = await import('@/lib/supabaseAuthHeaders');
      const headers = await getSupabaseAuthHeaders();
      const sqlRes = await fetch(`/api/chat/messages?user1=${encodeURIComponent(currentUid)}&user2=${encodeURIComponent(otherId)}${taskId ? `&taskId=${encodeURIComponent(taskId)}` : ''}`, { headers });
      if (sqlRes.ok) {
        const sqlData = await sqlRes.json();
        if (sqlData.success && Array.isArray(sqlData.messages)) {
          const map = new Map<string, any>();
          initialMsgs.forEach((m: any) => map.set(m.id, m));
          sqlData.messages.forEach((sm: any) => {
            if (!map.has(sm.id)) {
              map.set(sm.id, {
                id: sm.id,
                sender_id: sm.senderId,
                receiver_id: sm.receiverId,
                task_id: sm.taskId,
                assignment_id: null,
                kind: sm.kind || (sm.imageUrl ? 'image' : 'text'),
                message: sm.message,
                image_url: sm.imageUrl,
                action_type: null,
                action_payload: null,
                is_read: sm.isRead === 'true' || sm.isRead === true,
                created_at: sm.createdAt,
              });
            }
          });
          initialMsgs = Array.from(map.values()).sort(
            (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime()
          );
        }
      }
    } catch (sqlFetchErr) {
      console.warn('Notice fetching Cloud SQL messages:', sqlFetchErr);
    }
    setMessages(initialMsgs);

    // Mark unread as read
    await supabase
      .from("p2p_messages")
      .update({ is_read: true })
      .eq("sender_id", otherId)
      .eq("receiver_id", currentUid)
      .eq("is_read", false);

    if (taskId) {
      // Load task title
      const { data: t1 } = await supabase.from("tasks").select("title, creator_id").eq("id", taskId).maybeSingle();
      const { data: t2 } = t1 ? { data: null } : await supabase.from("syndicate_tasks").select("title, creator_id").eq("id", taskId).maybeSingle();
      const t = t1 || t2;
      setTaskTitle((t as any)?.title || "");

      // Load latest assignment for this task+syndicate (works whether viewer is biz or syndicate)
      const syndicateId = (t as any)?.creator_id === me ? otherId : me;
      const { data: a } = await supabase
        .from("syndicate_task_assignments")
        .select("id, task_id, syndicate_user_id, proof_url, status")
        .eq("task_id", taskId)
        .eq("syndicate_user_id", syndicateId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      setAssignment((a as any) || null);
    }
  };

  const closeThread = () => {
    setActiveOther(null);
    setActiveTaskId(null);
    setOtherProfile(null);
    setMessages([]);
    setAssignment(null);
    setEphemeralImages([]);
    setEditingMsgId(null);
  };

  const handleSaveEditedMessage = async (msg: Msg, nextText: string): Promise<boolean> => {
    if (!me) return false;
    setSavingEdit(true);
    try {
      const result = await updateP2PMessageText({
        messageId: msg.id,
        senderId: me,
        nextText,
        existingPayload: msg.action_payload,
      });
      if (!result.success) {
        toast.error(result.error || "Failed to update message");
        return false;
      }
      setMessages((prev) =>
        prev.map((item) =>
          item.id === msg.id
            ? {
                ...item,
                message: result.message ?? nextText,
                action_payload: result.action_payload ?? item.action_payload,
              }
            : item
        )
      );
      toast.success("Message updated");
      void loadThreads(me);
      return true;
    } finally {
      setSavingEdit(false);
    }
  };

  // Real-time listener for incoming P2P images
  useEffect(() => {
    if (!activeOther) return;
    const unsub = p2pImageTransfer.onImageReceived((record) => {
      if (record.peerId === activeOther || record.senderId === activeOther) {
        setEphemeralImages((prev) => [record, ...prev.filter((x) => x.id !== record.id)]);
      }
    });
    return () => unsub();
  }, [activeOther]);

  // ---- Send text ----
  const send = async () => {
    const text = input.trim();
    if (!text || !activeOther || isSending || sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);
    setInput("");
    playMessageSentSound();

    const currentTag = activeInquiryTag;
    const currentReply = replyingTo;
    const urgentFlag = isUrgentMessage;
    const isTag = !!currentTag;
    const kind: Kind = isTag ? "action" : "text";
    const action_type = isTag
      ? (currentTag.type === "service" ? "service_inquiry" : "product_inquiry")
      : urgentFlag
      ? "urgent_message"
      : (currentReply ? "reply" : null);
    const action_payload: any = {};
    if (isTag) Object.assign(action_payload, currentTag);
    if (urgentFlag) action_payload.urgent = true;
    if (currentReply) {
      action_payload.reply_to = {
        id: currentReply.id,
        message: currentReply.message,
        sender_id: currentReply.sender_id,
        kind: currentReply.kind,
      };
    }

    const optimisticId = `tmp-${Date.now()}`;
    const optimistic: any = {
      id: optimisticId,
      sender_id: me,
      receiver_id: activeOther,
      task_id: activeTaskId,
      assignment_id: null,
      kind,
      message: text,
      image_url: null,
      action_type,
      action_payload: Object.keys(action_payload).length > 0 ? action_payload : null,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    setMessages((p) => [...p, optimistic]);
    setActiveInquiryTag(null);
    setReplyingTo(null);
    setIsUrgentMessage(false);

    try {
      const { data, error } = await supabase
        .from("p2p_messages")
        .insert({
          sender_id: me,
          receiver_id: activeOther,
          task_id: activeTaskId,
          kind,
          message: text,
          action_type,
          action_payload: Object.keys(action_payload).length > 0 ? action_payload : null,
        })
        .select()
        .maybeSingle();

      if (error) {
        toast.error("Failed to send message");
        setMessages((p) => p.filter((x) => x.id !== optimisticId));
      } else if (data) {
        setMessages((prev) => prev.map((msg) => (msg.id === optimisticId ? (data as any) : msg)));
        
        // Dispatch quick/urgent message push notification & automated email to recipient
        sendQuickMessageNotification({
          recipientUserId: activeOther,
          senderName: myProfile?.display_name || 'GGD Member',
          messagePreview: text,
          chatUrl: `/inbox?chat=${me}`,
          urgent: urgentFlag,
        });

        // Trigger automated email notification for enquiry/message
        notifyNewEnquiry({
          recipientUserId: activeOther,
          businessName: otherProfile?.business_name,
          recipientName: otherProfile?.display_name || otherProfile?.business_name,
          senderUserId: me,
          senderName: myProfile?.display_name || myProfile?.business_name || 'GGD Member',
          senderEmail: myProfile?.email,
          messageText: text,
          enquiryType: isTag ? (currentTag?.type === 'service' ? 'service_inquiry' : 'product_inquiry') : 'general',
          itemTitle: currentTag?.title || undefined,
          itemPrice: currentTag?.price || undefined,
          chatUrl: `/inbox?chat=${me}`,
        }).catch((err) => console.warn('Automated enquiry email dispatch note:', err));
      }
    } catch (err) {
      toast.error("Network error sending message");
      setMessages((p) => p.filter((x) => x.id !== optimisticId));
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  // ---- Send 1-Tap Attention Prompt ----
  const sendAttentionRequest = async (promptText: string, label?: string) => {
    if (!activeOther || isSending || sendingRef.current) return;
    playAttentionSound();

    const optimisticId = `tmp-${Date.now()}`;
    const action_payload = { label: label || "Attention Prompt", urgent: true };
    const optimistic: any = {
      id: optimisticId,
      sender_id: me,
      receiver_id: activeOther,
      task_id: activeTaskId,
      assignment_id: null,
      kind: "action",
      message: promptText,
      image_url: null,
      action_type: "attention_prompt",
      action_payload,
      is_read: false,
      created_at: new Date().toISOString(),
    };
    setMessages((p) => [...p, optimistic]);

    try {
      const { data, error } = await supabase
        .from("p2p_messages")
        .insert({
          sender_id: me,
          receiver_id: activeOther,
          task_id: activeTaskId,
          kind: "action",
          message: promptText,
          action_type: "attention_prompt",
          action_payload,
        })
        .select()
        .maybeSingle();

      if (error) throw error;
      if (data) {
        setMessages((prev) => prev.map((m) => (m.id === optimisticId ? (data as any) : m)));
      }

      // Dispatch urgent attention DB + high-priority Web Push notification
      await notifyUrgentMessagePush({
        recipientUserId: activeOther,
        senderName: myProfile?.business_name || myProfile?.display_name || 'GGD Member',
        messagePreview: promptText,
        chatUrl: `/inbox?chat=${me}`,
        title: `🚨 Urgent Attention Needed`,
      });

      toast.success("🔔 Attention request sent to recipient!");
    } catch (err) {
      toast.error("Failed to send prompt");
      setMessages((p) => p.filter((x) => x.id !== optimisticId));
    }
  };

  // ---- Retain Voice Note in Chat ----
  const sendVoiceNote = async (audioDataUrl: string, durationSeconds: number) => {
    if (!activeOther || isSending || sendingRef.current) return;
    sendingRef.current = true;
    setIsSending(true);

    const optimisticId = `tmp-${Date.now()}`;
    const optimistic: any = {
      id: optimisticId,
      sender_id: me,
      receiver_id: activeOther,
      task_id: activeTaskId,
      assignment_id: null,
      kind: "voice",
      message: "Voice Note",
      image_url: audioDataUrl,
      action_type: "voice_note",
      action_payload: { audio_url: audioDataUrl, duration: durationSeconds },
      is_read: false,
      created_at: new Date().toISOString(),
    };
    setMessages((p) => [...p, optimistic]);

    try {
      const { data, error } = await supabase
        .from("p2p_messages")
        .insert({
          sender_id: me,
          receiver_id: activeOther,
          task_id: activeTaskId,
          kind: "voice",
          message: "Voice Note",
          image_url: audioDataUrl,
          action_type: "voice_note",
          action_payload: { audio_url: audioDataUrl, duration: durationSeconds },
        })
        .select()
        .maybeSingle();

      if (error) {
        toast.error("Failed to send voice note");
        setMessages((p) => p.filter((x) => x.id !== optimisticId));
      } else if (data) {
        setMessages((prev) => prev.map((msg) => (msg.id === optimisticId ? (data as any) : msg)));
        
        sendQuickMessageNotification({
          recipientUserId: activeOther,
          senderName: myProfile?.display_name || 'GGD Member',
          messagePreview: '🎙️ Voice note received',
          chatUrl: `/inbox?chat=${me}`,
        });
      }
    } catch (err) {
      toast.error("Network error sending voice note");
      setMessages((p) => p.filter((x) => x.id !== optimisticId));
    } finally {
      sendingRef.current = false;
      setIsSending(false);
    }
  };

  // ---- Approve & Pay flow (business owner clicks it) ----
  const approveAndPay = async (m: Msg) => {
    const asgId = m.action_payload?.assignment_id || assignment?.id;
    if (!asgId) { toast.error("Missing assignment reference"); return; }
    const { error } = await supabase
      .from("syndicate_task_assignments")
      .update({ status: "approved", paid_at: new Date().toISOString(), paid_by: me })
      .eq("id", asgId);
    if (error) { toast.error(error.message); return; }
    toast.success("Approved. Payment marked complete.");
    await supabase.from("p2p_messages").insert({
      sender_id: me, receiver_id: activeOther!, task_id: activeTaskId,
      kind: "system", message: `✅ ${taskTitle || "Task"} approved & payment marked complete`,
    });
  };

  // ---- Unified Global Network conversations (Single source of truth) ----
  const shownThreads = useMemo(() => {
    if (!search.trim()) return threads;
    const q = search.toLowerCase().trim();
    return threads.filter(
      (t) =>
        t.displayName.toLowerCase().includes(q) ||
        (t.email && t.email.toLowerCase().includes(q)) ||
        t.lastMessage.toLowerCase().includes(q)
    );
  }, [threads, search]);

  // ---- Pinned metadata (only for Business viewer + when proof submitted) ----
  const iAmBusinessInThisTask = tab === "business" || (assignment && assignment.syndicate_user_id !== me);
  const showBankDetails = !!(iAmBusinessInThisTask && assignment?.proof_url && assignment?.bank_account_number);
  const waLink = otherProfile ? buildWhatsAppLink(otherProfile.whatsapp_number || otherProfile.business_phone, { taskName: taskTitle }) : null;

  const copy = async (text: string, label = "Copied") => {
    try { await navigator.clipboard.writeText(text); toast.success(label); }
    catch { toast.error("Copy failed"); }
  };

  const formatCompactTime = (isoString: string) => {
    try {
      const date = new Date(isoString);
      const now = new Date();
      if (date.toDateString() === now.toDateString()) {
        return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
      }
      return date.toLocaleDateString([], { month: "short", day: "numeric" });
    } catch {
      return "";
    }
  };

  // ================= UI =================
  if (activeOther) {
    return (
      <Card className="h-[calc(100dvh-9.5rem)] sm:h-[calc(100vh-8rem)] min-h-[460px] flex flex-col rounded-2xl overflow-hidden inbox-card-3d console-surface-3d border-0 max-w-full w-full min-w-0">
        {/* Compact Tactile 3D Thread Header */}
        <div className="flex items-center gap-1.5 sm:gap-2 p-2 sm:p-2.5 bg-gradient-to-r from-orange-500 to-red-500 text-white console-header-3d shrink-0 min-w-0">
          <button
            type="button"
            onClick={closeThread}
            aria-label="Back to inbox"
            className="h-10 w-10 min-h-[40px] min-w-[40px] sm:h-10 sm:w-10 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 flex items-center justify-center shrink-0 console-pill-3d"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>
          <a
            href={`/user/${activeOther}`}
            target="_blank"
            rel="noopener noreferrer"
            className="relative h-9 w-9 shrink-0 block"
            title="View User / Business Profile"
          >
            <div className="h-9 w-9 rounded-full bg-white/20 flex items-center justify-center overflow-hidden hover:ring-2 hover:ring-white transition">
              {otherProfile?.avatar_url ? <img loading="lazy" src={otherProfile.avatar_url} className="h-full w-full object-cover" /> : <User className="h-4 w-4" />}
            </div>
            <OnlineStatusDot
              online={isUserOnline(activeOther)}
              size="sm"
              className="absolute -bottom-0.5 -right-0.5 border-red-500"
            />
          </a>
          <a
            href={`/user/${activeOther}`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-w-0 flex-1 hover:opacity-90 transition block"
            title="Open Business Website & Public Storefront"
          >
            <p className="font-bold text-sm truncate flex items-center gap-1.5">
              <span className="truncate">{otherProfile?.business_name || otherProfile?.display_name || "Member"}</span>
              <ExternalLink className="h-3 w-3 opacity-70 shrink-0" />
            </p>
            <p className="text-[10px] text-orange-100 truncate flex items-center gap-1.5">
              <span className={`inline-flex items-center gap-1 font-bold ${isUserOnline(activeOther) ? "text-emerald-200" : "text-white/75"}`}>
                <span className={`h-1.5 w-1.5 rounded-full ${isUserOnline(activeOther) ? "bg-emerald-300" : "bg-white/50"}`} />
                {isUserOnline(activeOther) ? "Online" : "Offline"}
              </span>
              {taskTitle ? <span>· {taskTitle}</span> : null}
            </p>
          </a>

          {/* Quick Business Site / Storefront Button */}
          <a
            href={`/user/${activeOther}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-1.5 h-10 min-w-[40px] px-2 sm:px-3 rounded-xl bg-white/15 hover:bg-white/25 text-white border border-white/25 text-xs font-bold shrink-0 console-pill-3d"
            title="Open Business Website & Public Storefront"
            aria-label="Open Business Website & Public Storefront"
          >
            <Store className="h-4 w-4 text-amber-200 shrink-0" />
            <span className="hidden sm:inline whitespace-nowrap">Business Site</span>
            <ExternalLink className="h-3 w-3 opacity-80 hidden sm:inline" />
          </a>

          {/* WebRTC Live Audio & Video Call Buttons — Tactile 3D Targets */}
          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <CallButton
              calleeId={activeOther}
              calleeName={otherProfile?.business_name || otherProfile?.display_name || "Member"}
              calleeAvatar={otherProfile?.avatar_url || undefined}
              callType="audio"
              variant="ghost"
              className="h-10 w-10 min-h-[40px] min-w-[40px] inbox-key-3d-emerald"
            />
            <CallButton
              calleeId={activeOther}
              calleeName={otherProfile?.business_name || otherProfile?.display_name || "Member"}
              calleeAvatar={otherProfile?.avatar_url || undefined}
              callType="video"
              variant="ghost"
              className="h-10 w-10 min-h-[40px] min-w-[40px] inbox-key-3d-blue"
            />
          </div>
        </div>

        {/* Pinned Metadata Box */}
        {activeTaskId && (
          <div className="border-b bg-muted/30 px-2.5 py-1.5">
            <div className="flex items-center gap-1 text-[10px] font-bold uppercase text-muted-foreground mb-0.5">
              <Pin className="h-3 w-3" /> Task Metadata
            </div>
            {showBankDetails ? (
              <div className="space-y-1 text-xs">
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <span><b>Bank:</b> {assignment!.bank_name}</span>
                  <span><b>Name:</b> {assignment!.bank_account_name}</span>
                  <span className="font-mono"><b>#:</b> {assignment!.bank_account_number}</span>
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-9 min-h-[36px] px-3 text-xs font-semibold ml-auto rounded-xl inbox-key-3d"
                    onClick={() => copy(assignment!.bank_account_number!, "Account number copied")}
                  >
                    <Copy className="h-3.5 w-3.5 mr-1.5" /> Copy Account
                  </Button>
                </div>
                {waLink && (
                  <a href={waLink} target="_blank" rel="noreferrer"
                    className="inline-flex items-center gap-1.5 min-h-[36px] text-xs font-semibold text-green-600 hover:underline">
                    <ExternalLink className="h-3.5 w-3.5" /> WhatsApp Chat
                  </a>
                )}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground italic">Awaiting Task Submission</p>
            )}
          </div>
        )}

        {/* Mobile Business Connect Margin Banner */}
        <div className="px-2 pt-1.5 lg:hidden shrink-0">
          <BusinessConnectMargin
            businessUserId={activeOther}
            isCompact
            onApplyPrompt={(txt) => setInput(txt)}
            onSendAttentionPrompt={sendAttentionRequest}
          />
        </div>

        {/* Main Content Area with Desktop Business Connect Margin */}
        <div className="flex-1 flex overflow-hidden min-w-0">
          <div className="flex-1 flex flex-col min-w-0">
            {/* Messages */}
            <div className="flex-1 overflow-y-auto overflow-x-hidden p-2.5 space-y-1.5 bg-muted/15 min-w-0">
              {/* P2P Ephemeral Real-time Images */}
              {ephemeralImages.length > 0 && (
                <div className="space-y-2 pb-3 mb-2 border-b border-dashed border-amber-500/30">
                  <div className="flex items-center justify-between px-1 text-xs">
                    <span className="flex items-center gap-1.5 font-bold text-amber-600 dark:text-amber-400">
                      <Sparkles className="h-3.5 w-3.5" />
                      Real-time Ephemeral Images ({ephemeralImages.length})
                    </span>
                    <Badge variant="outline" className="text-[10px] text-amber-600 border-amber-500/40 bg-amber-500/10">
                      P2P DataChannel • 24h Expiry
                    </Badge>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {ephemeralImages.map((img) => (
                      <EphemeralImageBubble
                        key={img.id}
                        image={img}
                        onDeleted={(id) => setEphemeralImages((p) => p.filter((x) => x.id !== id))}
                      />
                    ))}
                  </div>
                </div>
              )}

              {messages.length === 0 && ephemeralImages.length === 0 && (
                <div className="text-center py-10 space-y-2">
                  <MessageCircle className="h-10 w-10 text-muted-foreground/30 mx-auto" />
                  <p className="text-xs font-semibold text-foreground">Say hello — start the conversation.</p>
                  <p className="text-[11px] text-muted-foreground max-w-xs mx-auto">
                    Check the recommendations above or type a message below.
                  </p>
                </div>
              )}
              {messages.map((m) => {
                const mine = m.sender_id === me;
                if (m.kind === "system") {
                  return (
                    <div key={m.id} className="text-center">
                      <span className="inline-block text-[10px] bg-muted rounded-full px-2 py-0.5 text-muted-foreground">
                        {m.message}
                      </span>
                    </div>
                  );
                }
                const allowCopy = canCopyChatMessage(m);
                const allowEdit = canEditChatMessage(m, me);
                const isEditing = editingMsgId === m.id;
                const edited = isMessageEdited(m);
                return (
                  <div key={m.id} className={`flex min-w-0 ${mine ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-[88%] sm:max-w-[78%] min-w-0 flex flex-col ${mine ? "items-end" : "items-start"}`}>
                      <WhatsAppSlideMessage
                        messageId={m.id}
                        currentUserId={me}
                        isMine={mine}
                        onReply={() => setReplyingTo(m)}
                        onCopy={
                          allowCopy && m.message
                            ? async () => {
                                const ok = await copyTextToClipboard(m.message || "");
                                if (ok) toast.success("Message copied");
                                else toast.error("Unable to copy message");
                              }
                            : undefined
                        }
                        onEdit={allowEdit ? () => setEditingMsgId(m.id) : undefined}
                      >
                        <div className={`rounded-2xl px-3 py-2 text-sm max-w-full min-w-0 overflow-hidden [overflow-wrap:anywhere] break-words ${
                          mine
                            ? "bg-gradient-to-br from-orange-500 to-red-500 text-white rounded-br-sm chat-bubble-3d-user"
                            : "inbox-card-3d chat-bubble-3d-agent rounded-bl-sm"
                        }`}>
                          {/* Quoted reply banner if this message is replying to another */}
                          {m.action_payload?.reply_to && (
                            <div className={`mb-1.5 p-1.5 px-2.5 rounded-xl text-xs border ${mine ? 'bg-black/20 border-white/25 text-white/95' : 'bg-muted/80 border-orange-500/30 text-foreground'}`}>
                              <p className="text-[10px] font-black uppercase tracking-wider opacity-85">
                                {m.action_payload.reply_to.sender_id === me ? 'You' : (otherProfile?.display_name || otherProfile?.business_name || 'Contact')}
                              </p>
                              <p className="truncate text-xs mt-0.5 font-medium">
                                {m.action_payload.reply_to.message || (m.action_payload.reply_to.kind === 'voice' ? '🎤 Voice Note' : '📎 Attachment')}
                              </p>
                            </div>
                          )}

                          {/* Attention request prompt banner */}
                          {m.action_type === "attention_prompt" && (
                            <div className={`mb-1.5 p-2 rounded-xl border text-xs flex items-center gap-2 ${mine ? "bg-white/20 border-white/30 text-white" : "bg-amber-500/15 border-amber-500/30 text-amber-900 dark:text-amber-100"}`}>
                              <Sparkles className="h-4 w-4 text-amber-400 shrink-0" />
                              <div className="min-w-0 flex-1">
                                <span className="font-extrabold text-[10px] uppercase tracking-wider block">
                                  🚨 Attention Request
                                </span>
                                <span className="text-xs font-semibold">{m.action_payload?.label || "Direct Question"}</span>
                              </div>
                            </div>
                          )}

                          {/* Tagged product or service inquiry banner */}
                          {(m.action_type === "product_inquiry" || m.action_type === "service_inquiry" || m.action_payload?.title) && (
                            <div className={`mb-1.5 p-2 rounded-xl border text-xs flex items-center gap-2 ${mine ? "bg-white/15 border-white/25 text-white" : "bg-orange-500/10 border-orange-500/20 text-foreground"}`}>
                              {m.action_payload?.image_url && (
                                <img src={m.action_payload.image_url} alt="" className="h-10 w-10 rounded-lg object-cover flex-shrink-0 border border-white/20" />
                              )}
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className={`text-[9px] font-black uppercase px-1.5 py-0.5 rounded ${m.action_type === "service_inquiry" || m.action_payload?.type === 'service' ? "bg-blue-600 text-white" : "bg-emerald-600 text-white"}`}>
                                    {m.action_type === "service_inquiry" || m.action_payload?.type === 'service' ? "⚡ Service Inquiry" : "🛍️ Product Inquiry"}
                                  </span>
                                  <span className="font-bold truncate text-xs">{m.action_payload?.title || "Item Inquiry"}</span>
                                </div>
                                {m.action_payload?.price && (
                                  <p className={`font-black text-xs mt-0.5 ${mine ? "text-white font-extrabold" : "text-orange-600 font-bold"}`}>
                                    ₦{Number(m.action_payload.price).toLocaleString()}
                                  </p>
                                )}
                              </div>
                              {m.action_payload?.id && (
                                <a
                                  href={`/product/${m.action_payload.id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className={`min-h-[36px] px-3 text-xs font-bold rounded-xl inline-flex items-center gap-1 shrink-0 transition-transform active:translate-y-[1px] ${mine ? "bg-white/20 hover:bg-white/30 text-white border border-white/40" : "inbox-key-3d text-orange-600"}`}
                                >
                                  <ExternalLink className="h-3.5 w-3.5" /> View
                                </a>
                              )}
                            </div>
                          )}

                          {/* Voice Note Player */}
                          {m.kind === "voice" && (
                            <div className="mb-1 min-w-[210px]">
                              <VoiceNotePlayer
                                src={m.action_payload?.audio_url || m.image_url || ''}
                                duration={m.action_payload?.duration || 0}
                                isMine={mine}
                              />
                            </div>
                          )}

                          {m.image_url && m.kind !== "voice" && (
                            <a href={m.image_url} target="_blank" rel="noreferrer" className="block mb-1">
                              <img loading="lazy" src={m.image_url} alt="proof" className="rounded-lg max-h-64 object-cover" />
                            </a>
                          )}

                          {m.kind !== "voice" && isEditing ? (
                            <InlineMessageEditor
                              initialText={m.message || ""}
                              saving={savingEdit}
                              onSave={(nextText) => handleSaveEditedMessage(m, nextText)}
                              onCancel={() => setEditingMsgId(null)}
                            />
                          ) : m.message && m.kind !== "voice" ? (
                            <StructuredChatMessage text={m.message} isMine={mine} />
                          ) : null}

                          {/* Approve & Pay action button — only for the receiver (business owner) */}
                          {m.kind === "proof" && m.action_type === "approve_pay" && !mine && (
                            <Button
                              size="sm"
                              onClick={() => approveAndPay(m)}
                              className="mt-2 h-11 min-h-[44px] px-4 rounded-xl inbox-key-3d-emerald text-xs font-bold"
                            >
                              <CheckCircle2 className="h-4 w-4 mr-1.5" /> Approve & Pay
                            </Button>
                          )}
                          <div className={`mt-1 flex items-center gap-1.5 ${mine ? "justify-end text-orange-100" : "justify-between text-muted-foreground"}`}>
                            <MessageActionButtons
                              messageText={m.message}
                              canCopy={allowCopy}
                              canEdit={allowEdit}
                              isEdited={edited}
                              isEditing={isEditing}
                              onStartEdit={() => setEditingMsgId(m.id)}
                              tone={mine ? "on-gradient" : "on-light"}
                            />
                            {mine ? (
                              <MessageStatusIndicator
                                status={m.id.startsWith("tmp-") ? "sending" : m.is_read ? "seen" : "sent"}
                                timestamp={m.created_at}
                                variant="on-gradient"
                                size="xs"
                              />
                            ) : (
                              <span className="text-[9px]">
                                {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </span>
                            )}
                          </div>
                        </div>
                      </WhatsAppSlideMessage>
                    </div>
                  </div>
                );
              })}
              <div ref={endRef} />
            </div>

            {/* Compact Ergonomic Mobile Composer */}
            <div className="p-2 pb-safe border-t bg-card space-y-1.5 shrink-0 console-header-3d">
              {/* Replying-to Preview Bar */}
              {replyingTo && (
                <div className="p-1.5 px-2.5 rounded-xl bg-muted/70 border border-orange-500/30 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-bold text-orange-600">
                      Replying to {replyingTo.sender_id === me ? 'yourself' : (otherProfile?.display_name || otherProfile?.business_name || 'contact')}
                    </p>
                    <p className="text-xs text-muted-foreground truncate">
                      {replyingTo.message || (replyingTo.kind === 'voice' ? '🎤 Voice Note' : '📎 Attachment')}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReplyingTo(null)}
                    aria-label="Cancel reply"
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted-foreground/10 shrink-0"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              {activeInquiryTag && (
                <div className="p-2 rounded-xl bg-gradient-to-r from-orange-500/10 to-amber-500/10 border border-orange-500/30 flex items-center gap-2">
                  {activeInquiryTag.image_url && (
                    <img src={activeInquiryTag.image_url} alt="" className="h-9 w-9 rounded-lg object-cover flex-shrink-0 border" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Badge className={`text-[9px] font-black uppercase px-1.5 py-0 border-0 ${activeInquiryTag.type === 'service' ? 'bg-blue-600 text-white' : 'bg-emerald-600 text-white'}`}>
                        {activeInquiryTag.type === 'service' ? '⚡ Tagged Service' : '🛍️ Tagged Product'}
                      </Badge>
                      <span className="font-bold text-xs truncate text-foreground">{activeInquiryTag.title}</span>
                    </div>
                    {activeInquiryTag.price && (
                      <p className="text-xs font-black text-orange-600 mt-0.5">₦{Number(activeInquiryTag.price).toLocaleString()}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveInquiryTag(null)}
                    className="h-9 w-9 rounded-xl flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted shrink-0"
                    title="Remove Tag"
                    aria-label="Remove Tag"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="flex gap-1.5 items-center min-w-0">
                <VoiceNoteRecorder onSendVoice={sendVoiceNote} disabled={isSending} />

                <Button
                  type="button"
                  id="inbox-urgent-toggle"
                  variant={isUrgentMessage ? "destructive" : "outline"}
                  size="sm"
                  onClick={() => setIsUrgentMessage((v) => !v)}
                  title="Mark next message as Urgent (high-priority Web Push)"
                  aria-pressed={isUrgentMessage}
                  aria-label="Toggle urgent message priority"
                  className={`h-11 min-h-[44px] min-w-[44px] px-2.5 sm:px-3 text-xs font-bold shrink-0 gap-1 rounded-xl whitespace-nowrap ${
                    isUrgentMessage
                      ? "bg-red-600 text-white border-red-400 shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2.5px_0_#991b1b] active:translate-y-[1.5px]"
                      : "inbox-key-3d"
                  }`}
                >
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span className="hidden sm:inline">{isUrgentMessage ? "Urgent On" : "Urgent"}</span>
                </Button>

                <Input
                  value={input}
                  disabled={isSending}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && !isSending && (e.preventDefault(), send())}
                  placeholder={
                    isUrgentMessage
                      ? "Type urgent priority message..."
                      : replyingTo
                      ? "Type your reply..."
                      : "Type a message..."
                  }
                  className={`min-w-0 flex-1 h-11 min-h-[44px] rounded-xl text-sm ${isUrgentMessage ? "border-red-500/60 focus-visible:ring-red-500" : ""}`}
                />
                <Button
                  type="button"
                  onClick={send}
                  disabled={isSending || !input.trim()}
                  size="icon"
                  aria-label="Send message"
                  className={`h-11 w-11 min-h-[44px] min-w-[44px] rounded-xl shrink-0 ${
                    isUrgentMessage
                      ? "bg-red-600 hover:bg-red-700 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.35),0_2.5px_0_#991b1b] active:translate-y-[1.5px]"
                      : "inbox-key-3d-orange"
                  }`}
                >
                  <Send className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </div>

          {/* Desktop Right Margin: Business Connect Margin */}
          <div className="w-80 border-l p-3.5 overflow-y-auto hidden lg:block bg-card/30">
            <BusinessConnectMargin
              businessUserId={activeOther}
              onApplyPrompt={(txt) => setInput(txt)}
              onSendAttentionPrompt={sendAttentionRequest}
            />
          </div>
        </div>
      </Card>
    );
  }

  // Inbox list view
  return (
    <div className="space-y-2.5 sm:space-y-3 min-w-0 max-w-full overflow-x-hidden">
      {/* Compact Header with Tactile 3D View Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2 border-b border-border/70">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="h-9 w-9 sm:h-10 sm:w-10 rounded-xl inbox-key-3d-orange flex items-center justify-center shrink-0">
            <Globe className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black tracking-tight truncate leading-tight">
              Global Network Hub
            </h2>
            <p className="text-[11px] sm:text-xs text-muted-foreground truncate leading-tight">
              Direct chats, live calls & verified business contacts
            </p>
          </div>
        </div>

        {/* View Switcher: Messages vs Online Navigator vs Call History */}
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1.5 p-1 rounded-2xl inbox-card-3d w-full sm:w-auto shrink-0">
          <button
            type="button"
            onClick={() => setInboxView("messages")}
            className={`h-11 sm:h-9 min-h-[44px] sm:min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-transform duration-150 active:translate-y-[1px] ${
              inboxView === "messages"
                ? "inbox-key-3d-orange"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <MessageCircle className={`h-4 w-4 shrink-0 ${inboxView === "messages" ? "text-white" : "text-orange-500"}`} />
            <span>Messages ({threads.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setInboxView("online")}
            className={`h-11 sm:h-9 min-h-[44px] sm:min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-transform duration-150 active:translate-y-[1px] ${
              inboxView === "online"
                ? "inbox-key-3d-emerald"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <Radio className={`h-4 w-4 shrink-0 ${inboxView === "online" ? "text-white" : "text-emerald-500"}`} />
            <span>Online ({onlineCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setInboxView("calls")}
            className={`h-11 sm:h-9 min-h-[44px] sm:min-h-[36px] flex items-center justify-center gap-1.5 px-2.5 sm:px-3 rounded-xl text-xs font-bold whitespace-nowrap transition-transform duration-150 active:translate-y-[1px] ${
              inboxView === "calls"
                ? "inbox-key-3d-blue"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <PhoneCall className={`h-4 w-4 shrink-0 ${inboxView === "calls" ? "text-white" : "text-blue-500"}`} />
            <span>Call History</span>
          </button>
        </div>
      </div>

      {inboxView === "online" ? (
        <OnlineNavigatorPanel
          compact
          onChatWithUser={(targetId, targetName, targetAvatar) => {
            setInboxView("messages");
            void openThread(targetId, null, {
              display_name: targetName,
              avatar_url: targetAvatar,
            });
          }}
        />
      ) : inboxView === "calls" ? (
        <CallHistoryList
          userId={me}
          onChatWithUser={(targetId, targetName, targetAvatar) => {
            setInboxView("messages");
            void openThread(targetId, null, {
              display_name: targetName,
              avatar_url: targetAvatar,
            });
          }}
        />
      ) : (
        <div className="space-y-2">
          {/* Compact Search Bar */}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
            <Input
              placeholder="Search member, business, or message…"
              className="pl-9 pr-11 h-11 rounded-xl inbox-card-3d text-sm"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Clear search"
                className="absolute right-1 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          {search && (
            <div className="space-y-1.5">
              {globalResults.length === 0 ? (
                <div className="p-3 text-xs text-muted-foreground text-center rounded-2xl inbox-card-3d">
                  No new members found matching "{search}"
                </div>
              ) : (
                globalResults.map((p) => {
                  const memberName = p.business_name || p.display_name || p.email?.split("@")[0] || "Member";
                  return (
                    <div
                      key={p.user_id}
                      role="button"
                      tabIndex={0}
                      onClick={() => openThread(p.user_id, null)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          openThread(p.user_id, null);
                        }
                      }}
                      className="w-full min-w-0 overflow-hidden text-left flex items-center gap-2 sm:gap-2.5 p-2 sm:p-2.5 rounded-2xl inbox-card-3d inbox-card-3d-interactive cursor-pointer"
                    >
                      <div className="relative shrink-0">
                        <div className="h-10 w-10 rounded-full bg-orange-100 dark:bg-orange-950/50 flex items-center justify-center overflow-hidden border border-border">
                          {p.avatar_url ? (
                            <img loading="lazy" src={p.avatar_url} className="h-full w-full object-cover" />
                          ) : (
                            <User className="h-5 w-5 text-orange-600" />
                          )}
                        </div>
                        <OnlineStatusDot
                          online={isUserOnline(p.user_id)}
                          size="sm"
                          className="absolute -bottom-0.5 -right-0.5"
                        />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="font-bold text-xs sm:text-sm truncate leading-tight">
                            {memberName}
                          </p>
                          <OnlineStatusPill online={isUserOnline(p.user_id)} />
                        </div>
                        <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                          {p.email || "Tap to start direct chat"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <CallButton
                          calleeId={p.user_id}
                          calleeName={memberName}
                          calleeAvatar={p.avatar_url || undefined}
                          callType="audio"
                          variant="ghost"
                          className="h-11 w-11 min-h-[44px] min-w-[44px] sm:h-10 sm:w-10 sm:min-h-[40px] sm:min-w-[40px] inbox-key-3d-emerald"
                        />
                        <CallButton
                          calleeId={p.user_id}
                          calleeName={memberName}
                          calleeAvatar={p.avatar_url || undefined}
                          callType="video"
                          variant="ghost"
                          className="h-11 w-11 min-h-[44px] min-w-[44px] sm:h-10 sm:w-10 sm:min-h-[40px] sm:min-w-[40px] inbox-key-3d-blue"
                        />
                        <a
                          href={`/user/${p.user_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="h-11 w-11 min-h-[44px] min-w-[44px] sm:h-10 sm:w-10 sm:min-h-[40px] sm:min-w-[40px] rounded-xl inbox-key-3d flex items-center justify-center text-orange-600"
                          title="View Store / Profile"
                          aria-label={`View ${memberName} store or profile`}
                        >
                          <Store className="h-4 w-4" />
                        </a>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {/* Compact Tactile 3D Conversations List */}
          <div className="space-y-1.5">
            {shownThreads.length === 0 ? (
              <div className="p-6 text-center space-y-2 rounded-2xl inbox-card-3d">
                <div className="h-10 w-10 rounded-xl inbox-key-3d-orange flex items-center justify-center mx-auto">
                  <Globe className="h-5 w-5" />
                </div>
                <p className="text-sm font-bold text-foreground">
                  No Global Network conversations yet
                </p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Search any member above to initiate a direct message, audio/video call, or send photos and media.
                </p>
              </div>
            ) : (
              shownThreads.map((t) => (
                <div
                  key={`${t.otherId}:${t.taskId || ""}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => openThread(t.otherId, t.taskId)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      openThread(t.otherId, t.taskId);
                    }
                  }}
                  className="w-full min-w-0 overflow-hidden flex items-center gap-2 sm:gap-2.5 p-2 sm:p-2.5 rounded-2xl inbox-card-3d inbox-card-3d-interactive group cursor-pointer"
                >
                  {/* Avatar + Online Presence + Unread Counter */}
                  <div className="relative shrink-0">
                    <div className="h-10 w-10 rounded-full bg-orange-100 dark:bg-orange-950/50 flex items-center justify-center overflow-hidden border border-border">
                      {t.avatarUrl ? (
                        <img loading="lazy" src={t.avatarUrl} className="h-full w-full object-cover" />
                      ) : (
                        <User className="h-5 w-5 text-orange-600" />
                      )}
                    </div>
                    <OnlineStatusDot
                      online={isUserOnline(t.otherId)}
                      size="sm"
                      className="absolute -bottom-0.5 -right-0.5"
                    />
                    {t.unread > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[10px] font-black flex items-center justify-center ring-2 ring-background shadow-xs">
                        {t.unread > 99 ? "99+" : t.unread}
                      </span>
                    )}
                  </div>

                  {/* Conversation Summary */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <p className="font-bold text-xs sm:text-sm truncate group-hover:text-orange-600 transition-colors leading-tight">
                          {t.displayName}
                        </p>
                        <OnlineStatusPill online={isUserOnline(t.otherId)} />
                      </div>
                      <span className="text-[10px] text-muted-foreground shrink-0 whitespace-nowrap">
                        {formatCompactTime(t.lastAt)}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 mt-0.5 min-w-0">
                      {t.lastMessageSenderId === me && (
                        <MessageStatusIndicator
                          status={t.lastMessageIsRead ? "seen" : "sent"}
                          showTimestamp={false}
                          size="xs"
                          className="shrink-0"
                        />
                      )}
                      <p className={`text-[11px] sm:text-xs truncate leading-tight ${t.unread > 0 ? "font-semibold text-foreground" : "text-muted-foreground"}`}>
                        {t.lastMessage}
                      </p>
                    </div>
                  </div>

                  {/* Large >=44px Mobile Call & Action Buttons */}
                  <div className="flex items-center gap-1.5 shrink-0">
                    <CallButton
                      calleeId={t.otherId}
                      calleeName={t.displayName}
                      calleeAvatar={t.avatarUrl}
                      callType="audio"
                      variant="ghost"
                      className="h-11 w-11 min-h-[44px] min-w-[44px] sm:h-10 sm:w-10 sm:min-h-[40px] sm:min-w-[40px] inbox-key-3d-emerald"
                    />
                    <CallButton
                      calleeId={t.otherId}
                      calleeName={t.displayName}
                      calleeAvatar={t.avatarUrl}
                      callType="video"
                      variant="ghost"
                      className="h-11 w-11 min-h-[44px] min-w-[44px] sm:h-10 sm:w-10 sm:min-h-[40px] sm:min-w-[40px] inbox-key-3d-blue"
                    />
                    <a
                      href={`/user/${t.otherId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(e) => e.stopPropagation()}
                      className="h-11 w-11 min-h-[44px] min-w-[44px] sm:h-10 sm:w-auto sm:min-h-[40px] sm:px-3 rounded-xl inbox-key-3d text-orange-600 font-bold text-xs flex items-center justify-center gap-1 shrink-0"
                      title="Open Business Website & Public Storefront"
                      aria-label={`Open ${t.displayName} storefront`}
                    >
                      <Store className="h-4 w-4 shrink-0" />
                      <span className="hidden sm:inline whitespace-nowrap">Store</span>
                    </a>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default GGDInbox;