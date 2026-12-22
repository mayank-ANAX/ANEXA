import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { DatabaseSchema } from './types.ts';
import { DEFAULT_ROLE_TEMPLATES } from './orgPermissions.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'hacksphere-db.json');

function createRandomPasswordHash(): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(crypto.randomBytes(24).toString('hex'), salt, 64).toString('hex');
  return { hash, salt };
}

function buildSeedData(): DatabaseSchema {
  const now = new Date();
  const daysFromNow = (days: number) => new Date(now.getTime() + days * 86400000).toISOString();
  const hoursFromNow = (hours: number) => new Date(now.getTime() + hours * 3600000).toISOString();

  const p1 = createRandomPasswordHash();
  const p2 = createRandomPasswordHash();
  const p3 = createRandomPasswordHash();
  const p4 = createRandomPasswordHash();
  const p5 = createRandomPasswordHash();
  const p6 = createRandomPasswordHash();
  const p7 = createRandomPasswordHash();
  const p8 = createRandomPasswordHash();
  const p9 = createRandomPasswordHash();
  const p10 = createRandomPasswordHash();
  const p11 = createRandomPasswordHash();

  return {
    organizations: [
      {
        id: 'org_horizon',
        name: 'Horizon Institute of Technology',
        slug: 'horizon-tech',
        type: 'university',
        domain: 'horizon.edu',
        primaryColor: '#3949AB',
        description: 'Annual collegiate engineering challenges, applied research sprints, and interdisciplinary innovation programs.',
        website: 'https://horizon.edu',
        plan: 'campus',
        logoUrl: '',
        bannerUrl: '/src/assets/images/hackathon_ai_banner_1797838080485.jpg',
        contactEmail: 'events@horizon.edu',
        contactPhone: '+91 80 4120 7780',
        socialLinks: {
          linkedin: 'https://linkedin.com/school/horizon-tech',
          twitter: 'https://x.com/horizontechin',
          github: 'https://github.com/horizon-tech-labs',
        },
        address: {
          line1: 'Innovation Campus, Outer Ring Road',
          city: 'Bengaluru',
          state: 'Karnataka',
          pincode: '560103',
          country: 'India',
        },
        visibility: 'public',
        publicProfileEnabled: true,
        settings: {
          requireOrganizerReview: true,
          requireFinancialApproval: true,
          notifyOnApprovals: true,
          notifyOnSponsorship: true,
          digestEnabled: true,
          mfaRecommended: true,
          allowSelfSignup: true,
          dataRetentionDays: 365,
        },
        createdAt: daysFromNow(-120),
      },
      {
        id: 'org_apex',
        name: 'Apex Systems Labs',
        slug: 'apex-labs',
        type: 'company',
        domain: 'apexsystems.io',
        primaryColor: '#172554',
        description: 'Enterprise developer challenges focused on resilient distributed systems, fintech reliability, and applied ML.',
        website: 'https://apexsystems.io',
        plan: 'enterprise',
        contactEmail: 'devprograms@apexsystems.io',
        contactPhone: '+91 22 6610 4420',
        address: {
          line1: 'Tower B, Bandra Kurla Complex',
          city: 'Mumbai',
          state: 'Maharashtra',
          pincode: '400051',
          country: 'India',
        },
        visibility: 'public',
        publicProfileEnabled: true,
        settings: {
          requireOrganizerReview: false,
          requireFinancialApproval: true,
          notifyOnApprovals: true,
          notifyOnSponsorship: true,
          digestEnabled: true,
          mfaRecommended: true,
          allowSelfSignup: false,
          dataRetentionDays: 730,
        },
        createdAt: daysFromNow(-90),
      },
    ],
    users: [
      {
        id: 'usr_super',
        name: 'Claire Bennett',
        email: 'claire.bennett@hacksphere.app',
        passwordHash: p1.hash,
        salt: p1.salt,
        avatarInitials: 'CB',
        headline: 'Platform Operations Lead',
        skills: ['Platform Architecture', 'Security Governance', 'Multi-Tenant SaaS'],
        preferredTech: ['TypeScript', 'Node.js', 'PostgreSQL'],
        interests: ['Hackathon Operations', 'Developer Ecosystems'],
        desiredRoles: ['Administrator'],
        experience: '9 years',
        availability: 'Weekdays & Event Weekends',
        openToTeamMatch: false,
        consentProfileShare: false,
        isDemo: true,
        createdAt: daysFromNow(-120),
      },
      {
        id: 'usr_org_horizon',
        name: 'Arjun Mehta',
        email: 'arjun.mehta@horizon.edu',
        passwordHash: p2.hash,
        salt: p2.salt,
        avatarInitials: 'AM',
        headline: 'Faculty Director of Innovation Events',
        skills: ['Program Design', 'Technical Judging', 'Stakeholder Ops'],
        preferredTech: ['Python', 'React', 'Cloud Infrastructure'],
        interests: ['Civic Tech', 'Applied AI', 'Climate Systems'],
        desiredRoles: ['Organizer'],
        experience: '7 years',
        availability: 'Full-time during event week',
        openToTeamMatch: false,
        consentProfileShare: false,
        isDemo: true,
        createdAt: daysFromNow(-100),
      },
      {
        id: 'usr_participant_1',
        name: 'Maya Patel',
        email: 'maya.patel@horizon.edu',
        passwordHash: p3.hash,
        salt: p3.salt,
        avatarInitials: 'MP',
        headline: 'Senior CS Undergraduate · Full-Stack & Distributed Systems',
        skills: ['React', 'TypeScript', 'Node.js', 'PostgreSQL', 'GraphQL'],
        preferredTech: ['TypeScript', 'Tailwind CSS', 'Docker'],
        interests: ['Applied AI', 'Developer Tools', 'Climate Tech'],
        desiredRoles: ['Frontend Lead', 'Full-Stack Engineer'],
        experience: '3 years',
        availability: 'Full hackathon (48h)',
        openToTeamMatch: true,
        consentProfileShare: true,
        isDemo: true,
        createdAt: daysFromNow(-45),
      },
      {
        id: 'usr_participant_2',
        name: 'Daniel Okafor',
        email: 'daniel.okafor@horizon.edu',
        passwordHash: p4.hash,
        salt: p4.salt,
        avatarInitials: 'DO',
        headline: 'ML Research Assistant · Computer Vision & NLP',
        skills: ['Python', 'PyTorch', 'FastAPI', 'Vector Databases', 'Evaluation'],
        preferredTech: ['Python', 'CUDA', 'Docker'],
        interests: ['Applied AI', 'Healthcare Diagnostics', 'Accessibility'],
        desiredRoles: ['ML Engineer', 'Data Pipeline'],
        experience: '4 years',
        availability: 'Full hackathon (48h)',
        openToTeamMatch: true,
        consentProfileShare: true,
        isDemo: true,
        createdAt: daysFromNow(-42),
      },
      {
        id: 'usr_participant_3',
        name: 'Sofia Alvarez',
        email: 'sofia.alvarez@horizon.edu',
        passwordHash: p5.hash,
        salt: p5.salt,
        avatarInitials: 'SA',
        headline: 'Product Designer & Design Systems Engineer',
        skills: ['Figma', 'UX Research', 'Accessibility', 'Prototyping', 'CSS'],
        preferredTech: ['Figma', 'React', 'Storybook'],
        interests: ['Civic Tech', 'Sustainability', 'Education'],
        desiredRoles: ['Product Designer', 'Pitch Lead'],
        experience: '3 years',
        availability: 'Daytime & final pitch',
        openToTeamMatch: true,
        consentProfileShare: true,
        isDemo: true,
        createdAt: daysFromNow(-38),
      },
      {
        id: 'usr_judge_1',
        name: 'Dr. Hannah Lindqvist',
        email: 'h.lindqvist@horizon.edu',
        passwordHash: p6.hash,
        salt: p6.salt,
        avatarInitials: 'HL',
        headline: 'Associate Professor of Machine Learning',
        skills: ['Machine Learning', 'AI Safety', 'Statistical Evaluation'],
        preferredTech: ['Python', 'JAX', 'PyTorch'],
        interests: ['Applied AI', 'Healthcare'],
        desiredRoles: ['Judge'],
        experience: '12 years',
        availability: 'Available for Finalist Pitches',
        openToTeamMatch: false,
        consentProfileShare: false,
        isDemo: true,
        createdAt: daysFromNow(-80),
      },
      {
        id: 'usr_mentor_1',
        name: 'Marcus Chen',
        email: 'marcus.chen@horizon.edu',
        passwordHash: p7.hash,
        salt: p7.salt,
        avatarInitials: 'MC',
        headline: 'Principal Infrastructure Engineer',
        skills: ['Kubernetes', 'System Architecture', 'Security', 'API Design'],
        preferredTech: ['Go', 'TypeScript', 'PostgreSQL', 'Terraform'],
        interests: ['Developer Tools', 'FinTech', 'Reliability'],
        desiredRoles: ['Mentor'],
        experience: '11 years',
        availability: 'Evenings & Saturday Office Hours',
        openToTeamMatch: false,
        consentProfileShare: true,
        isDemo: true,
        createdAt: daysFromNow(-75),
      },
      {
        id: 'usr_org_apex',
        name: 'Rachel Kim',
        email: 'rachel.kim@apexsystems.io',
        passwordHash: p8.hash,
        salt: p8.salt,
        avatarInitials: 'RK',
        headline: 'VP of Developer Programs, Apex Systems Labs',
        skills: ['Enterprise Programs', 'Developer Relations', 'Product Strategy'],
        preferredTech: ['Rust', 'TypeScript', 'Cloud'],
        interests: ['FinTech Infrastructure', 'Observability'],
        desiredRoles: ['Organizer'],
        experience: '10 years',
        availability: 'Full event window',
        openToTeamMatch: false,
        consentProfileShare: false,
        isDemo: true,
        createdAt: daysFromNow(-85),
      },
      {
        id: 'usr_org_admin',
        name: 'Priya Nair',
        email: 'priya.nair@horizon.edu',
        passwordHash: p9.hash,
        salt: p9.salt,
        avatarInitials: 'PN',
        headline: 'Associate Director & Workspace Administrator',
        skills: ['Tenant Governance', 'Member Operations', 'Compliance'],
        preferredTech: ['SSO', 'Audit Logs', 'Reporting'],
        interests: ['Campus Programs', 'Data Privacy'],
        desiredRoles: ['Organization Admin'],
        experience: '6 years',
        availability: 'Mon–Sat Event Operations',
        openToTeamMatch: false,
        consentProfileShare: false,
        isDemo: true,
        createdAt: daysFromNow(-70),
      },
      {
        id: 'usr_organizer',
        name: 'Vikram Rao',
        email: 'vikram.rao@horizon.edu',
        passwordHash: p10.hash,
        salt: p10.salt,
        avatarInitials: 'VR',
        headline: 'Lead Event Organizer & Schedule Coordinator',
        skills: ['Stage Operations', 'Round Scheduling', 'Team Coordination'],
        preferredTech: ['Jitsi', 'Live Queues', 'Scorecards'],
        interests: ['Hybrid Hackathons', 'Student Engineering'],
        desiredRoles: ['Event Organizer'],
        experience: '5 years',
        availability: 'Full 48h Sprint Window',
        openToTeamMatch: false,
        consentProfileShare: false,
        isDemo: true,
        createdAt: daysFromNow(-60),
      },
      {
        id: 'usr_sponsor',
        name: 'Elena Vance',
        email: 'elena.vance@northstarcloud.io',
        passwordHash: p11.hash,
        salt: p11.salt,
        avatarInitials: 'EV',
        headline: 'Partner Lead, Northstar Cloud Ventures',
        skills: ['Developer Sponsorship', 'Prize Tracks', 'Technical Recruiting'],
        preferredTech: ['Cloud Infrastructure', 'AI Platforms'],
        interests: ['Applied AI', 'Healthcare Access', 'Civic Infrastructure'],
        desiredRoles: ['Sponsor'],
        experience: '8 years',
        availability: 'Final Showcase & Talent Office Hours',
        openToTeamMatch: false,
        consentProfileShare: false,
        isDemo: true,
        createdAt: daysFromNow(-50),
      },
    ],
    memberships: [
      { id: 'mem_1', userId: 'usr_super', organizationId: 'org_horizon', role: 'super_admin', status: 'active', createdAt: daysFromNow(-120) },
      { id: 'mem_2', userId: 'usr_super', organizationId: 'org_apex', role: 'super_admin', status: 'active', createdAt: daysFromNow(-90) },
      { id: 'mem_3', userId: 'usr_org_horizon', organizationId: 'org_horizon', role: 'org_owner', status: 'active', createdAt: daysFromNow(-100) },
      { id: 'mem_11', userId: 'usr_org_admin', organizationId: 'org_horizon', role: 'org_admin', status: 'active', createdAt: daysFromNow(-70) },
      { id: 'mem_12', userId: 'usr_organizer', organizationId: 'org_horizon', role: 'organizer', status: 'active', createdAt: daysFromNow(-60) },
      { id: 'mem_4', userId: 'usr_participant_1', organizationId: 'org_horizon', role: 'team_leader', status: 'active', createdAt: daysFromNow(-45) },
      { id: 'mem_5', userId: 'usr_participant_2', organizationId: 'org_horizon', role: 'participant', status: 'active', createdAt: daysFromNow(-42) },
      { id: 'mem_6', userId: 'usr_participant_3', organizationId: 'org_horizon', role: 'participant', status: 'active', createdAt: daysFromNow(-38) },
      { id: 'mem_7', userId: 'usr_judge_1', organizationId: 'org_horizon', role: 'judge', status: 'active', createdAt: daysFromNow(-80) },
      { id: 'mem_8', userId: 'usr_mentor_1', organizationId: 'org_horizon', role: 'mentor', status: 'active', createdAt: daysFromNow(-75) },
      { id: 'mem_13', userId: 'usr_sponsor', organizationId: 'org_horizon', role: 'sponsor', status: 'active', createdAt: daysFromNow(-50) },
      { id: 'mem_9', userId: 'usr_org_apex', organizationId: 'org_apex', role: 'org_owner', status: 'active', createdAt: daysFromNow(-85) },
      { id: 'mem_10', userId: 'usr_participant_1', organizationId: 'org_apex', role: 'participant', status: 'active', createdAt: daysFromNow(-20) },
    ],
    hackathons: [
      {
        id: 'hk_horizon_ai',
        organizationId: 'org_horizon',
        title: 'Horizon Applied AI & Civic Systems Sprint',
        slug: 'horizon-applied-ai-sprint',
        tagline: '48-hour hybrid buildathon solving real campus, mobility, and healthcare access workflows.',
        description:
          'Teams collaborate across engineering, machine learning, and product design to ship working prototypes addressing civic infrastructure, accessible healthcare triage, and reliable AI assistants with measurable human oversight.',
        mode: 'hybrid',
        status: 'live',
        bannerUrl: '/src/assets/images/hackathon_ai_banner_1797838080485.jpg',
        themeColor: '#3949AB',
        tracks: ['Applied AI', 'Civic Infrastructure', 'Healthcare Access'],
        startDate: daysFromNow(-1),
        endDate: daysFromNow(2),
        registrationDeadline: daysFromNow(-2),
        eligibility: 'Open to currently enrolled university students and recent graduates (Class of 2024–2027).',
        rules:
          'All core application code must be written during the event window. Open-source libraries and public datasets are allowed with attribution. Teams must disclose any AI-assisted tooling in their submission README. Finalists present a 5-minute live demo followed by 3 minutes of judge Q&A.',
        prizePool: '₹15,00,000 in research grants & cloud credits',
        maxParticipants: 240,
        minTeamSize: 2,
        maxTeamSize: 4,
        meetingProvider: 'jitsi',
        defaultMeetingUrl: 'https://meet.jit.si/HackSphere-Horizon-MainStage',
        problemStatements: [
          {
            id: 'ps_1',
            title: 'Accessible Clinic Intake Assistant',
            track: 'Healthcare Access',
            description: 'Build a multilingual intake tool that summarizes patient symptoms for clinic staff without replacing clinical judgment.',
          },
          {
            id: 'ps_2',
            title: 'Real-Time Transit Disruption Coordinator',
            track: 'Civic Infrastructure',
            description: 'Aggregate municipal transit feeds to propose accessible detour guidance for commuters.',
          },
          {
            id: 'ps_3',
            title: 'Auditable Document Review Copilot',
            track: 'Applied AI',
            description: 'Create a grounded review workflow that flags policy inconsistencies with traceable source citations.',
          },
        ],
        judgingCriteria: [
          { id: 'crit_innov', name: 'Innovation', weight: 20, maxScore: 10, description: 'Originality of problem framing and solution approach.' },
          { id: 'crit_tech', name: 'Technical Implementation', weight: 25, maxScore: 10, description: 'Architecture quality, working demo stability, and code discipline.' },
          { id: 'crit_feas', name: 'Feasibility', weight: 20, maxScore: 10, description: 'Practical deployability, cost realism, and edge-case handling.' },
          { id: 'crit_impact', name: 'Impact', weight: 20, maxScore: 10, description: 'Clarity of benefit to target users and measurable outcomes.' },
          { id: 'crit_pres', name: 'Presentation', weight: 15, maxScore: 10, description: 'Clear storytelling, demo pacing, and answers during Q&A.' },
        ],
        createdBy: 'usr_org_horizon',
        isDemoData: true,
        createdAt: daysFromNow(-30),
        updatedAt: daysFromNow(-1),
      },
      {
        id: 'hk_horizon_climate',
        organizationId: 'org_horizon',
        title: 'Clean Grid & Resilient Cities Challenge',
        slug: 'clean-grid-challenge',
        tagline: 'Design telemetry tools, load forecasting models, and microgrid planners for urban campuses.',
        description:
          'A multidisciplinary engineering challenge bringing together electrical engineers, data scientists, and software developers to cut peak demand and improve building energy transparency.',
        mode: 'online',
        status: 'published',
        bannerUrl: '/src/assets/images/hackathon_climate_banner_1797838080661.jpg',
        themeColor: '#14B8A6',
        tracks: ['Grid Telemetry', 'Demand Forecasting', 'Building Ops'],
        startDate: daysFromNow(14),
        endDate: daysFromNow(17),
        registrationDeadline: daysFromNow(10),
        eligibility: 'Open to students, researchers, and independent engineers worldwide.',
        rules:
          'Teams of 2–4 members. Submissions require a working repository, architecture diagram, and a 3-minute walkthrough video.',
        prizePool: '₹10,00,000 cash prizes',
        maxParticipants: 180,
        minTeamSize: 2,
        maxTeamSize: 4,
        meetingProvider: 'jitsi',
        defaultMeetingUrl: 'https://meet.jit.si/HackSphere-CleanGrid-Briefing',
        problemStatements: [
          {
            id: 'ps_c1',
            title: 'Campus HVAC Peak-Shaving Scheduler',
            track: 'Building Ops',
            description: 'Forecast occupancy and weather patterns to pre-cool academic halls off-peak.',
          },
        ],
        judgingCriteria: [
          { id: 'crit_innov', name: 'Innovation', weight: 20, maxScore: 10, description: 'Novelty of energy-saving method.' },
          { id: 'crit_tech', name: 'Technical Implementation', weight: 25, maxScore: 10, description: 'Model accuracy and software polish.' },
          { id: 'crit_feas', name: 'Feasibility', weight: 20, maxScore: 10, description: 'Compatibility with legacy BMS hardware.' },
          { id: 'crit_impact', name: 'Impact', weight: 20, maxScore: 10, description: 'Projected emissions and cost reduction.' },
          { id: 'crit_pres', name: 'Presentation', weight: 15, maxScore: 10, description: 'Clarity of engineering communication.' },
        ],
        createdBy: 'usr_org_horizon',
        isDemoData: true,
        createdAt: daysFromNow(-15),
        updatedAt: daysFromNow(-2),
      },
      {
        id: 'hk_apex_fintech',
        organizationId: 'org_apex',
        title: 'Apex Payment Reliability Engineering Cup',
        slug: 'apex-payment-reliability',
        tagline: 'National online challenge for high-throughput ledgers, fraud controls, and observability.',
        description:
          'Hosted independently inside the Apex Systems Labs workspace. Participants build fault-tolerant settlement workflows and anomaly alerting pipelines.',
        mode: 'online',
        status: 'published',
        bannerUrl: '/src/assets/images/hackathon_fintech_banner_1797838080948.jpg',
        themeColor: '#172554',
        tracks: ['Ledger Reliability', 'Risk Controls', 'Observability'],
        startDate: daysFromNow(21),
        endDate: daysFromNow(23),
        registrationDeadline: daysFromNow(18),
        eligibility: 'Professional software engineers and final-year CS/CE students.',
        rules: 'Strict code originality guidelines. Live load-test verification required in Round 2.',
        prizePool: '₹20,00,000 + fast-track interviews',
        maxParticipants: 300,
        minTeamSize: 1,
        maxTeamSize: 4,
        meetingProvider: 'google_meet',
        defaultMeetingUrl: 'https://meet.google.com/lookup/hacksphere-apex-cup',
        problemStatements: [
          {
            id: 'ps_a1',
            title: 'Idempotent Webhook Replay Engine',
            track: 'Ledger Reliability',
            description: 'Guarantee zero duplicate settlement events across transient regional outages.',
          },
        ],
        judgingCriteria: [
          { id: 'crit_innov', name: 'Innovation', weight: 15, maxScore: 10, description: 'Originality of resilience design.' },
          { id: 'crit_tech', name: 'Technical Implementation', weight: 35, maxScore: 10, description: 'Correctness under fault injection.' },
          { id: 'crit_feas', name: 'Feasibility', weight: 20, maxScore: 10, description: 'Operational simplicity and deployment cost.' },
          { id: 'crit_impact', name: 'Impact', weight: 15, maxScore: 10, description: 'Reduction in reconciliation drift.' },
          { id: 'crit_pres', name: 'Presentation', weight: 15, maxScore: 10, description: 'Quality of runbook and architecture walk-through.' },
        ],
        createdBy: 'usr_org_apex',
        isDemoData: true,
        createdAt: daysFromNow(-20),
        updatedAt: daysFromNow(-3),
      },
    ],
    registrations: [
      { id: 'reg_1', organizationId: 'org_horizon', hackathonId: 'hk_horizon_ai', userId: 'usr_participant_1', userName: 'Maya Patel', userEmail: 'maya.patel@horizon.edu', institution: 'Horizon Institute', trackPreference: 'Healthcare Access', status: 'approved', teamId: 'tm_pulse', registeredAt: daysFromNow(-12) },
      { id: 'reg_2', organizationId: 'org_horizon', hackathonId: 'hk_horizon_ai', userId: 'usr_participant_2', userName: 'Daniel Okafor', userEmail: 'daniel.okafor@horizon.edu', institution: 'Horizon Institute', trackPreference: 'Applied AI', status: 'approved', teamId: 'tm_pulse', registeredAt: daysFromNow(-11) },
      { id: 'reg_3', organizationId: 'org_horizon', hackathonId: 'hk_horizon_ai', userId: 'usr_participant_3', userName: 'Sofia Alvarez', userEmail: 'sofia.alvarez@horizon.edu', institution: 'Horizon Institute', trackPreference: 'Civic Infrastructure', status: 'approved', teamId: 'tm_civic', registeredAt: daysFromNow(-10) },
      { id: 'reg_4', organizationId: 'org_horizon', hackathonId: 'hk_horizon_climate', userId: 'usr_participant_1', userName: 'Maya Patel', userEmail: 'maya.patel@horizon.edu', institution: 'Horizon Institute', trackPreference: 'Demand Forecasting', status: 'pending', registeredAt: daysFromNow(-2) },
      { id: 'reg_5', organizationId: 'org_apex', hackathonId: 'hk_apex_fintech', userId: 'usr_participant_1', userName: 'Maya Patel', userEmail: 'maya.patel@horizon.edu', institution: 'Horizon Institute', trackPreference: 'Ledger Reliability', status: 'approved', registeredAt: daysFromNow(-5) },
    ],
    teams: [
      {
        id: 'tm_pulse',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'PulseRoute Health',
        leaderId: 'usr_participant_1',
        memberIds: ['usr_participant_1', 'usr_participant_2'],
        track: 'Healthcare Access',
        problemStatementId: 'ps_1',
        status: 'finalist',
        presentationStatus: 'presenting',
        queueOrder: 1,
        announcement: 'Finalist presentation starts in Hall B / Jitsi Room 1. Keep screen share ready 5 minutes prior.',
        sharedResources: [
          { id: 'res_1', title: 'Architecture Notes & API Spec', url: 'https://github.com/hacksphere-demo/pulseroute-docs', addedBy: 'Maya Patel' },
          { id: 'res_2', title: 'Synthetic Clinic Intake Dataset', url: 'https://github.com/hacksphere-demo/intake-samples', addedBy: 'Daniel Okafor' },
        ],
        createdAt: daysFromNow(-9),
      },
      {
        id: 'tm_civic',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'CivicSignal Transit',
        leaderId: 'usr_participant_3',
        memberIds: ['usr_participant_3'],
        track: 'Civic Infrastructure',
        problemStatementId: 'ps_2',
        status: 'qualified',
        presentationStatus: 'in_queue',
        queueOrder: 2,
        announcement: 'Round 2 prototype review scheduled next. Ensure fallback routing demo handles offline stations.',
        sharedResources: [
          { id: 'res_3', title: 'GTFS Feed Mapping Sheet', url: 'https://github.com/hacksphere-demo/civicsignal', addedBy: 'Sofia Alvarez' },
        ],
        createdAt: daysFromNow(-8),
      },
      {
        id: 'tm_citecheck',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'CiteCheck Labs',
        leaderId: 'usr_participant_2',
        memberIds: ['usr_participant_2'],
        track: 'Applied AI',
        problemStatementId: 'ps_3',
        status: 'qualified',
        presentationStatus: 'waiting',
        queueOrder: 3,
        announcement: 'Upload final slide deck PDF before the Round 2 cutoff.',
        sharedResources: [],
        createdAt: daysFromNow(-7),
      },
    ],
    teamInvitations: [
      {
        id: 'inv_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        teamId: 'tm_civic',
        teamName: 'CivicSignal Transit',
        inviterId: 'usr_participant_3',
        inviteeId: 'usr_participant_1',
        inviteeEmail: 'maya.patel@horizon.edu',
        message: 'Would love your frontend systems help on our transit detour map!',
        status: 'pending',
        createdAt: daysFromNow(-1),
      },
    ],
    rounds: [
      {
        id: 'rnd_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'Round 1: Problem Framing & Architecture',
        order: 1,
        type: 'ideation',
        description: 'Teams submit a structured architecture brief and problem statement mapping.',
        startTime: daysFromNow(-1),
        endTime: hoursFromNow(-12),
        status: 'completed',
      },
      {
        id: 'rnd_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'Round 2: Working Prototype & Live Demos',
        order: 2,
        type: 'prototype',
        description: 'Live judge demos, technical verification, and mentor checkpoints.',
        startTime: hoursFromNow(-8),
        endTime: hoursFromNow(14),
        status: 'active',
      },
      {
        id: 'rnd_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'Round 3: Final Showcase & Awards',
        order: 3,
        type: 'final',
        description: 'Top finalist presentations in Main Stage & live stream.',
        startTime: hoursFromNow(18),
        endTime: hoursFromNow(24),
        status: 'upcoming',
      },
    ],
    meetings: [
      {
        id: 'mtg_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        roundId: 'rnd_2',
        teamId: 'tm_pulse',
        title: 'PulseRoute Health — Judge Demo Room 1',
        provider: 'jitsi',
        url: 'https://meet.jit.si/HackSphere-Horizon-PulseRoute-R2',
        hostName: 'Dr. Hannah Lindqvist',
        scheduledAt: hoursFromNow(0),
        durationMinutes: 20,
        status: 'live',
        notes: '5 min live demo + 3 min technical Q&A.',
      },
      {
        id: 'mtg_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        roundId: 'rnd_2',
        teamId: 'tm_civic',
        title: 'CivicSignal Transit — Judge Demo Room 1',
        provider: 'jitsi',
        url: 'https://meet.jit.si/HackSphere-Horizon-CivicSignal-R2',
        hostName: 'Dr. Hannah Lindqvist',
        scheduledAt: hoursFromNow(1),
        durationMinutes: 20,
        status: 'scheduled',
      },
      {
        id: 'mtg_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Mentor Office Hours: API Scaling & Security',
        provider: 'google_meet',
        url: 'https://meet.google.com/lookup/hacksphere-horizon-mentors',
        hostName: 'Marcus Chen',
        scheduledAt: hoursFromNow(3),
        durationMinutes: 45,
        status: 'scheduled',
      },
    ],
    submissions: [
      {
        id: 'sub_pulse',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        roundId: 'rnd_2',
        teamId: 'tm_pulse',
        teamName: 'PulseRoute Health',
        title: 'PulseRoute Multilingual Clinic Intake',
        summary: 'Voice-and-form intake assistant that structures patient symptom timelines for community clinic nurses with explicit confidence citations.',
        problemStatement: 'Community health clinics face 25+ minute manual intake delays for non-English speaking patients, leading to missed triage context.',
        solution: 'A web intake workflow capturing structured questionnaires and audio transcripts, mapping responses into standardized HL7 FHIR intake drafts reviewed by clinical staff before entry.',
        techStack: ['React', 'TypeScript', 'FastAPI', 'PostgreSQL', 'Whisper'],
        githubUrl: 'https://github.com/hacksphere-demo/pulseroute-health',
        demoUrl: 'https://pulseroute-demo.horizon.edu',
        documentName: 'pulseroute-architecture-v2.pdf',
        documentText: 'FHIR R4 intake mapping pipeline with explicit nurse approval gate, bilingual glossary lookup, zero autonomous diagnosis policy, and encrypted transient session storage.',
        version: 2,
        status: 'under_review',
        submittedAt: hoursFromNow(-3),
        integrityFlags: {
          similarityScore: 14,
          status: 'clear',
          checkedAt: hoursFromNow(-2),
        },
      },
      {
        id: 'sub_civic',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        roundId: 'rnd_2',
        teamId: 'tm_civic',
        teamName: 'CivicSignal Transit',
        title: 'CivicSignal Accessible Detour Guide',
        summary: 'Live transit outage monitor generating wheelchair-accessible reroutes using municipal GTFS-RT feeds.',
        problemStatement: 'Elevator outages and bus cancellations force riders with mobility needs to piece together fragmented station alerts.',
        solution: 'Ingests real-time GTFS feeds and station accessibility advisories to compute low-transfer accessible alternatives with SMS digest fallback.',
        techStack: ['TypeScript', 'Node.js', 'React', 'MapLibre', 'Redis'],
        githubUrl: 'https://github.com/hacksphere-demo/civicsignal-transit',
        demoUrl: 'https://civicsignal.horizon.edu',
        documentName: 'civicsignal-technical-brief.pdf',
        documentText: 'Graph-based accessibility router weighting elevator uptime, ramp slopes, and transfer wait limits with caching for low-bandwidth mobile clients.',
        version: 1,
        status: 'submitted',
        submittedAt: hoursFromNow(-5),
        integrityFlags: {
          similarityScore: 18,
          status: 'clear',
          checkedAt: hoursFromNow(-4),
        },
      },
      {
        id: 'sub_cite',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        roundId: 'rnd_2',
        teamId: 'tm_citecheck',
        teamName: 'CiteCheck Labs',
        title: 'CiteCheck Policy Verification Workspace',
        summary: 'Side-by-side policy drafting tool flagging unsupported claims and linking directly to approved source documents.',
        problemStatement: 'Municipal analysts spend hours manually cross-checking grant compliance drafts against dozens of PDF regulations.',
        solution: 'Indexes approved PDFs and highlights paragraph-level claim alignment, allowing human reviewers to accept, edit, or dismiss evidence notes.',
        techStack: ['Python', 'Next.js', 'PostgreSQL', 'pgvector'],
        githubUrl: 'https://github.com/hacksphere-demo/citecheck-labs',
        demoUrl: '',
        documentName: 'citecheck-overview.pdf',
        documentText: 'Grounded citation pipeline with explicit human review workflow, source sentence spans, and audit logging for municipal compliance teams.',
        version: 1,
        status: 'submitted',
        submittedAt: hoursFromNow(-6),
        integrityFlags: {
          similarityScore: 31,
          matchedSubmissionId: 'sub_pulse',
          matchedTeamName: 'PulseRoute Health',
          status: 'needs_review',
          reviewerNote: 'Shared boilerplate phrasing around human review workflow. Pending quick human verification.',
          checkedAt: hoursFromNow(-5),
        },
      },
    ],
    submissionVersions: [
      { id: 'sv_1', submissionId: 'sub_pulse', organizationId: 'org_horizon', version: 1, title: 'PulseRoute Prototype v1', githubUrl: 'https://github.com/hacksphere-demo/pulseroute-health', note: 'Initial form intake schema', createdBy: 'Maya Patel', createdAt: hoursFromNow(-9) },
      { id: 'sv_2', submissionId: 'sub_pulse', organizationId: 'org_horizon', version: 2, title: 'PulseRoute Multilingual Clinic Intake', githubUrl: 'https://github.com/hacksphere-demo/pulseroute-health', note: 'Added nurse verification gate and FHIR export', createdBy: 'Maya Patel', createdAt: hoursFromNow(-3) },
    ],
    judges: [
      {
        id: 'jdg_1',
        organizationId: 'org_horizon',
        userId: 'usr_judge_1',
        name: 'Dr. Hannah Lindqvist',
        email: 'h.lindqvist@horizon.edu',
        title: 'Associate Professor, Machine Learning',
        expertise: ['Applied AI', 'Healthcare Access'],
        availability: 'available',
        maxAssignments: 6,
        conflictTeamIds: [],
      },
      {
        id: 'jdg_2',
        organizationId: 'org_horizon',
        userId: 'usr_mentor_1',
        name: 'Marcus Chen',
        email: 'marcus.chen@horizon.edu',
        title: 'Principal Infrastructure Engineer',
        expertise: ['Civic Infrastructure', 'Distributed Systems'],
        availability: 'in_session',
        maxAssignments: 5,
        conflictTeamIds: ['tm_citecheck'],
      },
      {
        id: 'jdg_3',
        organizationId: 'org_horizon',
        userId: 'usr_org_horizon',
        name: 'Arjun Mehta',
        email: 'arjun.mehta@horizon.edu',
        title: 'Faculty Director of Innovation Events',
        expertise: ['Applied AI', 'Civic Infrastructure', 'Healthcare Access'],
        availability: 'available',
        maxAssignments: 8,
        conflictTeamIds: [],
      },
    ],
    judgeAssignments: [
      {
        id: 'jas_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        judgeId: 'jdg_1',
        teamId: 'tm_pulse',
        submissionId: 'sub_pulse',
        assignedBy: 'auto',
        assignedAt: hoursFromNow(-4),
      },
      {
        id: 'jas_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        judgeId: 'jdg_1',
        teamId: 'tm_civic',
        submissionId: 'sub_civic',
        assignedBy: 'auto',
        assignedAt: hoursFromNow(-4),
      },
      {
        id: 'jas_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        judgeId: 'jdg_2',
        teamId: 'tm_civic',
        submissionId: 'sub_civic',
        assignedBy: 'auto',
        assignedAt: hoursFromNow(-4),
      },
    ],
    evaluations: [
      {
        id: 'ev_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        judgeId: 'jdg_1',
        judgeName: 'Dr. Hannah Lindqvist',
        teamId: 'tm_pulse',
        teamName: 'PulseRoute Health',
        submissionId: 'sub_pulse',
        scores: {
          crit_innov: 9,
          crit_tech: 8,
          crit_feas: 9,
          crit_impact: 9,
          crit_pres: 8,
        },
        weightedTotal: 86.0,
        feedback: 'Thoughtful clinical handoff design that keeps staff firmly in the loop. Consider tightening fallback behavior when audio quality degrades.',
        status: 'submitted',
        submittedAt: hoursFromNow(-1),
        updatedAt: hoursFromNow(-1),
      },
    ],
    challenges: [
      {
        id: 'chg_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Balanced Alert Queue Scheduler',
        difficulty: 'medium',
        languageOptions: ['TypeScript', 'Python', 'Go'],
        timeLimitMinutes: 45,
        prompt: 'Given a stream of clinic triage tickets with severity levels (1–5) and arrival timestamps, return the processing order that prevents starvation of low-severity tickets waiting longer than T minutes.',
        starterCode: `export interface Ticket {\n  id: string;\n  severity: number;\n  arrivedAtMin: number;\n}\n\nexport function scheduleTickets(tickets: Ticket[], maxWaitMin: number): string[] {\n  // Return ordered ticket IDs\n  return [];\n}`,
        testCases: [
          { id: 'tc_1', input: '[{id:"A",severity:2,arrivedAtMin:0},{id:"B",severity:5,arrivedAtMin:1}] maxWaitMin=15', expectedOutput: '["B","A"]', isHidden: false },
          { id: 'tc_2', input: '[{id:"A",severity:1,arrivedAtMin:0},{id:"B",severity:4,arrivedAtMin:20}] maxWaitMin=15', expectedOutput: '["A","B"]', isHidden: false },
          { id: 'tc_3', input: 'Large burst with mixed arrival times', expectedOutput: 'Deterministic order', isHidden: true },
        ],
        createdAt: daysFromNow(-6),
      },
      {
        id: 'chg_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Accessible Transfer Route Finder',
        difficulty: 'hard',
        languageOptions: ['TypeScript', 'Python'],
        timeLimitMinutes: 60,
        prompt: 'Compute the minimum-transfer route between two transit stations while avoiding edges marked elevatorOutage=true.',
        starterCode: `export function findAccessibleRoute(edges: Array<[string, string, boolean]>, start: string, end: string): string[] {\n  return [];\n}`,
        testCases: [
          { id: 'tc_4', input: 'start="Central", end="Harbor", outage on "West"', expectedOutput: '["Central","North","Harbor"]', isHidden: false },
        ],
        createdAt: daysFromNow(-5),
      },
    ],
    codeAttempts: [
      {
        id: 'att_1',
        organizationId: 'org_horizon',
        challengeId: 'chg_1',
        userId: 'usr_participant_1',
        userName: 'Maya Patel',
        language: 'TypeScript',
        code: `export function scheduleTickets(tickets: Ticket[], maxWaitMin: number): string[] {\n  return [...tickets].sort((a, b) => b.severity - a.severity).map((t) => t.id);\n}`,
        status: 'saved_draft',
        executionNote: 'Draft saved. Configure CODE_EXECUTOR_URL on the server to run untrusted attempts in an isolated sandbox.',
        submittedAt: hoursFromNow(-7),
      },
    ],
    mentors: [
      {
        id: 'mnt_1',
        organizationId: 'org_horizon',
        userId: 'usr_mentor_1',
        name: 'Marcus Chen',
        email: 'marcus.chen@horizon.edu',
        title: 'Principal Infrastructure Engineer',
        organizationName: 'Horizon Alumni Network',
        expertise: ['System Architecture', 'API Security', 'Cloud Deployment'],
        availabilitySlots: ['Today 14:00 IST', 'Today 16:30 IST', 'Tomorrow 10:00 IST'],
        bio: 'Advises hackathon teams on keeping demos reliable, securing webhook/API endpoints, and scoping realistic MVPs.',
        assignedHackathonIds: ['hk_horizon_ai'],
        assignedTeamIds: ['tm_pulse', 'tm_citecheck'],
        assignedBy: 'Vikram Rao',
        assignedAt: daysFromNow(-12),
        status: 'active',
      },
      {
        id: 'mnt_2',
        organizationId: 'org_horizon',
        userId: 'usr_judge_1',
        name: 'Dr. Hannah Lindqvist',
        email: 'h.lindqvist@horizon.edu',
        title: 'Associate Professor of Machine Learning',
        organizationName: 'Horizon Institute',
        expertise: ['Model Evaluation', 'Prompt Grounding', 'Healthcare AI'],
        availabilitySlots: ['Today 15:00 IST', 'Tomorrow 13:00 IST'],
        bio: 'Helps teams design fair evaluation baselines and communicate limitations honestly to reviewers.',
        assignedHackathonIds: ['hk_horizon_ai'],
        assignedTeamIds: [],
        assignedBy: 'Vikram Rao',
        assignedAt: daysFromNow(-10),
        status: 'active',
      },
    ],
    mentorSessions: [
      {
        id: 'ms_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        mentorId: 'mnt_1',
        mentorName: 'Marcus Chen',
        teamId: 'tm_pulse',
        teamName: 'PulseRoute Health',
        requestedBy: 'Maya Patel',
        topic: 'FHIR Payload Validation & Session Timeout',
        question: 'How should we structure transient audio transcripts so they expire automatically after staff sign-off?',
        preferredSlot: 'Today 14:00 IST',
        scheduledSlot: 'Today 14:00 IST',
        status: 'accepted',
        meetingUrl: 'https://meet.jit.si/HackSphere-Mentor-PulseRoute',
        createdAt: hoursFromNow(-6),
      },
      {
        id: 'ms_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        mentorId: 'mnt_1',
        mentorName: 'Marcus Chen',
        teamId: 'tm_citecheck',
        teamName: 'CiteCheck Labs',
        requestedBy: 'Daniel Okafor',
        topic: 'Citation Grounding Pipeline & Latency Budget',
        question: 'Our verifier times out on 20-page PDFs during live demos. How should we chunk and stream partial confidence updates?',
        preferredSlot: 'Today 16:30 IST',
        status: 'pending',
        createdAt: hoursFromNow(-2),
      },
    ],
    aiAnalyses: [],
    notifications: [
      {
        id: 'ntf_1',
        organizationId: 'org_horizon',
        userId: 'usr_participant_1',
        title: 'Finalist Demo Room Live',
        body: 'PulseRoute Health is first in Judge Demo Room 1. Join the Jitsi meeting link inside your Virtual Room.',
        category: 'round',
        read: false,
        createdAt: hoursFromNow(-1),
      },
      {
        id: 'ntf_2',
        organizationId: 'org_horizon',
        userId: 'usr_participant_1',
        title: 'Mentor Session Accepted',
        body: 'Marcus Chen accepted your session on FHIR Payload Validation & Session Timeout.',
        category: 'mentor',
        read: false,
        createdAt: hoursFromNow(-4),
      },
      {
        id: 'ntf_3',
        organizationId: 'org_horizon',
        userId: 'usr_org_horizon',
        title: 'Integrity Flag Ready for Human Review',
        body: 'CiteCheck Labs submission shares boilerplate text (31% overlap). Review comments before finalizing Round 2.',
        category: 'submission',
        read: false,
        createdAt: hoursFromNow(-5),
      },
    ],
    certificates: [
      {
        id: 'cert_1',
        certificateCode: 'HS-HOR-2026-8412',
        organizationId: 'org_horizon',
        organizationName: 'Horizon Institute of Technology',
        hackathonId: 'hk_horizon_ai',
        hackathonTitle: 'Horizon Applied AI & Civic Systems Sprint',
        userId: 'usr_participant_1',
        recipientName: 'Maya Patel',
        teamName: 'PulseRoute Health',
        awardTitle: 'Finalist — Healthcare Access Track',
        issuedAt: hoursFromNow(-2),
        publicVisible: true,
      },
      {
        id: 'cert_2',
        certificateCode: 'HS-HOR-2026-7905',
        organizationId: 'org_horizon',
        organizationName: 'Horizon Institute of Technology',
        hackathonId: 'hk_horizon_ai',
        hackathonTitle: 'Horizon Applied AI & Civic Systems Sprint',
        userId: 'usr_participant_2',
        recipientName: 'Daniel Okafor',
        teamName: 'PulseRoute Health',
        awardTitle: 'Verified Participant',
        issuedAt: hoursFromNow(-2),
        publicVisible: true,
      },
    ],
    passports: [
      {
        id: 'psp_1',
        userId: 'usr_participant_1',
        verifiedEvents: 3,
        bio: 'Building accessible web interfaces and resilient APIs for civic and healthcare applications.',
        badges: ['Finalist', 'Verified Builder', 'Team Leader'],
        publicSlug: 'maya-patel',
        showEmailPublicly: false,
      },
      {
        id: 'psp_2',
        userId: 'usr_participant_2',
        verifiedEvents: 2,
        bio: 'Applied machine learning researcher focused on grounded extraction and evaluation benchmarks.',
        badges: ['Verified Builder'],
        publicSlug: 'daniel-okafor',
        showEmailPublicly: false,
      },
    ],
    auditLogs: [
      {
        id: 'aud_1',
        organizationId: 'org_horizon',
        actorId: 'usr_org_horizon',
        actorName: 'Arjun Mehta',
        action: 'hackathon.published',
        entityType: 'hackathon',
        entityId: 'hk_horizon_ai',
        details: 'Published Horizon Applied AI & Civic Systems Sprint (hybrid mode).',
        createdAt: daysFromNow(-15),
      },
      {
        id: 'aud_2',
        organizationId: 'org_horizon',
        actorId: 'usr_org_horizon',
        actorName: 'Arjun Mehta',
        action: 'judges.auto_allocated',
        entityType: 'judgeAssignment',
        entityId: 'hk_horizon_ai',
        details: 'Allocated 3 judge-team pairs while respecting declared conflict for Marcus Chen.',
        createdAt: hoursFromNow(-4),
      },
      {
        id: 'aud_3',
        organizationId: 'org_horizon',
        actorId: 'usr_judge_1',
        actorName: 'Dr. Hannah Lindqvist',
        action: 'evaluation.submitted',
        entityType: 'evaluation',
        entityId: 'ev_1',
        details: 'Submitted weighted scorecard for PulseRoute Health (86.0 / 100).',
        createdAt: hoursFromNow(-1),
      },
    ],
    chatMessages: [
      {
        id: 'msg_1',
        organizationId: 'org_horizon',
        roomType: 'team',
        roomId: 'tm_pulse',
        senderId: 'usr_participant_2',
        senderName: 'Daniel Okafor',
        senderRole: 'participant',
        content: 'Updated the FHIR export sample in shared resources. Transcript confidence flags look crisp.',
        createdAt: hoursFromNow(-2),
      },
      {
        id: 'msg_2',
        organizationId: 'org_horizon',
        roomType: 'team',
        roomId: 'tm_pulse',
        senderId: 'usr_participant_1',
        senderName: 'Maya Patel',
        senderRole: 'team_leader',
        content: 'Awesome — I pushed version 2 of our submission brief. Joining Demo Room 1 five minutes early.',
        createdAt: hoursFromNow(-1),
      },
    ],
    contactInquiries: [],
    technicalIssues: [
      {
        id: 'iss_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        reportedBy: 'CivicSignal Transit',
        title: 'Audio echo reported on Jitsi Demo Room 2 during rehearsal',
        description: 'Occurs intermittently when two presenters join from the same conference room.',
        severity: 'medium',
        status: 'investigating',
        createdAt: hoursFromNow(-1),
      },
      {
        id: 'iss_2',
        organizationId: 'org_apex',
        hackathonId: 'hk_apex_fintech',
        reportedBy: 'Apex Ops Team',
        title: 'Sandbox webhook retry latency spike on draft submissions',
        description: 'Average delivery latency reached 1.4s during peak rehearsal traffic.',
        severity: 'low',
        status: 'open',
        createdAt: hoursFromNow(-3),
      },
    ],
    subscriptionPlans: [
      {
        id: 'plan_free',
        name: 'Free Starter',
        tier: 'free',
        monthlyPriceInr: 0,
        annualPriceInr: 0,
        maxHackathons: 1,
        maxParticipantsPerEvent: 100,
        maxJudges: 5,
        customBranding: false,
        aiFeatures: false,
        apiAccess: false,
        ssoEnabled: false,
        description: 'Colleges and student chapters running a single seasonal event.',
        active: true,
        createdAt: daysFromNow(-120),
      },
      {
        id: 'plan_pro',
        name: 'Pro Campus',
        tier: 'pro',
        monthlyPriceInr: 12999,
        annualPriceInr: 129990,
        maxHackathons: 8,
        maxParticipantsPerEvent: 1000,
        maxJudges: 30,
        customBranding: true,
        aiFeatures: true,
        apiAccess: true,
        ssoEnabled: false,
        description: 'Multi-track university and independent programs requiring AI triage and custom branding.',
        active: true,
        createdAt: daysFromNow(-120),
      },
      {
        id: 'plan_ent',
        name: 'Enterprise India',
        tier: 'enterprise',
        monthlyPriceInr: 39999,
        annualPriceInr: 399990,
        maxHackathons: 50,
        maxParticipantsPerEvent: 10000,
        maxJudges: 200,
        customBranding: true,
        aiFeatures: true,
        apiAccess: true,
        ssoEnabled: true,
        description: 'Dedicated governance, SSO, GST invoicing, audit export feeds, and unlimited innovation tracks.',
        active: true,
        createdAt: daysFromNow(-120),
      },
    ],
    orgSubscriptions: [
      {
        id: 'sub_org_horizon',
        organizationId: 'org_horizon',
        planId: 'plan_pro',
        status: 'active',
        billingCycle: 'annual',
        amountInr: 129990,
        currentPeriodEnd: daysFromNow(210),
        updatedAt: daysFromNow(-15),
      },
      {
        id: 'sub_org_apex',
        organizationId: 'org_apex',
        planId: 'plan_ent',
        status: 'active',
        billingCycle: 'monthly',
        amountInr: 39999,
        currentPeriodEnd: daysFromNow(18),
        updatedAt: daysFromNow(-12),
      },
    ],
    coupons: [
      {
        id: 'cpn_edu',
        code: 'CAMPUS25',
        discountPct: 25,
        durationMonths: 12,
        maxRedemptions: 50,
        redeemedCount: 6,
        expiresAt: daysFromNow(180),
        active: true,
        createdAt: daysFromNow(-60),
      },
      {
        id: 'cpn_pilot',
        code: 'FOUNDERS15',
        discountPct: 15,
        durationMonths: 6,
        maxRedemptions: 25,
        redeemedCount: 4,
        expiresAt: daysFromNow(90),
        active: true,
        createdAt: daysFromNow(-40),
      },
    ],
    invoices: [
      {
        id: 'inv_1',
        invoiceNumber: 'INV-IN-2026-1041',
        organizationId: 'org_horizon',
        planName: 'Pro Campus (Annual Demo)',
        amountInr: 129990,
        gstRatePct: 18,
        gstAmountInr: Math.round(129990 * 0.18),
        status: 'paid',
        issuedAt: daysFromNow(-30),
        dueAt: daysFromNow(-16),
      },
      {
        id: 'inv_2',
        invoiceNumber: 'INV-IN-2026-1042',
        organizationId: 'org_apex',
        planName: 'Enterprise India (Monthly Demo)',
        amountInr: 39999,
        gstRatePct: 18,
        gstAmountInr: Math.round(39999 * 0.18),
        status: 'open',
        issuedAt: daysFromNow(-5),
        dueAt: daysFromNow(9),
      },
    ],
    supportTickets: [
      {
        id: 'tkt_1',
        ticketNumber: 'HS-SUP-401',
        organizationId: 'org_horizon',
        userId: 'usr_organizer',
        requesterName: 'Vikram Rao',
        requesterEmail: 'vikram.rao@horizon.edu',
        category: 'event_complaint',
        priority: 'high',
        status: 'in_progress',
        subject: 'Demo Room 2 audio echo during team rehearsals',
        description: 'Multiple teams noted intermittent echo when two laptops share one conference table.',
        assignedTo: 'Claire Bennett',
        internalNotes: [
          {
            id: 'tn_1',
            author: 'Claire Bennett',
            text: 'Advised organizer to mute secondary mic devices while investigating Jitsi room settings.',
            createdAt: hoursFromNow(-2),
          },
        ],
        createdAt: hoursFromNow(-4),
        updatedAt: hoursFromNow(-2),
      },
      {
        id: 'tkt_2',
        ticketNumber: 'HS-SUP-402',
        organizationId: 'org_apex',
        userId: 'usr_org_apex',
        requesterName: 'Rachel Kim',
        requesterEmail: 'rachel.kim@apexsystems.io',
        category: 'org_dispute',
        priority: 'medium',
        status: 'open',
        subject: 'Requesting higher judge seat limit for Q1 track',
        description: 'Our upcoming reliability sprint requires 45 external judges across 6 tracks.',
        assignedTo: 'Claire Bennett',
        internalNotes: [],
        createdAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1),
      },
    ],
    announcements: [
      {
        id: 'ann_1',
        title: 'ANEXA Security Baseline Reminder',
        body: 'All Organization Owners and Admins are encouraged to enable MFA prior to final judging windows.',
        type: 'global',
        audience: 'org_owners',
        channels: ['in_app'],
        status: 'sent',
        sentAt: daysFromNow(-3),
        recipientCount: 4,
        emailNote: 'In-app channel only.',
        createdBy: 'Claire Bennett',
        createdAt: daysFromNow(-3),
      },
    ],
    trustCases: [
      {
        id: 'tc_1',
        caseNumber: 'HS-TRU-201',
        organizationId: 'org_horizon',
        type: 'submission_similarity',
        severity: 'medium',
        entityType: 'submission',
        entityId: 'sub_cite',
        entityLabel: 'CiteCheck Labs (31% overlap)',
        summary: 'Automated text overlap check matched shared boilerplate phrasing with PulseRoute Health.',
        evidence: '31% lexical similarity on methodology paragraph. Requires human reviewer confirmation.',
        source: 'system',
        status: 'open',
        assignedTo: 'Claire Bennett',
        history: [
          {
            id: 'tch_1',
            actor: 'System Check',
            action: 'case.opened',
            note: 'Flagged for human verification only — zero automated penalties applied.',
            createdAt: hoursFromNow(-5),
          },
        ],
        createdAt: hoursFromNow(-5),
        updatedAt: hoursFromNow(-5),
      },
    ],
    apiKeys: [
      {
        id: 'key_seed_1',
        name: 'Internal Analytics Exporter',
        prefix: 'hs_live_8c41...',
        keyHash: crypto.createHash('sha256').update('demo-placeholder-non-functional').digest('hex'),
        scopes: ['read:organizations', 'read:hackathons'],
        createdBy: 'Claire Bennett',
        status: 'active',
        requestCount: 142,
        createdAt: daysFromNow(-21),
      },
    ],
    webhooks: [
      {
        id: 'wh_seed_1',
        name: 'Horizon Slack Ops Relay',
        url: 'https://hooks.example.org/hacksphere-ops',
        events: ['hackathon.published', 'submission.received'],
        active: true,
        signingHint: 'whsec_••••9a4c',
        lastDeliveryStatus: 'never',
        createdAt: daysFromNow(-18),
      },
    ],
    securitySessions: [],
    loginEvents: [
      {
        id: 'log_seed_1',
        userId: 'usr_super',
        email: 'claire.bennett@hacksphere.app',
        status: 'success',
        ipAddress: '10.0.14.22',
        userAgent: 'Chrome / macOS',
        createdAt: hoursFromNow(-2),
      },
      {
        id: 'log_seed_2',
        email: 'unknown.admin@example.net',
        status: 'failed',
        ipAddress: '198.51.100.42',
        userAgent: 'curl/8.4.0',
        reason: 'Invalid credentials',
        createdAt: hoursFromNow(-6),
      },
    ],
    dataRequests: [
      {
        id: 'dr_seed_1',
        type: 'export',
        userId: 'usr_participant_2',
        userEmail: 'daniel.okafor@horizon.edu',
        status: 'pending',
        note: 'Requested portable archive of hackathon submissions and certificates.',
        createdAt: daysFromNow(-2),
        updatedAt: daysFromNow(-2),
      },
    ],
    scheduledReports: [
      {
        id: 'sr_seed_1',
        name: 'Weekly Executive Growth Brief',
        reportType: 'platform_growth',
        frequency: 'weekly',
        recipients: 'ops@hacksphere.app',
        format: 'csv',
        active: true,
        createdAt: daysFromNow(-10),
      },
    ],
    apiLogs: [],
    platformSettings: {
      platformName: 'ANEXA',
      tagline: 'Create. Compete. Collaborate. Innovate.',
      logoUrl: '',
      supportEmail: 'support@hacksphere.app',
      homepageBannerTitle: 'Season 2026 Submissions Open',
      homepageBannerText: 'Verified universities and engineering teams can now apply for Spring tracks.',
      homepageBannerEnabled: true,
      maintenanceMode: false,
      maintenanceMessage: 'ANEXA is undergoing scheduled maintenance and will return shortly.',
      enforce2FAForAdmins: true,
      sessionTimeoutHours: 24,
      maxFailedLoginAlerts: 5,
      allowPublicRegistration: true,
      allowNewOrganizations: true,
      emailSenderName: 'ANEXA Platform',
      emailFromAddress: 'no-reply@hacksphere.app',
      digestNotificationsEnabled: true,
      country: 'India',
      currency: 'INR',
      timezone: 'Asia/Kolkata (IST)',
      gstRatePct: 18,
      featureFlags: {
        aiIntelligenceCenter: true,
        codingChallenges: true,
        publicCertificates: true,
        sponsorPortal: true,
        webhookDelivery: true,
        teamMatching: true,
      },
      updatedAt: daysFromNow(-5),
    },
    orgCustomRoles: [
      ...DEFAULT_ROLE_TEMPLATES.map((t) => ({
        id: `${t.id}_horizon`,
        organizationId: 'org_horizon',
        name: t.name,
        description: t.description,
        permissions: [...t.permissions],
        isTemplate: true,
        createdBy: 'Arjun Mehta',
        createdAt: daysFromNow(-60),
        updatedAt: daysFromNow(-20),
      })),
      ...DEFAULT_ROLE_TEMPLATES.slice(0, 3).map((t) => ({
        id: `${t.id}_apex`,
        organizationId: 'org_apex',
        name: t.name,
        description: t.description,
        permissions: [...t.permissions],
        isTemplate: true,
        createdBy: 'Rachel Kim',
        createdAt: daysFromNow(-50),
        updatedAt: daysFromNow(-15),
      })),
    ],
    orgStaffInvites: [
      {
        id: 'inv_staff_1',
        organizationId: 'org_horizon',
        name: 'Ananya Deshmukh',
        email: 'ananya.deshmukh@horizon.edu',
        role: 'org_admin',
        customRoleId: 'tpl_sponsorship_admin_horizon',
        responsibilities: 'Coordinate partner proposals and deliverable tracking for Season 2026.',
        permissions: ['sponsorship.view', 'sponsorship.enquiries', 'sponsorship.proposals', 'sponsorship.deliverables'],
        status: 'pending',
        invitedBy: 'Arjun Mehta',
        createdAt: daysFromNow(-3),
      },
    ],
    sponsorPackages: [
      {
        id: 'pkg_title_h',
        organizationId: 'org_horizon',
        tier: 'title',
        name: 'Title Sponsor',
        priceInr: 1000000,
        targetContributionInr: 1000000,
        totalSlots: 1,
        filledSlots: 1,
        benefits: ['Co-branding on all event stages', 'Dedicated keynote slot', 'Exclusive recruitment booth', 'Access to opt-in finalist resumes'],
        brandingVisibility: 'Primary hero placement across website, banners & certificates',
        logoPlacement: 'Header lockup, stage backdrop, digital passes & certificates',
        promotionalOps: '4 dedicated social features, keynote video & newsletter spotlight',
        eventPrivileges: 'Up to 6 mentor/judge seats + custom problem statement',
        exclusivity: 'Category exclusivity in Cloud & AI Infrastructure',
        active: true,
        approvedBy: 'Arjun Mehta',
        createdAt: daysFromNow(-50),
        updatedAt: daysFromNow(-12),
      },
      {
        id: 'pkg_platinum_h',
        organizationId: 'org_horizon',
        tier: 'platinum',
        name: 'Platinum Sponsor',
        priceInr: 600000,
        targetContributionInr: 600000,
        totalSlots: 2,
        filledSlots: 1,
        benefits: ['Named innovation track', 'Opening ceremony mention', 'Demo booth & talent access'],
        brandingVisibility: 'High visibility across event pages and auditorium screens',
        logoPlacement: 'Track banners, slide decks & participant handbooks',
        promotionalOps: '2 social campaigns & email blast inclusion',
        eventPrivileges: 'Up to 4 judge/mentor seats',
        exclusivity: 'Non-exclusive',
        active: true,
        approvedBy: 'Arjun Mehta',
        createdAt: daysFromNow(-48),
        updatedAt: daysFromNow(-12),
      },
      {
        id: 'pkg_gold_h',
        organizationId: 'org_horizon',
        tier: 'gold',
        name: 'Gold Sponsor',
        priceInr: 350000,
        targetContributionInr: 350000,
        totalSlots: 3,
        filledSlots: 1,
        benefits: ['Logo on event site', 'API workshop slot', 'Opt-in resume digest'],
        brandingVisibility: 'Featured sponsor grid on event microsite',
        logoPlacement: 'Sponsor wall & closing showcase',
        promotionalOps: '1 social feature post',
        eventPrivileges: '2 mentor seats',
        exclusivity: 'Non-exclusive',
        active: true,
        approvedBy: 'Arjun Mehta',
        createdAt: daysFromNow(-45),
        updatedAt: daysFromNow(-12),
      },
      {
        id: 'pkg_silver_h',
        organizationId: 'org_horizon',
        tier: 'silver',
        name: 'Silver Sponsor',
        priceInr: 150000,
        targetContributionInr: 150000,
        totalSlots: 5,
        filledSlots: 0,
        benefits: ['Website logo listing', 'Mention in closing ceremony', 'Mentor office hours slot'],
        brandingVisibility: 'Standard sponsor section',
        logoPlacement: 'Website footer & event brochure',
        promotionalOps: 'Included in partner thank-you post',
        eventPrivileges: '1 mentor seat',
        exclusivity: 'Non-exclusive',
        active: true,
        approvedBy: 'Arjun Mehta',
        createdAt: daysFromNow(-45),
        updatedAt: daysFromNow(-12),
      },
      {
        id: 'pkg_bronze_h',
        organizationId: 'org_horizon',
        tier: 'bronze',
        name: 'Bronze Sponsor',
        priceInr: 75000,
        targetContributionInr: 75000,
        totalSlots: 8,
        filledSlots: 0,
        benefits: ['Community partner credit', 'Digital swag coupon inclusion'],
        brandingVisibility: 'Partner directory listing',
        logoPlacement: 'Digital handbook',
        promotionalOps: 'Event wrap-up acknowledgement',
        eventPrivileges: 'Observer passes (2)',
        exclusivity: 'Non-exclusive',
        active: true,
        approvedBy: 'Arjun Mehta',
        createdAt: daysFromNow(-45),
        updatedAt: daysFromNow(-12),
      },
    ],
    sponsorRecords: [
      {
        id: 'spn_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        packageId: 'pkg_title_h',
        packageName: 'Title Sponsor',
        companyName: 'Northstar Cloud Ventures',
        contactName: 'Elena Vance',
        contactEmail: 'elena.vance@northstarcloud.io',
        status: 'confirmed',
        proposedAmountInr: 1000000,
        deliverables: [
          { id: 'del_1', title: 'Main stage logo lockup approved', done: true },
          { id: 'del_2', title: 'Cloud credits coupon distributed to teams', done: true },
          { id: 'del_3', title: 'Post-event finalist showcase report', done: false },
        ],
        ownerApproved: true,
        notes: 'Confirmed Season 2026 Title partner.',
        history: [
          { id: 'sh_1', actor: 'Priya Nair', note: 'Shared approved Title Sponsor deck.', createdAt: daysFromNow(-28) },
          { id: 'sh_2', actor: 'Arjun Mehta', note: 'Approved final partnership terms.', createdAt: daysFromNow(-22) },
        ],
        createdBy: 'Priya Nair',
        createdAt: daysFromNow(-30),
        updatedAt: daysFromNow(-2),
      },
      {
        id: 'spn_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        packageId: 'pkg_platinum_h',
        packageName: 'Platinum Sponsor',
        companyName: 'Sahyadri FinTech Stack',
        contactName: 'Rohan Kulkarni',
        contactEmail: 'rohan@sahyadrifintech.in',
        status: 'confirmed',
        proposedAmountInr: 600000,
        deliverables: [
          { id: 'del_4', title: 'Track naming banner published', done: true },
          { id: 'del_5', title: 'API workshop scheduled', done: false },
        ],
        ownerApproved: true,
        notes: 'Confirmed payment schedule via NEFT.',
        history: [{ id: 'sh_3', actor: 'Arjun Mehta', note: 'Confirmed Platinum slot.', createdAt: daysFromNow(-14) }],
        createdBy: 'Priya Nair',
        createdAt: daysFromNow(-20),
        updatedAt: daysFromNow(-5),
      },
      {
        id: 'spn_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_climate',
        packageId: 'pkg_gold_h',
        packageName: 'Gold Sponsor',
        companyName: 'Kaveri Clean Energy',
        contactName: 'Meera Iyer',
        contactEmail: 'meera.iyer@kavericlear.in',
        status: 'pending_approval',
        proposedAmountInr: 297500,
        discountRequestedPct: 15,
        specialTerms: 'Requesting 15% educational discount in exchange for hardware kit prizes worth ₹1,20,000.',
        followUpDate: daysFromNow(4),
        deliverables: [
          { id: 'del_6', title: 'Hardware kit logistics review', done: false },
        ],
        ownerApproved: false,
        notes: 'Submitted by Priya Nair for Owner discount approval.',
        history: [{ id: 'sh_4', actor: 'Priya Nair', note: 'Escalated 15% discount request to Owner Approval Center.', createdAt: daysFromNow(-2) }],
        createdBy: 'Priya Nair',
        createdAt: daysFromNow(-7),
        updatedAt: daysFromNow(-2),
      },
    ],
    orgBudgets: [
      {
        id: 'bdg_horizon',
        organizationId: 'org_horizon',
        fiscalYear: 'FY 2026–27',
        totalBudgetInr: 3500000,
        allocations: [
          { hackathonId: 'hk_horizon_ai', amountInr: 1850000, note: 'Flagship hybrid event prizes, venue, and catering' },
          { hackathonId: 'hk_horizon_climate', amountInr: 1100000, note: 'Online challenge prizes & outreach' },
        ],
        updatedAt: daysFromNow(-10),
      },
      {
        id: 'bdg_apex',
        organizationId: 'org_apex',
        fiscalYear: 'FY 2026–27',
        totalBudgetInr: 4200000,
        allocations: [
          { hackathonId: 'hk_apex_fintech', amountInr: 2800000, note: 'National engineering cup prizes & infra' },
        ],
        updatedAt: daysFromNow(-8),
      },
    ],
    orgExpenses: [
      {
        id: 'exp_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Main Auditorium AV & Live Streaming Setup',
        category: 'venue',
        vendor: 'Dakshin Stage & AV Pvt Ltd',
        amountInr: 245000,
        gstPct: 18,
        status: 'paid',
        receiptNote: 'GST Invoice #DS-8821 attached in Documents.',
        requestedBy: 'Vikram Rao',
        reviewedBy: 'Arjun Mehta',
        incurredAt: daysFromNow(-6),
        createdAt: daysFromNow(-8),
      },
      {
        id: 'exp_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: '48-Hour Participant Catering & Refreshments',
        category: 'catering',
        vendor: 'Annapurna Campus Foods',
        amountInr: 180000,
        gstPct: 5,
        status: 'approved',
        requestedBy: 'Vikram Rao',
        reviewedBy: 'Arjun Mehta',
        incurredAt: daysFromNow(-1),
        createdAt: daysFromNow(-4),
      },
      {
        id: 'exp_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Participant Hoodies, Lanyards & Swag Kits',
        category: 'swag',
        vendor: 'Bengaluru Merch Collective',
        amountInr: 112000,
        gstPct: 12,
        status: 'pending',
        requestedBy: 'Priya Nair',
        incurredAt: daysFromNow(1),
        createdAt: hoursFromNow(-18),
      },
    ],
    orgResources: [
      {
        id: 'res_1',
        organizationId: 'org_horizon',
        type: 'venue',
        name: 'Ramanujan Innovation Auditorium',
        details: '320-seat auditorium with dual LED projectors, power rails, and backup fiber.',
        quantity: 1,
        location: 'Block A, Ground Floor, Bengaluru Campus',
        contact: 'Facilities Desk · +91 80 4120 7791',
        availability: 'allocated',
        assignedHackathonId: 'hk_horizon_ai',
        createdAt: daysFromNow(-40),
      },
      {
        id: 'res_2',
        organizationId: 'org_horizon',
        type: 'equipment',
        name: 'Hybrid Demo Mic & Capture Kits',
        details: 'Wireless lapel mics, USB capture cards, and tripod webcams for hybrid pitches.',
        quantity: 6,
        location: 'AV Control Room',
        availability: 'allocated',
        assignedHackathonId: 'hk_horizon_ai',
        createdAt: daysFromNow(-30),
      },
      {
        id: 'res_3',
        organizationId: 'org_horizon',
        type: 'volunteer',
        name: 'IEEE Student Volunteer Corps',
        details: 'Check-in desk, runner support, and stage pacing volunteers.',
        quantity: 22,
        contact: 'volunteer-leads@horizon.edu',
        availability: 'available',
        createdAt: daysFromNow(-20),
      },
    ],
    orgAnnouncements: [
      {
        id: 'oann_1',
        organizationId: 'org_horizon',
        title: 'Rehearsal Audio Check Complete for Demo Rooms',
        body: 'Event organizers and judges should join their rooms 10 minutes before IST slot timings to verify microphones.',
        audience: 'staff_admins',
        channel: 'in_app',
        status: 'sent',
        sentAt: hoursFromNow(-12),
        recipientCount: 4,
        createdBy: 'Arjun Mehta',
        createdAt: hoursFromNow(-12),
      },
    ],
    orgDocuments: [
      {
        id: 'odoc_1',
        organizationId: 'org_horizon',
        title: 'AICTE & Institutional Verification Letter',
        category: 'verification',
        fileName: 'horizon-institute-verification-2026.pdf',
        mimeNote: 'application/pdf',
        urlOrRef: 'vault://org_horizon/verification/horizon-institute-verification-2026.pdf',
        visibility: 'owner_only',
        sizeLabel: '1.2 MB',
        uploadedBy: 'Arjun Mehta',
        version: 1,
        createdAt: daysFromNow(-60),
        updatedAt: daysFromNow(-60),
      },
      {
        id: 'odoc_2',
        organizationId: 'org_horizon',
        title: 'Season 2026 Approved Sponsorship Deck',
        category: 'sponsorship',
        fileName: 'hacksphere-horizon-sponsorship-deck-v3.pdf',
        mimeNote: 'application/pdf',
        urlOrRef: 'vault://org_horizon/sponsorship/sponsorship-deck-v3.pdf',
        visibility: 'admins',
        sizeLabel: '4.6 MB',
        uploadedBy: 'Priya Nair',
        version: 3,
        createdAt: daysFromNow(-32),
        updatedAt: daysFromNow(-10),
      },
      {
        id: 'odoc_3',
        organizationId: 'org_horizon',
        title: 'FY 2026–27 Q1 Hackathon Budget Sheet',
        category: 'financial',
        fileName: 'horizon-budget-q1-fy26-27.xlsx',
        mimeNote: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        urlOrRef: 'vault://org_horizon/finance/budget-q1-fy26-27.xlsx',
        visibility: 'owner_only',
        sizeLabel: '640 KB',
        uploadedBy: 'Arjun Mehta',
        version: 2,
        createdAt: daysFromNow(-15),
        updatedAt: daysFromNow(-5),
      },
    ],
    orgApprovals: [
      {
        id: 'apr_1',
        organizationId: 'org_horizon',
        title: '15% Educational Discount — Kaveri Clean Energy (Gold)',
        category: 'sponsorship_discount',
        requestedBy: 'Priya Nair',
        requestedByRole: 'org_admin',
        description: 'Kaveri Clean Energy requests a 15% discount (₹52,500 off ₹3,50,000) in exchange for supplying hardware sensor kits worth ₹1,20,000 as track prizes.',
        amountInr: 297500,
        relatedEntityType: 'sponsorRecord',
        relatedEntityId: 'spn_3',
        documentRefs: ['odoc_2'],
        status: 'pending',
        history: [
          { id: 'ah_1', actor: 'Priya Nair', action: 'submitted', note: 'Forwarded after initial sponsor call.', createdAt: daysFromNow(-2) },
        ],
        createdAt: daysFromNow(-2),
      },
      {
        id: 'apr_2',
        organizationId: 'org_horizon',
        title: 'Swag Kit Expense Approval (₹1,12,000 + 12% GST)',
        category: 'financial',
        requestedBy: 'Priya Nair',
        requestedByRole: 'org_admin',
        description: 'Approve vendor quote from Bengaluru Merch Collective for 250 participant kits prior to printing.',
        amountInr: 112000,
        relatedEntityType: 'orgExpense',
        relatedEntityId: 'exp_3',
        documentRefs: ['odoc_3'],
        status: 'pending',
        history: [
          { id: 'ah_2', actor: 'Priya Nair', action: 'submitted', note: 'Requires Owner sign-off (exceeds ₹50,000 threshold).', createdAt: hoursFromNow(-18) },
        ],
        createdAt: hoursFromNow(-18),
      },
    ],
    orgTasks: [
      {
        id: 'tsk_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_climate',
        title: 'Follow up with Kaveri Clean Energy on hardware prize logistics',
        description: 'Confirm shipping timeline and kit value breakdown ahead of Owner approval decision on the 15% educational discount.',
        category: 'sponsorship',
        priority: 'high',
        status: 'in_progress',
        assigneeUserId: 'usr_org_admin',
        assigneeName: 'Priya Nair',
        createdByUserId: 'usr_org_horizon',
        createdByName: 'Arjun Mehta',
        dueDate: daysFromNow(3),
        attachmentRefs: ['odoc_2'],
        comments: [
          { id: 'tc_1', author: 'Arjun Mehta', text: 'Please verify GST invoice eligibility for the hardware kits.', createdAt: daysFromNow(-1) },
        ],
        history: [
          { id: 'th_1', actor: 'Arjun Mehta', action: 'assigned', note: 'Created and assigned to Priya Nair.', createdAt: daysFromNow(-2) },
        ],
        createdAt: daysFromNow(-2),
        updatedAt: daysFromNow(-1),
      },
      {
        id: 'tsk_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Coordinate auditorium seating & mentor check-in desk',
        description: 'Sync with Event Organizer Vikram Rao to confirm AV checks and mentor passes for the hybrid sprint finale.',
        category: 'events',
        priority: 'medium',
        status: 'pending',
        assigneeUserId: 'usr_org_admin',
        assigneeName: 'Priya Nair',
        createdByUserId: 'usr_org_horizon',
        createdByName: 'Arjun Mehta',
        dueDate: daysFromNow(5),
        attachmentRefs: [],
        comments: [],
        history: [
          { id: 'th_2', actor: 'Arjun Mehta', action: 'assigned', note: 'Assigned ahead of Grand Finale week.', createdAt: daysFromNow(-1) },
        ],
        createdAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1),
      },
      {
        id: 'tsk_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Collect Sahyadri FinTech API workshop deck',
        description: 'Obtain final presentation slides and speaker bio for Track Sponsor deliverable tracking.',
        category: 'sponsorship',
        priority: 'medium',
        status: 'under_review',
        assigneeUserId: 'usr_org_admin',
        assigneeName: 'Priya Nair',
        createdByUserId: 'usr_org_horizon',
        createdByName: 'Arjun Mehta',
        dueDate: daysFromNow(2),
        attachmentRefs: [],
        comments: [],
        history: [
          { id: 'th_3', actor: 'Priya Nair', action: 'updated', note: 'Draft slide deck received; reviewing branding placement.', createdAt: hoursFromNow(-10) },
        ],
        createdAt: daysFromNow(-4),
        updatedAt: hoursFromNow(-10),
      },
    ],
    orgAnnouncementTemplates: [
      {
        id: 'atpl_1',
        organizationId: 'org_horizon',
        name: 'Submission Deadline Reminder',
        title: 'Reminder: Final Submissions Close Soon (IST)',
        body: 'All participating teams must finalize their repository link, demo deck, and project summary before the deadline displayed in India Standard Time (IST).',
        audience: 'participants',
        createdBy: 'Arjun Mehta',
        createdAt: daysFromNow(-20),
      },
      {
        id: 'atpl_2',
        organizationId: 'org_horizon',
        name: 'Sponsor Onboarding Notice',
        title: 'Partner Deliverables & Branding Assets Checklist',
        body: 'Please share your high-resolution vector logo, workshop abstract, and mentor contact names so our operations team can finalize placements.',
        audience: 'staff_admins',
        createdBy: 'Arjun Mehta',
        createdAt: daysFromNow(-15),
      },
    ],
    orgMembershipRequests: [
      {
        id: 'mreq_1',
        organizationId: 'org_horizon',
        name: 'Sneha Kulkarni',
        email: 'sneha.k@horizon.edu',
        requestedRole: 'mentor',
        reason: 'Systems architect interested in mentoring Applied AI teams during office hours.',
        status: 'pending',
        createdAt: daysFromNow(-2),
        updatedAt: daysFromNow(-2),
      },
      {
        id: 'mreq_2',
        organizationId: 'org_horizon',
        name: 'Karthik Reddy',
        email: 'karthik.r@horizon.edu',
        requestedRole: 'judge',
        reason: 'Senior ML Engineer invited by Horizon faculty for clean grid track reviews.',
        status: 'pending',
        createdAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1),
      },
    ],
    eventScheduleItems: [
      {
        id: 'sch_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Opening Keynote: Civic AI Systems in India',
        type: 'speaker',
        description: 'Keynote covering public digital infrastructure, ethics, and problem statement walkthrough.',
        startTime: daysFromNow(1),
        endTime: hoursFromNow(25),
        location: 'Main Auditorium (Block A)',
        meetingUrl: 'https://meet.jit.si/hacksphere-horizon-keynote',
        hostName: 'Dr. Ananya Bose',
        status: 'scheduled',
        createdBy: 'Vikram Rao',
        createdAt: daysFromNow(-3),
      },
      {
        id: 'sch_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Mentor Office Hours — Healthcare & Applied AI',
        type: 'mentor',
        description: 'Drop-in technical architecture and dataset review slots for active teams.',
        startTime: hoursFromNow(30),
        endTime: hoursFromNow(32),
        location: 'Virtual Room B',
        meetingUrl: 'https://meet.jit.si/hacksphere-horizon-mentors',
        hostName: 'Vikram Rao',
        status: 'scheduled',
        createdBy: 'Vikram Rao',
        createdAt: daysFromNow(-2),
      },
      {
        id: 'sch_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Judge Calibration & Rubric Alignment',
        type: 'judge',
        description: 'Final walkthrough of scoring weights and conflict declarations before pitch round.',
        startTime: daysFromNow(2),
        endTime: hoursFromNow(49),
        location: 'Boardroom 2 / Hybrid Link',
        meetingUrl: 'https://meet.jit.si/hacksphere-horizon-judges',
        hostName: 'Vikram Rao',
        status: 'scheduled',
        createdBy: 'Vikram Rao',
        createdAt: daysFromNow(-1),
      },
      {
        id: 'sch_4',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_climate',
        title: 'Clean Grid Track Orientation Webinar',
        type: 'workshop',
        description: 'Overview of grid forecasting datasets and submission format.',
        startTime: daysFromNow(5),
        endTime: hoursFromNow(121),
        location: 'Online Webinar Room',
        meetingUrl: 'https://meet.jit.si/hacksphere-climate-orient',
        hostName: 'Vikram Rao',
        status: 'scheduled',
        createdBy: 'Vikram Rao',
        createdAt: daysFromNow(-1),
      },
    ],
    eventTasks: [
      {
        id: 'etask_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Verify mentor check-in roster for Hybrid Hall A',
        description: 'Confirm ID badges, Wi-Fi vouchers, and backup mics for afternoon mentoring.',
        category: 'logistics',
        priority: 'high',
        status: 'in_progress',
        assigneeUserId: 'usr_organizer',
        assigneeName: 'Vikram Rao',
        dueDate: daysFromNow(1),
        createdBy: 'Arjun Mehta',
        createdAt: daysFromNow(-2),
        updatedAt: daysFromNow(-1),
      },
      {
        id: 'etask_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Run Smart Judge Allocation before Round 2 freeze',
        description: 'Ensure every qualified team has 2 conflict-free judges assigned.',
        category: 'judging',
        priority: 'urgent',
        status: 'pending',
        assigneeUserId: 'usr_organizer',
        assigneeName: 'Vikram Rao',
        dueDate: daysFromNow(2),
        createdBy: 'Arjun Mehta',
        createdAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1),
      },
      {
        id: 'etask_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_climate',
        title: 'Review pending Clean Grid registration applications',
        description: 'Approve eligible student entries and notify waitlisted participants.',
        category: 'registrations',
        priority: 'medium',
        status: 'pending',
        assigneeUserId: 'usr_organizer',
        assigneeName: 'Vikram Rao',
        dueDate: daysFromNow(3),
        createdBy: 'Arjun Mehta',
        createdAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1),
      },
    ],
    eventStaff: [
      {
        id: 'estaff_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'Rohan Desai',
        email: 'rohan.desai@horizon.edu',
        roleLabel: 'Check-In Desk Lead',
        assignedArea: 'Main Gate & Registration Desk',
        shift: '08:00 – 16:00 IST',
        status: 'active',
        notes: 'Handles QR attendance scans and participant kit distribution.',
        createdAt: daysFromNow(-4),
      },
      {
        id: 'estaff_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        name: 'Meera Iyer',
        email: 'meera.iyer@horizon.edu',
        roleLabel: 'AV & Virtual Room Coordinator',
        assignedArea: 'Auditorium & Jitsi Rooms',
        shift: '09:00 – 18:00 IST',
        status: 'active',
        notes: 'Manages pitch deck switching and hybrid stream audio.',
        createdAt: daysFromNow(-4),
      },
    ],
    eventApprovals: [
      {
        id: 'eapr_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        type: 'date_change',
        title: 'Extend Prototype Submission Deadline by 2 Hours',
        description: 'Minor extension requested due to campus power maintenance window between 14:00 and 15:30 IST.',
        reason: 'Protects fairness for on-site hybrid teams experiencing UPS failover.',
        documentRefs: ['campus-maintenance-circular.pdf'],
        requestedByUserId: 'usr_organizer',
        requestedByName: 'Vikram Rao',
        status: 'submitted',
        history: [
          {
            id: 'eah_1',
            actor: 'Vikram Rao',
            action: 'submitted',
            note: 'Submitted to Organization Owner for policy approval.',
            createdAt: daysFromNow(-1),
          },
        ],
        createdAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1),
      },
    ],
    eventIssues: [
      {
        id: 'eiss_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        title: 'Team unable to upload demo video link',
        description: 'Team Pulse flagged a validation error when pasting a shortened link.',
        category: 'submission',
        priority: 'medium',
        status: 'in_progress',
        reportedBy: 'Maya Patel',
        assignedTo: 'Vikram Rao',
        internalNotes: [
          {
            id: 'ein_1',
            author: 'Vikram Rao',
            text: 'Asked team to use full https:// URL; monitoring retry.',
            createdAt: hoursFromNow(-3),
          },
        ],
        createdAt: hoursFromNow(-5),
        updatedAt: hoursFromNow(-3),
      },
      {
        id: 'eiss_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_climate',
        title: 'Track eligibility clarification request',
        description: 'Graduate scholar asked whether cross-department teams qualify for Demand Forecasting.',
        category: 'eligibility',
        priority: 'low',
        status: 'open',
        reportedBy: 'Maya Patel',
        assignedTo: 'Vikram Rao',
        internalNotes: [],
        createdAt: daysFromNow(-1),
        updatedAt: daysFromNow(-1),
      },
    ],
    teamJoinRequests: [
      {
        id: 'tjr_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        teamId: 'tm_pulse',
        teamName: 'PulseRoute Health',
        userId: 'usr_participant_3',
        userName: 'Sofia Alvarez',
        userEmail: 'sofia.alvarez@horizon.edu',
        message: 'I can help polish the patient intake UX, accessibility flow, and final pitch deck!',
        skills: ['Figma', 'UX Research', 'Accessibility', 'React'],
        status: 'pending',
        createdAt: hoursFromNow(-6),
      },
    ],
    projectMilestones: [
      {
        id: 'pm_1',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        teamId: 'tm_pulse',
        title: 'Multilingual triage prompt & FHIR schema',
        description: 'Finalize English, Hindi, and Kannada intake schema mapping to HL7 FHIR.',
        assigneeName: 'Daniel Okafor',
        dueDate: hoursFromNow(-8),
        status: 'done',
        createdBy: 'Maya Patel',
        createdAt: daysFromNow(-2),
        updatedAt: hoursFromNow(-8),
      },
      {
        id: 'pm_2',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        teamId: 'tm_pulse',
        title: 'Voice-assisted clinic intake UI',
        description: 'Responsive mobile-first form with live queue confirmation and accessibility checks.',
        assigneeName: 'Maya Patel',
        dueDate: hoursFromNow(14),
        status: 'in_progress',
        createdBy: 'Maya Patel',
        createdAt: daysFromNow(-1),
        updatedAt: hoursFromNow(-2),
      },
      {
        id: 'pm_3',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        teamId: 'tm_pulse',
        title: 'End-to-end demo recording & pitch deck',
        description: 'Record 3-minute walkthrough, verify live URL, and finalize 8-slide deck.',
        assigneeName: 'Maya Patel',
        dueDate: hoursFromNow(28),
        status: 'todo',
        createdBy: 'Maya Patel',
        createdAt: hoursFromNow(-12),
        updatedAt: hoursFromNow(-12),
      },
    ],
    participantProjects: [
      {
        id: 'proj_pulse',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        teamId: 'tm_pulse',
        title: 'PulseRoute Multilingual Clinic Intake',
        description: 'Voice and text patient intake assistant that routes primary health centre visitors to the right specialist queue in local languages.',
        domain: 'Healthcare Access',
        techStack: ['React', 'TypeScript', 'Node.js', 'Python', 'FastAPI', 'PostgreSQL'],
        githubUrl: 'https://github.com/horizon-tech-labs/pulseroute-health',
        demoUrl: 'https://pulseroute-demo.horizon.edu',
        docsUrl: 'https://github.com/horizon-tech-labs/pulseroute-health/blob/main/README.md',
        presentationUrl: 'https://horizon.edu/demos/pulseroute-deck.pdf',
        imageUrls: ['/src/assets/images/hackathon_ai_banner_1797838080485.jpg'],
        progressPct: 72,
        history: [
          {
            id: 'ph_1',
            actor: 'Daniel Okafor',
            summary: 'Completed FHIR schema & multilingual triage API endpoints.',
            createdAt: hoursFromNow(-8),
          },
          {
            id: 'ph_2',
            actor: 'Maya Patel',
            summary: 'Added responsive queue status dashboard and accessibility pass.',
            createdAt: hoursFromNow(-2),
          },
        ],
        updatedBy: 'Maya Patel',
        updatedAt: hoursFromNow(-2),
      },
      {
        id: 'proj_civic',
        organizationId: 'org_horizon',
        hackathonId: 'hk_horizon_ai',
        teamId: 'tm_civic',
        title: 'CivicSignal Accessible Detour Guide',
        description: 'Real-time transit detour alerts tailored for wheelchair users and visually impaired commuters.',
        domain: 'Civic Infrastructure',
        techStack: ['React', 'Figma', 'TypeScript', 'MapLibre'],
        githubUrl: 'https://github.com/horizon-tech-labs/civicsignal',
        demoUrl: '',
        docsUrl: '',
        presentationUrl: '',
        imageUrls: [],
        progressPct: 48,
        history: [
          {
            id: 'ph_3',
            actor: 'Sofia Alvarez',
            summary: 'Published accessible route wireframes and screen-reader flows.',
            createdAt: hoursFromNow(-10),
          },
        ],
        updatedBy: 'Sofia Alvarez',
        updatedAt: hoursFromNow(-10),
      },
    ],
    announcementReads: [],
    participantReminders: [
      {
        id: 'rem_1',
        userId: 'usr_participant_1',
        hackathonId: 'hk_horizon_ai',
        title: 'Review Round 2 prototype rubric before demo freeze',
        dueAt: hoursFromNow(18),
        category: 'deadline',
        completed: false,
        createdAt: hoursFromNow(-5),
      },
      {
        id: 'rem_2',
        userId: 'usr_participant_1',
        hackathonId: 'hk_horizon_ai',
        title: 'Prepare questions for Marcus Chen mentor office hours',
        dueAt: hoursFromNow(6),
        category: 'mentor',
        completed: false,
        createdAt: hoursFromNow(-4),
      },
    ],
    panelDiscussions: [],
    judgeSupportRequests: [],
    sponsorCompanies: [],
    sponsorRepresentatives: [],
    sponsorProposals: [],
    sponsorBrandAssets: [],
    sponsorDeliverables: [],
    sponsorInvoices: [],
    sponsorDocuments: [],
    sponsorMessages: [],
    sponsorNotifications: [],
    sponsorNotificationPrefs: [],
  };
}

