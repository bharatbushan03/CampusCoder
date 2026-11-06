import type { Metadata } from 'next';
import HackathonsPageClient from './HackathonsPageClient';

export const metadata: Metadata = {
  title: 'Hackathons | CampusCoder',
  description: 'Register for campus hackathons with CampusCoder teammates from your organization.',
};

export default function HackathonsPage() {
  return <HackathonsPageClient />;
}
