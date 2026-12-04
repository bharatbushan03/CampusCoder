import type { Hackathon, HackathonTeam, HackathonSubmission, HackathonEvaluation, AtsEvaluationItem, EligibleStudent } from '@/types/hackathons';
import JSZip from 'jszip';

export const MOCK_ELIGIBLE_STUDENTS: EligibleStudent[] = [
  {
    id: 'mock-stud-1',
    full_name: 'Aarav Sharma',
    email: 'aarav.sharma@miet.ac.in',
    college: 'MIET',
  },
  {
    id: 'mock-stud-2',
    full_name: 'Priya Patel',
    email: 'priya.patel@miet.ac.in',
    college: 'MIET',
  },
  {
    id: 'mock-stud-3',
    full_name: 'Rohan Verma',
    email: 'rohan.verma@miet.ac.in',
    college: 'MIET',
  },
  {
    id: 'mock-stud-4',
    full_name: 'Ananya Gupta',
    email: 'ananya.gupta@miet.ac.in',
    college: 'MIET',
  },
  {
    id: 'mock-stud-5',
    full_name: 'Devansh Dixit',
    email: 'devansh.dixit@miet.ac.in',
    college: 'MIET',
  },
  {
    id: 'mock-stud-6',
    full_name: 'Sneha Reddy',
    email: 'sneha.reddy@miet.ac.in',
    college: 'MIET',
  },
];

