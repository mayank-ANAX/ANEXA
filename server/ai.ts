import { GoogleGenAI } from '@google/genai';
import type { Hackathon, SafeUser, Submission } from './types.ts';

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 0);
}

export async function runHackathonAssistant(params: {
  question: string;
  history: { role: 'user' | 'assistant'; content: string }[];
  hackathonContext: Hackathon[];
  roundsSummary: string;
  announcementsSummary: string;
  userRole: string;
  orgName: string;
}): Promise<string> {
  const ai = getClient();

  const eventsBlock = params.hackathonContext
    .map(
      (h) =>
        `Event: ${h.title} (${h.status}, ${h.mode})\n` +
        `Dates: ${h.startDate} to ${h.endDate} | Registration Deadline: ${h.registrationDeadline}\n` +
        `Team Size: ${h.minTeamSize}-${h.maxTeamSize} | Tracks: ${h.tracks.join(', ')}\n` +
        `Eligibility: ${h.eligibility}\n` +
        `Rules: ${h.rules}\n` +
        `Prize Pool: ${h.prizePool}\n` +
        `Judging Criteria: ${h.judgingCriteria.map((c) => `${c.name} (${c.weight}%)`).join(', ')}`
    )
    .join('\n\n---\n\n');

  const systemInstruction =
    `You are the ANEXA Event Assistant for "${params.orgName}". ` +
    `You are assisting a user with role "${params.userRole}". ` +
    `Answer clearly, concisely, and accurately using ONLY the authorized event data below. ` +
    `Never reveal private information about other teams, unpublished evaluations, judge notes, or other organizations. ` +
    `If asked about something outside the authorized event information, say so plainly.\n\n` +
    `Authorized Hackathons:\n${eventsBlock || 'No active hackathons published yet.'}\n\n` +
    `Rounds Schedule:\n${params.roundsSummary || 'None scheduled.'}\n\n` +
    `Recent Announcements:\n${params.announcementsSummary || 'None.'}`;

  const historyInput = params.history.slice(-8).map((m) =>
    m.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
  );

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: [
      ...historyInput,
      { type: 'user_input', content: [{ type: 'text', text: params.question }] },
    ],
    store: false,
  });

  return interaction.output_text?.trim() || 'I could not generate a response for that question.';
}

export async function runTeamMatching(params: {
  seeker: SafeUser;
  candidates: SafeUser[];
  desiredTrack: string;
}): Promise<
  {
    candidateId: string;
    name: string;
    compatibilityScore: number;
    explanation: string;
    skillOverlap: string[];
    missingSkillsFilled: string[];
    suggestedRole: string;
  }[]
> {
  const ai = getClient();

  const prompt =
    `Evaluate complementary hackathon teammates for the participant below.\n` +
    `Track focus: ${params.desiredTrack || 'General'}\n` +
    `Seeker: ${params.seeker.name} | Skills: ${params.seeker.skills.join(', ')} | Preferred Tech: ${params.seeker.preferredTech.join(', ')} | Desired Roles: ${params.seeker.desiredRoles.join(', ')} | Experience: ${params.seeker.experience}\n\n` +
    `Consenting Candidates:\n` +
    params.candidates
      .map(
        (c) =>
          `- id: ${c.id} | name: ${c.name} | skills: ${c.skills.join(', ')} | tech: ${c.preferredTech.join(', ')} | roles: ${c.desiredRoles.join(', ')} | interests: ${c.interests.join(', ')} | experience: ${c.experience} | availability: ${c.availability}`
      )
      .join('\n') +
    `\n\nRank candidates by complementary skill synergy (avoid duplicating identical roles). Return a JSON array matching the schema.`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are ANEXA AI Team Matcher. Recommend teammates based strictly on complementary skills, interests, and availability. Provide honest, practical explanations.',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            candidateId: { type: 'string' },
            name: { type: 'string' },
            compatibilityScore: { type: 'integer' },
            explanation: { type: 'string' },
            skillOverlap: { type: 'array', items: { type: 'string' } },
            missingSkillsFilled: { type: 'array', items: { type: 'string' } },
            suggestedRole: { type: 'string' },
          },
          required: [
            'candidateId',
            'name',
            'compatibilityScore',
            'explanation',
            'skillOverlap',
            'missingSkillsFilled',
            'suggestedRole',
          ],
        },
      },
    },
  });

  const raw = interaction.output_text?.trim() || '[]';
  return JSON.parse(raw);
}

