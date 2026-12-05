import { DEFAULT_COLLEGE } from './collegesHelper';

export type CampusViewer = {
  role?: string | null;
  college?: string | null;
  club_id?: string | null;
} | null | undefined;

export function sameCampus(left?: string | null, right?: string | null): boolean {
  const normalize = (value?: string | null) => (value || DEFAULT_COLLEGE).trim().toUpperCase();
  return normalize(left) === normalize(right);
}

/** Admins see every campus. Students and organizers are limited to their own. */
export function canViewClub(
  viewer: CampusViewer,
  club: { id: string; college?: string | null }
): boolean {
  if (!viewer || viewer.role === 'admin') return true;
  if (viewer.role === 'organizer') return Boolean(viewer.club_id) && viewer.club_id === club.id;
  if (viewer.role === 'student') return sameCampus(viewer.college, club.college);
  return true;
}

/** Students see their campus. Organizers see only events from their own club on that campus. */
export function canViewEvent(
  viewer: CampusViewer,
  event: { college?: string | null; club_id?: string | null }
): boolean {
  if (!viewer || viewer.role === 'admin') return true;
  if (viewer.role === 'student') return sameCampus(viewer.college, event.college);
  if (viewer.role === 'organizer') {
    return sameCampus(viewer.college, event.college) && Boolean(viewer.club_id) && viewer.club_id === event.club_id;
  }
  return true;
}

export function canViewProject(
  viewer: CampusViewer,
  project: { authorCollege?: string | null; author_college?: string | null }
): boolean {
  if (!viewer || viewer.role === 'admin') return true;
  if (viewer.role === 'student' || viewer.role === 'organizer') {
    return sameCampus(viewer.college, project.authorCollege ?? project.author_college);
  }
  return true;
}
