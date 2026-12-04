import type { ProviderId } from './storage';

/**
 * Origen verídico de la fecha del recuerdo.
 * REGLA ESTRICTA: Si `dateSource === 'unknown'`, `takenAtIso` DEBE permanecer `null`.
 * Jamás sustituir silenciosamente una fecha desconocida por `uploadedAtIso`.
 */
export type MediaDateSource = 'exif' | 'manual' | 'unknown';

export type MediaKind = 'photo' | 'video' | 'collage' | 'audio';

export type MediaVariantRole = 'original' | 'thumb_webp' | 'preview_webp';

export interface MediaGpsCoordinates {
  readonly latitude: number;
  readonly longitude: number;
  readonly altitudeMeters: number | null;
  readonly source: 'exif' | 'manual';
}

export interface MediaVariantRef {
  readonly role: MediaVariantRole;
  readonly providerId: ProviderId;
  readonly objectKey: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly width: number | null;
  readonly height: number | null;
}

export interface MediaItem {
  readonly id: string;
  readonly ownerUserId: string;
  readonly kind: MediaKind;
  readonly title: string;
  readonly caption: string | null;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly durationSeconds: number | null;
  readonly takenAtIso: string | null;
  readonly dateSource: MediaDateSource;
  readonly uploadedAtIso: string;
  readonly gps: MediaGpsCoordinates | null;
  readonly variants: readonly MediaVariantRef[];
  readonly albumIds: readonly string[];
  readonly isFavorite: boolean;
}
