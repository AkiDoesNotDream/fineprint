import type { ReactNode } from 'react';
import './modules.css';

export type ModuleId = 'subscription' | 'employment' | 'rental';
const items: [ModuleId, string][] = [
  ['subscription', 'Subscription Intelligence'],
  ['employment', 'Employment Offer Intelligence'],
  ['rental', 'Rental Agreement Intelligence'],
];

/** Controlled selector. Children render untouched, so the subscription UI is unaffected. */
export default function ModuleSwitcher({ active, onChange, children }:
  { active: ModuleId; onChange: (id: ModuleId) => void; children: ReactNode }) {
  return (
    <>
      <nav className="fpx-switch" aria-label="Document category">
        {items.map(([id, label]) =>
          <button key={id} aria-pressed={active === id} onClick={() => onChange(id)}>{label}</button>)}
      </nav>
      {children}
    </>
  );
}
