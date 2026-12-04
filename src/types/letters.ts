export type LetterStatus = 'draft' | 'sealed' | 'cancelled' | 'unlocked';

export interface LetterAttachmentRef {
  readonly id: string;
  readonly mediaId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly sha256: string;
}

/**
 * Contrato de Carta / Dedicatoria con cápsula de tiempo:
 * - `draft`: cuerpo y adjuntos editables por la persona autora.
 * - `sealed`: cuerpo y adjuntos bloqueados en servidor hasta `unlockAtIso`; permite cancelación.
 * - `cancelled`: cancelada antes o después del sellado; inmutable.
 * - `unlocked`: fecha `unlockAtIso` alcanzada; lectura habilitada sin edición retroactiva.
 */
export interface LetterRecord {
  readonly id: string;
  readonly authorUserId: string;
  readonly recipientUserId: string;
  readonly title: string;
  readonly bodyMarkdown: string | null;
  readonly attachments: readonly LetterAttachmentRef[];
  readonly status: LetterStatus;
  readonly unlockAtIso: string | null;
  readonly sealedAtIso: string | null;
  readonly cancelledAtIso: string | null;
  readonly unlockedAtIso: string | null;
  readonly createdAtIso: string;
  readonly updatedAtIso: string;
}

export interface LetterPermissions {
  readonly canEditBody: boolean;
  readonly canModifyAttachments: boolean;
  readonly canSeal: boolean;
  readonly canCancel: boolean;
  readonly canReadContent: boolean;
}
