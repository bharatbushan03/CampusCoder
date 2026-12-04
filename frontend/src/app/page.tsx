import type { Metadata } from 'next';
import HomePageClient from './HomePageClient';

export const metadata: Metadata = {
  title: 'CampusCoder | Student Coding Community',
  description: 'Build, connect, and innovate with your college developer community. Discover events, communities, resources, and student projects.',
};

export default function HomePage() {
  return <HomePageClient />;
}