export async function runProjectAnalysis(submission: Submission): Promise<{
  summary: string;
  problemAnalysis: string;
  solutionOverview: string;
  detectedTechStack: string[];
  strengths: string[];
  feasibilityNotes: string;
  impactNotes: string;
  documentationCompleteness: string;
}> {
  const ai = getClient();

  const prompt =
    `Analyze the following hackathon project submission for judges as an editable briefing memo. ` +
    `Do NOT assign numerical scores, marks, or rankings. Clearly frame observations as neutral review notes.\n\n` +
    `Project Title: ${submission.title}\n` +
    `Team: ${submission.teamName}\n` +
    `Problem Statement: ${submission.problemStatement}\n` +
    `Proposed Solution: ${submission.solution}\n` +
    `Summary: ${submission.summary}\n` +
    `Declared Tech Stack: ${submission.techStack.join(', ')}\n` +
    `Repository: ${submission.githubUrl || 'Not provided'}\n` +
    `Demo URL: ${submission.demoUrl || 'Not provided'}\n` +
    `Document Excerpt: ${submission.documentText || 'No additional documentation text.'}`;

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an objective technical reviewer preparing structured project summaries for human hackathon judges. Never award scores, pick winners, or make accusations. Keep notes balanced and concise.',
    input: prompt,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          problemAnalysis: { type: 'string' },
          solutionOverview: { type: 'string' },
          detectedTechStack: { type: 'array', items: { type: 'string' } },
          strengths: { type: 'array', items: { type: 'string' } },
          feasibilityNotes: { type: 'string' },
          impactNotes: { type: 'string' },
          documentationCompleteness: { type: 'string' },
        },
        required: [
          'summary',
          'problemAnalysis',
          'solutionOverview',
          'detectedTechStack',
          'strengths',
          'feasibilityNotes',
          'impactNotes',
          'documentationCompleteness',
        ],
      },
    },
  });

  const raw = interaction.output_text?.trim() || '{}';
  return JSON.parse(raw);
}

export async function runPlatformInsights(summaryJson: string): Promise<{
  executiveSummary: string;
  growthTrends: string[];
  bottlenecks: string[];
  recommendations: string[];
}> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an objective SaaS platform analyst advising the ANEXA Super Admin. Use only the provided metrics. Never fabricate stats. Return JSON matching the schema.',
    input: `Analyze this live platform snapshot and produce concise, actionable executive insights:\n\n${summaryJson}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          executiveSummary: { type: 'string' },
          growthTrends: { type: 'array', items: { type: 'string' } },
          bottlenecks: { type: 'array', items: { type: 'string' } },
          recommendations: { type: 'array', items: { type: 'string' } },
        },
        required: ['executiveSummary', 'growthTrends', 'bottlenecks', 'recommendations'],
      },
    },
  });
  return JSON.parse(interaction.output_text?.trim() || '{}');
}

export async function runFraudDetectionAnalysis(signalsJson: string): Promise<{
  overview: string;
  flags: {
    entityType: string;
    entityLabel: string;
    severity: 'low' | 'medium' | 'high';
    reason: string;
    recommendedAction: string;
  }[];
}> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an advisory integrity analyst for ANEXA. Highlight patterns worth human verification ONLY. Never accuse anyone of guilt or recommend automatic bans. Return JSON matching the schema.',
    input: `Review these platform integrity signals and identify items requiring manual human review:\n\n${signalsJson}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          overview: { type: 'string' },
          flags: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                entityType: { type: 'string' },
                entityLabel: { type: 'string' },
                severity: { type: 'string' },
                reason: { type: 'string' },
                recommendedAction: { type: 'string' },
              },
              required: ['entityType', 'entityLabel', 'severity', 'reason', 'recommendedAction'],
            },
          },
        },
        required: ['overview', 'flags'],
      },
    },
  });
  return JSON.parse(interaction.output_text?.trim() || '{"overview":"","flags":[]}');
}

