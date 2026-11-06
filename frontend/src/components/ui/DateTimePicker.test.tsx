import { describe, it, expect } from 'vitest';
import {
  toIsoLocal,
  parseLocalInput,
  formatFriendlyDateTime,
  formatFriendlyTime,
} from './DateTimePicker';

describe('DateTimePicker Date Utilities', () => {
  it('formats friendly time correctly with AM/PM', () => {
    expect(formatFriendlyTime(9, 30)).toBe('09:30 AM');
    expect(formatFriendlyTime(14, 45)).toBe('02:45 PM');
    expect(formatFriendlyTime(0, 0)).toBe('12:00 AM');
    expect(formatFriendlyTime(12, 0)).toBe('12:00 PM');
  });

  it('formats friendly date time correctly', () => {
    const formatted = formatFriendlyDateTime('2026-11-06T14:30');
    expect(formatted).toContain('Nov 6, 2026');
    expect(formatted).toContain('02:30 PM');
  });

  it('converts to ISO local string format YYYY-MM-DDTHH:mm', () => {
    const d = new Date(2026, 10, 6, 14, 30); // Nov is month index 10
    const str = toIsoLocal(d);
    expect(str).toBe('2026-11-06T14:30');
  });

  it('parses valid and invalid local input strings gracefully', () => {
    const parsed = parseLocalInput('2026-11-06T14:30');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(10);
    expect(parsed.getDate()).toBe(6);

    const fallback = parseLocalInput(null);
    expect(fallback).toBeInstanceOf(Date);
  });
});

