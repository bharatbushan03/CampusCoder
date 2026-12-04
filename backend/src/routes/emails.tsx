import React from 'react';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { requireAuth, requireRole, type AuthedRequest } from '../middleware/auth';
import { createAdminClient } from '../utils/supabase/admin';
import { sendAppEmail, getAdminEmail } from '../lib/email';
import { MeetingLinkEmail } from '../components/emails/MeetingLinkAnnouncement';
import { BroadcastEmail } from '../components/emails/BroadcastEmail';
import { formatEventDate, formatEventTime } from '../lib/eventSchedule';
import type { Database } from '../types/database.types';
import { backgroundQueue } from '../lib/queue';

const router = Router();

router.use(requireAuth, requireRole('admin', 'organizer'));

type MeetingRecipient = Pick<Database['public']['Tables']['registrations']['Row'], 'email' | 'full_name'>;

const broadcastSchema = z.object({
  subject: z.string().min(3, 'Subject must be at least 3 characters').max(200),
  message: z.string().min(5, 'Message must be at least 5 characters').max(10000),
  actionUrl: z.string().url('Invalid action URL').optional().or(z.literal('')),
  actionText: z.string().max(50).optional().or(z.literal('')),
});

async function getOrganizerEmails(supabase: any, college?: string | null): Promise<string[]> {
  try {
    const { data: orgs } = await supabase
      .from('profiles')
      .select('email, role, college')
      .in('role', ['admin', 'organizer']);

    const normCollege = (college || '').trim().toUpperCase();
    const matched = (orgs || []).filter((p: any) => {
      if (!p.email) return false;
      if (p.role === 'admin') return true;
      if (!normCollege || normCollege === 'ALL') return true;
      return (p.college || '').trim().toUpperCase() === normCollege;
    });

    const list = matched.map((p: any) => p.email.trim().toLowerCase());
    const adminEmail = getAdminEmail();
    if (adminEmail && adminEmail.includes('@')) {
      list.push(adminEmail.trim().toLowerCase());
    }
    return Array.from(new Set(list));
  } catch (err) {
    console.warn('[Emails] Failed to query organizer emails:', err);
    const adminEmail = getAdminEmail();
    return adminEmail ? [adminEmail.trim().toLowerCase()] : [];
  }
}

// GET preview of email recipients for an event broadcast
router.get('/broadcast-recipients/:eventId', async (req: Request, res: Response) => {
  try {
    const authedReq = req as AuthedRequest;
    const caller = authedReq.profile;
    const { eventId } = req.params;
    const supabase = createAdminClient();

    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .single();

    if (eventError || !event) {
      return res.status(404).json({ ok: false, error: 'Event not found' });
    }

    if (caller?.role !== 'admin') {
      const callerCollege = (caller?.college || '').trim().toUpperCase();
      const eventCollege = (event.college || '').trim().toUpperCase();
      if (!callerCollege || (callerCollege !== eventCollege && eventCollege !== 'ALL')) {
        return res.status(403).json({
          ok: false,
          error: 'Forbidden: Organizers can only inspect events within their own college.',
        });
      }
    }

    const { data: registrations } = await supabase
      .from('registrations')
      .select('email, full_name')
      .eq('event_id', eventId);

    const participantEmails = Array.from(
      new Set((registrations || []).map((r) => r.email?.trim().toLowerCase()).filter(Boolean))
    ) as string[];

    const organizerEmails = await getOrganizerEmails(supabase, event.college);

    return res.json({
      ok: true,
      eventTitle: event.title,
      eventCollege: event.college,
      toCount: participantEmails.length,
      ccCount: organizerEmails.length,
      toRecipients: participantEmails,
      ccRecipients: organizerEmails,
      participants: (registrations || []).map((r) => ({
        email: r.email,
        full_name: r.full_name || 'Participant',
      })),
    });
  } catch (error: any) {
    console.error('Failed to get broadcast recipients:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Failed to get recipients' });
  }
});