export async function runSupportAssistant(params: {
  question: string;
  ticketContext: string;
  docsContext: string;
}): Promise<{ summary: string; suggestedReply: string; policyReferences: string[] }> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You assist the ANEXA Super Admin support team. Draft calm, accurate, policy-aligned replies for human approval before sending. Return JSON matching the schema.',
    input:
      `Admin Query: ${params.question}\n\n` +
      `Ticket Context:\n${params.ticketContext || 'None attached.'}\n\n` +
      `Platform Documentation:\n${params.docsContext}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          suggestedReply: { type: 'string' },
          policyReferences: { type: 'array', items: { type: 'string' } },
        },
        required: ['summary', 'suggestedReply', 'policyReferences'],
      },
    },
  });
  return JSON.parse(interaction.output_text?.trim() || '{}');
}

export async function runEventQualityCheck(hackathon: Hackathon): Promise<{
  score: number;
  missingElements: string[];
  ruleIssues: string[];
  improvements: string[];
}> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are an event quality reviewer for ANEXA. Evaluate clarity, completeness of rules, eligibility, and participant readiness. Return JSON matching the schema.',
    input:
      `Review this hackathon listing:\n` +
      `Title: ${hackathon.title}\nTagline: ${hackathon.tagline}\nDescription: ${hackathon.description}\n` +
      `Mode: ${hackathon.mode} | Team Size: ${hackathon.minTeamSize}-${hackathon.maxTeamSize}\n` +
      `Tracks: ${hackathon.tracks.join(', ')}\nEligibility: ${hackathon.eligibility}\nRules: ${hackathon.rules}\n` +
      `Prize Pool: ${hackathon.prizePool}\nDates: ${hackathon.startDate} to ${hackathon.endDate}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          score: { type: 'integer' },
          missingElements: { type: 'array', items: { type: 'string' } },
          ruleIssues: { type: 'array', items: { type: 'string' } },
          improvements: { type: 'array', items: { type: 'string' } },
        },
        required: ['score', 'missingElements', 'ruleIssues', 'improvements'],
      },
    },
  });
  return JSON.parse(interaction.output_text?.trim() || '{"score":0,"missingElements":[],"ruleIssues":[],"improvements":[]}');
}

export async function runOrgOwnerAssistant(params: {
  question: string;
  orgName: string;
  orgSnapshot: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<string> {
  const ai = getClient();
  const systemInstruction =
    `You are the ANEXA AI Organization Assistant for "${params.orgName}". ` +
    `All financial values are in Indian Rupees (INR / ₹) and timestamps are in India Standard Time (IST). ` +
    `Answer clearly, accurately, and concisely using ONLY the authorized organization snapshot provided below. ` +
    `Never fabricate metrics, never claim to execute payments/approvals/permission changes automatically, ` +
    `and state clearly whenever requested information is outside the authorized organization data.\n\n` +
    `Authorized Organization Data Snapshot:\n${params.orgSnapshot}`;

  const historyInput = params.history.slice(-8).map((m) =>
    m.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
  );

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: [
      ...historyInput,
      { type: 'user_input', content: [{ type: 'text', text: params.question }] },
    ],
    store: false,
  });

  return interaction.output_text?.trim() || 'I could not generate a response using the authorized organization data.';
}

