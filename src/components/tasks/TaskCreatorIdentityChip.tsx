import React from 'react';
import { Link } from 'react-router-dom';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { BadgeCheck, Building2, ChevronRight, User } from 'lucide-react';
import type { PublicTaskActor } from '@/lib/taskAnalytics';

interface TaskCreatorIdentityChipProps {
  actor?: PublicTaskActor | null;
  fallbackLabel?: string;
  compact?: boolean;
  prefix?: string;
  showViewLink?: boolean;
  className?: string;
}

export const TaskCreatorIdentityChip: React.FC<TaskCreatorIdentityChipProps> = ({
  actor,
  fallbackLabel = 'GGD Member',
  compact = false,
  prefix,
  showViewLink = true,
  className = '',
}) => {
  const displayName = actor?.displayName || fallbackLabel;
  const initials = displayName.trim().slice(0, 2).toUpperCase() || 'GG';
  const isBusiness = actor?.creatorType === 'business';
  const isVerified = Boolean(actor?.isVerified === true);
  const href = actor?.profileHref || null;

  const content = (
    <div className={`flex items-center justify-between gap-2 min-w-0 ${className}`}>
      <div className="flex items-center gap-2 min-w-0">
        <Avatar
          className={`${compact ? 'h-7 w-7' : 'h-9 w-9'} shrink-0 border border-border/80 ${
            isBusiness ? 'rounded-xl' : 'rounded-full'
          }`}
        >
          {actor?.avatarUrl ? (
            <AvatarImage
              src={actor.avatarUrl}
              alt={displayName}
              className="object-cover"
              referrerPolicy="no-referrer"
            />
          ) : null}
          <AvatarFallback
            className={`text-[10px] font-bold ${
              isBusiness
                ? 'bg-orange-500/20 text-orange-400 rounded-xl'
                : 'bg-muted text-foreground rounded-full'
            }`}
          >
            {initials}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0">
          {prefix && (
            <p className="text-[10px] text-muted-foreground leading-none mb-0.5">{prefix}</p>
          )}
          <div className="flex items-center gap-1 min-w-0">
            <span
              className={`${
                compact ? 'text-xs' : 'text-xs sm:text-sm'
              } font-bold text-foreground truncate`}
            >
              {displayName}
            </span>
            {isVerified && (
              <span
                title="Verified Business Profile"
                className="inline-flex items-center shrink-0 text-emerald-500"
              >
                <BadgeCheck className="h-3.5 w-3.5 shrink-0" aria-label="Verified Business" />
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-[10px] text-muted-foreground leading-tight mt-0.5">
            {isBusiness ? (
              <Building2 className="h-2.5 w-2.5 text-orange-400 shrink-0" />
            ) : (
              <User className="h-2.5 w-2.5 text-muted-foreground shrink-0" />
            )}
            <span className="truncate">
              {actor?.identityLabel || 'Individual Creator'}
              {actor?.businessCategory ? ` · ${actor.businessCategory}` : ''}
            </span>
          </div>
        </div>
      </div>

      {showViewLink && href && (
        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-orange-400 group-hover:underline shrink-0">
          <span>View Profile</span>
          <ChevronRight className="h-3 w-3 shrink-0" />
        </span>
      )}
    </div>
  );

  if (!href) {
    return <div className="min-w-0">{content}</div>;
  }

  return (
    <Link
      to={href}
      onClick={(e) => e.stopPropagation()}
      className="group block rounded-xl p-1.5 -m-1.5 hover:bg-muted/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-orange-500"
      aria-label={`View profile of ${displayName}`}
    >
      {content}
    </Link>
  );
};

export default TaskCreatorIdentityChip;
