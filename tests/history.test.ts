import { describe, expect, it, vi } from 'vitest';

vi.mock('@react-native-async-storage/async-storage', () => ({ default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} } }));

const { groupHistory, groupOf } = await import('../src/state/history');

const DAY = 86_400_000;
const now = Date.UTC(2026, 10, 4, 12);

describe('recent groups', () => {
  it('splits at 7 days and about six months', () => {
    expect(groupOf(now - 1000, now)).toBe('week');
    expect(groupOf(now - 6.9 * DAY, now)).toBe('week');
    expect(groupOf(now - 7 * DAY, now)).toBe('months');
    expect(groupOf(now - 181 * DAY, now)).toBe('months');
    expect(groupOf(now - 400 * DAY, now)).toBe('longAgo');
  });

  it('keeps group order and newest first, and skips empty groups', () => {
    const e = (id: string, ageDays: number) => ({ id, name: id, size: 1, direction: 'sent' as const, at: now - ageDays * DAY });
    const groups = groupHistory([e('old', 500), e('b', 2), e('a', 1)], now);
    expect(groups.map((g) => g.group)).toEqual(['week', 'longAgo']);
    expect(groups[0].entries.map((x) => x.id)).toEqual(['a', 'b']);
  });
});

const { filterHistory, kindOf, sortHistory, fullDate } = await import('../src/state/history');

describe('recent sort and filter', () => {
  const at = Date.UTC(2026, 10, 4, 12);
  const e = (name: string, size: number, ageMin: number, mime?: string) => ({ id: name, name, size, direction: 'received' as const, at: at - ageMin * 60_000, mime });
  const list = [e('b report.docx', 300, 5), e('a scan.pdf', 100, 1), e('Photo 10.jpg', 900, 3), e('Photo 9.jpg', 50, 2), e('budget.xlsx', 10, 9), e('deck.pptx', 20, 8), e('notes', 5, 7, 'application/pdf'), e('x.bin', 1, 4)];

  it('sorts A to Z, case-insensitive with numbers in order', () => {
    expect(sortHistory(list, 'name').map((x) => x.name)).toEqual(['a scan.pdf', 'b report.docx', 'budget.xlsx', 'deck.pptx', 'notes', 'Photo 9.jpg', 'Photo 10.jpg', 'x.bin']);
  });

  it('sorts by size, largest first, and by date, newest first', () => {
    expect(sortHistory(list, 'size')[0].name).toBe('Photo 10.jpg');
    expect(sortHistory(list, 'date')[0].name).toBe('a scan.pdf');
  });

  it('classifies by extension, then mime', () => {
    expect(kindOf({ name: 'notes', mime: 'application/pdf' })).toBe('pdf');
    expect(kindOf({ name: 'old.doc' })).toBe('word');
    expect(kindOf({ name: 'x.bin' })).toBe('other');
    expect(filterHistory(list, 'image').map((x) => x.name)).toEqual(['Photo 10.jpg', 'Photo 9.jpg']);
    expect(filterHistory(list, 'excel').map((x) => x.name)).toEqual(['budget.xlsx']);
    expect(filterHistory(list, 'powerpoint').map((x) => x.name)).toEqual(['deck.pptx']);
    expect(filterHistory(list, 'all')).toHaveLength(list.length);
  });

  it('writes the full date', () => {
    expect(fullDate(new Date(2026, 10, 26, 9, 5).getTime())).toBe('26 Nov 2026, 09:05');
  });
});