export async function runOrgAdminAssistant(params: {
  question: string;
  orgName: string;
  adminName: string;
  assignedRoles: string[];
  permissionsList: string[];
  authorizedSnapshot: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<string> {
  const ai = getClient();
  const systemInstruction =
    `You are the ANEXA AI Admin Assistant for "${params.adminName}", an Organization Admin at "${params.orgName}". ` +
    `Assigned roles: ${params.assignedRoles.length ? params.assignedRoles.join(', ') : 'None (base access)'}. ` +
    `All financial values (when authorized) are in Indian Rupees (INR / ₹) and timestamps are in India Standard Time (IST). ` +
    `STRICT SECURITY RULE: Use ONLY the authorized data snapshot below. Never reveal, estimate, or speculate about modules, finances, members, or hackathons missing from this snapshot. ` +
    `If the admin asks about data outside their permissions (${params.permissionsList.join(', ') || 'none'}), state clearly that they do not have permission and should ask the Organization Owner. ` +
    `Advisory only — never claim to approve expenses, alter sponsorship packages, modify permissions, or send emails automatically.\n\n` +
    `Authorized Admin Data Snapshot:\n${params.authorizedSnapshot}`;

  const historyInput = params.history.slice(-8).map((m) =>
    m.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
  );

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: [
      ...historyInput,
      { type: 'user_input', content: [{ type: 'text', text: params.question }] },
    ],
    store: false,
  });

  return interaction.output_text?.trim() || 'I could not generate a response from your authorized workspace data.';
}

export async function runEventOrganizerAssistant(params: {
  question: string;
  organizerName: string;
  orgName: string;
  hackathonTitle: string;
  hackathonId: string;
  permissionsList: string[];
  eventSnapshot: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<string> {
  const ai = getClient();
  const systemInstruction =
    `You are the ANEXA AI Event Assistant helping "${params.organizerName}" run the hackathon "${params.hackathonTitle}" (ID: ${params.hackathonId}) for "${params.orgName}". ` +
    `All financial values (if shown) are in INR (₹) and timestamps are in India Standard Time (IST). ` +
    `STRICT EVENT ISOLATION RULE: Use ONLY the single-hackathon data snapshot below. Never mention, estimate, or mix data from any other hackathon or organization. ` +
    `Advisory only: never claim to automatically cancel events, change prizes, approve exceptional eligibility, or publish final results. ` +
    `If asked about actions outside the organizer's permissions (${params.permissionsList.join(', ') || 'none'}), explain clearly that they should request approval or ask the Organization Owner/Admin.\n\n` +
    `Authorized Active Hackathon Snapshot:\n${params.eventSnapshot}`;

  const historyInput = params.history.slice(-8).map((m) =>
    m.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
  );

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: [
      ...historyInput,
      { type: 'user_input', content: [{ type: 'text', text: params.question }] },
    ],
    store: false,
  });

  return interaction.output_text?.trim() || 'I could not generate a response using this hackathon workspace data.';
}

export async function runParticipantAssistant(params: {
  question: string;
  participantName: string;
  activeHackathonTitle?: string;
  authorizedSnapshot: string;
  history: { role: 'user' | 'assistant'; content: string }[];
}): Promise<string> {
  const ai = getClient();
  const scopeLabel = params.activeHackathonTitle
    ? `Focused Hackathon: "${params.activeHackathonTitle}"`
    : 'Scope: Authorized registered hackathons';
  const systemInstruction =
    `You are the ANEXA AI Participant Assistant helping "${params.participantName}". ` +
    `${scopeLabel}. All timestamps are in India Standard Time (IST) and prize values in Indian Rupees (INR / ₹). ` +
    `Help explain rules, summarize announcements, clarify submission requirements and competition rounds, suggest project development approaches, organize milestones/tasks, summarize mentor feedback, explain upcoming deadlines, and recommend learning resources. ` +
    `STRICT SECURITY RULE: Use ONLY the authorized participant snapshot below. Never fabricate event details, never reveal private information about other participants or teams, never expose unpublished judge scores or future locked round materials, and never claim to perform submissions, team transfers, or registrations automatically.\n\n` +
    `Authorized Participant Data Snapshot:\n${params.authorizedSnapshot}`;

  const historyInput = params.history.slice(-8).map((m) =>
    m.role === 'user'
      ? { type: 'user_input' as const, content: [{ type: 'text' as const, text: m.content }] }
      : { type: 'model_output' as const, content: [{ type: 'text' as const, text: m.content }] }
  );

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction: systemInstruction,
    input: [
      ...historyInput,
      { type: 'user_input', content: [{ type: 'text', text: params.question }] },
    ],
    store: false,
  });

  return interaction.output_text?.trim() || 'I could not generate a response from your authorized hackathon data.';
}

