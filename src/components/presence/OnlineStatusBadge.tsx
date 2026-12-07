import React from 'react';
import { cn } from '@/lib/utils';

interface OnlineStatusDotProps {
  online: boolean;
  size?: 'xs' | 'sm' | 'md';
  pulse?: boolean;
  className?: string;
}

export const OnlineStatusDot: React.FC<OnlineStatusDotProps> = ({
  online,
  size = 'sm',
  pulse = false,
  className,
}) => {
  const sizeClass =
    size === 'xs'
      ? 'h-2 w-2'
      : size === 'md'
      ? 'h-3.5 w-3.5'
      : 'h-2.5 w-2.5';

  return (
    <span
      title={online ? 'Online' : 'Offline'}
      aria-label={online ? 'Online' : 'Offline'}
      className={cn(
        'inline-block rounded-full border-2 border-background shrink-0',
        sizeClass,
        online ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500',
        online && pulse ? 'animate-pulse' : '',
        className
      )}
    />
  );
};

interface OnlineStatusPillProps {
  online: boolean;
  size?: 'xs' | 'sm';
  className?: string;
}

export const OnlineStatusPill: React.FC<OnlineStatusPillProps> = ({
  online,
  size = 'xs',
  className,
}) => {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full font-bold shrink-0',
        size === 'sm' ? 'px-2.5 py-0.5 text-[11px]' : 'px-1.5 py-0.5 text-[9px]',
        online
          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30'
          : 'bg-muted text-muted-foreground border border-border/60',
        className
      )}
    >
      <span
        className={cn(
          'rounded-full shrink-0',
          size === 'sm' ? 'h-2 w-2' : 'h-1.5 w-1.5',
          online ? 'bg-emerald-500' : 'bg-slate-400 dark:bg-slate-500'
        )}
      />
      <span>{online ? 'Online' : 'Offline'}</span>
    </span>
  );
};
