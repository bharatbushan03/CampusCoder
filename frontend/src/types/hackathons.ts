export type HackathonStatus = 'draft' | 'published' | 'closed' | 'completed' | 'cancelled';
export type HackathonMode = 'online' | 'offline' | 'hybrid';

export type HackathonProblemStatement = {
  id: string;
  title: string;
  description: string | null;
  file_url: string | null;
  track: string | null;
  created_at: string;
};

export type HackathonSubmissionRequirements = {
  require_video: boolean; // YouTube or video demo walkthrough
  require_repo: boolean; // GitHub or GitLab repository
  require_demo: boolean; // Live deployed URL (Vercel, Railway, Azure, etc.)
  require_document: boolean; // Project pitch deck / PDF stored in Azure Blob Storage
  custom_guidelines?: string | null;
};

export type Hackathon = {
  id: string;
  title: string;
  slug: string;
  short_description: string | null;
  full_description: string | null;
  college: string;
  mode: HackathonMode;
  min_team_size: number;
  max_team_size: number;
  registration_opens_at: string | null;
  registration_deadline: string | null;
  starts_at: string;
  ends_at: string;
  ps_release_at: string | null;
  ps_released?: boolean;
  registration_open?: boolean;
  banner_url: string | null;
  venue: string | null;
  prize_pool: string | null;
  rules: string | null;
  status: HackathonStatus;
  created_at?: string;
  team_count?: number;
  problem_statements?: HackathonProblemStatement[];
  submission_requirements?: HackathonSubmissionRequirements;
};

export type HackathonTeamMember = {
  id?: string;
  user_id?: string;
  role: 'leader' | 'member';
  email: string;
  full_name: string;
  college: string;
  joined_at?: string;
  attendance_status?: 'registered' | 'attended' | 'absent';
};

export type HackathonTeam = {
  id: string;
  hackathon_id: string;
  name: string;
  team_size: number;
  leader_id: string;
  status: 'registered' | 'withdrawn';
  created_at: string;
  members: HackathonTeamMember[];
  my_role?: 'leader' | 'member';
};

export type HackathonSubmission = {
  id: string;
  hackathon_id: string;
  team_id: string;
  team_name: string;
  project_title: string;
  project_description: string;
  github_url: string;
  demo_url: string | null;
  video_url: string | null;
  document_url: string | null;
  document_filename: string | null;
  tech_stack: string[];
  problem_statement_id: string | null;
  problem_statement_title: string | null;
  track: string | null;
  submitted_at: string;
  members: HackathonTeamMember[];
};

export type AtsCriterionScores = {
  problem_clarity: number;
  innovation: number;
  technical_depth: number;
  completeness: number;
  impact_viability: number;
  presentation_quality: number;
};

export type AtsEvaluationItem = {
  rank?: number;
  file_name: string;
  project_title: string;
  team_name: string;
  total_score: number | null;
  verdict: 'Excellent' | 'Strong' | 'Promising' | 'Needs Improvement' | null;
  status: 'completed' | 'partial' | 'failed' | 'skipped';
  summary: string;
  strengths: string[];
  weaknesses: string[];
  recommendations: string[];
  criterion_scores: AtsCriterionScores;
  criterion_justifications?: Record<string, string>;
  evidence_checked?: number;
  evidence_verified?: number;
  adjustments?: string[];
  errors?: string[];
  document_url?: string | null;
  github_url?: string | null;
  demo_url?: string | null;
  video_url?: string | null;
  tech_stack?: string[];
};

export type HackathonEvaluation = {
  id?: string;
  hackathon_id: string;
  job_id: string;
  status: 'pending' | 'processing' | 'completed' | 'failed';
  total_submissions: number;
  report_url?: string | null;
  report_filename?: string | null;
  results: AtsEvaluationItem[];
  created_at?: string;
  source?: 'integrated_ats' | 'mock';
};

export type EligibleStudent = {
  id: string;
  full_name: string;
  email: string;
  college: string;
};