export function getMockHackathons(): Hackathon[] {
  const now = new Date();
  
  // Helper for dynamic dates relative to current moment
  const addDays = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return d.toISOString();
  };

  return [
    {
      id: 'mock-hackathon-1',
      title: 'HackCampus 2026: AI & Web3 Sprint',
      slug: 'hackcampus-2026',
      short_description: 'Flagship 36-hour campus hackathon tackling intelligent autonomous agents, decentralized apps, and real-world student utilities.',
      full_description: `# HackCampus 2026: AI & Web3 Sprint

Welcome to **HackCampus 2026**! 🚀

Join **200+ student engineers, UI/UX designers, and visionary builders** across the country for our annual flagship **36-hour non-stop hackathon**. Whether you are architecting autonomous LLM workflows, decentralized identity protocols, or IoT-driven smart campus energy telemetry, this is your arena to launch production-grade prototypes.

---

## 🏆 Prize Pool & Tracks

Our total prize pool is **₹60,000 in cash prizes**, alongside industry mentorship, cloud credits, and recruitment fast-tracks:

- **1st Overall Grand Prize:** ₹30,000 + Direct technical interview bypass for summer internships + $500 AWS credits.
- **2nd Overall Runner-Up:** ₹18,000 + $250 AWS credits + Premium developer toolkit licenses.
- **Best Web3 / Security Innovation:** ₹6,000 + Sponsored hardware wallet kits.
- **Best AI / Agentic System:** ₹6,000 + API compute stipends.

---

## 📅 Schedule & Key Milestones

| Milestone | Time / Date | Description |
| :--- | :--- | :--- |
| **Check-In & Breakfast** | Day 1 · 08:30 AM | Campus badges, swag kit distribution, and Discord onboarding |
| **Opening Keynote** | Day 1 · 10:00 AM | Welcome address, mentor introduction, and challenge reveal |
| **Hacking Kickoff** | Day 1 · 11:00 AM | Hack begins! Problem statements officially unlocked |
| **Checkpoint 1: Mentorship** | Day 1 · 04:00 PM | Architecture and tech stack review with industry experts |
| **Midnight Snack & Gaming** | Day 1 · 11:59 PM | Refreshment drop, energy drinks, and mini Smash Bros / Valorant duel |
| **Checkpoint 2: Code Review**| Day 2 · 09:00 AM | Git repository health check and deployment verification |
| **Submission Freeze** | Day 2 · 05:00 PM | Final commit lock, project page submission, and Loom demo upload |
| **Pitch & Award Gala** | Day 2 · 06:30 PM | Top 8 squad live pitches in the Main Auditorium followed by results |

---

## 🚀 Challenge Themes & Tracks

### Track 1: Artificial Intelligence & Autonomous Agents
Build autonomous systems that synthesize unstructured academic notes, predict student prerequisite roadmaps, or automate research literature reviews using local LLMs or agentic frameworks.

### Track 2: Web3, Identity & Verifiable Credentials
Construct tamper-proof academic degree validation systems, peer-to-peer micro-grants, or cryptographic proof-of-attendance protocols without reliance on centralized single points of failure.

### Track 3: IoT, CleanTech & Campus Telemetry
Develop real-time energy telemetry boards that monitor lecture room occupancy and optimize campus HVAC power cycles to curb carbon emissions.

---

## 📋 Evaluation Criteria

Submissions will be rigorously evaluated by our technical judging panel across four core dimensions:

1. **Technical Depth & Execution (35%):**
   - Architectural resilience, code cleanliness, test coverage, and non-trivial technology stack integration.
2. **Originality & Innovation (25%):**
   - Uniqueness of the perspective and creative problem-solving approach.
3. **Design & Developer Experience (20%):**
   - Clean responsive UI, intuitive workflows, accessibility standards, and visual polish.
4. **Viability & Impact (20%):**
   - Practical utility for campus or wider industry ecosystems and quality of the live pitch demonstration.

---

## ⚙️ Submission Requirements

Every registered squad must provide the following before the deadline:

- Public GitHub repository with open-source licensing (MIT / Apache-2.0).
- Fully functional deployment (Vercel, Railway, Azure, or Docker container).
- Clean \`README.md\` detailing architecture diagrams, setup instructions, and team member contributions.
- A concise 2-minute video demonstration highlighting core features and technical highlights.

> [!TIP]
> Make sure to commit early and often. Repositories with a single massive commit right before the deadline will undergo manual review.`,
      college: 'MIET',
      mode: 'hybrid',
      min_team_size: 2,
      max_team_size: 4,
      registration_opens_at: addDays(-7),
      registration_deadline: addDays(4),
      starts_at: addDays(6),
      ends_at: addDays(8),
      ps_release_at: addDays(-1),
      ps_released: true,
      registration_open: true,
      banner_url: null,
      venue: 'CS Department Auditorium & Discord Virtual Floor',
      prize_pool: '₹60,000 Cash + Tech Gadgets & Cloud Credits',
      rules: `1. Team Composition: 2 to 4 members. Inter-branch teams are allowed.
2. Code Integrity: All project code must be authored during the hackathon period. Open-source libraries and public frameworks are permitted.
3. Submissions: Each team must deliver a public GitHub repository and a 2-minute video demonstration.
4. Conduct: Maintain mutual respect and collaborative spirit. Plagiarism will result in immediate disqualification.`,
      status: 'published',
      created_at: addDays(-14),
      team_count: 24,
      submission_requirements: {
        require_video: true,
        require_repo: true,
        require_demo: true,
        require_document: true,
        custom_guidelines:
          'Every team must submit: 1) A 2-3 minute YouTube video walkthrough of their working prototype, 2) Public GitHub or GitLab repository with setup instructions, 3) Live deployed application link (e.g. Vercel, Railway, Azure), and 4) Pitch deck / architecture document (.pdf, .pptx) uploaded to Azure Blob Storage for AI ATS scoring.',
      },
      problem_statements: [
        {
          id: 'ps-mock-1',
          title: 'Autonomous Student Academic Copilot',
          description: 'Design an intelligent multi-agent system that analyzes syllabus requirements, tracks academic deadlines, synthesizes study notes, and generates tailored practice questions.',
          track: 'AI & Machine Learning',
          file_url: null,
          created_at: addDays(-1),
        },
        {
          id: 'ps-mock-2',
          title: 'Verifiable Digital Credentials on Open Ledgers',
          description: 'Build a decentralized credential issuance and verification platform enabling academic institutions to issue tamper-proof certificates that recruiters can verify instantly without intermediaries.',
          track: 'Web3 & Security',
          file_url: null,
          created_at: addDays(-1),
        },
        {
          id: 'ps-mock-3',
          title: 'Campus Micro-Grid & Smart Classroom Energy Telemetry',
          description: 'Implement an IoT telemetry dashboard that gathers real-time classroom occupancy and ambient light data to dynamically regulate lighting and HVAC power consumption.',
          track: 'IoT & Green Tech',
          file_url: null,
          created_at: addDays(-1),
        },
      ],
    },
    {
      id: 'mock-hackathon-2',
      title: 'DevSprint 24-Hour Blitz',
      slug: 'devsprint-24h-blitz',
      short_description: 'Fast-paced overnight developer tools challenge. Build micro-SaaS utilities, developer productivity extensions, and CLI frameworks.',
      full_description: `# DevSprint 24-Hour Blitz: Developer Tools Challenge

DevSprint is engineered for developers who love to build at lightning speed. ⚡

You have exactly **24 hours** to construct an impactful developer productivity tool, custom VS Code extension, automation CLI utility, or micro-service that supercharges everyday engineering workflows.

---

## 🎯 Focus Areas

- **Developer Tooling & CLIs:** Command-line utilities that simplify deployment, logs analysis, or local container orchestration.
- **IDE Extensions & Plugins:** VS Code, Neovim, or browser extensions enhancing developer ergonomics.
- **Workflow Automation:** CI/CD accelerators, Git hook managers, and PR review bots.

---

## 🏆 Prizes & Goodies

- **Grand Winner:** ₹25,000 Cash + JetBrains 1-Year All Products Pack + GitHub Swag Kits.
- **Runner Up:** ₹10,000 Cash + Cloud Hosting Credits.
- **Audience Favorite:** Custom Mechanical Keyboards & Developer Merch.

---

## ⏱️ Sprint Timeline

| Stage | Schedule |
| :--- | :--- |
| **Check-in & Teaming** | Saturday 09:00 AM |
| **Hackathon Kickoff** | Saturday 10:00 AM |
| **Checkpoint 1 (Git Setup)** | Saturday 02:00 PM |
| **Midnight Pizza & Lightning Talks** | Saturday 11:30 PM |
| **Hard Commit Freeze** | Sunday 08:00 AM |
| **Product Demos & Judging** | Sunday 10:00 AM |

> [!NOTE]
> Open-source packages and existing public libraries are encouraged, but all project core logic must be written during the 24-hour sprint.`,
      college: 'MIET',
      mode: 'offline',
      min_team_size: 1,
      max_team_size: 3,
      registration_opens_at: addDays(-3),
      registration_deadline: addDays(10),
      starts_at: addDays(12),
      ends_at: addDays(13),
      ps_release_at: addDays(12), // Problem statements released when hackathon starts
      ps_released: false,
      registration_open: true,
      banner_url: null,
      venue: 'Innovation Hub, Lab 3 & 4 (Block B)',
      prize_pool: '₹35,000 Cash + Swag Kits & Cloud Subscriptions',
      rules: `1. Participation can be solo or in squads of up to 3 developers.
2. All code commits must be pushed before the Sunday 08:00 AM freeze.
3. Judging Criteria: Technical depth (35%), Usability & DX (30%), Originality (20%), Pitch (15%).`,
      status: 'published',
      created_at: addDays(-5),
      team_count: 14,
      submission_requirements: {
        require_video: true,
        require_repo: true,
        require_demo: true,
        require_document: true,
        custom_guidelines:
          'Submissions must include a 2-minute YouTube demo video showing the CLI / tool in action, a GitHub or GitLab repository, and an Azure Blob technical architecture slide deck.',
      },
      problem_statements: [],
    },
    {
      id: 'mock-hackathon-3',
      title: 'CodeCraft: Distributed Systems Challenge',
      slug: 'codecraft-distributed-systems',
      short_description: 'Annual collegiate systems engineering sprint tackling fault-tolerance, consensus algorithms, and high-throughput streaming.',
      full_description: `# CodeCraft: Distributed Systems Challenge

CodeCraft tested collegiate systems programmers with rigorous distributed computing challenges. 🛡️

Participants engineered custom distributed consensus mechanisms, partition-tolerant key-value stores, and low-latency event processors tested against automated chaos injection harnesses.

---

## 📜 Challenge Overview

Teams implemented:
1. **Raft Consensus Protocols:** Dynamic membership changes and leader election guarantees under simulated network latency.
2. **Chaos Simulation Testing:** Systems evaluated via Jepsen-style automated test runners testing linearizability and split-brain tolerance.
3. **High-Throughput Streaming:** Event streaming engines achieving sub-millisecond p99 latencies under high concurrency.

---

## 🏅 Concluded Results

- **1st Place:** Team *KernelPanics* — 99.98% availability under 40% packet drop chaos test.
- **2nd Place:** Team *ByteVortex* — Zero-copy high-throughput message broker implementation in Rust.
- **3rd Place:** Team *ConsensusForge* — Minimal Raft distributed key-value store with snapshotting.`,
      college: 'MIET',
      mode: 'online',
      min_team_size: 2,
      max_team_size: 4,
      registration_opens_at: addDays(-40),
      registration_deadline: addDays(-20),
      starts_at: addDays(-18),
      ends_at: addDays(-16),
      ps_release_at: addDays(-18),
      ps_released: true,
      registration_open: false,
      banner_url: null,
      venue: 'Online (GitHub Classroom & Discord)',
      prize_pool: '₹40,000 Cash Pool',
      rules: `1. Evaluated using automated simulation testing for linearizability and network partition tolerance.
2. Detailed code review for memory safety, concurrency primitives, and unit test coverage.`,
      status: 'completed',
      created_at: addDays(-45),
      team_count: 36,
      submission_requirements: {
        require_video: true,
        require_repo: true,
        require_demo: true,
        require_document: true,
        custom_guidelines:
          'Required deliverables: YouTube demo walkthrough, GitHub or GitLab repository with Jepsen test suite, live dashboard or logs viewer, and whitepaper document stored in Azure Blob Storage.',
      },
      problem_statements: [
        {
          id: 'ps-mock-past-1',
          title: 'High-Throughput Partition-Tolerant Key-Value Store',
          description: 'Implement a distributed Raft or Paxos cluster with dynamic node membership changes and leader election guarantees under simulated network latency.',
          track: 'Distributed Systems',
          file_url: null,
          created_at: addDays(-18),
        },
      ],
    },
  ];
}

