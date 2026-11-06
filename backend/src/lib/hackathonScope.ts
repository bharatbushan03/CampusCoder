export function collegeMatchesHackathon(
  hackathonCollege: string | null | undefined,
  studentCollege: string | null | undefined
): boolean {
  const student = (studentCollege || '').trim();
  if (!student) return false;
  const raw = (hackathonCollege || '').trim();
  if (!raw) return true;
  const upper = raw.toUpperCase();
  if (upper === 'ALL' || upper === 'ALL CAMPUSES' || upper === 'ALL_CAMPUSES') {
    return true;
  }
  const list = raw.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean);
  return list.includes(student.toUpperCase());
}

export function organizerCanAccessHackathon(
  hackathonCollege: string | null | undefined,
  organizerCollege: string | null | undefined,
  isGlobalAdmin: boolean
): boolean {
  if (isGlobalAdmin) return true;
  const org = (organizerCollege || '').trim();
  if (!org) return false;
  return collegeMatchesHackathon(hackathonCollege, org)
    || collegeMatchesHackathon(org, hackathonCollege);
}

export function isPsReleased(psReleaseAt: string | null | undefined, now = new Date()): boolean {
  if (!psReleaseAt) return false;
  const t = new Date(psReleaseAt);
  if (Number.isNaN(t.getTime())) return false;
  return t.getTime() <= now.getTime();
}

export function isRegistrationOpen(
  hackathon: {
    status: string;
    registration_opens_at?: string | null;
    registration_deadline?: string | null;
    ends_at?: string | null;
  },
  now = new Date()
): boolean {
  if (hackathon.status !== 'published') return false;
  if (hackathon.registration_opens_at && new Date(hackathon.registration_opens_at) > now) {
    return false;
  }
  if (hackathon.registration_deadline && new Date(hackathon.registration_deadline) < now) {
    return false;
  }
  if (hackathon.ends_at && new Date(hackathon.ends_at) < now) {
    return false;
  }
  return true;
}

export function profileIsComplete(profile: {
  full_name?: string | null;
  email?: string | null;
  college?: string | null;
}): { ok: true } | { ok: false; error: string } {
  const name = (profile.full_name || '').trim();
  const email = (profile.email || '').trim().toLowerCase();
  const college = (profile.college || '').trim();
  if (name.length < 2) {
    return { ok: false, error: 'This CampusCoder account is missing a valid name. Update the profile first.' };
  }
  if (!email || !email.includes('@')) {
    return { ok: false, error: 'This CampusCoder account does not have a valid email address.' };
  }
  if (college.length < 2) {
    return { ok: false, error: 'This CampusCoder account is missing an organization / campus.' };
  }
  return { ok: true };
}
