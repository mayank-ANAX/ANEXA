import React from 'react';
import {
  OwnerDashboardPage,
  OwnerMembersPage,
  OwnerProfilePage,
  OwnerRolesPage,
  OwnerStaffPage,
} from './OrgOwnerCorePages';
import {
  OwnerCommandCenterPage,
  OwnerHackathonsPage,
  OwnerSponsorsPage,
} from './OrgOwnerEventsSponsorsPages';
import {
  OwnerAIAssistantPage,
  OwnerAnalyticsPage,
  OwnerFinancePage,
  OwnerResourcesPage,
} from './OrgOwnerFinanceOpsPages';
import {
  OwnerApprovalsPage,
  OwnerBillingPage,
  OwnerCommsPage,
  OwnerDocumentsPage,
  OwnerSettingsPage,
} from './OrgOwnerGovPages';
import type { OrgOwnerSection } from './orgOwnerTypes';

export type { OrgOwnerSection };

export function OrgOwnerConsole({
  tab,
  onNavigate,
}: {
  tab: OrgOwnerSection;
  onNavigate: (section: OrgOwnerSection) => void;
}) {
  switch (tab) {
    case 'profile':
      return <OwnerProfilePage />;
    case 'staff':
      return <OwnerStaffPage />;
    case 'roles':
      return <OwnerRolesPage />;
    case 'members':
      return <OwnerMembersPage />;
    case 'hackathons':
      return <OwnerHackathonsPage />;
    case 'command-center':
      return <OwnerCommandCenterPage onNavigate={onNavigate} />;
    case 'sponsors':
      return <OwnerSponsorsPage onNavigate={onNavigate} />;
    case 'finance':
      return <OwnerFinancePage />;
    case 'resources':
      return <OwnerResourcesPage />;
    case 'analytics':
      return <OwnerAnalyticsPage />;
    case 'ai':
      return <OwnerAIAssistantPage />;
    case 'communications':
      return <OwnerCommsPage />;
    case 'documents':
      return <OwnerDocumentsPage />;
    case 'approvals':
      return <OwnerApprovalsPage />;
    case 'billing':
      return <OwnerBillingPage />;
    case 'settings':
      return <OwnerSettingsPage />;
    case 'dashboard':
    default:
      return <OwnerDashboardPage onNavigate={onNavigate} />;
  }
}