export function getMockHackathonBySlug(slug: string): Hackathon | null {
  const list = getMockHackathons();
  return list.find((h) => h.slug === slug) || null;
}

export function getMockHackathonById(id: string): Hackathon | null {
  const list = getMockHackathons();
  return list.find((h) => h.id === id || h.slug === id) || null;
}

export function getMockTeamsForHackathon(hackathonIdOrSlug: string): HackathonTeam[] {
  const hackathon = getMockHackathonById(hackathonIdOrSlug);
  const hackId = hackathon ? hackathon.id : hackathonIdOrSlug;
  const savedTeam = hackathon ? getMockRegisteredTeam(hackathon.slug) : null;

  const baseTeams: HackathonTeam[] = [
    {
      id: 'team-mock-1',
      hackathon_id: hackId,
      name: 'NeuralCrafters',
      team_size: 3,
      leader_id: 'mock-stud-1',
      status: 'registered',
      created_at: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString(),
      my_role: 'member',
      members: [
        {
          role: 'leader',
          email: 'aarav.sharma@miet.ac.in',
          full_name: 'Aarav Sharma',
          college: 'MIET',
        },
        {
          role: 'member',
          email: 'priya.patel@miet.ac.in',
          full_name: 'Priya Patel',
          college: 'MIET',
        },
        {
          role: 'member',
          email: 'rohan.verma@miet.ac.in',
          full_name: 'Rohan Verma',
          college: 'MIET',
        },
      ],
    },
    {
      id: 'team-mock-2',
      hackathon_id: hackId,
      name: 'CyberSentinels',
      team_size: 2,
      leader_id: 'mock-stud-4',
      status: 'registered',
      created_at: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000).toISOString(),
      my_role: 'member',
      members: [
        {
          role: 'leader',
          email: 'ananya.gupta@miet.ac.in',
          full_name: 'Ananya Gupta',
          college: 'MIET',
        },
        {
          role: 'member',
          email: 'devansh.dixit@miet.ac.in',
          full_name: 'Devansh Dixit',
          college: 'MIET',
        },
      ],
    },
  ];

  if (savedTeam && !baseTeams.some((t) => t.id === savedTeam.id)) {
    return [savedTeam, ...baseTeams];
  }

  return baseTeams;
}

export function searchMockStudents(query: string): EligibleStudent[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return MOCK_ELIGIBLE_STUDENTS.filter(
    (s) => s.full_name.toLowerCase().includes(q) || s.email.toLowerCase().includes(q)
  );
}

const STORAGE_KEY_PREFIX = 'campuscoder_mock_hackathon_team_';

export function getMockRegisteredTeam(slug: string): HackathonTeam | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_KEY_PREFIX}${slug}`);
    if (!raw) return null;
    return JSON.parse(raw) as HackathonTeam;
  } catch {
    return null;
  }
}

export function saveMockRegisteredTeam(slug: string, team: HackathonTeam): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${STORAGE_KEY_PREFIX}${slug}`, JSON.stringify(team));
  } catch (e) {
    console.error('Failed to save mock team to localStorage', e);
  }
}

