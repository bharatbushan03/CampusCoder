import type { Metadata } from 'next';
import HackathonDetailsPageClient from './HackathonDetailsPageClient';

export const metadata: Metadata = {
  title: 'Hackathon | CampusCoder',
  description: 'Hackathon details, team registration, and problem statements.',
};

export default function HackathonDetailsPage() {
  return <HackathonDetailsPageClient />;
}
