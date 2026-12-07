/**
 * Pure display helpers for SEAT LIVE seat maps, mobile guidance, and roster filtering.
 */

export interface NameLines {
  primary: string;
  secondary: string | null;
}

/**
 * Splits a Japanese/full student name into 1 or 2 crisp lines so large seat tiles
 * can render surnames and given names at maximum legibility without ellipsis truncation.
 */
export function splitStudentName(rawName: string | null | undefined): NameLines {
  const cleaned = (rawName ?? '').trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    return { primary: '', secondary: null };
  }

  // Split on standard space or ideographic space (already normalized above)
  const parts = cleaned.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    return {
      primary: parts[0],
      secondary: parts.slice(1).join(' '),
    };
  }

  // Single continuous token (e.g., "佐々木陽葵" with 4-6 chars): keep intact if <= 4 chars,
  // or split nicely in the middle if 5+ chars so it never overflows a narrow 6-col tile.
  if (cleaned.length >= 5) {
    const mid = Math.ceil(cleaned.length / 2);
    return {
      primary: cleaned.slice(0, mid),
      secondary: cleaned.slice(mid),
    };
  }

  return { primary: cleaned, secondary: null };
}

/**
 * Formats a human-friendly classroom seat position (from student view facing blackboard).
 */
export function formatSeatPosition(row: number, column: number): string {
  return `左から${column + 1}列目・前から${row + 1}番目`;
}

export interface FilterableRosterEntry {
  studentId: string;
  studentNumber: number;
  displayName: string;
}

/**
 * Filters a present-only student roster by attendance number or partial name match
 * (supports half-width and full-width digits and whitespace-insensitive name queries).
 */
export function filterRosterEntries<T extends FilterableRosterEntry>(
  entries: T[],
  rawQuery: string,
): T[] {
  const normalized = rawQuery
    .trim()
    .replace(/[０-９]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xfee0))
    .replace(/\s+/g, '')
    .toLowerCase();

  if (!normalized) return entries;

  return entries.filter((entry) => {
    const numStr = String(entry.studentNumber);
    const compactName = entry.displayName.replace(/\s+/g, '').toLowerCase();
    return numStr.includes(normalized) || compactName.includes(normalized);
  });
}
