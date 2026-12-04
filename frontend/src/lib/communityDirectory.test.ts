import { describe, expect, it } from 'vitest';
import {
  getCommunitiesForCampus,
  getCommunityCampuses,
  getDefaultCampus,
  type Community,
} from './communityDirectory';

const communities: Community[] = [
  { id: 'miet-1', name: 'Algorithms Club', slug: 'algorithms', college: 'MIET' },
  { id: 'other-1', name: 'Robotics Club', slug: 'robotics', college: 'North Campus' },
  { id: 'legacy-1', name: 'Campus Community', slug: 'campus-community', college: null },
];

describe('community directory', () => {
  it('filters communities by campus without case sensitivity and treats missing campus as MIET', () => {
    expect(getCommunitiesForCampus(communities, 'miet').map(({ id }) => id)).toEqual([
      'miet-1',
      'legacy-1',
    ]);
  });

  it('builds campus options without global scopes and defaults to the preferred campus', () => {
    const campuses = getCommunityCampuses(
      [...communities, { id: 'global', name: 'Global', slug: 'global', college: 'ALL' }],
      'North Campus'
    );

    expect(campuses).toEqual(['MIET', 'North Campus']);
    expect(getDefaultCampus(campuses, 'north campus')).toBe('North Campus');
  });
});
