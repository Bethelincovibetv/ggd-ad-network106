import React, { useMemo, useState } from 'react';
import { Globe, MapPin, Check, Search, X } from 'lucide-react';
import { Label } from '@/components/ui/label';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { NIGERIAN_STATES } from '@/utils/nigerianStates';
import type { TaskTargetScope } from '@/lib/taskStateTargeting';

interface DailyTaskStateTargetSelectorProps {
  scope: TaskTargetScope;
  selectedStates: string[];
  onChange: (nextScope: TaskTargetScope, nextStates: string[]) => void;
  compact?: boolean;
}

const SCOPE_OPTIONS: { value: TaskTargetScope; label: string; hint: string }[] = [
  { value: 'all', label: 'All States', hint: 'Every state in Nigeria' },
  { value: 'specific', label: 'Specific State', hint: 'One selected state' },
  { value: 'multiple', label: 'Multiple States', hint: 'Pick 2 or more states' },
];

export const DailyTaskStateTargetSelector: React.FC<DailyTaskStateTargetSelectorProps> = ({
  scope,
  selectedStates,
  onChange,
  compact = false,
}) => {
  const [stateSearch, setStateSearch] = useState('');

  const filteredStates = useMemo(() => {
    const q = stateSearch.trim().toLowerCase();
    if (!q) return NIGERIAN_STATES;
    return NIGERIAN_STATES.filter((st) => st.toLowerCase().includes(q));
  }, [stateSearch]);

  const handleScopeSelect = (nextScope: TaskTargetScope) => {
    if (nextScope === scope) return;
    if (nextScope === 'all') {
      onChange('all', []);
      return;
    }
    if (nextScope === 'specific') {
      onChange('specific', selectedStates.length > 0 ? [selectedStates[0]] : []);
      return;
    }
    onChange('multiple', selectedStates);
  };

  const toggleMultiState = (stateName: string) => {
    const exists = selectedStates.includes(stateName);
    const next = exists
      ? selectedStates.filter((s) => s !== stateName)
      : [...selectedStates, stateName];
    onChange('multiple', next);
  };

  return (
    <div className={`rounded-2xl border border-border/60 bg-muted/20 ${compact ? 'p-3 space-y-2.5' : 'p-3.5 space-y-3'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Label className="text-[10.5px] font-bold uppercase tracking-wider text-foreground flex items-center gap-1.5">
            <MapPin className="h-3.5 w-3.5 text-orange-500 shrink-0" />
            <span>Target Audience Location</span>
          </Label>
          <p className="text-[11px] text-muted-foreground mt-0.5 leading-snug">
            Choose which states can see and perform this Daily Task.
          </p>
        </div>
        {scope === 'all' ? (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 shrink-0">
            <Globe className="h-3 w-3" /> All Nigeria
          </span>
        ) : (
          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-orange-500/15 text-orange-600 dark:text-orange-400 shrink-0 tabular-nums">
            {selectedStates.length} {selectedStates.length === 1 ? 'state' : 'states'}
          </span>
        )}
      </div>

      {/* Mode segmented switcher */}
      <div className="grid grid-cols-3 gap-1.5 bg-background/70 p-1 rounded-xl border border-border/50">
        {SCOPE_OPTIONS.map((opt) => {
          const active = scope === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => handleScopeSelect(opt.value)}
              className={`rounded-lg px-2 py-2 text-center transition-all ${
                active
                  ? 'bg-orange-500 text-white shadow-xs font-bold'
                  : 'text-muted-foreground hover:text-foreground hover:bg-muted/50 font-semibold'
              }`}
            >
              <span className="block text-[11px] leading-tight truncate">{opt.label}</span>
            </button>
          );
        })}
      </div>

      {/* Specific State Selector */}
      {scope === 'specific' && (
        <div className="space-y-1.5">
          <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
            Select Target State *
          </Label>
          <Select
            value={selectedStates[0] || ''}
            onValueChange={(val) => onChange('specific', val ? [val] : [])}
          >
            <SelectTrigger className="h-10 rounded-xl bg-background border-border/60 text-xs font-medium">
              <SelectValue placeholder="Choose a Nigerian state (36 states + FCT Abuja)" />
            </SelectTrigger>
            <SelectContent className="max-h-64">
              {NIGERIAN_STATES.map((st) => (
                <SelectItem key={st} value={st} className="text-xs">
                  {st}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      )}

      {/* Multiple States Selector */}
      {scope === 'multiple' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
              Select Target States * ({selectedStates.length} selected)
            </Label>
            {selectedStates.length > 0 && (
              <button
                type="button"
                onClick={() => onChange('multiple', [])}
                className="text-[10px] font-semibold text-muted-foreground hover:text-foreground underline underline-offset-2"
              >
                Clear all
              </button>
            )}
          </div>

          {selectedStates.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {selectedStates.map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleMultiState(st)}
                  className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-1 rounded-lg bg-orange-500/15 text-orange-600 dark:text-orange-300 border border-orange-500/30 hover:bg-orange-500/25 transition-colors"
                >
                  <span>{st}</span>
                  <X className="h-3 w-3" />
                </button>
              ))}
            </div>
          )}

          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              type="text"
              value={stateSearch}
              onChange={(e) => setStateSearch(e.target.value)}
              placeholder="Search Nigerian states..."
              className="h-9 pl-8 text-xs rounded-xl bg-background border-border/60"
            />
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-44 overflow-y-auto pr-1">
            {filteredStates.map((st) => {
              const checked = selectedStates.includes(st);
              return (
                <button
                  key={st}
                  type="button"
                  onClick={() => toggleMultiState(st)}
                  className={`flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition-colors ${
                    checked
                      ? 'border-orange-500 bg-orange-500/15 text-foreground font-semibold'
                      : 'border-border/50 bg-background/60 text-muted-foreground hover:text-foreground hover:border-border'
                  }`}
                >
                  <span className="truncate">{st}</span>
                  {checked && <Check className="h-3 w-3 text-orange-500 shrink-0" />}
                </button>
              );
            })}
            {filteredStates.length === 0 && (
              <p className="col-span-full text-center text-[11px] text-muted-foreground py-3">
                No Nigerian states match "{stateSearch}".
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DailyTaskStateTargetSelector;
