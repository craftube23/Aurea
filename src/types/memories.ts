import type { CoupleMemberSlot } from './auth';
import type { MediaDateSource } from './media';

export interface CoupleArchiveProfile {
  readonly coupleId: string;
  readonly archiveTitle: string;
  readonly relationshipStartDateIso: string;
  readonly members: readonly {
    readonly userId: string;
    readonly slot: CoupleMemberSlot;
    readonly displayName: string;
  }[];
  readonly preferredTimezone: string;
}

export interface AlbumRecord {
  readonly id: string;
  readonly title: string;
  readonly description: string | null;
  readonly coverMediaId: string | null;
  readonly mediaCount: number;
  readonly startDateIso: string | null;
  readonly endDateIso: string | null;
  readonly createdByUserId: string;
  readonly createdAtIso: string;
}

export interface MilestoneEvent {
  readonly id: string;
  readonly title: string;
  readonly storyMarkdown: string | null;
  readonly eventDateIso: string | null;
  readonly dateSource: MediaDateSource;
  readonly locationLabel: string | null;
  readonly featuredMediaIds: readonly string[];
  readonly createdAtIso: string;
}

export type BucketListStatus = 'dreaming' | 'planned' | 'completed';

export interface BucketListItem {
  readonly id: string;
  readonly title: string;
  readonly notes: string | null;
  readonly category: 'travel' | 'home' | 'adventure' | 'culture' | 'intimate';
  readonly status: BucketListStatus;
  readonly targetYear: number | null;
  readonly completedAtIso: string | null;
  readonly linkedAlbumId: string | null;
  readonly createdByUserId: string;
  readonly createdAtIso: string;
}

export interface SharedCalendarDate {
  readonly id: string;
  readonly title: string;
  readonly month: number;
  readonly day: number;
  readonly year: number | null;
  readonly recurringAnnually: boolean;
  readonly kind: 'anniversary' | 'birthday' | 'milestone' | 'custom';
}
