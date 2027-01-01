import { defaultProfile } from '../domain/matchmappe.mjs';

const sampleBullet = 'Built SQL data models and dashboards used by four operations teams to review weekly performance.';

const common = {
  location: 'Berlin', language: 'English', employment: 'Full-time', open: 'Verified open',
  checked: '', url: '', salaryBasis: 'Base salary', note: '', application: '', submitted: '', interview: '',
};

export const examples = {
  profile: {
    ...defaultProfile,
    cv: {
      name: 'Robin Example', email: 'robin@example.org', location: 'Berlin',
      roles: [{ id: 'reporting', title: 'Data Analyst', details: sampleBullet }],
    },
    achievements: [
      { id: 'models', text: sampleBullet },
      { id: 'quality', text: 'Added automated checks for missing and duplicate records to a daily reporting pipeline.' },
      { id: 'migration', text: 'Migrated recurring spreadsheet reports to a shared analytics workspace and documented metric definitions.' },
    ],
  },
  jobs: [
    { ...common, id: 'linden', application: sampleBullet, role: 'Analytics Engineer', company: 'Linden Market', arrangement: 'Hybrid', stage: 'Shortlisted', salaryType: 'Employer-posted', salaryMin: 88000, salaryMax: 102000, mustHaves: 'SQL modelling, data quality checks, and experience working with business teams.', note: 'Good match for reporting and data quality. Ask who owns metric definitions.' },
    { ...common, id: 'spree', role: 'Business Intelligence Engineer', company: 'Spree Logistics', arrangement: 'Hybrid', stage: 'Saved', salaryType: 'Unknown', salaryMin: null, salaryMax: null, mustHaves: 'SQL, a BI tool, and experience building reporting for operational teams.' },
    { ...common, id: 'north', role: 'Data Engineer', company: 'Northbank Studio', arrangement: 'On-site', stage: 'Saved', salaryType: 'Employer-posted', salaryMin: 62000, salaryMax: 74000, mustHaves: 'Python, data pipelines, and cloud warehouse experience.' },
    { ...common, id: 'juniper', role: 'Senior BI Analyst', company: 'Juniper Works', arrangement: 'Remote from Germany', stage: 'Interview', salaryType: 'Third-party estimate', salaryMin: 82000, salaryMax: 95000, mustHaves: 'SQL, dashboard design, and stakeholder communication.', submitted: sampleBullet, interview: 'Recruiter screen. Ask about the pay range and how the team measures success.' },
  ],
};
