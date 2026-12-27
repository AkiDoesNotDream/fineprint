import { ModuleLayout, type ModuleConfig } from './ModuleLayout';
import type { ModuleProps } from './moduleTypes';

const config: ModuleConfig = {
  title: 'Understand your offer.',
  intro: 'See what is guaranteed, what is conditional and what leaving could involve.',
  uploadLabel: 'Upload your offer letter',
  overview: [
    ['overview', 'Offer overview'],
    ['ctc', 'CTC breakdown'],
    ['guaranteed', 'Guaranteed fixed pay'],
    ['conditional', 'Variable and conditional pay'],
    ['noncash', 'Non-cash benefits'],
    ['bonuses', 'Joining and retention bonus conditions'],
    ['monthly', 'Monthly gross and estimated take-home'],
  ],
  findingGroups: [
    ['notice', 'Probation and notice period'],
    ['bond', 'Employment bond and repayment'],
    ['risks', 'Risks and unclear terms'],
  ],
  simulatorTitle: 'What if you resign?',
  compareTitle: 'Compare two offers',
  compareLabel: 'Upload a second offer',
};

export default function EmploymentUI(props: ModuleProps) {
  return <ModuleLayout config={config} {...props} />;
}