export async function runJudgeIntelligenceAssistant(params: {
  mode: 'briefing' | 'questions' | 'consistency' | 'criteria_guide' | 'feedback_draft' | 'organize_notes';
  hackathonTitle: string;
  criteria: { name: string; weight: number; maxScore: number; description: string }[];
  submission: Submission;
  judgeNotes?: string;
}): Promise<{
  title: string;
  summary: string;
  bullets: string[];
  evidenceNotes: string[];
  draftText?: string;
}> {
  const ai = getClient();
  const criteriaBlock = params.criteria
    .map((c) => `- ${c.name} (${c.weight}%, max ${c.maxScore}): ${c.description}`)
    .join('\n');
  const subBlock =
    `Project: ${params.submission.title}\nTeam: ${params.submission.teamName}\n` +
    `Summary: ${params.submission.summary}\n` +
    `Problem: ${params.submission.problemStatement}\n` +
    `Solution: ${params.submission.solution}\n` +
    `Tech Stack: ${params.submission.techStack.join(', ')}\n` +
    `GitHub URL: ${params.submission.githubUrl || 'Not provided'}\n` +
    `Demo URL: ${params.submission.demoUrl || 'Not provided'}\n` +
    `Slides URL: ${params.submission.presentationUrl || 'Not provided'}\n` +
    `Docs URL: ${params.submission.documentationUrl || 'Not provided'}\n` +
    `Document (${params.submission.documentName || 'none'}): ${params.submission.documentText || 'No document text uploaded.'}`;

  const modeInstructions: Record<typeof params.mode, string> = {
    briefing:
      'Produce a neutral structured project briefing covering problem, solution, innovation, tech stack, key features, feasibility, and impact. Cite only provided submission text.',
    questions:
      'Suggest focused, fair Q&A questions spanning technical implementation, innovation, feasibility, security, scalability, performance, and real-world impact.',
    consistency:
      'Compare the submission description, document text, tech stack, repository, slides, and demo metadata. Flag missing details or possible inconsistencies strictly as questions for human verification — NEVER accuse teams of misconduct.',
    criteria_guide:
      'Explain how each official judging criterion applies to this project submission and what concrete evidence the human judge should check. Never suggest numeric scores.',
    feedback_draft:
      'Draft balanced, constructive feedback (strengths, areas to improve, next steps) using the judge notes and submission evidence so the human judge can edit and approve it.',
    organize_notes:
      'Organize the judge rough notes into clear sections mapped to the official rubric criteria without inventing facts or adding scores.',
  };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are the ANEXA AI Judge Intelligence Assistant. STRICT RULES: (1) NEVER award numerical scores, rankings, or winners. ' +
      '(2) NEVER invent evidence absent from the provided submission or judge notes. ' +
      '(3) Frame all inconsistencies strictly as neutral verification prompts, never accusations of misconduct. ' +
      '(4) Keep outputs advisory and clearly grounded in submitted evidence. Return JSON matching the schema.',
    input:
      `Task (${params.mode}): ${modeInstructions[params.mode]}\n\n` +
      `Hackathon: ${params.hackathonTitle}\n` +
      `Official Judging Criteria:\n${criteriaBlock}\n\n` +
      `Authorized Submission Materials:\n${subBlock}\n\n` +
      `Judge Notes (if any):\n${params.judgeNotes || 'None provided yet.'}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          bullets: { type: 'array', items: { type: 'string' } },
          evidenceNotes: { type: 'array', items: { type: 'string' } },
          draftText: { type: 'string' },
        },
        required: ['title', 'summary', 'bullets', 'evidenceNotes'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
  return {
    title: parsed.title || 'AI Advisory Note',
    summary: parsed.summary || '',
    bullets: Array.isArray(parsed.bullets) ? parsed.bullets : [],
    evidenceNotes: Array.isArray(parsed.evidenceNotes) ? parsed.evidenceNotes : [],
    draftText: typeof parsed.draftText === 'string' ? parsed.draftText : undefined,
  };
}

export async function runSponsorAssistant(params: {
  mode: 'matchmaking' | 'proposal_draft' | 'package_compare' | 'custom_request' | 'message_draft' | 'roi_summary';
  companySnapshot: string;
  authorizedContext: string;
  userPrompt?: string;
}): Promise<{
  title: string;
  summary: string;
  recommendations: string[];
  caveats: string[];
  draftText?: string;
}> {
  const ai = getClient();

  const modeInstructions: Record<typeof params.mode, string> = {
    matchmaking:
      'Recommend the best-matching hackathons ONLY from the authorized discovery list based on company industry, domains, objectives, and budget preferences. Explain fit concisely and cite only real fields.',
    proposal_draft:
      'Draft a professional sponsorship proposal outline including partnership objectives, requested benefits, activation ideas, and proposed value exchange. Leave pricing/contractual commitment for human approval.',
    package_compare:
      'Compare the provided official sponsorship packages highlighting branding, promotion, exclusivity, talent access, and slot availability differences. Do not modify prices or benefits.',
    custom_request:
      'Structure a clear custom sponsorship package request grounded in the company goals and selected hackathon. Mark all proposed terms as subject to organization approval.',
    message_draft:
      'Draft a polite, professional message to the organization representative based on the prompt and context. Keep it editable for human review before sending.',
    roi_summary:
      'Summarize ONLY the verified sponsorship investment, deliverables completion, brand asset publication, and actual registration/team counts provided. Clearly label unavailable external metrics (e.g., social reach, booth scans, clicks) as unavailable. Never fabricate ROI percentages or impressions.',
  };

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    system_instruction:
      'You are the ANEXA AI Sponsorship Assistant. STRICT RULES: ' +
      '(1) NEVER approve proposals, change official package prices, modify signed agreements, make payments, confirm deliverables, or negotiate binding contractual terms. ' +
      '(2) NEVER fabricate impressions, engagement, reach, clicks, or ROI numbers. Use ONLY the verified data snapshot provided. ' +
      '(3) Clearly label every unavailable external metric as unavailable or integration-required. ' +
      '(4) Keep all outputs advisory and human-reviewed. All currency values are INR (₹). Return JSON matching the schema.',
    input:
      `Task (${params.mode}): ${modeInstructions[params.mode]}\n\n` +
      `Company Profile Snapshot:\n${params.companySnapshot}\n\n` +
      `Authorized ANEXA Data Snapshot:\n${params.authorizedContext}\n\n` +
      `Sponsor Prompt / Notes:\n${params.userPrompt || 'None provided.'}`,
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          summary: { type: 'string' },
          recommendations: { type: 'array', items: { type: 'string' } },
          caveats: { type: 'array', items: { type: 'string' } },
          draftText: { type: 'string' },
        },
        required: ['title', 'summary', 'recommendations', 'caveats'],
      },
    },
  });

  const parsed = JSON.parse(interaction.output_text?.trim() || '{}');
  return {
    title: parsed.title || 'AI Sponsorship Advisory',
    summary: parsed.summary || '',
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations : [],
    caveats: Array.isArray(parsed.caveats) ? parsed.caveats : [],
    draftText: typeof parsed.draftText === 'string' ? parsed.draftText : undefined,
  };
}


