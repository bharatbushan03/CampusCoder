import type { Metadata } from 'next';
import HackathonRegisterPageClient from './HackathonRegisterPageClient';

export const metadata: Metadata = {
  title: 'Hackathon Registration | CampusCoder',
  description: 'Register a team for a CampusCoder hackathon using verified campus accounts.',
};

export default function HackathonRegisterPage() {
  return <HackathonRegisterPageClient />;
}
