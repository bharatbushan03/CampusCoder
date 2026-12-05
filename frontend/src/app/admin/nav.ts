import type { LucideIcon } from 'lucide-react';
import {
  Home,
  BarChart2,
  Cpu,
  Building2,
  Calendar,
  Code2,
  Users,
  FileText,
  Sparkles,
  Trophy,
  Bell,
  Link2,
  BookOpen,
  Shield,
} from 'lucide-react';

export type AdminNavLink = {
  label: string;
  href: string;
  icon: LucideIcon;
};

export type AdminNavGroup = {
  label: string;
  links: AdminNavLink[];
};

export const adminNavGroups: AdminNavGroup[] = [
  {
    label: 'Platform & Control',
    links: [
      { label: 'Dashboard', href: '/admin/dashboard', icon: Home },
      { label: 'Analytics', href: '/admin/analytics', icon: BarChart2 },
      { label: 'System', href: '/admin/system', icon: Cpu },
    ],
  },
  {
    label: 'Campus & Students',
    links: [
      { label: 'Campuses', href: '/admin/campuses', icon: Building2 },
      { label: 'All Events', href: '/admin/events', icon: Calendar },
      { label: 'Hackathons', href: '/admin/hackathons', icon: Code2 },
      { label: 'All Registrations', href: '/admin/registrations', icon: Users },
      { label: 'Notes (PDFs)', href: '/admin/notes', icon: FileText },
    ],
  },
  {
    label: 'Content & Resources',
    links: [
      { label: 'Showcase', href: '/admin/showcase', icon: Sparkles },
      { label: 'Competitions', href: '/admin/competitions', icon: Trophy },
      { label: 'Resources', href: '/admin/resources', icon: BookOpen },
      { label: 'Announcements', href: '/admin/announcements', icon: Bell },
      { label: 'Community Links', href: '/admin/community-links', icon: Link2 },
    ],
  },
];

export const organizerNavGroups: AdminNavGroup[] = [
  {
    label: 'Chapter Portal',
    links: [
      { label: 'Dashboard', href: '/admin/dashboard', icon: Home },
      { label: 'Clubs & Communities', href: '/admin/clubs', icon: Shield },
    ],
  },
  {
    label: 'Chapter Operations',
    links: [
      { label: 'Chapter Events', href: '/admin/events', icon: Calendar },
      { label: 'Hackathons', href: '/admin/hackathons', icon: Code2 },
      { label: 'Event RSVPs', href: '/admin/registrations', icon: Users },
      { label: 'Chapter Resources', href: '/admin/resources', icon: BookOpen },
      { label: 'Announcements', href: '/admin/announcements', icon: Bell },
    ],
  },
];
