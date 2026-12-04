import { z } from 'zod';

export function passwordPolicyError(password: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters.';
  if (password.length > 72) return 'Password must be at most 72 characters.';
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    return 'Password must include a letter and a number.';
  }
  return null;
}

// Zod v4's z.string().uuid() / z.uuid() rejects zero-version UUIDs (e.g. 00000000-0000-0000-...)
// which we use as hardcoded club IDs. Use a lenient regex instead.
const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidSchema = z.string().regex(uuidRegex, 'Invalid UUID');

export const registrationSchema = z.object({
  fullName: z.string().min(2, 'Name must be at least 2 characters').max(100),
  email: z.email('Invalid email address'),
  phone: z.string().regex(/^\d{10,15}$/, 'Phone must be between 10 and 15 digits'),
  college: z.string().min(2, 'College name is required').max(150),
  branch: z.string().min(2, 'Branch is required').max(100),
  year: z.string().min(1, 'Year is required'),
  codingLevel: z.string().optional(),
  preferredLanguage: z.string().optional(),
  reasonToJoin: z.string().max(500, 'Reason must be less than 500 characters').optional(),
  consent: z.boolean().refine((val) => val === true, {
    message: 'You must agree to receive updates',
  }),
});

export const eventSchema = z.object({
  title: z.string().min(5, 'Title must be at least 5 characters').max(200),
  slug: z.string().regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric and hyphens only'),
  short_description: z.string().max(250).nullable().optional(),
  full_description: z.string().nullable().optional(),
  event_type: z.enum(['workshop', 'coding_session', 'orientation', 'challenge', 'webinar']),
  mode: z.enum(['online', 'offline', 'hybrid']),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid date format'),
  start_time: z.string(),
  end_time: z.string(),
  meeting_link: z.url().or(z.literal('')).nullable().optional(),
  registration_deadline: z.string().nullable().optional(),
  banner_url: z.url().or(z.literal('')).nullable().optional(),
  photos: z.array(z.string()).optional().default([]),
  videos: z.array(z.string()).optional().default([]),
  photos_zip_url: z.string().url().or(z.literal('')).nullable().optional(),
  club_id: uuidSchema.nullable().optional(),
  college: z.string().optional().default('MIET'),
  status: z.enum(['draft', 'published', 'completed', 'cancelled']),
}).refine((data) => data.end_time > data.start_time, {
  message: 'End time must be after start time',
  path: ['end_time'],
});

export const clubSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters').max(100),
  slug: z.string().regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric and hyphens only'),
  description: z.string().max(1000).nullable().optional(),
  category: z.string().max(50).default('Technical'),
  logo_url: z.string().url().or(z.literal('')).nullable().optional(),
  banner_url: z.string().url().or(z.literal('')).nullable().optional(),
  is_active: z.boolean().default(true),
});

export const announcementSchema = z.object({
  title: z.string().min(3, 'Title is too short').max(150),
  message: z.string().min(10, 'Message must be at least 10 characters'),
  event_id: uuidSchema.nullable().optional(),
  is_active: z.boolean().default(true),
  publish_date: z.string(),
});

export const communityLinkSchema = z.object({
  platform: z.string().min(2, 'Platform name is required').max(50),
  url: z.url('Invalid URL format'),
  is_active: z.boolean().default(true),
});

export const resourceSchema = z.object({
  title: z.string().min(3, 'Title is too short').max(150),
  description: z.string().max(500).optional().nullable(),
  link: z.url('Invalid URL format'),
  category: z.string().min(2, 'Category is required').max(50),
  college: z.string().optional().default('MIET'),
  event_id: uuidSchema.nullable().optional(),
  is_active: z.boolean().default(true),
});

export const competitionSchema = z.object({
  title: z.string().min(3, 'Title is too short').max(150),
  subtitle: z.string().max(250).optional().nullable(),
  platform: z.string().min(2, 'Platform is required').max(100),
  platform_url: z.url('Invalid URL format'),
  type: z.string().min(2, 'Type is required').max(50).default('hackathon'),
  difficulty: z.string().max(50).default('All Levels'),
  prize_pool: z.string().max(150).optional().nullable(),
  team_size: z.string().max(100).optional().nullable(),
  mode: z.string().max(50).default('Online'),
  status: z.string().max(50).default('Upcoming'),
  college: z.string().optional().default('MIET'),
  start_date: z.string().optional().nullable(),
  deadline_date: z.string().min(2, 'Deadline display date is required').max(100),
  target_date: z.string().min(5, 'Target date is required'),
  concluded_date: z.string().max(100).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  tags: z.array(z.string()).default([]),
  banner_gradient: z.string().max(150).optional().nullable(),
  perks: z.array(z.string()).default([]),
  eligibility: z.string().max(500).optional().nullable(),
  timeline: z.array(z.any()).default([]),
  prep_kit: z.array(z.any()).default([]),
  checklist: z.array(z.string()).default([]),
  featured: z.boolean().default(false),
  is_active: z.boolean().default(true),
});

