// Server copy of apps/web-voice/src/features/team/home/tft-activities.ts; keep the rules in step.
/**
 * The three weekly Time for Team activities, in the order the Home shows them.
 * Each applicable unit owes one report per activity per week; obligations and
 * completion are not computed on the Home.
 */
export type TftActivityId = 'manager-lunch' | 'casual-talk' | 'jumat-bersih';
export type TftActivityTone = 'orange' | 'blue' | 'purple';
export type TftOrganizationLevel = 'Department' | 'Section';

export type TftActivity = {
  id: TftActivityId;
  label: string;
  day: string;
  level: TftOrganizationLevel;
  tone: TftActivityTone;
};

export const TFT_ACTIVITIES: readonly TftActivity[] = [
  {
    id: 'manager-lunch',
    label: 'Manager Lunch with Team',
    day: 'Rabu',
    level: 'Department',
    tone: 'orange',
  },
  {
    id: 'casual-talk',
    label: 'Casual 5 Minute Talk',
    day: 'Kamis',
    level: 'Section',
    tone: 'blue',
  },
  {
    id: 'jumat-bersih',
    label: 'Jum’at Bersih',
    day: 'Jum’at',
    level: 'Department',
    tone: 'purple',
  },
];

export function tftActivity(id: TftActivityId): TftActivity {
  return TFT_ACTIVITIES.find((activity) => activity.id === id)!;
}