// POST send broadcast email to all participants (TO) with all organizers (CC)
router.post('/broadcast/:eventId', async (req: Request, res: Response) => {
  try {
    const authedReq = req as AuthedRequest;
    const caller = authedReq.profile;
    const { eventId } = req.params;

    const parsed = broadcastSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ ok: false, error: parsed.error.issues[0].message });
    }

    const supabase = createAdminClient();
    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .single();

    if (eventError || !event) {
      return res.status(404).json({ ok: false, error: 'Event not found' });
    }

    if (caller?.role !== 'admin') {
      const callerCollege = (caller?.college || '').trim().toUpperCase();
      const eventCollege = (event.college || '').trim().toUpperCase();
      if (!callerCollege || (callerCollege !== eventCollege && eventCollege !== 'ALL')) {
        return res.status(403).json({
          ok: false,
          error: 'Forbidden: Organizers can only broadcast for events within their own college.',
        });
      }
    }

    const { data: registrations } = await supabase
      .from('registrations')
      .select('email, full_name')
      .eq('event_id', eventId);

    const participantEmails = Array.from(
      new Set((registrations || []).map((r) => r.email?.trim().toLowerCase()).filter(Boolean))
    ) as string[];

    if (participantEmails.length === 0) {
      return res.status(400).json({ ok: false, error: 'No registered participants found for this event.' });
    }

    const organizerEmails = await getOrganizerEmails(supabase, event.college);

    const emailResult = await sendAppEmail({
      to: participantEmails,
      cc: organizerEmails.length > 0 ? organizerEmails : undefined,
      subject: `[${event.title}] ${parsed.data.subject}`,
      react: (
        <BroadcastEmail
          badgeTitle="Event Announcement"
          title={parsed.data.subject}
          recipientTypeLabel="Event Participant"
          message={parsed.data.message}
          actionUrl={parsed.data.actionUrl || undefined}
          actionText={parsed.data.actionText || 'View Event'}
          college={event.college || undefined}
        />
      ),
      plainText: `${parsed.data.subject}\n\n${parsed.data.message}${
        parsed.data.actionUrl ? `\n\nLink: ${parsed.data.actionUrl}` : ''
      }`,
    });

    return res.json({
      ok: true,
      success: emailResult.success,
      toCount: participantEmails.length,
      ccCount: organizerEmails.length,
      toRecipients: participantEmails,
      ccRecipients: organizerEmails,
    });
  } catch (error: any) {
    console.error('Failed to send broadcast email:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Failed to send broadcast email' });
  }
});

router.post('/meeting-link/:eventId', async (req: Request, res: Response) => {
  try {
    const authedReq = req as AuthedRequest;
    const caller = authedReq.profile;
    const { eventId } = req.params;
    const force = Boolean(req.body.force) || false;
    const supabase = createAdminClient();

    const { data: event, error: eventError } = await supabase
      .from('events')
      .select('*')
      .eq('id', eventId)
      .single();

    if (eventError || !event) {
      return res.status(404).json({ ok: false, error: 'Event not found' });
    }

    // Role scoping: Non-admin organizers can ONLY broadcast for events belonging to their college
    if (caller?.role !== 'admin') {
      const callerCollege = (caller?.college || '').trim().toUpperCase();
      const eventCollege = (event.college || '').trim().toUpperCase();
      if (!callerCollege || callerCollege !== eventCollege) {
        return res.status(403).json({
          ok: false,
          error: 'Forbidden: Organizers can only broadcast meeting links for events within their own college.',
        });
      }
    }

    if (!event.meeting_link) {
      return res.status(400).json({ ok: false, error: 'Meeting link not set for this event' });
    }

    // Validate meeting link scheme (strictly HTTP/HTTPS)
    if (!/^https?:\/\//i.test(event.meeting_link.trim())) {
      return res.status(400).json({ ok: false, error: 'Invalid meeting link scheme. Must be http:// or https://' });
    }

    if (event.meeting_link_sent_at && !force) {
      return res.status(400).json({ ok: false, error: 'Meeting link already sent. Use force to resend.' });
    }

    const { data: registrations, error: regError } = await supabase
      .from('registrations')
      .select('email, full_name')
      .eq('event_id', eventId)
      .returns<MeetingRecipient[]>();

    if (regError) throw regError;
    if (!registrations || registrations.length === 0) {
      return res.status(400).json({ ok: false, error: 'No registrations found' });
    }

    const formattedDate = formatEventDate(event.date);
    const formattedTime = formatEventTime(event.start_time, event.end_time);
    const organizerEmails = await getOrganizerEmails(supabase, event.college);

    // Queue batch emails into background queue with throttling
    for (const reg of registrations) {
      backgroundQueue.add(
        `meeting_link_${eventId}_${reg.email}`,
        { reg, event, formattedDate, formattedTime, organizerEmails },
        async ({ reg: r, event: ev, formattedDate: d, formattedTime: t, organizerEmails: ccList }) => {
          await sendAppEmail({
            to: r.email,
            cc: ccList && ccList.length > 0 ? ccList : undefined,
            subject: `Meeting Link: ${ev.title}`,
            react: (
              <MeetingLinkEmail
                studentName={r.full_name}
                eventTitle={ev.title}
                eventDate={d}
                eventTime={t}
                meetingLink={ev.meeting_link!}
              />
            ),
          });
        }
      );
    }

    const { error: updateError } = await supabase
      .from('events')
      .update({ meeting_link_sent_at: new Date().toISOString() })
      .eq('id', eventId);

    if (updateError) {
      console.error('Failed to update sent timestamp:', updateError);
    }

    return res.json({ ok: true, success: true, count: registrations.length, queued: true });
  } catch (error: any) {
    console.error('Failed to queue meeting link emails:', error);
    return res.status(500).json({ ok: false, error: error.message || 'Failed to send meeting link' });
  }
});

export { router as emailsRouter };