export const noteFolderSchema = z.object({
  name: z.string().min(1, 'Folder name is required').max(100),
  subject_code: z.string().min(2, 'Subject code is required').max(50),
  parent_id: uuidSchema.optional().nullable(),
  college: z.string().optional().default('MIET'),
  color: z.string().max(30).default('blue').optional().nullable(),
});

export const noteSchema = z.object({
  title: z.string().min(3, 'Title is too short').max(200),
  code: z.string().min(2, 'Subject code is required').max(50),
  subject: z.string().max(150).optional().nullable(),
  year: z.enum(['1st-year', '2nd-year', '3rd-year', '4th-year']).default('1st-year'),
  semester: z.string().min(2, 'Semester is required').max(50).default('sem-1'),
  branch: z.string().max(100).default('All Branches'),
  description: z.string().max(2000).optional().nullable(),
  pdf_url: z.url('Invalid PDF URL format'),
  file_size: z.string().max(50).optional().nullable(),
  page_count: z.number().int().min(1).optional().nullable(),
  author: z.string().max(100).optional().nullable(),
  college: z.string().optional().default('MIET'),
  tags: z.array(z.string()).default([]),
  topics: z.array(z.any()).default([]),
  highlights: z.array(z.string()).default([]),
  folder_id: uuidSchema.optional().nullable(),
  folder_name: z.string().max(100).optional().nullable(),
  is_active: z.boolean().default(true),
});

export const hackathonSchema = z.object({
  title: z.string().min(5, 'Title must be at least 5 characters').max(200),
  slug: z.string().regex(/^[a-z0-9-]+$/, 'Slug must be lowercase alphanumeric and hyphens only'),
  short_description: z.string().max(300).nullable().optional(),
  full_description: z.string().max(8000).nullable().optional(),
  college: z.string().min(2).max(200).optional().default('MIET'),
  club_id: uuidSchema.nullable().optional(),
  mode: z.enum(['online', 'offline', 'hybrid']).default('offline'),
  min_team_size: z.number().int().min(1).max(10).default(1),
  max_team_size: z.number().int().min(1).max(10).default(4),
  registration_opens_at: z.string().nullable().optional(),
  registration_deadline: z.string().nullable().optional(),
  starts_at: z.string().min(5, 'Start time is required'),
  ends_at: z.string().min(5, 'End time is required'),
  ps_release_at: z.string().nullable().optional(),
  banner_url: z.url().or(z.literal('')).nullable().optional(),
  venue: z.string().max(250).nullable().optional(),
  prize_pool: z.string().max(200).nullable().optional(),
  rules: z.string().max(8000).nullable().optional(),
  status: z.enum(['draft', 'published', 'closed', 'completed', 'cancelled']).default('draft'),
}).refine((data) => data.min_team_size <= data.max_team_size, {
  message: 'Minimum team size cannot be greater than maximum team size',
  path: ['min_team_size'],
}).refine((data) => new Date(data.ends_at) > new Date(data.starts_at), {
  message: 'End time must be after start time',
  path: ['ends_at'],
});

export const studentUpdateSchema = z.object({
  full_name: z.string().min(2, 'Name must be at least 2 characters').max(100).optional(),
  college: z.string().max(150).optional().nullable(),
  branch: z.string().max(100).optional().nullable(),
  year: z.string().max(20).optional().nullable(),
  role: z.enum(['student', 'admin', 'organizer']).optional(),
});

export const batchNotesSchema = z.object({
  code: z.string().min(2).max(50),
  subject: z.string().max(150).optional().nullable(),
  year: z.enum(['1st-year', '2nd-year', '3rd-year', '4th-year']).default('1st-year'),
  semester: z.string().min(2).max(50).default('sem-1'),
  branch: z.string().max(100).default('All Branches'),
  college: z.string().optional().default('MIET'),
  folder_id: uuidSchema.optional().nullable(),
  folder_name: z.string().max(100).optional().nullable(),
  files: z.array(
    z.object({
      title: z.string().min(1).max(200),
      pdf_url: z.url(),
      file_size: z.string().optional().nullable(),
      page_count: z.number().int().optional().nullable(),
    })
  ).min(1, 'At least one file is required'),
});
