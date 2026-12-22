import { describe, expect, it } from 'vitest';
import {
  clamp,
  fileSafeName,
  formatBytes,
  nextUniqueFileName,
  slugifyBatchName,
  todayStamp,
} from '@/lib/certificates/format';

describe('formatBytes', () => {
  it('returns "0 B" for zero, negative, NaN, and non-finite inputs', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(-5)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
    expect(formatBytes(Number.POSITIVE_INFINITY)).toBe('0 B');
    expect(formatBytes(Number.NEGATIVE_INFINITY)).toBe('0 B');
  });

  it('formats byte counts without decimals', () => {
    expect(formatBytes(1)).toBe('1 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1023)).toBe('1023 B');
  });

  it('formats KB and MB with one decimal below 10 and rounded integers at or above 10', () => {
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10 * 1024)).toBe('10 KB');
    expect(formatBytes(2.5 * 1024 * 1024)).toBe('2.5 MB');
    expect(formatBytes(12.6 * 1024 * 1024)).toBe('13 MB');
  });

  it('formats GB values cleanly', () => {
    expect(formatBytes(1.5 * 1024 * 1024 * 1024)).toBe('1.5 GB');
    expect(formatBytes(15 * 1024 * 1024 * 1024)).toBe('15 GB');
  });
});

describe('clamp', () => {
  it('bounds numbers to the inclusive range [min, max]', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(14, 0, 10)).toBe(10);
    expect(clamp(0, 0, 10)).toBe(0);
    expect(clamp(10, 0, 10)).toBe(10);
  });
});

describe('fileSafeName', () => {
  it('strips filesystem-reserved characters and collapses whitespace', () => {
    expect(fileSafeName('Ada<:>/"\\|?*   Lovelace')).toBe('Ada Lovelace');
  });

  it('removes ASCII control characters', () => {
    expect(fileSafeName('Grace\u0000\u0007\n\tHopper\u007F')).toBe('Grace Hopper');
  });

  it('normalizes and removes diacritics', () => {
    expect(fileSafeName('José   Álvarez-Peña')).toBe('Jose Alvarez-Pena');
    expect(fileSafeName('Renée')).toBe('Renee');
  });

  it('trims leading spaces and trailing dots or spaces', () => {
    expect(fileSafeName('   Dr. Alan Turing...   ')).toBe('Dr. Alan Turing');
    expect(fileSafeName('name. . .')).toBe('name');
  });

  it('falls back to "certificate" when input is empty or contains only removed characters', () => {
    expect(fileSafeName('')).toBe('certificate');
    expect(fileSafeName('   ')).toBe('certificate');
    expect(fileSafeName('<>:"/\\|?*...')).toBe('certificate');
    expect(fileSafeName('\u0000\u001F')).toBe('certificate');
  });

  it('truncates names longer than 80 characters and cleans trailing dots or spaces', () => {
    const longName = `${'A'.repeat(79)}. ${'B'.repeat(20)}`;
    const result = fileSafeName(longName);
    expect(result.length).toBeLessThanOrEqual(80);
    expect(result).toBe('A'.repeat(79));

    const exactOver = 'X'.repeat(105);
    expect(fileSafeName(exactOver)).toBe('X'.repeat(80));
  });
});

describe('nextUniqueFileName', () => {
  it('deduplicates repeated names case-insensitively with numeric suffixes', () => {
    const seen = new Map<string, number>();
    expect(nextUniqueFileName('Priya Sharma', seen)).toBe('Priya Sharma');
    expect(nextUniqueFileName('priya sharma', seen)).toBe('priya sharma-2');
    expect(nextUniqueFileName('PRIYA  SHARMA', seen)).toBe('PRIYA SHARMA-3');
  });

  it('sanitizes names before checking uniqueness', () => {
    const seen = new Map<string, number>();
    expect(nextUniqueFileName('Rohan/Verma', seen)).toBe('Rohan Verma');
    expect(nextUniqueFileName('Rohan Verma', seen)).toBe('Rohan Verma-2');
    expect(nextUniqueFileName('???', seen)).toBe('certificate');
    expect(nextUniqueFileName('', seen)).toBe('certificate-2');
  });

  it('prevents collisions when a roster contains a literal numbered suffix', () => {
    const seen = new Map<string, number>();
    const results = [
      nextUniqueFileName('Aarav Mehta', seen),
      nextUniqueFileName('Aarav Mehta', seen),
      nextUniqueFileName('Aarav Mehta-2', seen),
    ];
    expect(new Set(results).size).toBe(3);
    expect(results).toEqual(['Aarav Mehta', 'Aarav Mehta-2', 'Aarav Mehta-2-2']);

    const reverseSeen = new Map<string, number>();
    const reverseResults = [
      nextUniqueFileName('Aarav Mehta', reverseSeen),
      nextUniqueFileName('Aarav Mehta-2', reverseSeen),
      nextUniqueFileName('Aarav Mehta', reverseSeen),
    ];
    expect(new Set(reverseResults).size).toBe(3);
    expect(reverseResults).toEqual(['Aarav Mehta', 'Aarav Mehta-2', 'Aarav Mehta-3']);
  });
});

describe('slugifyBatchName', () => {
  it('produces a clean lowercase hyphenated slug', () => {
    expect(slugifyBatchName('AWS Cloud Day: Pune 2026!')).toBe('aws-cloud-day-pune-2026');
    expect(slugifyBatchName('Café & Builders — Cohort #3')).toBe('cafe-builders-cohort-3');
  });

  it('falls back to "batch" when nothing alphanumeric remains', () => {
    expect(slugifyBatchName('')).toBe('batch');
    expect(slugifyBatchName('!!! --- ???')).toBe('batch');
  });
});

describe('todayStamp', () => {
  it('formats a local Date as YYYY-MM-DD with zero padding', () => {
    expect(todayStamp(new Date(2026, 0, 5))).toBe('2026-01-05');
    expect(todayStamp(new Date(2026, 11, 22))).toBe('2026-12-22');
  });

  it('returns a YYYY-MM-DD string when called with no arguments', () => {
    expect(todayStamp()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
