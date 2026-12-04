export interface FormatBytesOptions {
  readonly decimals?: number;
  readonly unitSystem?: 'standard' | 'iec';
}

const STANDARD_UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB'] as const;
const IEC_UNITS = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'] as const;
const BINARY_STEP = 1024;
const MS_PER_UTC_DAY = 86_400_000;
const ISO_CALENDAR_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:$|T|\s)/;

/**
 * Formatea una cantidad de bytes en base binaria (1024) con precisión legible para UI editorial.
 */
export function formatBytes(bytes: number, options: FormatBytesOptions = {}): string {
  if (!Number.isFinite(bytes)) {
    throw new RangeError(`Invalid "bytes": expected finite number, received ${bytes}`);
  }

  if (bytes === 0) {
    return '0 B';
  }

  const decimals = Math.max(0, Math.min(6, Math.trunc(options.decimals ?? 2)));
  const units = options.unitSystem === 'iec' ? IEC_UNITS : STANDARD_UNITS;
  const sign = bytes < 0 ? '-' : '';
  const absBytes = Math.abs(bytes);

  if (absBytes < BINARY_STEP) {
    return `${sign}${Math.round(absBytes)} B`;
  }

  const exponent = Math.min(
    units.length - 1,
    Math.floor(Math.log(absBytes) / Math.log(BINARY_STEP)),
  );
  const scaled = absBytes / BINARY_STEP ** exponent;
  const formattedNumber = Number.parseFloat(scaled.toFixed(decimals)).toString();

  return `${sign}${formattedNumber} ${units[exponent]}`;
}

function toUtcMidnightMs(input: string | Date): number {
  if (input instanceof Date) {
    if (Number.isNaN(input.getTime())) {
      throw new RangeError('Invalid Date instance passed to calculateDaysTogether');
    }
    return Date.UTC(input.getUTCFullYear(), input.getUTCMonth(), input.getUTCDate());
  }

  const trimmed = input.trim();
  const calendarMatch = ISO_CALENDAR_DATE_PATTERN.exec(trimmed);
  if (calendarMatch) {
    const year = Number(calendarMatch[1]);
    const monthIndex = Number(calendarMatch[2]) - 1;
    const day = Number(calendarMatch[3]);
    const utcMs = Date.UTC(year, monthIndex, day);
    const checkDate = new Date(utcMs);

    if (
      checkDate.getUTCFullYear() !== year ||
      checkDate.getUTCMonth() !== monthIndex ||
      checkDate.getUTCDate() !== day
    ) {
      throw new RangeError(`Invalid calendar date "${input}" passed to calculateDaysTogether`);
    }

    return utcMs;
  }

  const parsedMs = Date.parse(trimmed);
  if (Number.isNaN(parsedMs)) {
    throw new RangeError(`Unparseable date "${input}" passed to calculateDaysTogether`);
  }

  const dateObj = new Date(parsedMs);
  return Date.UTC(dateObj.getUTCFullYear(), dateObj.getUTCMonth(), dateObj.getUTCDate());
}

/**
 * Calcula los días calendario transcurridos juntos desde `startDate` hasta `referenceDate`
 * usando medianoche UTC pura para evitar errores de ±1 día por huso horario o cambios DST.
 */
export function calculateDaysTogether(
  startDate: string | Date,
  referenceDate: string | Date = new Date(),
): number {
  const startUtcMs = toUtcMidnightMs(startDate);
  const refUtcMs = toUtcMidnightMs(referenceDate);

  if (refUtcMs <= startUtcMs) {
    return 0;
  }

  return Math.floor((refUtcMs - startUtcMs) / MS_PER_UTC_DAY);
}