class JsonDatabase {
  public data: DatabaseSchema;
  private saveTimer: NodeJS.Timeout | null = null;
  private isWriting = false;

  constructor() {
    this.data = this.load();
  }

  private load(): DatabaseSchema {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (fs.existsSync(DB_FILE)) {
        const raw = fs.readFileSync(DB_FILE, 'utf8');
        const parsed = JSON.parse(raw) as DatabaseSchema;
        if (parsed && Array.isArray(parsed.users) && Array.isArray(parsed.organizations)) {
          const seed = buildSeedData();
          let changed = false;
          for (const u of seed.users) {
            if (!parsed.users.some((existing) => existing.id === u.id)) {
              parsed.users.push(u);
              changed = true;
            }
          }
          for (const m of seed.memberships) {
            if (!parsed.memberships.some((existing) => existing.id === m.id)) {
              parsed.memberships.push(m);
              changed = true;
            }
          }
          // Backfill Super Admin collections & governance defaults for pre-existing DB snapshots
          const arrayKeys: (keyof DatabaseSchema)[] = [
            'subscriptionPlans',
            'orgSubscriptions',
            'coupons',
            'invoices',
            'supportTickets',
            'announcements',
            'trustCases',
            'apiKeys',
            'webhooks',
            'securitySessions',
            'loginEvents',
            'dataRequests',
            'scheduledReports',
            'apiLogs',
            'orgCustomRoles',
            'orgStaffInvites',
            'sponsorPackages',
            'sponsorRecords',
            'orgBudgets',
            'orgExpenses',
            'orgResources',
            'orgAnnouncements',
            'orgDocuments',
            'orgApprovals',
            'orgTasks',
            'orgAnnouncementTemplates',
            'orgMembershipRequests',
            'eventScheduleItems',
            'eventTasks',
            'eventStaff',
            'eventApprovals',
            'eventIssues',
            'teamJoinRequests',
            'projectMilestones',
            'participantProjects',
            'announcementReads',
            'participantReminders',
          ];
          for (const key of arrayKeys) {
            if (!Array.isArray(parsed[key])) {
              (parsed as unknown as Record<string, unknown>)[key] = seed[key];
              changed = true;
            }
          }
          // Backfill multi-role defaults on demo Organization Admin so permission-driven dashboard works out of the box
          const horizonAdminMem = parsed.memberships.find((m) => m.id === 'mem_11' && m.organizationId === 'org_horizon');
          if (horizonAdminMem && !horizonAdminMem.customRoleId && (!horizonAdminMem.customRoleIds || horizonAdminMem.customRoleIds.length === 0)) {
            horizonAdminMem.customRoleIds = ['tpl_event_admin_horizon', 'tpl_sponsorship_admin_horizon'];
            horizonAdminMem.customRoleId = 'tpl_event_admin_horizon';
            horizonAdminMem.responsibilities = 'Lead sponsor operations, approved proposal follow-ups, and organization-level hackathon administration.';
            changed = true;
          }
          // Backfill Organization Owner profile & settings defaults on existing orgs
          for (const seedOrg of seed.organizations) {
            const existing = parsed.organizations.find((o) => o.id === seedOrg.id);
            if (existing) {
              if (!existing.address) { existing.address = seedOrg.address; changed = true; }
              if (!existing.contactEmail) { existing.contactEmail = seedOrg.contactEmail; changed = true; }
              if (!existing.contactPhone) { existing.contactPhone = seedOrg.contactPhone; changed = true; }
              if (!existing.socialLinks && seedOrg.socialLinks) { existing.socialLinks = seedOrg.socialLinks; changed = true; }
              if (!existing.visibility) { existing.visibility = 'public'; changed = true; }
              if (existing.publicProfileEnabled === undefined) { existing.publicProfileEnabled = true; changed = true; }
              if (!existing.settings) { existing.settings = seedOrg.settings; changed = true; }
            }
          }
          // Backfill & upgrade organizerAssignments to distinct per-event presets so multi-event RBAC works out of the box
          for (const hk of parsed.hackathons) {
            if (!Array.isArray(hk.organizerAssignments)) {
              hk.organizerAssignments = hk.organizationId === 'org_horizon'
                ? [{
                    userId: 'usr_organizer',
                    userName: 'Vikram Rao',
                    userEmail: 'vikram.rao@horizon.edu',
                    preset: hk.id === 'hk_horizon_climate' ? 'registration_team_manager' : 'full_event_manager',
                    responsibilities:
                      hk.id === 'hk_horizon_climate'
                        ? 'Registration review, waitlists, and team formation oversight.'
                        : 'Full day-to-day operational lead across rounds, submissions, judging, rooms, and logistics.',
                    permissions:
                      hk.id === 'hk_horizon_climate'
                        ? ['registrations.view', 'registrations.edit', 'registrations.approve', 'registrations.export', 'registrations.manage', 'teams.view', 'teams.edit', 'teams.manage', 'communications.view', 'communications.create', 'analytics.view', 'schedule.view']
                        : ['full_event_manager'],
                    requireResultApproval: true,
                    assignedAt: hk.createdAt,
                  }]
                : [];
              changed = true;
            } else {
              // Upgrade legacy coarse demo assignment on Horizon hackathons once if no preset is set
              const vikram = hk.organizerAssignments.find((a) => a.userId === 'usr_organizer');
              if (vikram && !vikram.preset) {
                if (hk.id === 'hk_horizon_climate') {
                  vikram.preset = 'registration_team_manager';
                  vikram.responsibilities = 'Registration review, waitlists, and team formation oversight.';
                  vikram.permissions = ['registrations.view', 'registrations.edit', 'registrations.approve', 'registrations.export', 'registrations.manage', 'teams.view', 'teams.edit', 'teams.manage', 'communications.view', 'communications.create', 'analytics.view', 'schedule.view'];
                } else {
                  vikram.preset = 'full_event_manager';
                  vikram.responsibilities = 'Full day-to-day operational lead across rounds, submissions, judging, rooms, and logistics.';
                  vikram.permissions = ['full_event_manager'];
                }
                vikram.requireResultApproval = true;
                changed = true;
              }
            }
            if (!hk.publishMode) { hk.publishMode = 'direct'; changed = true; }
            if (!hk.reviewStatus) { hk.reviewStatus = 'not_required'; changed = true; }
            if (!hk.submissionConfig) {
              hk.submissionConfig = {
                requiredFields: ['title', 'summary', 'githubUrl', 'demoUrl'],
                allowResubmission: true,
                allowLateSubmissions: false,
                maxFileSizeMb: 25,
              };
              changed = true;
            }
            if (!hk.resultPublication) {
              hk.resultPublication = { status: 'draft' };
              changed = true;
            }
            if (!hk.eventSettings) {
              hk.eventSettings = {
                waitlistEnabled: true,
                allowTeamJoins: true,
                allowTeamCreation: true,
                leaderboardVisible: hk.id === 'hk_horizon_ai',
                mentorshipEnabled: true,
                organizerContactName: hk.organizationId === 'org_apex' ? 'Rachel Kim' : 'Vikram Rao',
                organizerContactEmail: hk.organizationId === 'org_apex' ? 'devprograms@apexsystems.io' : 'vikram.rao@horizon.edu',
                visibility: 'public',
                notifyOnRegistration: true,
                notifyOnSubmission: true,
              };
              changed = true;
            } else {
              if (hk.eventSettings.allowTeamCreation === undefined) { hk.eventSettings.allowTeamCreation = true; changed = true; }
              if (hk.eventSettings.leaderboardVisible === undefined) { hk.eventSettings.leaderboardVisible = hk.id === 'hk_horizon_ai'; changed = true; }
              if (hk.eventSettings.mentorshipEnabled === undefined) { hk.eventSettings.mentorshipEnabled = true; changed = true; }
              if (!hk.eventSettings.organizerContactName) {
                hk.eventSettings.organizerContactName = hk.organizationId === 'org_apex' ? 'Rachel Kim' : 'Vikram Rao';
                changed = true;
              }
              if (!hk.eventSettings.organizerContactEmail) {
                hk.eventSettings.organizerContactEmail = hk.organizationId === 'org_apex' ? 'devprograms@apexsystems.io' : 'vikram.rao@horizon.edu';
                changed = true;
              }
            }
          }
          // Backfill public participant announcement & doc so Announcements and Resources modules show real organizer data
          if (!parsed.orgAnnouncements.some((a) => a.id === 'oann_part_1')) {
            parsed.orgAnnouncements.unshift({
              id: 'oann_part_1',
              organizationId: 'org_horizon',
              hackathonId: 'hk_horizon_ai',
              title: 'Round 2 Prototype Submission Checklist Released',
              body: 'All teams must attach a public GitHub repository link, a working live demo URL (or walkthrough video), and a concise executive summary before the deadline. Mentor office hours are open daily until 7:00 PM IST.',
              audience: 'hackathon',
              channel: 'in_app',
              status: 'sent',
              sentAt: new Date(Date.now() - 4 * 3600000).toISOString(),
              recipientCount: 3,
              createdBy: 'Vikram Rao',
              createdAt: new Date(Date.now() - 4 * 3600000).toISOString(),
            });
            changed = true;
          }
          if (!parsed.orgAnnouncements.some((a) => a.id === 'oann_part_2')) {
            parsed.orgAnnouncements.unshift({
              id: 'oann_part_2',
              organizationId: 'org_horizon',
              title: 'Certificate Verification & Digital Passport Enabled',
              body: 'Verified participation and finalist certificates now carry QR authenticity codes powered by ANEXA. Ensure your display name and institution are accurate inside Profile & Settings.',
              audience: 'participants',
              channel: 'in_app',
              status: 'sent',
              sentAt: new Date(Date.now() - 26 * 3600000).toISOString(),
              recipientCount: 3,
              createdBy: 'Arjun Mehta',
              createdAt: new Date(Date.now() - 26 * 3600000).toISOString(),
            });
            changed = true;
          }
          if (!parsed.orgDocuments.some((d) => d.id === 'odoc_part_1')) {
            parsed.orgDocuments.push({
              id: 'odoc_part_1',
              organizationId: 'org_horizon',
              hackathonId: 'hk_horizon_ai',
              title: 'Participant Handbook & Submission Template',
              category: 'hackathon',
              fileName: 'horizon-ai-participant-handbook.pdf',
              mimeNote: 'PDF Guide · 1.4 MB',
              urlOrRef: 'https://horizon.edu/hackathons/ai-sprint/handbook.pdf',
              visibility: 'public',
              sizeLabel: '1.4 MB',
              description: 'Official rules, judging rubric overview, demo format, and pitch deck template for Horizon Applied AI & Civic Systems Sprint.',
              uploadedBy: 'Vikram Rao',
              version: 2,
              createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
              updatedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
            });
            changed = true;
          }
          if (!parsed.orgDocuments.some((d) => d.id === 'odoc_part_2')) {
            parsed.orgDocuments.push({
              id: 'odoc_part_2',
              organizationId: 'org_horizon',
              hackathonId: 'hk_horizon_ai',
              title: 'HL7 FHIR Starter Kit & API Reference',
              category: 'hackathon',
              fileName: 'fhir-starter-guide.md',
              mimeNote: 'Developer Guide · 420 KB',
              urlOrRef: 'https://github.com/horizon-tech-labs/fhir-starter-kit',
              visibility: 'public',
              sizeLabel: '420 KB',
              description: 'Sample anonymized healthcare schemas, API quickstart, and accessibility testing checklist.',
              uploadedBy: 'Marcus Chen',
              version: 1,
              createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
              updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
            });
            changed = true;
          }
          // Backfill team open-to-join flags & taglines
          for (const tm of parsed.teams) {
            if (tm.isOpenToJoin === undefined) {
              tm.isOpenToJoin = tm.memberIds.length < 4;
              changed = true;
            }
            if (!tm.tagline) {
              tm.tagline = tm.id === 'tm_pulse'
                ? 'Multilingual primary care intake & routing'
                : tm.id === 'tm_civic'
                ? 'Accessible public transit detour navigator'
                : 'Policy & citation verification workspace';
              changed = true;
            }
          }
          // Backfill round deliverables, instructions & future round protection
          for (const rnd of parsed.rounds) {
            if (!rnd.deliverables) {
              rnd.deliverables = rnd.type === 'ideation'
                ? ['Problem framing note', 'Architecture diagram', 'Track selection']
                : rnd.type === 'prototype'
                ? ['Working GitHub repository', 'Live demo URL or video walkthrough', 'Executive summary']
                : ['Final 8-slide presentation', 'Live pitch Q&A', 'Impact & deployment roadmap'];
              changed = true;
            }
            if (!rnd.submissionInstructions) {
              rnd.submissionInstructions = rnd.type === 'prototype'
                ? 'Provide valid https:// links to your GitHub repo and live demo. Resubmissions are allowed before the deadline.'
                : 'Submit a clear summary covering problem, architecture, and expected community impact.';
              changed = true;
            }
            if (rnd.evaluationCriteriaVisible === undefined) {
              rnd.evaluationCriteriaVisible = rnd.status !== 'upcoming';
              changed = true;
            }
            if (rnd.materialsReleased === undefined) {
              rnd.materialsReleased = rnd.status !== 'upcoming';
              changed = true;
            }
          }
          // Backfill participant demo user education & portfolio links
          const maya = parsed.users.find((u) => u.id === 'usr_participant_1');
          if (maya && !maya.institution) {
            maya.institution = 'Horizon Institute of Technology, Bengaluru';
            maya.education = 'B.Tech in Computer Science & Engineering';
            maya.graduationYear = '2027';
            maya.phone = '+91 98450 22190';
            maya.githubUrl = 'https://github.com/mayapatel-dev';
            maya.portfolioUrl = 'https://mayapatel.dev';
            maya.linkedinUrl = 'https://linkedin.com/in/mayapatel-dev';
            maya.lastAccessedHackathonId = 'hk_horizon_ai';
            changed = true;
          }
          const daniel = parsed.users.find((u) => u.id === 'usr_participant_2');
          if (daniel && !daniel.institution) {
            daniel.institution = 'Horizon Institute of Technology, Bengaluru';
            daniel.education = 'M.Tech in Machine Learning & AI';
            daniel.graduationYear = '2026';
            daniel.githubUrl = 'https://github.com/danielokafor-ml';
            daniel.lastAccessedHackathonId = 'hk_horizon_ai';
            changed = true;
          }
          const sofia = parsed.users.find((u) => u.id === 'usr_participant_3');
          if (sofia && !sofia.institution) {
            sofia.institution = 'Horizon School of Design, Bengaluru';
            sofia.education = 'B.Des in Interaction & Product Design';
            sofia.graduationYear = '2027';
            sofia.portfolioUrl = 'https://sofiaalvarez.design';
            sofia.lastAccessedHackathonId = 'hk_horizon_ai';
            changed = true;
          }
          // Backfill released feedback on PulseRoute submission
          const pulseSub = parsed.submissions.find((s) => s.id === 'sub_pulse');
          if (pulseSub && pulseSub.feedbackReleased === undefined) {
            pulseSub.feedbackReleased = true;
            pulseSub.releasedFeedback = 'Strong multilingual accessibility flow and realistic FHIR mapping. Clarify latency targets under offline clinic connectivity before the final pitch.';
            changed = true;
          }
          // Backfill passport portfolio publicProjectIds
          const mayaPassport = parsed.passports.find((p) => p.userId === 'usr_participant_1');
          if (mayaPassport && !mayaPassport.publicProjectIds) {
            mayaPassport.publicProjectIds = ['proj_pulse'];
            mayaPassport.showEducationPublicly = true;
            mayaPassport.showLinksPublicly = true;
            changed = true;
          }
          if (!parsed.platformSettings) {
            parsed.platformSettings = seed.platformSettings;
            changed = true;
          } else {
            if (!parsed.platformSettings.country) {
              parsed.platformSettings.country = 'India';
              changed = true;
            }
            if (!parsed.platformSettings.currency) {
              parsed.platformSettings.currency = 'INR';
              changed = true;
            }
            if (!parsed.platformSettings.timezone) {
              parsed.platformSettings.timezone = 'Asia/Kolkata (IST)';
              changed = true;
            }
            if (parsed.platformSettings.gstRatePct === undefined) {
              parsed.platformSettings.gstRatePct = 18;
              changed = true;
            }
          }
          // Migrate legacy USD billing records to INR (₹)
          const planPriceMap: Record<string, { m: number; a: number; name?: string }> = {
            plan_free: { m: 0, a: 0 },
            plan_pro: { m: 12999, a: 129990 },
            plan_ent: { m: 39999, a: 399990, name: 'Enterprise India' },
          };
          for (const rawPlan of parsed.subscriptionPlans as unknown as Record<string, unknown>[]) {
            if (rawPlan.monthlyPriceInr === undefined) {
              const id = String(rawPlan.id || '');
              const mapped = planPriceMap[id];
              const oldM = Number(rawPlan.monthlyPriceUsd || 0);
              const oldA = Number(rawPlan.annualPriceUsd || 0);
              rawPlan.monthlyPriceInr = mapped ? mapped.m : Math.round(oldM * 85);
              rawPlan.annualPriceInr = mapped ? mapped.a : Math.round(oldA * 85);
              if (mapped?.name && rawPlan.name === 'Enterprise Global') rawPlan.name = mapped.name;
              delete rawPlan.monthlyPriceUsd;
              delete rawPlan.annualPriceUsd;
              changed = true;
            }
          }
          for (const rawSub of parsed.orgSubscriptions as unknown as Record<string, unknown>[]) {
            if (rawSub.amountInr === undefined) {
              const planId = String(rawSub.planId || '');
              const cycle = rawSub.billingCycle === 'annual' ? 'annual' : 'monthly';
              const matchingPlan = parsed.subscriptionPlans.find((p) => p.id === planId);
              const oldAmt = Number(rawSub.amountUsd || 0);
              rawSub.amountInr = matchingPlan
                ? (cycle === 'annual' ? matchingPlan.annualPriceInr : matchingPlan.monthlyPriceInr)
                : Math.round(oldAmt * 85);
              delete rawSub.amountUsd;
              changed = true;
            }
          }
          for (const rawInv of parsed.invoices as unknown as Record<string, unknown>[]) {
            if (rawInv.amountInr === undefined) {
              const id = String(rawInv.id || '');
              const oldAmt = Number(rawInv.amountUsd || 0);
              const amtInr = id === 'inv_1' ? 129990 : id === 'inv_2' ? 39999 : Math.round(oldAmt * 85);
              rawInv.amountInr = amtInr;
              rawInv.gstRatePct = 18;
              rawInv.gstAmountInr = Math.round(amtInr * 0.18);
              if (typeof rawInv.invoiceNumber === 'string' && rawInv.invoiceNumber.startsWith('INV-2026-')) {
                rawInv.invoiceNumber = rawInv.invoiceNumber.replace('INV-2026-', 'INV-IN-2026-');
              }
              if (typeof rawInv.planName === 'string' && rawInv.planName.includes('Enterprise Global')) {
                rawInv.planName = rawInv.planName.replace('Enterprise Global', 'Enterprise India');
              }
              delete rawInv.amountUsd;
              changed = true;
            }
          }
          // Migrate legacy USD prize pools & UTC mentor slots to INR & IST
          const prizeMap: Record<string, string> = {
            hk_horizon_ai: '₹15,00,000 in research grants & cloud credits',
            hk_horizon_climate: '₹10,00,000 cash prizes',
            hk_apex_fintech: '₹20,00,000 + fast-track interviews',
          };
          for (const hk of parsed.hackathons) {
            if (typeof hk.prizePool === 'string' && hk.prizePool.includes('$') && prizeMap[hk.id]) {
              hk.prizePool = prizeMap[hk.id];
              changed = true;
            }
          }
          for (const m of parsed.mentors) {
            if (Array.isArray(m.availabilitySlots) && m.availabilitySlots.some((s) => s.includes('UTC'))) {
              m.availabilitySlots = m.availabilitySlots.map((s) => s.replace(/\bUTC\b/g, 'IST'));
              changed = true;
            }
            if (!Array.isArray(m.assignedHackathonIds) || m.assignedHackathonIds.length === 0) {
              m.assignedHackathonIds = m.organizationId === 'org_horizon' ? ['hk_horizon_ai'] : [];
              changed = true;
            }
            if (!Array.isArray(m.assignedTeamIds)) {
              m.assignedTeamIds = m.id === 'mnt_1' ? ['tm_pulse', 'tm_citecheck'] : [];
              changed = true;
            }
            if (!m.status) {
              m.status = 'active';
              changed = true;
            }
          }
          if (!parsed.mentorSessions.some((ms) => ms.id === 'ms_2')) {
            const hasCite = parsed.teams.some((t) => t.id === 'tm_citecheck');
            const hasMnt = parsed.mentors.some((m) => m.id === 'mnt_1');
            if (hasCite && hasMnt) {
              parsed.mentorSessions.push({
                id: 'ms_2',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                mentorId: 'mnt_1',
                mentorName: 'Marcus Chen',
                teamId: 'tm_citecheck',
                teamName: 'CiteCheck Labs',
                requestedBy: 'Daniel Okafor',
                topic: 'Citation Grounding Pipeline & Latency Budget',
                question: 'Our verifier times out on 20-page PDFs during live demos. How should we chunk and stream partial confidence updates?',
                preferredSlot: 'Today 16:30 IST',
                status: 'pending',
                createdAt: new Date(Date.now() - 2 * 3600 * 1000).toISOString(),
              });
              changed = true;
            }
          }
          for (const ms of parsed.mentorSessions) {
            if (typeof ms.preferredSlot === 'string' && ms.preferredSlot.includes('UTC')) {
              ms.preferredSlot = ms.preferredSlot.replace(/\bUTC\b/g, 'IST');
              changed = true;
            }
          }
          // Backfill multi-room live presentation metadata onto existing Meeting & Team records
          const mtg1 = parsed.meetings.find((m) => m.id === 'mtg_1');
          if (mtg1 && !mtg1.roomType) {
            mtg1.roomType = 'judging_room';
            mtg1.roomLabel = 'Room A — AI & Healthcare';
            mtg1.accessScope = 'all_event';
            mtg1.assignedJudgeIds = ['jdg_1'];
            mtg1.chatEnabled = true;
            mtg1.attendanceRule = 'At least one authorized team member must be present when invited. Late arrival over 5 minutes may be rescheduled.';
            if (!mtg1.notes) mtg1.notes = '5 min live demo + 3 min technical Q&A + 2 min judge transition.';
            changed = true;
          }
          if (!parsed.meetings.some((m) => m.id === 'mtg_room_b') && parsed.hackathons.some((h) => h.id === 'hk_horizon_ai')) {
            parsed.meetings.push({
              id: 'mtg_room_b',
              organizationId: 'org_horizon',
              hackathonId: 'hk_horizon_ai',
              roundId: 'rnd_2',
              title: 'Judge Demo Room B — Applied AI',
              roomLabel: 'Room B — Applied AI',
              provider: 'jitsi',
              url: 'https://meet.jit.si/HackSphere-Horizon-Judge-Room-B',
              hostName: 'Arjun Nair',
              scheduledAt: new Date(Date.now() + 15 * 60000).toISOString(),
              durationMinutes: 60,
              status: 'live',
              roomType: 'judging_room',
              accessScope: 'all_event',
              assignedJudgeIds: ['jdg_2'],
              chatEnabled: true,
              attendanceRule: 'Enter waiting room 5 minutes prior. Keep live demo and PDF slides ready.',
              notes: '5 min live demo + 3 min technical Q&A + 2 min transition.',
            });
            changed = true;
          }
          const tPulse = parsed.teams.find((t) => t.id === 'tm_pulse');
          if (tPulse && !tPulse.presentationRoomId) {
            tPulse.presentationRoomId = 'mtg_1';
            tPulse.presentationDurationMinutes = 10;
            tPulse.presentationSlot = new Date().toISOString();
            tPulse.presentationInstructions = '5 min live demo + 3 min technical Q&A. Official submission materials are opened automatically for your judge.';
            tPulse.presentationJudgeIds = ['jdg_1'];
            changed = true;
          }
          const tCivic = parsed.teams.find((t) => t.id === 'tm_civic');
          if (tCivic && !tCivic.presentationRoomId) {
            tCivic.presentationRoomId = 'mtg_1';
            tCivic.presentationDurationMinutes = 10;
            tCivic.presentationSlot = new Date(Date.now() + 15 * 60000).toISOString();
            tCivic.presentationInstructions = 'Have your offline fallback station demo ready. Join only after the judge invites your team.';
            tCivic.presentationJudgeIds = ['jdg_1'];
            changed = true;
          }
          const tCite = parsed.teams.find((t) => t.id === 'tm_citecheck');
          if (tCite && !tCite.presentationRoomId) {
            tCite.presentationRoomId = 'mtg_room_b';
            tCite.presentationDurationMinutes = 10;
            tCite.queueOrder = 1;
            tCite.presentationStatus = 'in_queue';
            tCite.presentationSlot = new Date(Date.now() + 10 * 60000).toISOString();
            tCite.presentationInstructions = 'Prepare a short PDF sample for your citation pipeline live demonstration.';
            tCite.presentationJudgeIds = ['jdg_2'];
            changed = true;
          }
          // --- Judge Portal Upgrade Idempotent Backfill ---
          if (!Array.isArray(parsed.panelDiscussions)) {
            parsed.panelDiscussions = [];
            changed = true;
          }
          if (!Array.isArray(parsed.judgeSupportRequests)) {
            parsed.judgeSupportRequests = [];
            changed = true;
          }
          for (const m of parsed.meetings) {
            if (m.roomType === 'judging_room') {
              if (!m.presentationStage) {
                m.presentationStage = m.id === 'mtg_1' ? 'presentation' : 'introduction';
                changed = true;
              }
              if (m.timerRunning === undefined) {
                m.timerRunning = false;
                changed = true;
              }
              if (m.timerElapsedSec === undefined) {
                m.timerElapsedSec = m.id === 'mtg_1' ? 145 : 0;
                changed = true;
              }
              if (!m.stageSuggestedMinutes) {
                m.stageSuggestedMinutes = {
                  introduction: 2,
                  presentation: 5,
                  live_demo: 3,
                  qa: 3,
                  evaluation: 2,
                };
                changed = true;
              }
              if (!m.stageElapsedByStage) {
                m.stageElapsedByStage =
                  m.id === 'mtg_1'
                    ? { introduction: 65, presentation: 80, live_demo: 0, qa: 0, evaluation: 0 }
                    : { introduction: 0, presentation: 0, live_demo: 0, qa: 0, evaluation: 0 };
                changed = true;
              }
              if (m.queuePaused === undefined) {
                m.queuePaused = false;
                changed = true;
              }
              if (!Array.isArray(m.timerHistory)) {
                m.timerHistory = [];
                changed = true;
              }
            }
          }
          const j1 = parsed.judges.find((j) => j.id === 'jdg_1');
          if (j1 && !j1.bio) {
            j1.bio = 'Faculty lead focusing on applied ML reliability, healthcare triage evaluation, and human-in-the-loop safety.';
            j1.organizationName = 'Horizon Institute';
            j1.domains = ['Healthcare Access', 'Applied AI', 'Demand Forecasting'];
            j1.availabilitySlots = ['Today 2:00 PM – 6:00 PM IST', 'Tomorrow 10:00 AM – 2:00 PM IST'];
            j1.conflictDeclarations = j1.conflictDeclarations || [];
            j1.reassignmentRequests = j1.reassignmentRequests || [];
            changed = true;
          }
          const jas1 = parsed.judgeAssignments.find((a) => a.id === 'jas_1');
          if (jas1 && !jas1.judgingMode) {
            jas1.judgingMode = 'individual';
            jas1.isLeadJudge = false;
            jas1.roundId = 'rnd_2';
            jas1.deadline = new Date(Date.now() + 18 * 3600000).toISOString();
            changed = true;
          }
          const jas2 = parsed.judgeAssignments.find((a) => a.id === 'jas_2');
          if (jas2 && !jas2.judgingMode) {
            jas2.judgingMode = 'panel';
            jas2.isLeadJudge = true;
            jas2.roundId = 'rnd_2';
            jas2.deadline = new Date(Date.now() + 12 * 3600000).toISOString();
            changed = true;
          }
          const jas3 = parsed.judgeAssignments.find((a) => a.id === 'jas_3');
          if (jas3 && !jas3.judgingMode) {
            jas3.judgingMode = 'panel';
            jas3.isLeadJudge = false;
            jas3.roundId = 'rnd_2';
            jas3.deadline = new Date(Date.now() + 12 * 3600000).toISOString();
            changed = true;
          }
          // Second hackathon assignment (hk_horizon_climate) for multi-event Judge Workspace switching
          if (parsed.hackathons.some((h) => h.id === 'hk_horizon_climate')) {
            if (!parsed.rounds.some((r) => r.id === 'rnd_climate_1')) {
              parsed.rounds.push({
                id: 'rnd_climate_1',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_climate',
                name: 'Final Grid Prototype Review',
                order: 1,
                type: 'final',
                description: 'Technical feasibility and forecast accuracy review for resilient city prototypes.',
                startTime: new Date(Date.now() - 2 * 3600000).toISOString(),
                endTime: new Date(Date.now() + 48 * 3600000).toISOString(),
                status: 'active',
                evaluationCriteriaVisible: true,
              });
              changed = true;
            }
            if (!parsed.teams.some((t) => t.id === 'tm_gridshift')) {
              parsed.teams.push({
                id: 'tm_gridshift',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_climate',
                name: 'GridShift Labs',
                leaderId: 'usr_participant_2',
                memberIds: ['usr_participant_2'],
                track: 'Demand Forecasting',
                status: 'finalist',
                presentationStatus: 'waiting',
                queueOrder: 1,
                presentationDurationMinutes: 10,
                presentationSlot: new Date(Date.now() + 26 * 3600000).toISOString(),
                presentationInstructions: 'Bring your campus feeder load replay dataset and peak-shaving metrics.',
                presentationJudgeIds: ['jdg_1'],
                announcement: 'Final forecasting deck uploaded for judge review.',
                sharedResources: [],
                createdAt: new Date(Date.now() - 72 * 3600000).toISOString(),
              });
              changed = true;
            }
            if (!parsed.submissions.some((s) => s.id === 'sub_gridshift')) {
              parsed.submissions.push({
                id: 'sub_gridshift',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_climate',
                roundId: 'rnd_climate_1',
                teamId: 'tm_gridshift',
                teamName: 'GridShift Labs',
                title: 'GridShift Peak-Shaving Scheduler',
                summary: 'Short-horizon HVAC pre-cooling optimizer for university campuses facing evening tariff peaks.',
                problemStatement: 'Campus buildings run overlapping cooling cycles during peak utility tariffs, increasing emissions and cost.',
                solution: 'A rolling 24-hour forecast controller balancing thermal comfort bounds with solar generation curves and time-of-use pricing.',
                techStack: ['Python', 'FastAPI', 'TimescaleDB', 'React', 'scikit-learn'],
                githubUrl: 'https://github.com/hacksphere-demo/gridshift-scheduler',
                demoUrl: 'https://gridshift-demo.hacksphere.app',
                presentationUrl: 'https://gridshift-demo.hacksphere.app/slides.pdf',
                documentationUrl: 'https://github.com/hacksphere-demo/gridshift-scheduler#readme',
                documentName: 'gridshift-architecture.pdf',
                documentText: 'Evaluated on 14 months of anonymized campus meter data showing 14.2% evening peak load reduction with <0.6C comfort drift.',
                version: 1,
                status: 'submitted',
                submittedAt: new Date(Date.now() - 6 * 3600000).toISOString(),
                integrityFlags: {
                  similarityScore: 7,
                  status: 'clear',
                  checkedAt: new Date(Date.now() - 5 * 3600000).toISOString(),
                },
              });
              changed = true;
            }
            if (!parsed.judgeAssignments.some((a) => a.id === 'jas_climate_1')) {
              parsed.judgeAssignments.push({
                id: 'jas_climate_1',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_climate',
                judgeId: 'jdg_1',
                teamId: 'tm_gridshift',
                submissionId: 'sub_gridshift',
                roundId: 'rnd_climate_1',
                judgingMode: 'individual',
                isLeadJudge: false,
                deadline: new Date(Date.now() + 40 * 3600000).toISOString(),
                assignedBy: 'auto',
                assignedAt: new Date(Date.now() - 4 * 3600000).toISOString(),
              });
              changed = true;
            }
          }
          const ev1 = parsed.evaluations.find((e) => e.id === 'ev_1');
          if (ev1 && ev1.locked === undefined) {
            ev1.judgingMode = 'individual';
            ev1.visibilityStage = 'independent';
            ev1.locked = true;
            ev1.strengths = 'Strong human-in-the-loop clinical handoff; clear FHIR export schema.';
            ev1.weaknesses = 'Low-bandwidth audio fallback could use additional stress testing.';
            ev1.improvements = 'Add deterministic offline queueing metrics before pilot deployment.';
            ev1.privateNotes = 'Solid demo pacing. Verify clinic intake latency numbers during final check.';
            ev1.sharedNotesWithPanel = false;
            ev1.history = [
              {
                id: 'evh_1',
                actorId: 'usr_judge_1',
                actorName: 'Dr. Hannah Lindqvist',
                action: 'submitted',
                weightedTotal: ev1.weightedTotal,
                note: 'Initial final evaluation submitted and locked.',
                createdAt: ev1.submittedAt,
              },
            ];
            changed = true;
          }
          if (parsed.panelDiscussions.length === 0 && parsed.teams.some((t) => t.id === 'tm_civic')) {
            parsed.panelDiscussions.push({
              id: 'pdisc_1',
              organizationId: 'org_horizon',
              hackathonId: 'hk_horizon_ai',
              teamId: 'tm_civic',
              senderId: 'usr_mentor_1',
              senderName: 'Marcus Chen',
              isLeadJudge: false,
              kind: 'discussion',
              content: 'Confirming I will review CivicPulse offline transit failover claims independently before we open Stage 2 panel review.',
              createdAt: new Date(Date.now() - 90 * 60000).toISOString(),
            });
            changed = true;
          }
          // --- Sponsor Portal Upgrade Idempotent Backfill ---
          const ensureArr = <K extends keyof DatabaseSchema>(key: K) => {
            if (!Array.isArray(parsed[key])) {
              (parsed as unknown as Record<string, unknown>)[key as string] = [];
              changed = true;
            }
          };
          ensureArr('sponsorCompanies');
          ensureArr('sponsorRepresentatives');
          ensureArr('sponsorProposals');
          ensureArr('sponsorBrandAssets');
          ensureArr('sponsorDeliverables');
          ensureArr('sponsorInvoices');
          ensureArr('sponsorDocuments');
          ensureArr('sponsorMessages');
          ensureArr('sponsorNotifications');
          ensureArr('sponsorNotificationPrefs');

          // Enable sponsorship discovery metadata on published/live hackathons without changing draft privacy
          const hkMeta: Record<string, { domain: string; category: string; location: string; eventTheme: string; expectedReach: string; targetIndustries: string[]; deadlineDays: number }> = {
            hk_horizon_ai: {
              domain: 'Applied AI & Civic Tech',
              category: 'Flagship Innovation Sprint',
              location: 'Bengaluru, Karnataka (Hybrid)',
              eventTheme: 'Human-Centered AI Systems for Public Good',
              expectedReach: '1,200+ developer registrations (est.)',
              targetIndustries: ['Cloud Infrastructure', 'Healthcare', 'GovTech', 'Enterprise AI'],
              deadlineDays: 6,
            },
            hk_horizon_climate: {
              domain: 'CleanTech & Sustainability',
              category: 'Online Impact Challenge',
              location: 'Pan-India Online',
              eventTheme: 'Grid Resilience & Decarbonization Software',
              expectedReach: '800+ student & startup builders (est.)',
              targetIndustries: ['Energy', 'CleanTech', 'Smart Cities', 'Climate Analytics'],
              deadlineDays: 14,
            },
            hk_apex_fintech: {
              domain: 'FinTech & Distributed Systems',
              category: 'National Engineering Cup',
              location: 'Mumbai, Maharashtra (In-Person)',
              eventTheme: 'Zero-Downtime Payment Infrastructure',
              expectedReach: '1,500+ engineering applicants (est.)',
              targetIndustries: ['FinTech', 'Banking', 'Payments', 'Cybersecurity'],
              deadlineDays: 18,
            },
          };
          for (const hk of parsed.hackathons) {
            const meta = hkMeta[hk.id];
            if (meta && hk.sponsorshipDiscoveryEnabled === undefined) {
              hk.sponsorshipDiscoveryEnabled = hk.status !== 'draft';
              hk.sponsorshipDeadline = new Date(Date.now() + meta.deadlineDays * 86400000).toISOString();
              hk.expectedReach = meta.expectedReach;
              hk.targetIndustries = meta.targetIndustries;
              hk.domain = meta.domain;
              hk.category = meta.category;
              hk.location = meta.location;
              hk.eventTheme = meta.eventTheme;
              changed = true;
            }
          }

          // Seed Apex Systems Labs sponsorship packages if missing so cross-org discovery is real
          if (!parsed.sponsorPackages.some((p) => p.organizationId === 'org_apex')) {
            parsed.sponsorPackages.push(
              {
                id: 'pkg_title_apex',
                organizationId: 'org_apex',
                tier: 'title',
                name: 'Title Partner',
                priceInr: 1200000,
                targetContributionInr: 1200000,
                totalSlots: 1,
                filledSlots: 0,
                benefits: ['Main stage keynote', 'Dedicated payment reliability track', 'Recruiting lounge & interview pods', 'Logo across certificates & passes'],
                brandingVisibility: 'Primary brand lockup across event microsite, auditorium & digital passes',
                logoPlacement: 'Hero header, stage LED wall, lanyards & press releases',
                promotionalOps: '5 social spotlights, email feature & demo video showcase',
                eventPrivileges: 'Up to 6 mentor/judge passes + custom engineering challenge',
                exclusivity: 'Exclusive Payments & Cloud category partner',
                active: true,
                approvedBy: 'Apex Systems Owner',
                createdAt: new Date(Date.now() - 25 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
              },
              {
                id: 'pkg_gold_apex',
                organizationId: 'org_apex',
                tier: 'gold',
                name: 'Gold Engineering Partner',
                priceInr: 450000,
                targetContributionInr: 450000,
                totalSlots: 3,
                filledSlots: 1,
                benefits: ['Named API challenge', 'Exhibition booth', 'Technical workshop slot', 'Opt-in finalist profiles'],
                brandingVisibility: 'Featured sponsor section on event portal and booths',
                logoPlacement: 'Track signage, slide decks & participant handbook',
                promotionalOps: '2 social campaigns & newsletter mention',
                eventPrivileges: '3 mentor/judge seats',
                exclusivity: 'Non-exclusive',
                active: true,
                approvedBy: 'Apex Systems Owner',
                createdAt: new Date(Date.now() - 24 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 4 * 86400000).toISOString(),
              },
              {
                id: 'pkg_silver_apex',
                organizationId: 'org_apex',
                tier: 'silver',
                name: 'Silver Ecosystem Partner',
                priceInr: 200000,
                targetContributionInr: 200000,
                totalSlots: 5,
                filledSlots: 1,
                benefits: ['Website logo placement', 'Closing ceremony recognition', 'Developer swag distribution'],
                brandingVisibility: 'Standard partner directory listing',
                logoPlacement: 'Event brochure & wrap-up deck',
                promotionalOps: 'Partner thank-you announcement',
                eventPrivileges: '2 observer passes',
                exclusivity: 'Non-exclusive',
                active: true,
                approvedBy: 'Apex Systems Owner',
                createdAt: new Date(Date.now() - 24 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 4 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Sponsor Companies (strict company-level isolation)
          if (parsed.sponsorCompanies.length === 0) {
            parsed.sponsorCompanies.push(
              {
                id: 'sco_northstar',
                name: 'Northstar Cloud Ventures',
                logoUrl: '',
                description: 'Enterprise cloud infrastructure and developer tools investor supporting high-impact engineering hackathons across India.',
                industry: 'Cloud Infrastructure & Enterprise AI',
                website: 'https://northstarcloud.io',
                socialLinks: {
                  linkedin: 'https://linkedin.com/company/northstarcloud',
                  twitter: 'https://x.com/northstarcloud',
                  youtube: 'https://youtube.com/@northstarcloud',
                },
                address: 'Level 9, Prestige Tech Park, Outer Ring Road',
                city: 'Bengaluru',
                state: 'Karnataka',
                country: 'India',
                gstNumber: '29AABCN1234F1Z5',
                contactName: 'Elena Vance',
                contactEmail: 'elena.vance@northstarcloud.io',
                contactPhone: '+91 80 4120 9800',
                preferredDomains: ['Applied AI', 'Cloud Infrastructure', 'Healthcare Access', 'FinTech'],
                sponsorshipInterests: ['Keynote Visibility', 'Talent Recruiting', 'API Adoption', 'Innovation Tracks'],
                budgetMinInr: 250000,
                budgetMaxInr: 1500000,
                brandColors: ['#2563EB', '#0F172A', '#14B8A6'],
                brandGuidelines: 'Maintain minimum 16px clear space around the Northstar logomark. Use light-on-dark lockup over navy backdrops.',
                verified: true,
                verificationNote: 'Corporate domain and GST details verified by ANEXA Partner Ops.',
                verificationRequestedChange: [],
                businessDocuments: [
                  {
                    id: 'bdoc_1',
                    name: 'Northstar-GST-Certificate-2026.pdf',
                    category: 'Tax Registration',
                    urlOrRef: 'vault://sco_northstar/business/gst-2026.pdf',
                    status: 'verified',
                    uploadedAt: new Date(Date.now() - 40 * 86400000).toISOString(),
                  },
                ],
                createdAt: new Date(Date.now() - 50 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
              },
              {
                id: 'sco_sahyadri',
                name: 'Sahyadri FinTech Stack',
                logoUrl: '',
                description: 'Payments infrastructure and compliance APIs for Indian fintech startups.',
                industry: 'FinTech',
                website: 'https://sahyadrifintech.in',
                socialLinks: { linkedin: 'https://linkedin.com/company/sahyadrifintech' },
                address: 'Baner Road, Tech Enclave',
                city: 'Pune',
                state: 'Maharashtra',
                country: 'India',
                gstNumber: '27AADCS5678G1Z2',
                contactName: 'Rohan Kulkarni',
                contactEmail: 'rohan@sahyadrifintech.in',
                contactPhone: '+91 20 6720 4400',
                preferredDomains: ['FinTech', 'Payments'],
                sponsorshipInterests: ['API Adoption', 'Developer Outreach'],
                budgetMinInr: 200000,
                budgetMaxInr: 800000,
                brandColors: ['#0D9488', '#0F172A'],
                brandGuidelines: 'Use teal wordmark on white or slate surfaces.',
                verified: true,
                verificationNote: 'Verified corporate sponsor.',
                businessDocuments: [],
                createdAt: new Date(Date.now() - 35 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Representatives with strict role-based module permissions
          if (parsed.sponsorRepresentatives.length === 0) {
            parsed.sponsorRepresentatives.push(
              {
                id: 'srep_owner_1',
                companyId: 'sco_northstar',
                userId: 'usr_sponsor',
                name: 'Elena Vance',
                email: 'elena.vance@northstarcloud.io',
                title: 'Partner Lead',
                role: 'company_owner',
                status: 'active',
                permissions: ['dashboard', 'explore', 'packages', 'proposals', 'partnerships', 'brand', 'deliverables', 'analytics', 'payments', 'comms', 'documents', 'ai', 'team', 'notifications', 'profile'],
                invitedBy: 'System',
                lastActiveAt: new Date().toISOString(),
                createdAt: new Date(Date.now() - 50 * 86400000).toISOString(),
                updatedAt: new Date().toISOString(),
              },
              {
                id: 'srep_mkt_1',
                companyId: 'sco_northstar',
                name: 'Ananya Rao',
                email: 'ananya.rao@northstarcloud.io',
                title: 'Brand & Campaign Manager',
                role: 'marketing_manager',
                status: 'active',
                permissions: ['dashboard', 'brand', 'deliverables', 'analytics', 'comms', 'documents', 'notifications', 'profile'],
                invitedBy: 'Elena Vance',
                createdAt: new Date(Date.now() - 25 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 4 * 86400000).toISOString(),
              },
              {
                id: 'srep_fin_1',
                companyId: 'sco_northstar',
                name: 'Vikram Menon',
                email: 'vikram.menon@northstarcloud.io',
                title: 'Finance Controller',
                role: 'finance_rep',
                status: 'invited',
                permissions: ['dashboard', 'payments', 'documents', 'partnerships', 'comms', 'notifications', 'profile'],
                invitedBy: 'Elena Vance',
                createdAt: new Date(Date.now() - 6 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 6 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Backfill companyId and partnership metadata on existing sponsorRecords without losing data
          for (const rec of parsed.sponsorRecords) {
            if (rec.id === 'spn_1' && !rec.companyId) {
              rec.companyId = 'sco_northstar';
              rec.startDate = new Date(Date.now() - 20 * 86400000).toISOString();
              rec.endDate = new Date(Date.now() + 25 * 86400000).toISOString();
              rec.agreementStatus = 'signed';
              rec.agreementSignedAt = new Date(Date.now() - 21 * 86400000).toISOString();
              rec.assignedOrgContactName = 'Priya Nair';
              rec.assignedOrgContactEmail = 'priya.nair@horizon.edu';
              rec.agreedBenefits = [
                'Co-branding on all event stages',
                'Dedicated keynote slot (15 min)',
                'Exclusive recruitment booth',
                'Access to opt-in finalist resumes',
                '4 dedicated social features & newsletter spotlight',
              ];
              changed = true;
            }
            if (rec.id === 'spn_2' && !rec.companyId) {
              rec.companyId = 'sco_sahyadri';
              rec.agreementStatus = 'signed';
              rec.assignedOrgContactName = 'Priya Nair';
              rec.assignedOrgContactEmail = 'priya.nair@horizon.edu';
              changed = true;
            }
          }

          // Sponsor Proposals (real negotiation & cross-org lifecycle for Northstar)
          if (parsed.sponsorProposals.length === 0) {
            parsed.sponsorProposals.push(
              {
                id: 'sprop_1',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                packageId: 'pkg_title_h',
                packageName: 'Title Sponsor',
                isCustom: false,
                title: 'Season 2026 Title Partnership — Applied AI Sprint',
                companyName: 'Northstar Cloud Ventures',
                contactName: 'Elena Vance',
                contactEmail: 'elena.vance@northstarcloud.io',
                proposedAmountInr: 1000000,
                objectives: 'Drive enterprise cloud adoption, host flagship keynote, and connect with consenting finalist AI engineers.',
                requestedBenefits: ['Co-branding on all event stages', 'Dedicated keynote slot', 'Exclusive recruitment booth', 'Access to opt-in finalist resumes'],
                specialRequirements: 'Prefer Day 1 opening keynote before track kickoff.',
                preferredTerms: '60% upfront on signing, 40% upon final showcase report.',
                supportingDocs: [{ id: 'pdoc_1', name: 'Northstar-2026-Sponsorship-Brief.pdf', urlOrRef: 'vault://sco_northstar/proposals/ai-sprint-brief.pdf', uploadedAt: new Date(Date.now() - 30 * 86400000).toISOString() }],
                status: 'approved',
                orgResponse: 'Approved by Arjun Mehta (Organization Owner). Agreement countersigned and partnership activated.',
                nextAction: 'Review remaining post-event deliverable and balance invoice.',
                linkedSponsorRecordId: 'spn_1',
                submittedAt: new Date(Date.now() - 30 * 86400000).toISOString(),
                createdBy: 'Elena Vance',
                createdAt: new Date(Date.now() - 31 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 22 * 86400000).toISOString(),
                history: [
                  { id: 'sph_1', actor: 'Elena Vance', actorSide: 'sponsor', action: 'submitted', note: 'Submitted official Title Sponsor proposal.', amountInr: 1000000, createdAt: new Date(Date.now() - 30 * 86400000).toISOString() },
                  { id: 'sph_2', actor: 'Priya Nair', actorSide: 'organization', action: 'under_review', note: 'Forwarded to Organization Owner for final sign-off.', createdAt: new Date(Date.now() - 26 * 86400000).toISOString() },
                  { id: 'sph_3', actor: 'Arjun Mehta', actorSide: 'organization', action: 'approved', note: 'Approved final Title Sponsor agreement.', amountInr: 1000000, createdAt: new Date(Date.now() - 22 * 86400000).toISOString() },
                ],
              },
              {
                id: 'sprop_2',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_climate',
                packageId: 'pkg_gold_h',
                packageName: 'Gold Sponsor',
                isCustom: true,
                title: 'Clean Grid Track Co-Sponsor Proposal',
                companyName: 'Northstar Cloud Ventures',
                contactName: 'Elena Vance',
                contactEmail: 'elena.vance@northstarcloud.io',
                proposedAmountInr: 300000,
                counterOfferAmountInr: 330000,
                counterOfferNote: 'We can include an extra climate-data workshop and newsletter banner at ₹3,30,000 (standard Gold is ₹3,50,000).',
                counterOfferStatus: 'pending',
                objectives: 'Support sustainable grid forecasting tooling and engage student energy-ML teams.',
                requestedBenefits: ['Logo on event site', 'API workshop slot', 'Opt-in resume digest', 'Custom sustainability cloud credits prize'],
                specialRequirements: 'Add a 20-minute cloud cost optimization mini-session.',
                preferredTerms: 'Single invoice post-approval.',
                supportingDocs: [],
                status: 'negotiation',
                orgResponse: 'Organization shared a counteroffer pending your review.',
                nextAction: 'Accept, decline, or respond to counteroffer (₹3,30,000).',
                submittedAt: new Date(Date.now() - 9 * 86400000).toISOString(),
                createdBy: 'Elena Vance',
                createdAt: new Date(Date.now() - 10 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
                history: [
                  { id: 'sph_4', actor: 'Elena Vance', actorSide: 'sponsor', action: 'submitted', note: 'Proposed custom Gold package at ₹3,00,000 with cloud credits prize.', amountInr: 300000, createdAt: new Date(Date.now() - 9 * 86400000).toISOString() },
                  { id: 'sph_5', actor: 'Priya Nair', actorSide: 'organization', action: 'counteroffer', note: 'Counteroffered ₹3,30,000 including extra workshop & newsletter banner.', amountInr: 330000, createdAt: new Date(Date.now() - 1 * 86400000).toISOString() },
                ],
              },
              {
                id: 'sprop_3',
                companyId: 'sco_northstar',
                organizationId: 'org_apex',
                hackathonId: 'hk_apex_fintech',
                packageId: 'pkg_silver_apex',
                packageName: 'Silver Ecosystem Partner',
                isCustom: false,
                title: 'Payment Reliability Silver Partnership',
                companyName: 'Northstar Cloud Ventures',
                contactName: 'Elena Vance',
                contactEmail: 'elena.vance@northstarcloud.io',
                proposedAmountInr: 200000,
                objectives: 'Showcase low-latency observability tooling to payment systems engineers.',
                requestedBenefits: ['Website logo placement', 'Closing ceremony recognition', 'Developer swag distribution'],
                specialRequirements: 'Confirm booth pass allocation for 2 developer advocates.',
                preferredTerms: 'Net 15 invoice.',
                supportingDocs: [],
                status: 'submitted',
                orgResponse: 'Awaiting initial review by Apex Systems Labs.',
                nextAction: 'Track organization review response.',
                submittedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
                createdBy: 'Elena Vance',
                createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
                history: [
                  { id: 'sph_6', actor: 'Elena Vance', actorSide: 'sponsor', action: 'submitted', note: 'Submitted Silver Ecosystem Partner application.', amountInr: 200000, createdAt: new Date(Date.now() - 3 * 86400000).toISOString() },
                ],
              }
            );
            changed = true;
          }

          // Brand Assets (approval workflow — sponsor cannot self-publish)
          if (parsed.sponsorBrandAssets.length === 0) {
            parsed.sponsorBrandAssets.push(
              {
                id: 'sba_1',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Northstar Primary Wordmark Lockup (SVG/PNG)',
                assetType: 'logo',
                urlOrRef: 'https://northstarcloud.io/brand/wordmark-primary.svg',
                formatNote: 'Transparent vector lockup for dark & light headers',
                targetPlacement: 'ANEXA hackathon page, stage backdrop & digital passes',
                publishedPlacement: 'Hackathon hero header & digital participant passes',
                status: 'published',
                reviewNote: 'Approved and published on Horizon AI Sprint header and badges.',
                reviewedBy: 'Priya Nair',
                reviewedAt: new Date(Date.now() - 12 * 86400000).toISOString(),
                version: 2,
                history: [
                  { id: 'bah_1', actor: 'Elena Vance', action: 'submitted', note: 'Uploaded primary brand lockup v1.', createdAt: new Date(Date.now() - 16 * 86400000).toISOString() },
                  { id: 'bah_2', actor: 'Priya Nair', action: 'changes_requested', note: 'Requested high-contrast light version for dark stage LED.', createdAt: new Date(Date.now() - 14 * 86400000).toISOString() },
                  { id: 'bah_3', actor: 'Ananya Rao', action: 'resubmitted', note: 'Uploaded dual light/dark vector pack v2.', createdAt: new Date(Date.now() - 13 * 86400000).toISOString() },
                  { id: 'bah_4', actor: 'Priya Nair', action: 'published', note: 'Approved and published live.', createdAt: new Date(Date.now() - 12 * 86400000).toISOString() },
                ],
                uploadedBy: 'Ananya Rao',
                createdAt: new Date(Date.now() - 16 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 12 * 86400000).toISOString(),
              },
              {
                id: 'sba_2',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Opening Ceremony Social Promo Banner (16:9)',
                assetType: 'banner',
                urlOrRef: 'https://northstarcloud.io/brand/horizon-opening-banner.png',
                formatNote: '1920x1080 PNG banner',
                targetPlacement: 'LinkedIn & X promotional announcements',
                status: 'under_review',
                reviewNote: 'Queued with Horizon communications team.',
                version: 1,
                history: [
                  { id: 'bah_5', actor: 'Ananya Rao', action: 'submitted', note: 'Submitted opening keynote promotional banner for approval.', createdAt: new Date(Date.now() - 2 * 86400000).toISOString() },
                ],
                uploadedBy: 'Ananya Rao',
                createdAt: new Date(Date.now() - 2 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 2 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Benefits & Deliverables
          if (parsed.sponsorDeliverables.length === 0) {
            parsed.sponsorDeliverables.push(
              {
                id: 'sdel_1',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Main Stage Logo Lockup & Hero Placement',
                description: 'Display Northstar Cloud Ventures Title Sponsor logo prominently on the event microsite hero, stage LED backdrop, and participant passes.',
                category: 'branding',
                dueDate: new Date(Date.now() - 8 * 86400000).toISOString(),
                responsibleContactName: 'Priya Nair',
                responsibleContactEmail: 'priya.nair@horizon.edu',
                status: 'completed',
                evidence: [
                  {
                    id: 'dev_1',
                    label: 'Hero Header & Stage Mockup Confirmation',
                    urlOrRef: 'https://horizon.edu/events/applied-ai-sprint',
                    uploadedBy: 'Priya Nair',
                    uploadedAt: new Date(Date.now() - 10 * 86400000).toISOString(),
                  },
                ],
                completionDate: new Date(Date.now() - 10 * 86400000).toISOString(),
                sponsorConfirmationStatus: 'confirmed',
                issues: [],
                history: [
                  { id: 'sdh_1', actor: 'Priya Nair', action: 'completed', note: 'Published logo across microsite and digital passes.', createdAt: new Date(Date.now() - 10 * 86400000).toISOString() },
                  { id: 'sdh_2', actor: 'Elena Vance', action: 'confirmed', note: 'Verified logo placement and contrast.', createdAt: new Date(Date.now() - 9 * 86400000).toISOString() },
                ],
                createdAt: new Date(Date.now() - 22 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 9 * 86400000).toISOString(),
              },
              {
                id: 'sdel_2',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Dedicated Social Media Spotlight Campaign',
                description: 'Publish 4 co-branded social spotlight posts featuring Northstar Cloud keynote speakers and developer credit offer.',
                category: 'promotion',
                dueDate: new Date(Date.now() + 2 * 86400000).toISOString(),
                responsibleContactName: 'Priya Nair',
                responsibleContactEmail: 'priya.nair@horizon.edu',
                status: 'awaiting_confirmation',
                evidence: [
                  {
                    id: 'dev_2',
                    label: 'Published Announcement Post #1–#3 Links',
                    urlOrRef: 'https://horizon.edu/press/northstar-spotlight',
                    uploadedBy: 'Priya Nair',
                    uploadedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
                  },
                ],
                sponsorConfirmationStatus: 'pending',
                issues: [],
                history: [
                  { id: 'sdh_3', actor: 'Priya Nair', action: 'submitted_for_review', note: 'Shared evidence links for sponsor confirmation.', createdAt: new Date(Date.now() - 1 * 86400000).toISOString() },
                ],
                createdAt: new Date(Date.now() - 22 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 1 * 86400000).toISOString(),
              },
              {
                id: 'sdel_3',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Exclusive Recruitment Booth Setup & Finalist Resume Digest',
                description: 'Allocate booth space at Bengaluru venue and deliver opt-in consenting finalist talent profiles after Round 2.',
                category: 'talent',
                dueDate: new Date(Date.now() + 7 * 86400000).toISOString(),
                responsibleContactName: 'Priya Nair',
                responsibleContactEmail: 'priya.nair@horizon.edu',
                status: 'in_progress',
                evidence: [],
                sponsorConfirmationStatus: 'pending',
                issues: [],
                history: [
                  { id: 'sdh_4', actor: 'Priya Nair', action: 'in_progress', note: 'Booth layout confirmed; awaiting Round 2 finalist opt-in export.', createdAt: new Date(Date.now() - 3 * 86400000).toISOString() },
                ],
                createdAt: new Date(Date.now() - 22 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 3 * 86400000).toISOString(),
              },
              {
                id: 'sdel_4',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Opening Ceremony Keynote Slot (15 min)',
                description: 'Dedicated opening keynote slot for Northstar Cloud Ventures Partner Lead on Day 1 main stage.',
                category: 'stage',
                dueDate: new Date(Date.now() + 1 * 86400000).toISOString(),
                responsibleContactName: 'Priya Nair',
                responsibleContactEmail: 'priya.nair@horizon.edu',
                status: 'pending',
                evidence: [],
                sponsorConfirmationStatus: 'pending',
                issues: [],
                history: [
                  { id: 'sdh_5', actor: 'System', action: 'created', note: 'Scheduled from signed Title Sponsor agreement.', createdAt: new Date(Date.now() - 22 * 86400000).toISOString() },
                ],
                createdAt: new Date(Date.now() - 22 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 22 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Invoices & Payments (strictly immutable amounts/records from sponsor side)
          if (parsed.sponsorInvoices.length === 0) {
            parsed.sponsorInvoices.push(
              {
                id: 'sinv_1',
                invoiceNumber: 'INV-HOR-2026-0104',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                approvedAmountInr: 1000000,
                gstPct: 18,
                gstAmountInr: 180000,
                totalAmountInr: 1180000,
                amountPaidInr: 708000,
                dueDate: new Date(Date.now() + 10 * 86400000).toISOString(),
                status: 'partially_paid',
                transactionRef: 'NEFT-NSC-20260411-8821',
                receiptNumber: 'RCP-HOR-2026-0041',
                paymentMethod: 'NEFT Bank Transfer',
                transactions: [
                  {
                    id: 'stx_1',
                    amountInr: 708000,
                    reference: 'NEFT-NSC-20260411-8821',
                    method: 'NEFT Bank Transfer (60% Signing Tranche)',
                    status: 'confirmed',
                    recordedAt: new Date(Date.now() - 18 * 86400000).toISOString(),
                  },
                ],
                disputes: [],
                issuedAt: new Date(Date.now() - 21 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 18 * 86400000).toISOString(),
              },
              {
                id: 'sinv_2_sahyadri',
                invoiceNumber: 'INV-HOR-2026-0109',
                companyId: 'sco_sahyadri',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_2',
                approvedAmountInr: 600000,
                gstPct: 18,
                gstAmountInr: 108000,
                totalAmountInr: 708000,
                amountPaidInr: 708000,
                dueDate: new Date(Date.now() - 5 * 86400000).toISOString(),
                status: 'paid',
                transactionRef: 'RTGS-SFS-991042',
                receiptNumber: 'RCP-HOR-2026-0049',
                paymentMethod: 'RTGS',
                paidAt: new Date(Date.now() - 10 * 86400000).toISOString(),
                transactions: [
                  {
                    id: 'stx_2',
                    amountInr: 708000,
                    reference: 'RTGS-SFS-991042',
                    method: 'RTGS',
                    status: 'confirmed',
                    recordedAt: new Date(Date.now() - 10 * 86400000).toISOString(),
                  },
                ],
                disputes: [],
                issuedAt: new Date(Date.now() - 14 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 10 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Documents & Agreements (preserve signed contracts as locked legal records)
          if (parsed.sponsorDocuments.length === 0) {
            parsed.sponsorDocuments.push(
              {
                id: 'sdoc_1',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                proposalId: 'sprop_1',
                title: 'Title Sponsorship Agreement — Executed Copy',
                category: 'signed_contract',
                fileName: 'Northstar-Horizon-Title-Agreement-v2-SIGNED.pdf',
                urlOrRef: 'vault://sco_northstar/contracts/horizon-title-signed-v2.pdf',
                version: 2,
                signatureStatus: 'signed',
                approvalStatus: 'approved',
                expiresAt: new Date(Date.now() + 30 * 86400000).toISOString(),
                lockedLegalRecord: true,
                versions: [
                  { version: 1, fileName: 'Northstar-Horizon-Title-Agreement-v1-DRAFT.pdf', uploadedBy: 'Priya Nair', note: 'Initial draft sent for legal review.', uploadedAt: new Date(Date.now() - 25 * 86400000).toISOString() },
                  { version: 2, fileName: 'Northstar-Horizon-Title-Agreement-v2-SIGNED.pdf', uploadedBy: 'Arjun Mehta', note: 'Countersigned final agreement locked for archival.', uploadedAt: new Date(Date.now() - 21 * 86400000).toISOString() },
                ],
                uploadedBy: 'Arjun Mehta',
                createdAt: new Date(Date.now() - 25 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 21 * 86400000).toISOString(),
              },
              {
                id: 'sdoc_2',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Tax Invoice INV-HOR-2026-0104',
                category: 'invoice',
                fileName: 'INV-HOR-2026-0104.pdf',
                urlOrRef: 'vault://sco_northstar/invoices/INV-HOR-2026-0104.pdf',
                version: 1,
                signatureStatus: 'not_required',
                approvalStatus: 'approved',
                lockedLegalRecord: true,
                versions: [{ version: 1, fileName: 'INV-HOR-2026-0104.pdf', uploadedBy: 'Horizon Finance', note: 'Issued upon agreement signing.', uploadedAt: new Date(Date.now() - 21 * 86400000).toISOString() }],
                uploadedBy: 'Horizon Finance',
                createdAt: new Date(Date.now() - 21 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 21 * 86400000).toISOString(),
              },
              {
                id: 'sdoc_3',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                title: 'Northstar Brand Usage Guidelines 2026',
                category: 'brand_guideline',
                fileName: 'Northstar-Brand-Guidelines-2026.pdf',
                urlOrRef: 'https://northstarcloud.io/brand/guidelines-2026.pdf',
                version: 1,
                signatureStatus: 'not_required',
                approvalStatus: 'approved',
                lockedLegalRecord: false,
                versions: [{ version: 1, fileName: 'Northstar-Brand-Guidelines-2026.pdf', uploadedBy: 'Ananya Rao', note: 'Reference spec for event designers.', uploadedAt: new Date(Date.now() - 19 * 86400000).toISOString() }],
                uploadedBy: 'Ananya Rao',
                createdAt: new Date(Date.now() - 19 * 86400000).toISOString(),
                updatedAt: new Date(Date.now() - 19 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Messages & Communications
          if (parsed.sponsorMessages.length === 0) {
            parsed.sponsorMessages.push(
              {
                id: 'smsg_1',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                deliverableId: 'sdel_2',
                threadType: 'deliverable',
                senderSide: 'organization',
                senderName: 'Priya Nair (Horizon Institute)',
                subject: 'Social spotlight post #1–#3 live for your review',
                content: 'We have published the first three co-branded spotlight posts across LinkedIn and X. Please review the evidence link in Benefits & Deliverables and confirm once satisfied.',
                attachments: [{ name: 'Social Spotlight Links', urlOrRef: 'https://horizon.edu/press/northstar-spotlight' }],
                createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
              },
              {
                id: 'smsg_2',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_climate',
                proposalId: 'sprop_2',
                threadType: 'negotiation',
                senderSide: 'organization',
                senderName: 'Priya Nair (Horizon Institute)',
                subject: 'Counteroffer on Clean Grid Track Co-Sponsor Proposal',
                content: 'Thanks for proposing ₹3,00,000. If we move to ₹3,30,000 we can include a dedicated 20-minute cloud optimization workshop plus newsletter hero placement.',
                attachments: [],
                createdAt: new Date(Date.now() - 1 * 86400000 + 3600000).toISOString(),
              },
              {
                id: 'smsg_3',
                companyId: 'sco_northstar',
                organizationId: 'org_horizon',
                hackathonId: 'hk_horizon_ai',
                partnershipId: 'spn_1',
                threadType: 'event_update',
                senderSide: 'organization',
                senderName: 'Horizon Event Operations',
                subject: 'Opening Keynote AV Check Schedule',
                content: 'Keynote microphone and slide deck check opens 45 minutes before the Day 1 kickoff. Please share final slides at least 24 hours ahead.',
                attachments: [],
                createdAt: new Date(Date.now() - 4 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          // Notifications
          if (parsed.sponsorNotifications.length === 0) {
            parsed.sponsorNotifications.push(
              {
                id: 'snot_1',
                companyId: 'sco_northstar',
                category: 'negotiation',
                title: 'New counteroffer received',
                body: 'Horizon Institute counteroffered ₹3,30,000 on Clean Grid Track Co-Sponsor Proposal.',
                read: false,
                relatedId: 'sprop_2',
                relatedTab: 'proposals',
                createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
              },
              {
                id: 'snot_2',
                companyId: 'sco_northstar',
                category: 'deliverable',
                title: 'Deliverable awaiting confirmation',
                body: 'Dedicated Social Media Spotlight Campaign has evidence ready for your review.',
                read: false,
                relatedId: 'sdel_2',
                relatedTab: 'deliverables',
                createdAt: new Date(Date.now() - 22 * 3600000).toISOString(),
              },
              {
                id: 'snot_3',
                companyId: 'sco_northstar',
                category: 'payment',
                title: 'Balance tranche due soon',
                body: 'INV-HOR-2026-0104 has ₹4,72,000 (incl. GST) remaining due in 10 days.',
                read: true,
                relatedId: 'sinv_1',
                relatedTab: 'payments',
                createdAt: new Date(Date.now() - 3 * 86400000).toISOString(),
              }
            );
            changed = true;
          }

          if (parsed.sponsorNotificationPrefs.length === 0) {
            parsed.sponsorNotificationPrefs.push({
              companyId: 'sco_northstar',
              userId: 'usr_sponsor',
              proposals: true,
              payments: true,
              brand: true,
              deliverables: true,
              events: true,
              messages: true,
              deadlines: true,
              team: true,
              updatedAt: new Date().toISOString(),
            });
            changed = true;
          }

          for (const org of parsed.organizations) {
            if (!org.verificationStatus) {
              org.verificationStatus = org.id === 'org_apex' ? 'pending' : 'verified';
              changed = true;
            }
            if (org.healthScore === undefined) {
              org.healthScore = org.id === 'org_horizon' ? 94 : 81;
              changed = true;
            }
            if (!org.riskLevel) {
              org.riskLevel = 'low';
              changed = true;
            }
            if (!Array.isArray(org.documents)) {
              org.documents = [
                {
                  id: `doc_${org.id}_1`,
                  name: `${org.slug}-verification-letter.pdf`,
                  type: 'Institutional Verification',
                  status: org.verificationStatus === 'verified' ? 'verified' : 'pending',
                  uploadedAt: org.createdAt,
                },
              ];
              changed = true;
            }
            if (!Array.isArray(org.adminNotes)) {
              org.adminNotes = [];
              changed = true;
            }
            if (!Array.isArray(org.verificationHistory)) {
              org.verificationHistory = [
                {
                  id: `vh_${org.id}_1`,
                  status: org.verificationStatus,
                  reviewer: 'Claire Bennett',
                  note: 'Initial tenant onboarding record.',
                  createdAt: org.createdAt,
                },
              ];
              changed = true;
            }
          }
          for (const u of parsed.users) {
            if (u.verified === undefined) {
              u.verified = true;
              changed = true;
            }
            if (u.mfaEnabled === undefined) {
              u.mfaEnabled = u.id === 'usr_super' || u.id === 'usr_org_horizon';
              changed = true;
            }
          }
          if (changed) {
            this.saveSync(parsed);
          }
          return parsed;
        }
      }
    } catch {
      // Fallback to fresh seed if file is corrupted
    }
    const seed = buildSeedData();
    this.saveSync(seed);
    return seed;
  }

  private saveSync(snapshot: DatabaseSchema): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tempFile = `${DB_FILE}.tmp`;
      fs.writeFileSync(tempFile, JSON.stringify(snapshot, null, 2), 'utf8');
      fs.renameSync(tempFile, DB_FILE);
    } catch {
      // Ignore write error in read-only edge envs
    }
  }

  public scheduleSave(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      if (this.isWriting) {
        this.scheduleSave();
        return;
      }
      this.isWriting = true;
      try {
        this.saveSync(this.data);
      } finally {
        this.isWriting = false;
      }
    }, 60);
  }
}

export const db = new JsonDatabase();
