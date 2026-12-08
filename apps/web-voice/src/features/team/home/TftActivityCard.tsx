import {
  Building2,
  BrushCleaning,
  CalendarDays,
  ChevronRight,
  MessageSquareText,
  Network,
  Sparkles,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import { useTftIntent } from './TftLayout';
import type { TftActivity, TftActivityId, TftOrganizationLevel } from './tft-activities';

export const ACTIVITY_ICONS: Record<TftActivityId, LucideIcon> = {
  'manager-lunch': UsersRound,
  'casual-talk': MessageSquareText,
  'jumat-bersih': BrushCleaning,
};

const LEVEL_ICONS: Record<TftOrganizationLevel, LucideIcon> = {
  Department: Building2,
  Section: Network,
};

/** The activity's icon; Jum’at Bersih adds the sparkle from the V2 design. */
export function ActivityIcon({ id, size = 44 }: { id: TftActivityId; size?: number }) {
  const Icon = ACTIVITY_ICONS[id];
  return (
    <>
      <Icon size={size} strokeWidth={2} />
      {id === 'jumat-bersih' ? (
        <Sparkles className="tft-v2-activity__sparkle" size={18} strokeWidth={2.25} />
      ) : null}
    </>
  );
}

/** One V2 activity card; starts a report with this activity preselected. */
export function TftActivityCard({
  activity,
  from,
}: {
  activity: TftActivity;
  from: 'home' | 'select';
}) {
  const dispatch = useTftIntent();
  const LevelIcon = LEVEL_ICONS[activity.level];
  return (
    <li>
      <button
        type="button"
        className="tft-v2-activity"
        data-tone={activity.tone}
        aria-label={`${activity.label}, setiap ${activity.day}, ${activity.level}`}
        onClick={() => dispatch({ kind: 'report', activity: activity.id, from })}
      >
        <span className="tft-v2-activity__icon" aria-hidden="true">
          <ActivityIcon id={activity.id} />
        </span>
        <span className="tft-v2-activity__body" aria-hidden="true">
          <span className="tft-v2-activity__title">{activity.label}</span>
          <span className="tft-v2-activity__meta">
            <span>
              <CalendarDays size={18} strokeWidth={1.75} /> Setiap {activity.day}
            </span>
            <span>
              <LevelIcon size={18} strokeWidth={1.75} /> {activity.level}
            </span>
          </span>
        </span>
        <span className="tft-v2-activity__chevron" aria-hidden="true">
          <ChevronRight size={20} strokeWidth={2.5} />
        </span>
      </button>
    </li>
  );
}
