export type OrgOwnerSection =
  | 'dashboard'
  | 'profile'
  | 'staff'
  | 'roles'
  | 'members'
  | 'hackathons'
  | 'command-center'
  | 'sponsors'
  | 'finance'
  | 'resources'
  | 'analytics'
  | 'ai'
  | 'communications'
  | 'documents'
  | 'approvals'
  | 'billing'
  | 'settings';

export interface OwnerConfirmState {
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  onConfirm: () => Promise<void> | void;
}
