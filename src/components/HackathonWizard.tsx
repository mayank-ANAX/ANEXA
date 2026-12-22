import React, { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { resolveAssetImageUrl } from '../lib/images';
import { useToast } from '../context/ToastContext';
import { Button, Input, MetaLine, Select, Textarea } from './ui';

const STEPS = [
  'Basic Info',
  'Branding',
  'Eligibility',
  'Team Rules',
  'Problems',
  'Rounds',
  'Judging',
  'Meetings',
  'Review',
];

const BANNERS = [
  { label: 'Indigo Glass', url: '/src/assets/images/hackathon_ai_banner_1797838080485.jpg' },
  { label: 'Sustainable Campus', url: '/src/assets/images/hackathon_climate_banner_1797838080661.jpg' },
  { label: 'Engineering Studio', url: '/src/assets/images/hackathon_fintech_banner_1797838080948.jpg' },
];

export function HackathonWizard({
  onCreated,
  onCancel,
}: {
  onCreated: () => void;
  onCancel: () => void;
}) {
  const { notify } = useToast();
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const today = new Date();
  const fmt = (days: number) => new Date(today.getTime() + days * 86400000).toISOString().slice(0, 10);

  const [title, setTitle] = useState('');
  const [tagline, setTagline] = useState('');
  const [description, setDescription] = useState('');
  const [mode, setMode] = useState<'hybrid' | 'online' | 'in_person'>('hybrid');
  const [tracksInput, setTracksInput] = useState('Applied AI, Developer Tools, Civic Systems');
  const [prizePool, setPrizePool] = useState('₹8,00,000 in prizes');

  const [bannerUrl, setBannerUrl] = useState(BANNERS[0].url);
  const [themeColor, setThemeColor] = useState('#3949AB');

  const [eligibility, setEligibility] = useState('Open to university students and early-career engineers.');
  const [rules, setRules] = useState('All core code must be authored during the event window. Open-source libraries require attribution.');
  const [registrationDeadline, setRegistrationDeadline] = useState(fmt(7));
  const [startDate, setStartDate] = useState(fmt(10));
  const [endDate, setEndDate] = useState(fmt(12));
  const [maxParticipants, setMaxParticipants] = useState(200);

  const [minTeamSize, setMinTeamSize] = useState(2);
  const [maxTeamSize, setMaxTeamSize] = useState(4);

  const [problemStatements, setProblemStatements] = useState([
    { title: 'Accessible Workflow Automation', track: 'Applied AI', description: 'Automate repetitive triage with human approval checkpoints.' },
  ]);

  const [rounds, setRounds] = useState([
    { name: 'Round 1: Architecture Brief', type: 'ideation' as const, description: 'Initial proposal and plan.', startTime: fmt(10), endTime: fmt(11) },
    { name: 'Round 2: Working Prototype', type: 'prototype' as const, description: 'Live demo and judging.', startTime: fmt(11), endTime: fmt(12) },
  ]);

  const [criteria, setCriteria] = useState([
    { name: 'Innovation', weight: 20, maxScore: 10, description: 'Originality of approach.' },
    { name: 'Technical Implementation', weight: 25, maxScore: 10, description: 'Engineering execution.' },
    { name: 'Feasibility', weight: 20, maxScore: 10, description: 'Practical deployability.' },
    { name: 'Impact', weight: 20, maxScore: 10, description: 'Clarity of user value.' },
    { name: 'Presentation', weight: 15, maxScore: 10, description: 'Demo communication.' },
  ]);

  const [meetingProvider, setMeetingProvider] = useState<'jitsi' | 'google_meet'>('jitsi');
  const [defaultMeetingUrl, setDefaultMeetingUrl] = useState('');

  const totalWeight = criteria.reduce((s, c) => s + Number(c.weight || 0), 0);

  const submit = async (status: 'draft' | 'published') => {
    setError('');
    if (!title.trim() || title.trim().length < 3) {
      setError('Please enter a hackathon title (at least 3 characters).');
      setStep(0);
      return;
    }
    if (!tagline.trim() || tagline.trim().length < 5) {
      setError('Please enter a short tagline.');
      setStep(0);
      return;
    }
    if (!description.trim() || description.trim().length < 10) {
      setError('Please provide an event description.');
      setStep(0);
      return;
    }
    if (totalWeight !== 100) {
      setError(`Judging criteria weights must total 100% (currently ${totalWeight}%).`);
      setStep(6);
      return;
    }

    setSaving(true);
    try {
      await apiRequest('/hackathons', {
        method: 'POST',
        body: JSON.stringify({
          title,
          tagline,
          description,
          mode,
          status,
          bannerUrl,
          themeColor,
          tracks: tracksInput.split(',').map((t) => t.trim()).filter(Boolean),
          startDate: new Date(startDate).toISOString(),
          endDate: new Date(endDate).toISOString(),
          registrationDeadline: new Date(registrationDeadline).toISOString(),
          eligibility,
          rules,
          prizePool,
          maxParticipants: Number(maxParticipants),
          minTeamSize: Number(minTeamSize),
          maxTeamSize: Number(maxTeamSize),
          meetingProvider,
          defaultMeetingUrl,
          problemStatements: problemStatements.filter((p) => p.title.trim()),
          rounds: rounds.map((r) => ({
            ...r,
            startTime: new Date(r.startTime).toISOString(),
            endTime: new Date(r.endTime).toISOString(),
          })),
          judgingCriteria: criteria,
        }),
      });
      notify(
        status === 'draft' ? 'Draft saved' : 'Hackathon published',
        `"${title}" is now stored in your organization workspace.`,
        'success'
      );
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save hackathon.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Stepper */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2 border-b glass-divider hs-scrollbar">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => setStep(idx)}
            className={`px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap shrink-0 transition-all cursor-pointer ${
              step === idx
                ? 'glass-btn-primary text-white'
                : idx < step
                ? 'text-[#0D9488] dark:text-[#2DD4BF] hover:bg-white/40 dark:hover:bg-white/8'
                : 'text-[#475569] dark:text-[#94A3B8] hover:bg-white/40 dark:hover:bg-white/8'
            }`}
          >
            {idx + 1}. {label}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-[#F97373]/10 border border-[#F97373]/30 text-xs text-[#DC2626] dark:text-[#F97373]">
          {error}
        </div>
      )}

      {/* Step Content */}
      <div className="space-y-4 min-h-[260px]">
        {step === 0 && (
          <>
            <Input label="Hackathon Title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g., Horizon Systems Design Challenge" required />
            <Input label="Tagline" value={tagline} onChange={(e) => setTagline(e.target.value)} placeholder="One concise sentence explaining what participants build." required />
            <Textarea label="Description" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} required />
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Select label="Event Mode" value={mode} onChange={(e) => setMode(e.target.value as 'hybrid' | 'online' | 'in_person')}>
                <option value="hybrid">Hybrid</option>
                <option value="online">Online</option>
                <option value="in_person">In Person</option>
              </Select>
              <Input label="Prize Pool" value={prizePool} onChange={(e) => setPrizePool(e.target.value)} />
              <Input label="Tracks (comma separated)" value={tracksInput} onChange={(e) => setTracksInput(e.target.value)} />
            </div>
          </>
        )}

        {step === 1 && (
          <div className="space-y-4">
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">Select a banner image and accent color for your event detail page.</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {BANNERS.map((b) => (
                <button
                  key={b.url}
                  type="button"
                  onClick={() => setBannerUrl(b.url)}
                  className={`rounded-xl overflow-hidden border text-left cursor-pointer transition-all glass-subtle ${
                    bannerUrl === b.url
                      ? '!border-[#3B82F6] ring-2 ring-[#3B82F6]/30'
                      : 'border-white/50 dark:border-white/10'
                  }`}
                >
                  <img src={resolveAssetImageUrl(b.url)} alt={b.label} className="w-full h-24 object-cover" />
                  <p className="px-2.5 py-1.5 text-xs font-medium text-[#172033] dark:text-[#F8FAFC]">{b.label}</p>
                </button>
              ))}
            </div>
            <div className="max-w-xs">
              <Input label="Theme Accent Hex" value={themeColor} onChange={(e) => setThemeColor(e.target.value)} />
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <Textarea label="Eligibility Requirements" rows={2} value={eligibility} onChange={(e) => setEligibility(e.target.value)} />
            <Textarea label="Competition Rules" rows={3} value={rules} onChange={(e) => setRules(e.target.value)} />
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <Input label="Reg. Deadline" type="date" value={registrationDeadline} onChange={(e) => setRegistrationDeadline(e.target.value)} />
              <Input label="Start Date" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
              <Input label="End Date" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
              <Input label="Max Participants" type="number" min={4} value={maxParticipants} onChange={(e) => setMaxParticipants(Number(e.target.value))} />
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-md">
            <Input label="Minimum Team Size" type="number" min={1} max={10} value={minTeamSize} onChange={(e) => setMinTeamSize(Number(e.target.value))} />
            <Input label="Maximum Team Size" type="number" min={1} max={10} value={maxTeamSize} onChange={(e) => setMaxTeamSize(Number(e.target.value))} />
          </div>
        )}

        {step === 4 && (
          <div className="space-y-3">
            {problemStatements.map((ps, idx) => (
              <div key={idx} className="p-4 rounded-xl glass-subtle space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold text-[#172033] dark:text-[#F8FAFC]">Problem Statement {idx + 1}</p>
                  {problemStatements.length > 1 && (
                    <button type="button" onClick={() => setProblemStatements(problemStatements.filter((_, i) => i !== idx))} className="text-[#DC2626] dark:text-[#F97373] p-1 cursor-pointer">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <Input label="Title" value={ps.title} onChange={(e) => { const next = [...problemStatements]; next[idx].title = e.target.value; setProblemStatements(next); }} />
                  <Input label="Track" value={ps.track} onChange={(e) => { const next = [...problemStatements]; next[idx].track = e.target.value; setProblemStatements(next); }} />
                </div>
                <Textarea label="Description" rows={2} value={ps.description} onChange={(e) => { const next = [...problemStatements]; next[idx].description = e.target.value; setProblemStatements(next); }} />
              </div>
            ))}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setProblemStatements([...problemStatements, { title: '', track: tracksInput.split(',')[0]?.trim() || 'General', description: '' }])}
            >
              <Plus className="w-3.5 h-3.5" />
              Add Problem Statement
            </Button>
          </div>
        )}

        {step === 5 && (
          <div className="space-y-3">
            {rounds.map((r, idx) => (
              <div key={idx} className="p-4 rounded-xl glass-subtle grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
                <div className="sm:col-span-2">
                  <Input label={`Round ${idx + 1} Name`} value={r.name} onChange={(e) => { const next = [...rounds]; next[idx].name = e.target.value; setRounds(next); }} />
                </div>
                <Input label="Start" type="date" value={r.startTime} onChange={(e) => { const next = [...rounds]; next[idx].startTime = e.target.value; setRounds(next); }} />
                <Input label="End" type="date" value={r.endTime} onChange={(e) => { const next = [...rounds]; next[idx].endTime = e.target.value; setRounds(next); }} />
              </div>
            ))}
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRounds([...rounds, { name: `Round ${rounds.length + 1}: Final Pitch`, type: 'prototype', description: '', startTime: endDate, endTime: endDate }])}
            >
              <Plus className="w-3.5 h-3.5" />
              Add Round
            </Button>
          </div>
        )}

        {step === 6 && (
          <div className="space-y-3">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#667085] dark:text-[#94A3B8]">Configure weighted rubric criteria.</span>
              <span className={`font-mono font-semibold tabular-nums ${totalWeight === 100 ? 'text-[#0D9488] dark:text-[#14B8A6]' : 'text-[#DC2626] dark:text-[#F97373]'}`}>
                Total: {totalWeight}%
              </span>
            </div>
            {criteria.map((c, idx) => (
              <div key={idx} className="grid grid-cols-12 gap-3 items-end">
                <div className="col-span-6">
                  <Input label="Criterion" value={c.name} onChange={(e) => { const next = [...criteria]; next[idx].name = e.target.value; setCriteria(next); }} />
                </div>
                <div className="col-span-3">
                  <Input label="Weight (%)" type="number" min={1} max={100} value={c.weight} onChange={(e) => { const next = [...criteria]; next[idx].weight = Number(e.target.value); setCriteria(next); }} />
                </div>
                <div className="col-span-3">
                  <Input label="Max Score" type="number" min={1} max={100} value={c.maxScore} onChange={(e) => { const next = [...criteria]; next[idx].maxScore = Number(e.target.value); setCriteria(next); }} />
                </div>
              </div>
            ))}
          </div>
        )}

        {step === 7 && (
          <div className="space-y-4 max-w-lg">
            <Select label="Default Conferencing Provider" value={meetingProvider} onChange={(e) => setMeetingProvider(e.target.value as 'jitsi' | 'google_meet')}>
              <option value="jitsi">Jitsi Meet (auto-generates real meeting rooms)</option>
              <option value="google_meet">Google Meet (attach authorized meeting URL)</option>
            </Select>
            <Input
              label="Custom Default Meeting URL (optional)"
              placeholder="https://meet.jit.si/ANEXA-MainStage"
              value={defaultMeetingUrl}
              onChange={(e) => setDefaultMeetingUrl(e.target.value)}
              hint="Leave empty to auto-generate a Jitsi room link on publish."
            />
          </div>
        )}

        {step === 8 && (
          <div className="p-5 rounded-2xl glass-subtle space-y-3">
            <h4 className="text-base font-display font-bold text-[#172033] dark:text-[#F8FAFC]">
              {title || 'Untitled Hackathon'}
            </h4>
            <p className="text-xs text-[#667085] dark:text-[#94A3B8]">{tagline || 'No tagline entered yet.'}</p>
            <MetaLine
              items={[
                mode.replace('_', ' '),
                `${minTeamSize}–${maxTeamSize} members`,
                `${rounds.length} rounds`,
                `${problemStatements.length} problem statements`,
                `Rubric ${totalWeight}%`,
                prizePool,
              ]}
            />
          </div>
        )}
      </div>

      {/* Actions */}
      <div className="pt-4 border-t glass-divider flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
          {step > 0 && <Button variant="secondary" size="sm" onClick={() => setStep(step - 1)}>Previous</Button>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" disabled={saving} onClick={() => void submit('draft')}>
            Save Draft
          </Button>
          {step < STEPS.length - 1 ? (
            <Button variant="primary" size="sm" onClick={() => setStep(step + 1)}>
              Next Step
            </Button>
          ) : (
            <Button variant="primary" size="sm" disabled={saving} onClick={() => void submit('published')}>
              {saving ? 'Publishing...' : 'Publish Hackathon'}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
