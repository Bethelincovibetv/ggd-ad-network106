import React, { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Coins, Loader2, Image as ImageIcon, X, Link2, AlertCircle } from 'lucide-react';
import { toast } from 'sonner';
import { useDailyTaskConfig } from '@/hooks/useDailyTaskConfig';
import { useActivationStatus } from '@/hooks/useActivationStatus';
import { computeSafeCreditDeduction, safeNonNegativeInt } from '@/lib/taskWorkflow';
import DailyTaskStateTargetSelector from '@/components/tasks/DailyTaskStateTargetSelector';
import { resolveTaskTargetConfig, type TaskTargetScope } from '@/lib/taskStateTargeting';
import { createOrBindTaskShortLink } from '@/lib/taskAnalytics';
import { getTaskCategoryMeta } from '@/lib/taskCategories';

export interface CreditTaskPrefill {
  title?: string;
  description?: string;
  url?: string;
  flyer_url?: string | null;
  goal?: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  credits: number;
  onCreated: (newCredits: number) => void;
  prefill?: CreditTaskPrefill | null;
}

/** Credit Task creation, available directly inside the Community Feed.
 *  Writes to the same `tasks` table used by the Task Feed — the existing
 *  reward, funding and completion engine is reused unchanged. */
const CreditTaskComposer: React.FC<Props> = ({ open, onClose, credits, onCreated, prefill }) => {
  const { requireActivation } = useActivationStatus();
  const {
    categories: liveCategories,
    taskTypes: liveTaskTypes,
    creationGoals,
    isTypeAllowedForCreation,
    findTaskTypeMeta,
  } = useDailyTaskConfig();
  const [goal, setGoal] = useState<string>('flyer_link');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [flyerUrl, setFlyerUrl] = useState<string | null>(null);
  const [flyerFile, setFlyerFile] = useState<File | null>(null);
  const [flyerPreview, setFlyerPreview] = useState<string | null>(null);
  const [reward, setReward] = useState('5');
  const [people, setPeople] = useState('10');
  const [watchSeconds, setWatchSeconds] = useState('30');
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [targetScope, setTargetScope] = useState<TaskTargetScope>('all');
  const [targetStates, setTargetStates] = useState<string[]>([]);
  const [trackWithSmartLink, setTrackWithSmartLink] = useState(true);

  useEffect(() => {
    if (!open) return;
    const requestedGoal = prefill?.goal || 'flyer_link';
    const fallbackGoal = creationGoals.some((g) => g.key === requestedGoal)
      ? requestedGoal
      : creationGoals[0]?.key || '';
    setGoal(fallbackGoal);
    setTitle(prefill?.title || '');
    setDescription(prefill?.description || '');
    setUrl(prefill?.url || '');
    setFlyerUrl(prefill?.flyer_url || null);
    setFlyerPreview(prefill?.flyer_url || null);
    setFlyerFile(null);
    setReward('5');
    setPeople('10');
    setWatchSeconds('30');
    setTargetScope('all');
    setTargetStates([]);
    setTrackWithSmartLink(true);
  }, [open, prefill, creationGoals]);

  useEffect(() => {
    if (creationGoals.length > 0 && !creationGoals.some((g) => g.key === goal)) {
      setGoal(creationGoals[0].key);
    }
  }, [creationGoals, goal]);

  const active = findTaskTypeMeta(goal);
  const rewardPerPerson = Math.max(1, safeNonNegativeInt(reward, 5));
  const maxPeople = Math.max(1, safeNonNegativeInt(people, 1));
  const totalCost = rewardPerPerson * maxPeople;

  const handleFlyerChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      toast.error('Image must be under 5MB');
      return;
    }
    setFlyerFile(file);
    setFlyerPreview(URL.createObjectURL(file));
  };

  const uploadFlyerFile = async (userId: string): Promise<string | null> => {
    if (!flyerFile) return flyerUrl;
    setUploadingImage(true);
    try {
      const ext = (flyerFile.name.split('.').pop() || 'jpg').toLowerCase();
      const fileName = `${userId}/${Date.now()}_${Math.random().toString(36).slice(2)}.${ext}`;
      const { error } = await supabase.storage.from('task-flyers').upload(fileName, flyerFile, { upsert: false, contentType: flyerFile.type });
      if (error) {
        toast.error(`Image upload failed: ${error.message}`);
        return null;
      }
      const { data: urlData } = supabase.storage.from('task-flyers').getPublicUrl(fileName);
      return urlData.publicUrl;
    } catch {
      return null;
    } finally {
      setUploadingImage(false);
    }
  };

  const submit = async () => {
    if (!requireActivation('create credit task adverts')) return;
    const availability = isTypeAllowedForCreation(goal);
    if (!availability.allowed) {
      toast.error(availability.reason || 'This Daily Task type is currently disabled by administrator.');
      return;
    }
    if (!title.trim()) { toast.error('Give your task a title'); return; }
    if ((goal === 'flyer_link' || goal === 'website_visit' || goal === 'app_promo') && !url.trim()) {
      toast.error('Destination link is required');
      return;
    }
    if (goal === 'description' && !description.trim()) { toast.error('Description / copy text is required'); return; }
    if ((active?.youtube || goal.startsWith('youtube')) && !url.trim()) { toast.error('YouTube URL is required'); return; }
    const targetConfig = resolveTaskTargetConfig({
      scope: targetScope,
      states: targetStates,
    });
    if (!targetConfig.valid) {
      toast.error(targetConfig.error || 'Please select valid target state(s).');
      return;
    }

    const deduction = computeSafeCreditDeduction(credits, totalCost);
    if (!deduction.ok) {
      toast.error(deduction.reason);
      return;
    }
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { toast.error('Please sign in'); return; }

    setSaving(true);
    let finalFlyerUrl = flyerUrl;
    if (flyerFile) {
      finalFlyerUrl = await uploadFlyerFile(user.id);
      if (!finalFlyerUrl && flyerFile) {
        setSaving(false);
        return;
      }
    }

    const { error: creditError } = await supabase
      .from('profiles')
      .update({ credits: deduction.nextCredits })
      .eq('user_id', user.id);
    if (creditError) { setSaving(false); toast.error('Failed to deduct credits'); return; }

    const secs = active?.timed ? Math.max(5, safeNonNegativeInt(watchSeconds, 30)) : 0;
    const fullDescription = [description.trim(), secs ? `⏱ Watch at least ${secs} seconds to earn.` : '']
      .filter(Boolean).join('\n');

    const { data: createdTask, error } = await supabase.from('tasks').insert([{
      title: title.trim(),
      description: fullDescription || null,
      reward_credits: rewardPerPerson,
      task_type: goal,
      share_url: url.trim() || null,
      creator_id: user.id,
      funded: true,
      max_completions: maxPeople,
      flyer_url: finalFlyerUrl || null,
      target_state_scope: targetConfig.target_state_scope,
      target_states: targetConfig.target_states,
    }]).select('id').single();

    if (error) {
      setSaving(false);
      await supabase.from('profiles').update({ credits: deduction.current }).eq('user_id', user.id);
      const errMsg = error.message || '';
      if (/target_state/i.test(errMsg)) {
        toast.error('State targeting requires the latest database migration before creating targeted tasks.');
      } else {
        toast.error(errMsg || 'Failed to create task');
      }
      return;
    }

    if (createdTask?.id && url.trim() && !active?.youtube && !goal.startsWith('youtube') && trackWithSmartLink) {
      await createOrBindTaskShortLink({
        userId: user.id,
        taskId: createdTask.id,
        rawUrl: url.trim(),
        taskTitle: title.trim(),
      }).catch(() => {});
    }

    setSaving(false);
    onCreated(deduction.nextCredits);
    toast.success(`Credit Task published! ${totalCost} credits reserved.`);
    onClose();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Coins className="h-5 w-5 text-green-600" /> Create Credit Task
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          <div>
            <Label className="text-xs font-bold uppercase tracking-wide text-muted-foreground">Promotion format</Label>
            {creationGoals.length === 0 ? (
              <div className="mt-2 rounded-xl border border-dashed border-amber-500/40 bg-amber-500/10 p-4 text-center space-y-1.5">
                <AlertCircle className="h-6 w-6 text-amber-500 mx-auto" />
                <p className="text-xs font-bold text-foreground">No Daily Task types are currently enabled</p>
                <p className="text-[11px] text-muted-foreground">
                  An administrator has temporarily paused new task creation. Existing tasks remain active.
                </p>
              </div>
            ) : (
            <div className="grid grid-cols-2 gap-2 mt-2">
              {creationGoals.map(g => {
                const Icon = g.icon;
                const on = goal === g.key;
                const catMeta = getTaskCategoryMeta(g.categoryKey, liveCategories, liveTaskTypes);
                return (
                  <button
                    key={g.key}
                    type="button"
                    onClick={() => setGoal(g.key)}
                    className={`flex items-start gap-2 rounded-xl border p-2.5 text-left transition-colors ${
                      on ? 'border-green-500 bg-green-500/10' : 'border-border/60 hover:border-green-500/50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${on ? 'text-green-600' : 'text-muted-foreground'}`} />
                    <span className="min-w-0">
                      <span className="block text-[12px] font-bold leading-tight">{g.label}</span>
                      <span className="block text-[10px] text-muted-foreground leading-tight">{g.hint}</span>
                      <span className={`inline-block mt-1 text-[9px] font-semibold px-1.5 py-0.5 rounded border ${catMeta.badgeClassName}`}>
                        {catMeta.label}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
            )}
          </div>

          <div>
            <Label htmlFor="ct-title" className="text-xs font-bold">Task title *</Label>
            <Input id="ct-title" className="h-11 mt-1" value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Share Promo Flyer on WhatsApp / Socials" />
          </div>

          {/* Flyer Upload Box */}
          <div>
            <Label className="text-xs font-bold">Flyer / Banner Image {goal === 'flyer_link' ? '(Recommended)' : '(Optional)'}</Label>
            <input type="file" id="composerFlyerInput" accept="image/*" onChange={handleFlyerChange} className="hidden" />
            {flyerPreview ? (
              <div className="relative mt-1 rounded-xl overflow-hidden border border-border/40">
                <img loading="lazy" src={flyerPreview} alt="Flyer preview" className="w-full h-36 object-cover" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => { setFlyerFile(null); setFlyerPreview(null); setFlyerUrl(null); }}
                  className="absolute top-2 right-2 h-7 w-7 p-0 rounded-full bg-black/60 hover:bg-black/80 text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                onClick={() => document.getElementById('composerFlyerInput')?.click()}
                className="w-full mt-1 h-20 rounded-xl border-dashed border-2 border-border/40 bg-muted/20 hover:bg-muted/30 flex items-center justify-center gap-2"
              >
                <ImageIcon className="h-5 w-5 text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Upload main flyer image</span>
              </Button>
            )}
          </div>

          <div>
            <Label htmlFor="ct-desc" className="text-xs font-bold">
              {goal === 'description' ? 'Marketing Text / Description * (What users will copy & share)' : 'Description & Instructions (optional)'}
            </Label>
            <Textarea
              id="ct-desc"
              className="mt-1"
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder={goal === 'description' ? 'Paste your exact marketing copy, sales pitch, or social media caption here...' : 'Tell users what to do...'}
            />
          </div>

          <div>
            <Label htmlFor="ct-url" className="text-xs font-bold">
              {active?.urlLabel || 'Destination Link'} {goal === 'description' ? '(optional)' : ''}
            </Label>
            <Input id="ct-url" className="h-11 mt-1" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…" />
            {url.trim() && !active?.youtube && !goal.startsWith('youtube') && (
              <label className="mt-2 flex items-start gap-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={trackWithSmartLink}
                  onChange={(e) => setTrackWithSmartLink(e.target.checked)}
                  className="mt-0.5 rounded border-border accent-orange-500"
                />
                <span className="text-[11px] leading-snug text-muted-foreground">
                  <span className="font-semibold text-foreground inline-flex items-center gap-1">
                    <Link2 className="h-3 w-3 text-orange-400" />
                    Track website clicks with GGD Smart Link
                  </span>
                  <span className="block text-[10px]">
                    Measures total, unique, and repeat human clicks on your destination URL inside Task Analytics.
                  </span>
                </span>
              </label>
            )}
          </div>

          {active?.timed && (
            <div>
              <Label htmlFor="ct-secs" className="text-xs font-bold">Required watch duration (seconds)</Label>
              <Input id="ct-secs" type="number" min={5} className="h-11 mt-1" value={watchSeconds} onChange={e => setWatchSeconds(e.target.value)} />
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="ct-reward" className="text-xs font-bold">Reward per person</Label>
              <Input id="ct-reward" type="number" min={1} className="h-11 mt-1" value={reward} onChange={e => setReward(e.target.value)} />
            </div>
            <div>
              <Label htmlFor="ct-people" className="text-xs font-bold">Number of people</Label>
              <Input id="ct-people" type="number" min={1} className="h-11 mt-1" value={people} onChange={e => setPeople(e.target.value)} />
            </div>
          </div>

          <DailyTaskStateTargetSelector
            scope={targetScope}
            selectedStates={targetStates}
            onChange={(nextScope, nextStates) => {
              setTargetScope(nextScope);
              setTargetStates(nextStates);
            }}
            compact
          />

          <div className="rounded-xl bg-muted/50 p-3 text-sm flex items-center justify-between">
            <span className="text-muted-foreground">Total cost</span>
            <span className="font-black text-green-600">{totalCost} credits</span>
          </div>

          <Button onClick={submit} disabled={saving || uploadingImage || creationGoals.length === 0} className="w-full h-12 rounded-xl bg-gradient-to-r from-green-500 to-emerald-600 font-bold">
            {saving || uploadingImage ? <Loader2 className="h-4 w-4 animate-spin" /> : <>Publish Credit Task</>}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default CreditTaskComposer;
