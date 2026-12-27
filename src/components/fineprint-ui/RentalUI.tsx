import { ModuleLayout, type ModuleConfig } from './ModuleLayout';
import type { ModuleProps } from './moduleTypes';

const config: ModuleConfig = {
  title: 'Know before you move in.',
  intro: 'Understand rent, deposit, repairs and what it takes to leave.',
  uploadLabel: 'Upload your rental agreement',
  overview: [
    ['overview', 'Rent and deposit overview'],
    ['escalation', 'Rent escalation'],
    ['maintenance', 'Maintenance and repairs'],
    ['deposit', 'Security deposit analysis'],
  ],
  findingGroups: [
    ['lockin', 'Lock-in and notice period'],
    ['risks', 'Risks and unclear terms'],
  ],
  simulatorTitle: 'What if you move out?',
  compareTitle: 'Compare agreement versions',
  compareLabel: 'Upload another version',
};

export default function RentalUI(props: ModuleProps) {
  return <ModuleLayout config={config} {...props} />;
}