// ─── Mock Submissions ───────────────────────────────────────────────────────

const SUBMISSION_STORAGE_PREFIX = 'campuscoder_mock_hackathon_submission_';

export function getMockSubmissions(hackathonSlug: string): HackathonSubmission[] {
  const hackathon = getMockHackathonBySlug(hackathonSlug);
  if (!hackathon) return [];

  const now = new Date();
  const addDays = (days: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + days);
    return d.toISOString();
  };

  // Pre-populated submissions only for the completed hackathon
  const builtInSubmissions: HackathonSubmission[] =
    hackathonSlug === 'codecraft-distributed-systems'
      ? [
          {
            id: 'sub-mock-1',
            hackathon_id: hackathon.id,
            team_id: 'team-mock-1',
            team_name: 'KernelPanics',
            project_title: 'RaftForge — Fault-Tolerant Distributed KV Store',
            project_description: `A production-grade **Raft consensus** implementation with dynamic node membership, snapshotting, and log compaction.

## Key Features
- Leader election with randomized timeouts and pre-vote protocol
- Pipelined AppendEntries for high-throughput writes
- Automated Jepsen test harness with 40% packet-drop chaos injection
- HTTP API for reads/writes with linearizable consistency guarantees

## Architecture
\`\`\`
Client → HTTP Gateway → Raft Leader → Log Replication → Followers
                                    ↓
                              State Machine (RocksDB)
\`\`\`

> Achieved **99.98% availability** under sustained network partition tests.`,
            github_url: 'https://github.com/kernelpanics/raftforge',
            demo_url: 'https://raftforge-demo.railway.app',
            video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/codecraft-distributed-systems/KernelPanics_RaftForge_Proposal.pdf',
            document_filename: 'KernelPanics_RaftForge_Proposal.pdf',
            tech_stack: ['Rust', 'Tokio', 'RocksDB', 'gRPC', 'Docker'],
            problem_statement_id: 'ps-mock-past-1',
            problem_statement_title: 'High-Throughput Partition-Tolerant Key-Value Store',
            track: 'Distributed Systems',
            submitted_at: addDays(-16),
            members: [
              { role: 'leader', email: 'aarav.sharma@miet.ac.in', full_name: 'Aarav Sharma', college: 'MIET' },
              { role: 'member', email: 'priya.patel@miet.ac.in', full_name: 'Priya Patel', college: 'MIET' },
              { role: 'member', email: 'rohan.verma@miet.ac.in', full_name: 'Rohan Verma', college: 'MIET' },
            ],
          },
          {
            id: 'sub-mock-2',
            hackathon_id: hackathon.id,
            team_id: 'team-mock-2',
            team_name: 'ByteVortex',
            project_title: 'StreamWeave — Zero-Copy Event Streaming Engine',
            project_description: `A high-performance **event streaming platform** with zero-copy buffer management and consumer group rebalancing.

## Highlights
- Custom io_uring based network I/O for sub-millisecond p99 latency
- Segment-based log storage with configurable retention policies
- Consumer groups with cooperative rebalancing protocol
- Prometheus metrics endpoint and Grafana dashboard templates

Built from scratch in **Rust** with no external message broker dependencies.`,
            github_url: 'https://github.com/bytevortex/streamweave',
            demo_url: null,
            video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/codecraft-distributed-systems/ByteVortex_StreamWeave_Architecture.pptx',
            document_filename: 'ByteVortex_StreamWeave_Architecture.pptx',
            tech_stack: ['Rust', 'io_uring', 'mmap', 'Prometheus', 'Grafana'],
            problem_statement_id: 'ps-mock-past-1',
            problem_statement_title: 'High-Throughput Partition-Tolerant Key-Value Store',
            track: 'Distributed Systems',
            submitted_at: addDays(-16),
            members: [
              { role: 'leader', email: 'ananya.gupta@miet.ac.in', full_name: 'Ananya Gupta', college: 'MIET' },
              { role: 'member', email: 'devansh.dixit@miet.ac.in', full_name: 'Devansh Dixit', college: 'MIET' },
            ],
          },
          {
            id: 'sub-mock-3',
            hackathon_id: hackathon.id,
            team_id: 'team-mock-3',
            team_name: 'ConsensusForge',
            project_title: 'PaxosLite — Minimal Multi-Paxos Cluster',
            project_description: `A clean implementation of the **Multi-Paxos** consensus protocol with leader leases and snapshot-based state transfer.

## Features
- Single-decree and Multi-Paxos modes
- Leader lease optimization to reduce prepare round-trips
- Snapshot transfer for slow follower catch-up
- Comprehensive test suite with simulated network partitions

Written in **Go** with a focus on clarity and correctness over raw performance.`,
            github_url: 'https://github.com/consensusforge/paxoslite',
            demo_url: 'https://paxoslite.vercel.app/dashboard',
            video_url: null,
            document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/codecraft-distributed-systems/ConsensusForge_PaxosLite_Whitepaper.pdf',
            document_filename: 'ConsensusForge_PaxosLite_Whitepaper.pdf',
            tech_stack: ['Go', 'BoltDB', 'gRPC', 'Docker Compose'],
            problem_statement_id: 'ps-mock-past-1',
            problem_statement_title: 'High-Throughput Partition-Tolerant Key-Value Store',
            track: 'Distributed Systems',
            submitted_at: addDays(-17),
            members: [
              { role: 'leader', email: 'sneha.reddy@miet.ac.in', full_name: 'Sneha Reddy', college: 'MIET' },
              { role: 'member', email: 'rohan.verma@miet.ac.in', full_name: 'Rohan Verma', college: 'MIET' },
              { role: 'member', email: 'aarav.sharma@miet.ac.in', full_name: 'Aarav Sharma', college: 'MIET' },
            ],
          },
        ]
      : hackathonSlug === 'hackcampus-2026'
      ? [
          {
            id: 'sub-mock-hc-1',
            hackathon_id: hackathon.id,
            team_id: 'team-mock-hc-1',
            team_name: 'NeuroCoders',
            project_title: 'NeuralTutor — Adaptive Peer Learning Assistant',
            project_description: `An AI-powered peer learning network that matches students based on conceptual gaps and synthesizes interactive quizzes from lecture transcripts.

## Features
- Semantic question-answering trained on departmental syllabi
- Automated flashcard and quiz generator using Azure OpenAI
- Dynamic study-group matchmaking based on mastery levels
- Real-time collaborative whiteboard with LaTeX equation recognition`,
            github_url: 'https://github.com/neurocoders/neuraltutor',
            demo_url: 'https://neuraltutor.vercel.app',
            video_url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
            document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/hackcampus-2026/NeuroCoders_NeuralTutor_Pitch.pdf',
            document_filename: 'NeuroCoders_NeuralTutor_Pitch.pdf',
            tech_stack: ['Next.js', 'Python', 'FastAPI', 'Azure OpenAI', 'Pinecone'],
            problem_statement_id: 'ps-mock-1',
            problem_statement_title: 'Autonomous Campus AI Agents',
            track: 'Artificial Intelligence',
            submitted_at: addDays(-1),
            members: [
              { role: 'leader', email: 'aarav.sharma@miet.ac.in', full_name: 'Aarav Sharma', college: 'MIET' },
              { role: 'member', email: 'priya.patel@miet.ac.in', full_name: 'Priya Patel', college: 'MIET' },
            ],
          },
          {
            id: 'sub-mock-hc-2',
            hackathon_id: hackathon.id,
            team_id: 'team-mock-hc-2',
            team_name: 'Web3Knights',
            project_title: 'BlockCredential — Verifiable On-Campus Certificates',
            project_description: `Decentralized identity protocol allowing campus organizations to issue tamper-proof soulbound achievement badges with instant employer verification.

## Features
- ERC-5192 Soulbound Token smart contracts on Polygon
- Zero-knowledge proof verification for GPA thresholds
- One-click PDF transcript export with embedded QR signature
- Gasless transactions via ERC-4337 Account Abstraction`,
            github_url: 'https://github.com/web3knights/blockcredential',
            demo_url: 'https://blockcredential.io',
            video_url: null,
            document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/hackcampus-2026/Web3Knights_BlockCredential_Deck.pptx',
            document_filename: 'Web3Knights_BlockCredential_Deck.pptx',
            tech_stack: ['Solidity', 'Hardhat', 'Ethers.js', 'Polygon', 'React'],
            problem_statement_id: 'ps-mock-2',
            problem_statement_title: 'Decentralized Campus Identity & Micropayments',
            track: 'Web3 & Blockchain',
            submitted_at: addDays(-1),
            members: [
              { role: 'leader', email: 'ananya.gupta@miet.ac.in', full_name: 'Ananya Gupta', college: 'MIET' },
              { role: 'member', email: 'rohan.verma@miet.ac.in', full_name: 'Rohan Verma', college: 'MIET' },
            ],
          },
        ]
      : [];

  // Merge with any user-created submissions from localStorage
  const saved = getSavedMockSubmissions(hackathonSlug);
  const allIds = new Set(builtInSubmissions.map((s) => s.id));
  const extra = saved.filter((s) => !allIds.has(s.id));

  return [...builtInSubmissions, ...extra];
}

