export type DocumentCategory = 'subscription' | 'employment' | 'rental';

export const DOCUMENT_CATEGORIES: ReadonlyArray<DocumentCategory> = [
  'subscription',
  'employment',
  'rental',
];

export interface DocumentCategoryConfig {
  id: DocumentCategory;
  label: string;
  shortLabel: string;
  tagline: string;
  description: string;
  inputPlaceholder: string;
  demoButtonLabel: string;
}

export const DOCUMENT_CATEGORY_CONFIGS: Record<DocumentCategory, DocumentCategoryConfig> = {
  subscription: {
    id: 'subscription',
    label: 'Subscriptions',
    shortLabel: 'Subscription',
    tagline: 'Understand before you commit.',
    description:
      'Reveal hidden trials, renewal conditions, cancellation rules, and true multi-period commitment before clicking subscribe.',
    inputPlaceholder: 'Paste the full subscription terms here',
    demoButtonLabel: 'Try a sample subscription',
  },
  employment: {
    id: 'employment',
    label: 'Employment Offers',
    shortLabel: 'Employment',
    tagline: 'Know your real compensation and exit obligations.',
    description:
      'Separate guaranteed cash from headline CTC, examine probation, notice periods, bonds, clawbacks, and compare two offers side by side.',
    inputPlaceholder:
      'Paste the full employment offer letter, CTC breakup, probation, notice, bond, and bonus clauses here',
    demoButtonLabel: 'Try a sample job offer',
  },
  rental: {
    id: 'rental',
    label: 'Rental Agreements',
    shortLabel: 'Rental',
    tagline: 'Understand deposit risk and exit costs before signing.',
    description:
      'Extract rent, security deposit, lock-in, notice, escalation, repair rules, and simulate early move-out exposure or compare two drafts.',
    inputPlaceholder:
      'Paste the full residential rental / lease agreement terms here',
    demoButtonLabel: 'Try a sample rental agreement',
  },
};
