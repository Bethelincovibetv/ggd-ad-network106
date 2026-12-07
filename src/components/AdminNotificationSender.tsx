import React, { useState, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import {
  Bell,
  Send,
  Users,
  User,
  Search,
  X,
  Link,
  AlertTriangle,
  BellRing,
  Sparkles,
  Save,
  RotateCcw,
  Gift,
  Zap,
  CheckCircle2,
  Eye,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import {
  notifyPriorityAnnouncementPush,
  sendWelcomeGgdPushNotification,
} from "@/services/pushNotificationService";
import {
  DEFAULT_PUSH_BANNER_CONFIG,
  type PushBannerConfig,
  normalizePushBannerConfig,
} from "@/lib/pushBannerConfig";
import {
  fetchPushBannerConfig,
  savePushBannerConfig,
} from "@/services/pushBannerService";
import { toast } from "sonner";

const AdminNotificationSender = () => {
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');
  const [mode, setMode] = useState<'all' | 'specific'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [users, setUsers] = useState<any[]>([]);
  const [selectedUser, setSelectedUser] = useState<any>(null);
  const [isUrgent, setIsUrgent] = useState(false);
  const [sending, setSending] = useState(false);
  const [sentNotifications, setSentNotifications] = useState<any[]>([]);
  const [bannerConfig, setBannerConfig] = useState<PushBannerConfig>(() => ({
    ...DEFAULT_PUSH_BANNER_CONFIG,
  }));
  const [bannerLoading, setBannerLoading] = useState(true);
  const [bannerSaving, setBannerSaving] = useState(false);
  const [testingWelcome, setTestingWelcome] = useState(false);
  const [pushStats, setPushStats] = useState<{
    subscribedDevices: number;
    subscribedUsers: number;
  } | null>(null);

  useEffect(() => {
    fetchRecentNotifications();
    loadBannerSettings();
    loadPushStats();
  }, []);

  const loadBannerSettings = async () => {
    setBannerLoading(true);
    try {
      const cfg = await fetchPushBannerConfig();
      setBannerConfig(cfg);
    } finally {
      setBannerLoading(false);
    }
  };

  const loadPushStats = async () => {
    try {
      const res = await fetch('/api/push/stats');
      if (res.ok) {
        const json = await res.json();
        setPushStats({
          subscribedDevices: Number(json?.subscribedDevices || 0),
          subscribedUsers: Number(json?.subscribedUsers || 0),
        });
      }
    } catch {}
  };

  const handleSaveBannerConfig = async () => {
    if (!bannerConfig.title.trim() || !bannerConfig.message.trim()) {
      toast.error('Banner title and message cannot be empty');
      return;
    }
    if (!bannerConfig.welcomeTitle.trim() || !bannerConfig.welcomeBody.trim()) {
      toast.error('Welcome push title and message cannot be empty');
      return;
    }

    setBannerSaving(true);
    try {
      const saved = await savePushBannerConfig(bannerConfig);
      setBannerConfig(saved);
      toast.success('Push subscribe banner & welcome notification updated for all users!');
    } catch (err: any) {
      console.error('Save push banner error:', err);
      toast.error(err?.message || 'Failed to save banner settings');
    } finally {
      setBannerSaving(false);
    }
  };

  const handleResetBannerDefaults = () => {
    setBannerConfig({ ...DEFAULT_PUSH_BANNER_CONFIG });
    toast.info('Reset to default message. Click "Save Banner Settings" to publish.');
  };

  const handleTestWelcomePush = async () => {
    setTestingWelcome(true);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      await savePushBannerConfig(bannerConfig).catch(() => {});
      const ok = await sendWelcomeGgdPushNotification(user?.id, { force: true });
      if (ok) {
        toast.success('Welcome push notification dispatched!');
      } else {
        toast.info('Welcome alert preview dispatched (allow browser notifications if prompted).');
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to test welcome push');
    } finally {
      setTestingWelcome(false);
    }
  };

  useEffect(() => {
    if (searchQuery.length >= 2) {
      searchUsers();
    } else {
      setUsers([]);
    }
  }, [searchQuery]);

  const searchUsers = async () => {
    const { data } = await supabase
      .from('profiles')
      .select('user_id, email, display_name')
      .or(`email.ilike.%${searchQuery}%,display_name.ilike.%${searchQuery}%`)
      .limit(10);
    setUsers(data || []);
  };

  const fetchRecentNotifications = async () => {
    const { data } = await supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20);
    setSentNotifications(data || []);
  };

  const sendNotification = async () => {
    if (!title.trim() || !message.trim()) {
      toast.error('Title and message are required');
      return;
    }

    setSending(true);
    try {
      const fullMessage = link ? `${message}\n\n🔗 ${link}` : message;

      const notifType = isUrgent ? 'admin_priority' : 'admin';

      if (mode === 'specific' && selectedUser) {
        await supabase.from('notifications').insert({
          user_id: selectedUser.user_id,
          title: isUrgent ? `🚨 Priority: ${title}` : title,
          message: fullMessage,
          type: notifType,
          link_url: link || '/',
        });

        // Trigger instant push notification for specific recipient
        await notifyPriorityAnnouncementPush({
          userId: selectedUser.user_id,
          title,
          body: message,
          url: link || '/',
          urgent: isUrgent,
          saveToDb: false,
        });

        toast.success(
          `${isUrgent ? 'High-priority' : 'Push'} notification dispatched to ${selectedUser.display_name || selectedUser.email}`
        );
      } else {
        const { data: allProfiles } = await supabase.from('profiles').select('user_id');
        if (allProfiles && allProfiles.length > 0) {
          const notifications = allProfiles.map(p => ({
            user_id: p.user_id,
            title: isUrgent ? `🚨 Priority: ${title}` : title,
            message: fullMessage,
            type: notifType,
            link_url: link || '/',
          }));
          // Insert in batches of 100
          for (let i = 0; i < notifications.length; i += 100) {
            await supabase.from('notifications').insert(notifications.slice(i, i + 100));
          }
        }

        // Trigger real-time broadcast and push notification
        await notifyPriorityAnnouncementPush({
          title,
          body: message,
          url: link || '/',
          urgent: isUrgent,
          saveToDb: false,
        });

        // Broadcast to all active sessions via Supabase channel
        const broadcastChannel = supabase.channel('admin-global-broadcast');
        broadcastChannel.subscribe((status) => {
          if (status === 'SUBSCRIBED') {
            broadcastChannel.send({
              type: 'broadcast',
              event: 'admin-notification',
              payload: {
                id: `admin-${Date.now()}`,
                title: isUrgent ? `🚨 Priority: ${title}` : `📢 ${title}`,
                message: fullMessage,
                type: notifType,
                priority: isUrgent ? 'urgent' : 'normal',
                link_url: link || '/',
                created_at: new Date().toISOString(),
                is_read: false,
              },
            });
          }
        });

        toast.success(
          `${isUrgent ? 'Priority Web Push' : 'Push notification'} broadcast to ${allProfiles?.length || 'all'} registered users`
        );
      }

      setTitle('');
      setMessage('');
      setLink('');
      setIsUrgent(false);
      setSelectedUser(null);
      fetchRecentNotifications();
    } catch (err) {
      console.error('Send notification error:', err);
      toast.error('Failed to send notification');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="bg-gradient-to-br from-orange-500 to-orange-600 text-white">
          <CardContent className="p-4 text-center">
            <Bell className="h-8 w-8 mx-auto mb-2" />
            <p className="text-2xl font-bold">{sentNotifications.length}</p>
            <p className="text-xs opacity-90">Recent Notifications</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-blue-500 to-blue-600 text-white">
          <CardContent className="p-4 text-center">
            <Users className="h-8 w-8 mx-auto mb-2" />
            <p className="text-2xl font-bold">{sentNotifications.filter(n => n.type === 'admin').length}</p>
            <p className="text-xs opacity-90">Admin Sent</p>
          </CardContent>
        </Card>
        <Card className="bg-gradient-to-br from-green-500 to-green-600 text-white">
          <CardContent className="p-4 text-center">
            <BellRing className="h-8 w-8 mx-auto mb-2" />
            <p className="text-2xl font-bold">
              {pushStats ? pushStats.subscribedDevices : '—'}
            </p>
            <p className="text-xs opacity-90">
              Subscribed Devices ({pushStats ? pushStats.subscribedUsers : 0} Users)
            </p>
          </CardContent>
        </Card>
      </div>

      <Card className="border-amber-500/30 shadow-sm">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                <BellRing className="h-5 w-5 text-amber-500" />
                Push Subscribe Popup Banner &amp; Welcome Alert
              </CardTitle>
              <p className="text-xs text-muted-foreground mt-1">
                Shown automatically to any member whose current device is not subscribed yet. Hides permanently once subscribed on that device.
              </p>
            </div>
            <div className="flex items-center gap-2 rounded-xl border px-3 py-1.5 bg-muted/40">
              <span className="text-xs font-semibold">
                {bannerConfig.enabled ? 'Banner Active' : 'Banner Paused'}
              </span>
              <Switch
                id="push-banner-enabled-toggle"
                checked={bannerConfig.enabled}
                onCheckedChange={(checked) =>
                  setBannerConfig((prev) => ({ ...prev, enabled: checked }))
                }
                aria-label="Enable push subscribe banner"
              />
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          {bannerLoading ? (
            <div className="text-xs text-muted-foreground py-4">Loading push banner configuration...</div>
          ) : (
            <>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">
                      Subscribe Popup Title
                    </label>
                    <Input
                      value={bannerConfig.title}
                      onChange={(e) =>
                        setBannerConfig((prev) => ({ ...prev, title: e.target.value }))
                      }
                      maxLength={120}
                      placeholder="Enable Alerts & Never Miss Tasks or Payouts"
                    />
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-foreground block mb-1">
                      Convincing Popup Message
                    </label>
                    <Textarea
                      value={bannerConfig.message}
                      onChange={(e) =>
                        setBannerConfig((prev) => ({ ...prev, message: e.target.value }))
                      }
                      maxLength={400}
                      rows={3}
                      placeholder="Explain why members should subscribe on this device..."
                    />
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="text-xs font-semibold text-foreground block mb-1">
                        CTA Button Label
                      </label>
                      <Input
                        value={bannerConfig.ctaLabel}
                        onChange={(e) =>
                          setBannerConfig((prev) => ({ ...prev, ctaLabel: e.target.value }))
                        }
                        maxLength={64}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-foreground block mb-1">
                        Later Button Label
                      </label>
                      <Input
                        value={bannerConfig.laterLabel}
                        onChange={(e) =>
                          setBannerConfig((prev) => ({ ...prev, laterLabel: e.target.value }))
                        }
                        maxLength={32}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-foreground block mb-1">
                        Opt-in Bonus Credits
                      </label>
                      <Input
                        type="number"
                        min={0}
                        max={10000}
                        value={bannerConfig.bonusCredits}
                        onChange={(e) =>
                          setBannerConfig((prev) =>
                            normalizePushBannerConfig({
                              ...prev,
                              bonusCredits: Number(e.target.value || 0),
                            })
                          )
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3.5 space-y-3">
                    <div className="flex items-center gap-2">
                      <Sparkles className="h-4 w-4 text-emerald-600" />
                      <span className="text-xs font-bold text-foreground">
                        Welcome Push Notification (Sent Upon Subscribing)
                      </span>
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-foreground block mb-1">
                        Welcome Push Title
                      </label>
                      <Input
                        value={bannerConfig.welcomeTitle}
                        onChange={(e) =>
                          setBannerConfig((prev) => ({
                            ...prev,
                            welcomeTitle: e.target.value,
                          }))
                        }
                        maxLength={120}
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-foreground block mb-1">
                        Welcome Push Body (Explains GGD Ad Network)
                      </label>
                      <Textarea
                        value={bannerConfig.welcomeBody}
                        onChange={(e) =>
                          setBannerConfig((prev) => ({
                            ...prev,
                            welcomeBody: e.target.value,
                          }))
                        }
                        maxLength={450}
                        rows={3}
                      />
                    </div>
                  </div>

                  {/* Live Compact Banner Preview */}
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
                      <Eye className="h-3.5 w-3.5" /> Live Device Popup Preview
                    </div>
                    <div className="rounded-2xl bg-neutral-950 text-white border border-amber-500/70 p-3.5 shadow-md">
                      <div className="flex items-start gap-3">
                        <div className="relative shrink-0">
                          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-amber-400 via-orange-500 to-red-600 flex items-center justify-center text-white">
                            <Bell className="h-5 w-5" />
                          </div>
                          {bannerConfig.bonusCredits > 0 && (
                            <span className="absolute -bottom-1 -right-1 bg-emerald-500 text-white text-[9px] font-black px-1 py-0.5 rounded-full inline-flex items-center gap-0.5">
                              +{bannerConfig.bonusCredits} <Gift className="h-2 w-2" />
                            </span>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <span className="inline-flex items-center gap-1 text-[9px] font-black uppercase tracking-wider text-emerald-400">
                            <CheckCircle2 className="h-2.5 w-2.5" /> Device Not Subscribed Yet
                          </span>
                          <p className="text-xs font-black text-white mt-0.5 leading-snug">
                            {bannerConfig.title || DEFAULT_PUSH_BANNER_CONFIG.title}
                          </p>
                          <p className="text-[11px] text-neutral-300 mt-1 line-clamp-2">
                            {bannerConfig.message || DEFAULT_PUSH_BANNER_CONFIG.message}
                          </p>
                          <div className="flex items-center gap-2 mt-2.5">
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-gradient-to-r from-amber-500 to-red-600 text-white text-[10px] font-black">
                              <Zap className="h-3 w-3" />
                              {bannerConfig.ctaLabel || DEFAULT_PUSH_BANNER_CONFIG.ctaLabel}
                            </span>
                            <span className="text-[10px] text-neutral-400">
                              {bannerConfig.laterLabel || DEFAULT_PUSH_BANNER_CONFIG.laterLabel}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  onClick={handleSaveBannerConfig}
                  disabled={bannerSaving}
                  className="bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-600 hover:to-orange-700 text-white font-bold gap-1.5"
                >
                  <Save className="h-4 w-4" />
                  {bannerSaving ? 'Saving...' : 'Save Banner Settings'}
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleTestWelcomePush}
                  disabled={testingWelcome}
                  className="gap-1.5"
                >
                  <Sparkles className="h-4 w-4 text-emerald-600" />
                  {testingWelcome ? 'Dispatching...' : 'Test Welcome Push'}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  onClick={handleResetBannerDefaults}
                  className="gap-1.5 text-muted-foreground"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Defaults
                </Button>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg flex items-center gap-2">
            <Send className="h-5 w-5 text-orange-500" />
            Send Notification
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Button
              variant={mode === 'all' ? 'default' : 'outline'}
              size="sm"
              onClick={() => { setMode('all'); setSelectedUser(null); }}
              className="flex items-center gap-1"
            >
              <Users className="h-3 w-3" /> All Users
            </Button>
            <Button
              variant={mode === 'specific' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setMode('specific')}
              className="flex items-center gap-1"
            >
              <User className="h-3 w-3" /> Specific User
            </Button>
          </div>

          {mode === 'specific' && (
            <div className="space-y-2">
              {selectedUser ? (
                <div className="flex items-center gap-2 p-2 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200">
                  <User className="h-4 w-4 text-green-600" />
                  <span className="text-sm font-medium">{selectedUser.display_name || selectedUser.email}</span>
                  <button onClick={() => setSelectedUser(null)} className="ml-auto">
                    <X className="h-4 w-4 text-muted-foreground" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="relative">
                    <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search by name or email..."
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9"
                    />
                  </div>
                  {users.length > 0 && (
                    <div className="max-h-40 overflow-y-auto border rounded-lg divide-y">
                      {users.map(u => (
                        <button
                          key={u.user_id}
                          onClick={() => { setSelectedUser(u); setSearchQuery(''); setUsers([]); }}
                          className="w-full text-left p-2 hover:bg-secondary/80 text-sm flex items-center gap-2"
                        >
                          <User className="h-3 w-3 text-muted-foreground" />
                          <span className="font-medium">{u.display_name || 'No name'}</span>
                          <span className="text-xs text-muted-foreground ml-auto">{u.email}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          <Input
            placeholder="Notification title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Textarea
            placeholder="Notification message..."
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={3}
          />
          <div className="relative">
            <Link className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Optional link (https://...)"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              className="pl-9"
            />
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-amber-500/30 bg-amber-500/5 px-3 py-2.5">
            <div className="flex items-center gap-2 min-w-0">
              <AlertTriangle className={`h-4 w-4 shrink-0 ${isUrgent ? 'text-red-500' : 'text-amber-600'}`} />
              <div className="min-w-0">
                <p className="text-xs font-bold text-foreground">Priority / Urgent Announcement</p>
                <p className="text-[10px] text-muted-foreground">
                  Dispatches high-priority persistent Web Push across devices
                </p>
              </div>
            </div>
            <Switch
              id="admin-priority-toggle"
              checked={isUrgent}
              onCheckedChange={setIsUrgent}
              aria-label="Priority urgent announcement"
            />
          </div>

          <Button
            onClick={sendNotification}
            disabled={sending || !title.trim() || !message.trim() || (mode === 'specific' && !selectedUser)}
            className={`w-full ${isUrgent ? 'bg-gradient-to-r from-red-600 to-orange-600' : 'bg-gradient-to-r from-orange-500 to-orange-600'}`}
          >
            <Send className="h-4 w-4 mr-2" />
            {sending
              ? 'Sending...'
              : mode === 'all'
              ? isUrgent
                ? 'Send Priority Broadcast to All'
                : 'Send to All Users'
              : `Send ${isUrgent ? 'Priority Alert ' : ''}to ${selectedUser?.display_name || 'User'}`}
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent Notifications</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-2 max-h-60 overflow-y-auto">
            {sentNotifications.map(n => (
              <div key={n.id} className="p-3 border rounded-lg">
                <div className="flex items-center gap-2 mb-1">
                  <p className="text-sm font-semibold">{n.title}</p>
                  {n.type === 'admin' && <Badge variant="outline" className="text-[10px]">Admin</Badge>}
                </div>
                <p className="text-xs text-muted-foreground">{n.message}</p>
                <p className="text-[9px] text-muted-foreground mt-1">{new Date(n.created_at).toLocaleString()}</p>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </div>
  );
};

export default AdminNotificationSender;
