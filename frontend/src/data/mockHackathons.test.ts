import { describe, it, expect, beforeEach } from 'vitest';
import {
  getMockHackathons,
  getMockHackathonBySlug,
  searchMockStudents,
  getMockRegisteredTeam,
  saveMockRegisteredTeam,
  MOCK_ELIGIBLE_STUDENTS,
} from './mockHackathons';
import type { HackathonTeam } from '@/types/hackathons';

describe('mockHackathons data and utilities', () => {
  beforeEach(() => {
    if (typeof window !== 'undefined') {
      window.localStorage.clear();
    }
  });

  it('provides realistic mock hackathons with required fields', () => {
    const hackathons = getMockHackathons();
    expect(hackathons.length).toBeGreaterThanOrEqual(2);

    const openHack = hackathons.find((h) => h.slug === 'hackcampus-2026');
    expect(openHack).toBeDefined();
    expect(openHack?.title).toBe('HackCampus 2026: AI & Web3 Sprint');
    expect(openHack?.registration_open).toBe(true);
    expect(openHack?.problem_statements?.length).toBeGreaterThanOrEqual(1);
    expect(openHack?.min_team_size).toBeLessThanOrEqual(openHack?.max_team_size ?? 0);
  });

  it('retrieves mock hackathon by slug', () => {
    const item = getMockHackathonBySlug('hackcampus-2026');
    expect(item).not.toBeNull();
    expect(item?.slug).toBe('hackcampus-2026');

    const nonExistent = getMockHackathonBySlug('non-existent-hackathon-xyz');
    expect(nonExistent).toBeNull();
  });

  it('searches mock students by query', () => {
    const results = searchMockStudents('priya');
    expect(results.length).toBeGreaterThan(0);
    expect(results[0].full_name.toLowerCase()).toContain('priya');

    const emailResults = searchMockStudents('miet.ac.in');
    expect(emailResults.length).toBe(MOCK_ELIGIBLE_STUDENTS.length);

    const empty = searchMockStudents('randomnonexistentperson');
    expect(empty).toEqual([]);
  });

  it('persists and loads mock registered team in localStorage', () => {
    const slug = 'hackcampus-2026';
    expect(getMockRegisteredTeam(slug)).toBeNull();

    const sampleTeam: HackathonTeam = {
      id: 'team-test-1',
      hackathon_id: 'mock-hackathon-1',
      name: 'CyberPioneers',
      team_size: 2,
      leader_id: 'leader-123',
      status: 'registered',
      created_at: new Date().toISOString(),
      my_role: 'leader',
      members: [
        {
          role: 'leader',
          email: 'leader@miet.ac.in',
          full_name: 'Lead Developer',
          college: 'MIET',
        },
        {
          role: 'member',
          email: 'priya.patel@miet.ac.in',
          full_name: 'Priya Patel',
          college: 'MIET',
        },
      ],
    };

    saveMockRegisteredTeam(slug, sampleTeam);
    const retrieved = getMockRegisteredTeam(slug);
    expect(retrieved).not.toBeNull();
    expect(retrieved?.name).toBe('CyberPioneers');
    expect(retrieved?.members.length).toBe(2);
  });
});