export function getSavedMockSubmissions(slug: string): HackathonSubmission[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(`${SUBMISSION_STORAGE_PREFIX}${slug}`);
    if (!raw) return [];
    return JSON.parse(raw) as HackathonSubmission[];
  } catch {
    return [];
  }
}

export function saveMockSubmission(slug: string, submission: HackathonSubmission): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = getSavedMockSubmissions(slug);
    existing.push(submission);
    window.localStorage.setItem(`${SUBMISSION_STORAGE_PREFIX}${slug}`, JSON.stringify(existing));
  } catch (e) {
    console.error('Failed to save mock submission to localStorage', e);
  }
}

export function getMyMockSubmission(slug: string, teamId: string): HackathonSubmission | null {
  const all = getMockSubmissions(slug);
  return all.find((s) => s.team_id === teamId) || null;
}

// ─── Mock ATS Evaluations ──────────────────────────────────────────────────

const EVAL_STORAGE_PREFIX = 'campuscoder_mock_hackathon_eval_';

export function getMockHackathonEvaluation(slug: string): HackathonEvaluation | null {
  if (typeof window !== 'undefined') {
    try {
      const stored = window.localStorage.getItem(`${EVAL_STORAGE_PREFIX}${slug}`);
      if (stored) return JSON.parse(stored) as HackathonEvaluation;
    } catch {}
  }

  if (slug === 'codecraft-distributed-systems') {
    return {
      hackathon_id: 'mock-hackathon-3',
      job_id: 'job-hackeval-azure-8924',
      status: 'completed',
      total_submissions: 3,
      report_url: '/api/hackathons/codecraft-distributed-systems/evaluation/report',
      report_filename: 'hackathon_evaluation_codecraft-distributed-systems.xlsx',
      source: 'mock',
      results: [
        {
          rank: 1,
          file_name: 'KernelPanics_RaftForge_Proposal.pdf',
          project_title: 'RaftForge — Fault-Tolerant Distributed KV Store',
          team_name: 'KernelPanics',
          total_score: 91.5,
          verdict: 'Excellent',
          status: 'completed',
          summary: 'Exemplary distributed consensus design. Jepsen test suite verifies partition tolerance with zero data loss.',
          strengths: [
            'Verifiable linearizability guarantees with comprehensive state machine tests',
            'Pre-vote protocol prevents disruption from partitioned nodes',
            'Clean asynchronous design using Tokio and RocksDB engine',
          ],
          weaknesses: [
            'Snapshot transfer under slow follower conditions can be optimized',
          ],
          recommendations: [
            'Implement parallel AppendEntries pipelining to boost write IOPS',
          ],
          criterion_scores: {
            problem_clarity: 9.5,
            innovation: 9.0,
            technical_depth: 9.5,
            completeness: 8.5,
            impact_viability: 9.0,
            presentation_quality: 9.0,
          },
          document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/codecraft-distributed-systems/KernelPanics_RaftForge_Proposal.pdf',
          github_url: 'https://github.com/kernelpanics/raftforge',
          demo_url: 'https://raftforge-demo.railway.app',
          tech_stack: ['Rust', 'Tokio', 'RocksDB', 'gRPC', 'Docker'],
        },
        {
          rank: 2,
          file_name: 'ByteVortex_StreamWeave_Architecture.pptx',
          project_title: 'StreamWeave — Zero-Copy Event Streaming Engine',
          team_name: 'ByteVortex',
          total_score: 86.0,
          verdict: 'Excellent',
          status: 'completed',
          summary: 'High-speed event broker with zero-copy I/O achieving sub-millisecond p99 latencies under load.',
          strengths: [
            'Zero-copy buffer pooling architecture via custom memory-mapped ring buffers',
            'Cooperative consumer group rebalancing without global stop-the-world locks',
            'Full Prometheus metrics telemetry export',
          ],
          weaknesses: [
            'Requires Linux kernel 5.6+ due to io_uring dependencies',
          ],
          recommendations: [
            'Provide epoll fallback for cross-platform compatibility',
          ],
          criterion_scores: {
            problem_clarity: 8.5,
            innovation: 9.0,
            technical_depth: 9.0,
            completeness: 8.0,
            impact_viability: 8.5,
            presentation_quality: 8.5,
          },
          document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/codecraft-distributed-systems/ByteVortex_StreamWeave_Architecture.pptx',
          github_url: 'https://github.com/bytevortex/streamweave',
          demo_url: null,
          tech_stack: ['Rust', 'io_uring', 'mmap', 'Prometheus', 'Grafana'],
        },
        {
          rank: 3,
          file_name: 'ConsensusForge_PaxosLite_Whitepaper.pdf',
          project_title: 'PaxosLite — Minimal Multi-Paxos Cluster',
          team_name: 'ConsensusForge',
          total_score: 78.5,
          verdict: 'Strong',
          status: 'completed',
          summary: 'Clean, educational Multi-Paxos protocol implementation with leader lease optimization.',
          strengths: [
            'Clear separation of proposer, acceptor, and learner state machines',
            'Deterministic simulation test cases for network split scenarios',
          ],
          weaknesses: [
            'Single disk sync bottleneck on prepare phase',
          ],
          recommendations: [
            'Adopt group commit batching to maximize write throughput',
          ],
          criterion_scores: {
            problem_clarity: 8.0,
            innovation: 7.5,
            technical_depth: 8.0,
            completeness: 8.0,
            impact_viability: 7.5,
            presentation_quality: 8.0,
          },
          document_url: 'https://campuscoder.blob.core.windows.net/hackathon-submissions/codecraft-distributed-systems/ConsensusForge_PaxosLite_Whitepaper.pdf',
          github_url: 'https://github.com/consensusforge/paxoslite',
          demo_url: 'https://paxoslite.vercel.app/dashboard',
          tech_stack: ['Go', 'BoltDB', 'gRPC', 'Docker Compose'],
        },
      ],
    };
  }

  return null;
}

