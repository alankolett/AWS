const BYTE_UNITS = ['B', 'KB', 'MB', 'GB'] as const;
const MAX_SAFE_FILE_NAME_LENGTH = 80;
const CONTROL_CHARS_PATTERN = /[\u0000-\u001F\u007F]/g;
const COMBINING_MARKS_PATTERN = /[\u0300-\u036F]/g;
const RESERVED_FILENAME_CHARS_PATTERN = /[<>:"/\\|?*]/g;

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return '0 B';
  }

  let value = bytes;
  let unitIndex = 0;

  while (value >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    value /= 1024;
    unitIndex += 1;
  }

  const formatted =
    unitIndex === 0
      ? String(Math.round(value))
      : value < 10
        ? value.toFixed(1)
        : String(Math.round(value));

  return `${formatted} ${BYTE_UNITS[unitIndex]}`;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function stripDiacritics(value: string): string {
  return value.normalize('NFKD').replace(COMBINING_MARKS_PATTERN, '');
}

export function fileSafeName(value: string): string {
  const cleaned = stripDiacritics(value)
    .replace(CONTROL_CHARS_PATTERN, ' ')
    .replace(RESERVED_FILENAME_CHARS_PATTERN, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/g, '');

  const truncated = cleaned
    .slice(0, MAX_SAFE_FILE_NAME_LENGTH)
    .replace(/[. ]+$/g, '');

  return truncated.length > 0 ? truncated : 'certificate';
}

export function nextUniqueFileName(name: string, seen: Map<string, number>): string {
  const base = fileSafeName(name);
  const key = base.toLowerCase();

  if (!seen.has(key)) {
    seen.set(key, 1);
    return base;
  }

  let suffix = seen.get(key)! + 1;
  let candidate = `${base}-${suffix}`;
  let candidateKey = candidate.toLowerCase();

  while (seen.has(candidateKey)) {
    suffix += 1;
    candidate = `${base}-${suffix}`;
    candidateKey = candidate.toLowerCase();
  }

  seen.set(key, suffix);
  seen.set(candidateKey, 1);
  return candidate;
}

export function slugifyBatchName(value: string): string {
  const slug = stripDiacritics(value)
    .toLowerCase()
    .replace(CONTROL_CHARS_PATTERN, ' ')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return slug.length > 0 ? slug : 'batch';
}

export function todayStamp(date: Date = new Date()): string {
  const year = String(date.getFullYear());
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return `${year}-${month}-${day}`;
}
