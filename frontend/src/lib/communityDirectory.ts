export const DEFAULT_CAMPUS = 'MIET';

export type Community = {
  id: string;
  name: string;
  slug: string;
  description?: string | null;
  category?: string | null;
  college?: string | null;
  logo_url?: string | null;
  banner_url?: string | null;
  is_active?: boolean;
};

export function normalizeCampusName(campus?: string | null): string {
  return (campus || DEFAULT_CAMPUS).trim().toUpperCase();
}

export function getCommunityCampuses(
  communities: Community[],
  preferredCampus?: string | null
): string[] {
  const campuses = new Map<string, string>();
  [DEFAULT_CAMPUS, preferredCampus, ...communities.map((community) => community.college)]
    .filter((campus): campus is string => Boolean(campus?.trim()))
    .forEach((campus) => {
      const trimmed = campus.trim();
      const normalized = normalizeCampusName(trimmed);
      if (normalized !== 'ALL' && normalized !== 'ALL CAMPUSES' && !campuses.has(normalized)) {
        campuses.set(normalized, trimmed);
      }
    });

  const miet = campuses.get(DEFAULT_CAMPUS);
  const otherCampuses = [...campuses.entries()]
    .filter(([normalized]) => normalized !== DEFAULT_CAMPUS)
    .map(([, campus]) => campus)
    .sort((a, b) => a.localeCompare(b));

  return miet ? [miet, ...otherCampuses] : otherCampuses;
}

export function getDefaultCampus(campuses: string[], preferredCampus?: string | null): string {
  if (preferredCampus) {
    const preferred = campuses.find(
      (campus) => normalizeCampusName(campus) === normalizeCampusName(preferredCampus)
    );
    if (preferred) return preferred;
  }
  return campuses[0] || DEFAULT_CAMPUS;
}

export function getCommunitiesForCampus(communities: Community[], campus: string): Community[] {
  const targetCampus = normalizeCampusName(campus);
  return communities.filter(
    (community) => normalizeCampusName(community.college) === targetCampus
  );
}
