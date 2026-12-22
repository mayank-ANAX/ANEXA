import React, { useState } from 'react';
import { SponsorDashboardPage } from './SponsorDashboardPage';
import { SponsorExplorePage, SponsorPackagesPage } from './SponsorExplorePackagesPages';
import { SponsorPartnershipsPage, SponsorProposalsPage } from './SponsorProposalsPartnershipsPages';
import { SponsorBrandPage, SponsorDeliverablesPage } from './SponsorBrandDeliverablesPages';
import { SponsorAnalyticsPage, SponsorPaymentsPage } from './SponsorAnalyticsPaymentsPages';
import { SponsorCommsPage, SponsorDocumentsPage } from './SponsorCommsDocsPages';
import {
  SponsorAIAssistantPage,
  SponsorNotificationsPage,
  SponsorProfilePage,
  SponsorTeamPage,
} from './SponsorAITeamNotificationsProfilePages';
import type { ProposalDraftSeed, SponsorSection } from './sponsorTypes';

export function SponsorConsole({
  tab,
  onNavigate,
  onAccessChanged,
}: {
  tab: SponsorSection;
  onNavigate: (section: SponsorSection) => void;
  onAccessChanged: () => void;
}) {
  const [draftSeed, setDraftSeed] = useState<ProposalDraftSeed | null>(null);

  const startProposal = (seed: ProposalDraftSeed) => {
    setDraftSeed(seed);
    onNavigate('proposals');
  };

  switch (tab) {
    case 'dashboard':
      return <SponsorDashboardPage onNavigate={onNavigate} />;
    case 'explore':
      return <SponsorExplorePage onStartProposal={startProposal} />;
    case 'packages':
      return <SponsorPackagesPage onStartProposal={startProposal} />;
    case 'proposals':
      return <SponsorProposalsPage draftSeed={draftSeed} onClearSeed={() => setDraftSeed(null)} />;
    case 'partnerships':
      return <SponsorPartnershipsPage />;
    case 'brand':
      return <SponsorBrandPage />;
    case 'deliverables':
      return <SponsorDeliverablesPage />;
    case 'analytics':
      return <SponsorAnalyticsPage />;
    case 'payments':
      return <SponsorPaymentsPage />;
    case 'comms':
      return <SponsorCommsPage />;
    case 'documents':
      return <SponsorDocumentsPage />;
    case 'ai':
      return <SponsorAIAssistantPage />;
    case 'team':
      return <SponsorTeamPage onAccessChanged={onAccessChanged} />;
    case 'notifications':
      return <SponsorNotificationsPage onNavigate={onNavigate} />;
    case 'profile':
      return <SponsorProfilePage />;
    default:
      return <SponsorDashboardPage onNavigate={onNavigate} />;
  }
}