export function saveMockHackathonEvaluation(slug: string, evaluation: HackathonEvaluation): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(`${EVAL_STORAGE_PREFIX}${slug}`, JSON.stringify(evaluation));
  } catch (e) {
    console.error('Failed to save mock evaluation', e);
  }
}

export function generateMockEvaluation(
  hackathon: Hackathon,
  customSubs?: HackathonSubmission[]
): HackathonEvaluation {
  // If it's codecraft and we have the built-in, use it unless custom subs provided
  if (hackathon.slug === 'codecraft-distributed-systems' && (!customSubs || customSubs.length === 0)) {
    const existing = getMockHackathonEvaluation(hackathon.slug);
    if (existing) return existing;
  }

  const subs = customSubs && customSubs.length > 0 ? customSubs : getMockSubmissions(hackathon.slug);

  if (subs.length === 0) {
    const emptyEval: HackathonEvaluation = {
      hackathon_id: hackathon.id,
      job_id: `job-hackeval-azure-${Date.now().toString(36)}`,
      status: 'completed',
      total_submissions: 0,
      report_url: `/api/admin/hackathons/${hackathon.id}/evaluation/report`,
      report_filename: `hackathon_evaluation_${hackathon.slug}.xlsx`,
      source: 'mock',
      results: [],
    };
    saveMockHackathonEvaluation(hackathon.slug, emptyEval);
    return emptyEval;
  }

  const evaluatedItems: AtsEvaluationItem[] = subs.map((sub, idx) => {
    const seed = (sub.project_title.length * 7 + (idx + 1) * 13) % 20;
    const baseScore = 7.5 + seed / 10;
    const pc = Math.min(10, Math.round((baseScore + (idx % 2 === 0 ? 0.4 : -0.2)) * 10) / 10);
    const inn = Math.min(10, Math.round((baseScore + (idx % 3 === 0 ? 0.5 : -0.3)) * 10) / 10);
    const td = Math.min(10, Math.round((baseScore + (idx % 2 === 1 ? 0.3 : 0.1)) * 10) / 10);
    const comp = Math.min(10, Math.round((baseScore - 0.2) * 10) / 10);
    const imp = Math.min(10, Math.round((baseScore + 0.2) * 10) / 10);
    const pq = Math.min(10, Math.round((baseScore + 0.1) * 10) / 10);

    const total =
      Math.round((pc * 1.5 + inn * 2.0 + td * 2.5 + comp * 1.0 + imp * 2.0 + pq * 1.0) * 10) / 10;
    const verdict: 'Excellent' | 'Strong' | 'Promising' | 'Needs Improvement' =
      total >= 85 ? 'Excellent' : total >= 75 ? 'Strong' : total >= 65 ? 'Promising' : 'Needs Improvement';

    return {
      rank: 0,
      file_name: sub.document_filename || `${sub.team_name.toLowerCase().replace(/\s+/g, '_')}_deck.pdf`,
      project_title: sub.project_title,
      team_name: sub.team_name,
      total_score: total,
      verdict,
      status: 'completed',
      summary:
        sub.project_description
          .slice(0, 160)
          .replace(/[#*`\n]/g, ' ')
          .trim() + '...',
      strengths: [
        `Robust engineering architecture utilizing ${sub.tech_stack?.slice(0, 3).join(', ') || 'modern frameworks'}`,
        'High relevance to the assigned problem statement and real-world campus needs',
        'Clear demonstration of deployment and execution readiness',
      ],
      weaknesses: [
        'Could include more detailed threat modeling and edge-case latency testing under spike traffic',
      ],
      recommendations: [
        'Explore federated authentication and distributed caching to optimize operational latency',
      ],
      criterion_scores: {
        problem_clarity: pc,
        innovation: inn,
        technical_depth: td,
        completeness: comp,
        impact_viability: imp,
        presentation_quality: pq,
      },
      document_url: sub.document_url,
      github_url: sub.github_url,
      demo_url: sub.demo_url,
      video_url: sub.video_url,
      tech_stack: sub.tech_stack || [],
    };
  });

  evaluatedItems.sort((a, b) => {
    if (a.total_score === null) return b.total_score === null ? 0 : 1;
    if (b.total_score === null) return -1;
    return b.total_score - a.total_score;
  });
  evaluatedItems.forEach((item, i) => {
    item.rank = i + 1;
  });

  const evaluation: HackathonEvaluation = {
    hackathon_id: hackathon.id,
    job_id: `job-hackeval-azure-${Math.random().toString(36).substring(2, 9)}`,
    status: 'completed',
    total_submissions: evaluatedItems.length,
    report_url: `/api/admin/hackathons/${hackathon.id}/evaluation/report`,
    report_filename: `hackathon_evaluation_${hackathon.slug}.xlsx`,
    source: 'mock',
    results: evaluatedItems,
  };

  saveMockHackathonEvaluation(hackathon.slug, evaluation);
  return evaluation;
}

/**
 * Generates and downloads a real Excel report (.xlsx) for jury evaluation
 */
export async function downloadExcelEvaluationReport(
  hackathonTitle: string,
  slug: string,
  results: AtsEvaluationItem[]
): Promise<void> {
  const zip = new JSZip();

  const ranked = [...results].sort((a, b) => {
    if (a.total_score === null) return b.total_score === null ? 0 : 1;
    if (b.total_score === null) return -1;
    return b.total_score - a.total_score;
  });
  let rank = 0;
  ranked.forEach((result) => {
    if (result.total_score !== null) result.rank = ++rank;
  });

  const escapeXml = (str: any) =>
    String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');

  // [Content_Types].xml
  zip.file(
    '[Content_Types].xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`
  );

  // _rels/.rels
  zip.file(
    '_rels/.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`
  );

  // xl/_rels/workbook.xml.rels
  zip.file(
    'xl/_rels/workbook.xml.rels',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet2.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`
  );

  // xl/workbook.xml
  zip.file(
    'xl/workbook.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets>
    <sheet name="Leaderboard" sheetId="1" r:id="rId1"/>
    <sheet name="Details &amp; Feedback" sheetId="2" r:id="rId2"/>
  </sheets>
</workbook>`
  );

  // xl/styles.xml
  zip.file(
    'xl/styles.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <fonts count="2"><font><name val="Calibri"/><sz val="11"/></font><font><b/><name val="Calibri"/><sz val="11"/></font></fonts>
  <fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>
  <borders count="1"><border><left/><right/><top/><bottom/></border></borders>
  <cellXfs count="2"><xf fontId="0" fillId="0" borderId="0"/><xf fontId="1" fillId="0" borderId="0" applyFont="1"/></cellXfs>
</styleSheet>`
  );

  // Sheet 1: Leaderboard
  let sheet1Rows = `
    <row r="1">
      <c r="A1" t="inlineStr" s="1"><is><t>Rank</t></is></c>
      <c r="B1" t="inlineStr" s="1"><is><t>Project Title</t></is></c>
      <c r="C1" t="inlineStr" s="1"><is><t>Team Name</t></is></c>
      <c r="D1" t="inlineStr" s="1"><is><t>Total Score (/100)</t></is></c>
      <c r="E1" t="inlineStr" s="1"><is><t>Verdict</t></is></c>
      <c r="F1" t="inlineStr" s="1"><is><t>Problem Clarity (15%)</t></is></c>
      <c r="G1" t="inlineStr" s="1"><is><t>Innovation (20%)</t></is></c>
      <c r="H1" t="inlineStr" s="1"><is><t>Technical Depth (25%)</t></is></c>
      <c r="I1" t="inlineStr" s="1"><is><t>Completeness (10%)</t></is></c>
      <c r="J1" t="inlineStr" s="1"><is><t>Impact &amp; Viability (20%)</t></is></c>
      <c r="K1" t="inlineStr" s="1"><is><t>Presentation (10%)</t></is></c>
      <c r="L1" t="inlineStr" s="1"><is><t>Video Demo (YouTube)</t></is></c>
      <c r="M1" t="inlineStr" s="1"><is><t>Code Repo (GitHub/GitLab)</t></is></c>
      <c r="N1" t="inlineStr" s="1"><is><t>Live Demo</t></is></c>
      <c r="O1" t="inlineStr" s="1"><is><t>Azure Blob Document</t></is></c>
    </row>`;

  ranked.forEach((r, idx) => {
    const rowNum = idx + 2;
    sheet1Rows += `
    <row r="${rowNum}">
      <c r="A${rowNum}" t="inlineStr"><is><t>${r.rank ?? '-'}</t></is></c>
      <c r="B${rowNum}" t="inlineStr"><is><t>${escapeXml(r.project_title)}</t></is></c>
      <c r="C${rowNum}" t="inlineStr"><is><t>${escapeXml(r.team_name)}</t></is></c>
      ${r.total_score === null ? '' : `<c r="D${rowNum}"><v>${r.total_score}</v></c>`}
      <c r="E${rowNum}" t="inlineStr"><is><t>${escapeXml(r.verdict || `Not scored (${r.status})`)}</t></is></c>
      ${r.total_score === null ? '' : `<c r="F${rowNum}"><v>${r.criterion_scores.problem_clarity}</v></c>`}
      ${r.total_score === null ? '' : `<c r="G${rowNum}"><v>${r.criterion_scores.innovation}</v></c>`}
      ${r.total_score === null ? '' : `<c r="H${rowNum}"><v>${r.criterion_scores.technical_depth}</v></c>`}
      ${r.total_score === null ? '' : `<c r="I${rowNum}"><v>${r.criterion_scores.completeness}</v></c>`}
      ${r.total_score === null ? '' : `<c r="J${rowNum}"><v>${r.criterion_scores.impact_viability}</v></c>`}
      ${r.total_score === null ? '' : `<c r="K${rowNum}"><v>${r.criterion_scores.presentation_quality}</v></c>`}
      <c r="L${rowNum}" t="inlineStr"><is><t>${escapeXml(r.video_url || 'N/A')}</t></is></c>
      <c r="M${rowNum}" t="inlineStr"><is><t>${escapeXml(r.github_url || 'N/A')}</t></is></c>
      <c r="N${rowNum}" t="inlineStr"><is><t>${escapeXml(r.demo_url || 'N/A')}</t></is></c>
      <c r="O${rowNum}" t="inlineStr"><is><t>${escapeXml(r.document_url || 'N/A')}</t></is></c>
    </row>`;
  });

  zip.file(
    'xl/worksheets/sheet1.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet1Rows}</sheetData></worksheet>`
  );

  // Sheet 2: Details
  let sheet2Rows = `
    <row r="1">
      <c r="A1" t="inlineStr" s="1"><is><t>Project</t></is></c>
      <c r="B1" t="inlineStr" s="1"><is><t>Team</t></is></c>
      <c r="C1" t="inlineStr" s="1"><is><t>Summary</t></is></c>
      <c r="D1" t="inlineStr" s="1"><is><t>Strengths</t></is></c>
      <c r="E1" t="inlineStr" s="1"><is><t>Weaknesses</t></is></c>
      <c r="F1" t="inlineStr" s="1"><is><t>Recommendations</t></is></c>
      <c r="G1" t="inlineStr" s="1"><is><t>Video Demo (YouTube)</t></is></c>
      <c r="H1" t="inlineStr" s="1"><is><t>Repository (GitHub/GitLab)</t></is></c>
      <c r="I1" t="inlineStr" s="1"><is><t>Live Demo</t></is></c>
      <c r="J1" t="inlineStr" s="1"><is><t>Azure Blob Document</t></is></c>
    </row>`;

  ranked.forEach((r, idx) => {
    const rowNum = idx + 2;
    sheet2Rows += `
    <row r="${rowNum}">
      <c r="A${rowNum}" t="inlineStr"><is><t>${escapeXml(r.project_title)}</t></is></c>
      <c r="B${rowNum}" t="inlineStr"><is><t>${escapeXml(r.team_name)}</t></is></c>
      <c r="C${rowNum}" t="inlineStr"><is><t>${escapeXml(r.summary)}</t></is></c>
      <c r="D${rowNum}" t="inlineStr"><is><t>${escapeXml(r.strengths.join('; '))}</t></is></c>
      <c r="E${rowNum}" t="inlineStr"><is><t>${escapeXml(r.weaknesses.join('; '))}</t></is></c>
      <c r="F${rowNum}" t="inlineStr"><is><t>${escapeXml(r.recommendations.join('; '))}</t></is></c>
      <c r="G${rowNum}" t="inlineStr"><is><t>${escapeXml(r.video_url || 'N/A')}</t></is></c>
      <c r="H${rowNum}" t="inlineStr"><is><t>${escapeXml(r.github_url || 'N/A')}</t></is></c>
      <c r="I${rowNum}" t="inlineStr"><is><t>${escapeXml(r.demo_url || 'N/A')}</t></is></c>
      <c r="J${rowNum}" t="inlineStr"><is><t>${escapeXml(r.document_url || 'N/A')}</t></is></c>
    </row>`;
  });

  zip.file(
    'xl/worksheets/sheet2.xml',
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${sheet2Rows}</sheetData></worksheet>`
  );

  const blob = await zip.generateAsync({
    type: 'blob',
    mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `hackeval_jury_report_${slug}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

