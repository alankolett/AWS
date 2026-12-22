'use client';

import { CheckCircle2, Lock } from 'lucide-react';
import type { WorkflowStep } from '@/lib/certificates/types';

export interface StepRailProps {
  current: WorkflowStep;
  templateReady: boolean;
  rosterReady: boolean;
  onSelect: (step: WorkflowStep) => void;
}

interface StepDefinition {
  id: WorkflowStep;
  number: number;
  label: string;
  subtitle: string;
}

const STEPS: readonly StepDefinition[] = [
  { id: 'template', number: 1, label: 'Template', subtitle: 'PNG / JPG' },
  { id: 'roster', number: 2, label: 'Attendees', subtitle: 'Postgres / File' },
  { id: 'design', number: 3, label: 'Design', subtitle: 'Text layers' },
  { id: 'export', number: 4, label: 'Export', subtitle: 'PDF ZIP' },
] as const;

export function StepRail({
  current,
  templateReady,
  rosterReady,
  onSelect,
}: StepRailProps) {
  const currentIndex = STEPS.findIndex((step) => step.id === current);

  const isStepUnlocked = (stepId: WorkflowStep): boolean => {
    if (stepId === 'template') return true;
    if (stepId === 'roster') return templateReady;
    return templateReady && rosterReady;
  };

  const isStepReady = (stepId: WorkflowStep): boolean => {
    if (stepId === 'template') return templateReady;
    if (stepId === 'roster') return templateReady && rosterReady;
    return false;
  };

  return (
    <nav
      aria-label="Certificate studio steps"
      className="w-full overflow-x-auto pb-1 -mx-1 px-1"
    >
      <ol className="flex min-w-max sm:min-w-0 items-stretch gap-2.5 sm:grid sm:grid-cols-4">
        {STEPS.map((step, index) => {
          const isActive = step.id === current;
          const unlocked = isStepUnlocked(step.id);
          const isComplete = !isActive && unlocked && (index < currentIndex || isStepReady(step.id));

          return (
            <li key={step.id} className="flex min-w-[168px] sm:min-w-0">
              <button
                type="button"
                disabled={!unlocked}
                aria-current={isActive ? 'step' : undefined}
                onClick={() => {
                  if (unlocked) onSelect(step.id);
                }}
                className={[
                  'w-full flex items-center gap-3 rounded-xl border px-3.5 py-3 text-left transition-all',
                  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff9900]/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#080b10]',
                  isActive
                    ? 'border-[#ff9900]/60 bg-[#ff9900]/10 text-white shadow-[0_0_0_1px_rgba(255,153,0,0.12)]'
                    : isComplete
                      ? 'border-emerald-500/35 bg-emerald-500/[0.06] text-slate-100 hover:border-emerald-400/50 hover:bg-emerald-500/[0.1]'
                      : unlocked
                        ? 'border-white/[0.08] bg-[#0f141c] text-slate-300 hover:border-white/[0.16] hover:bg-[#151c27] hover:text-white'
                        : 'border-white/[0.06] bg-[#0f141c]/50 text-slate-500 cursor-not-allowed opacity-65',
                ].join(' ')}
              >
                <span
                  aria-hidden="true"
                  className={[
                    'flex h-7 w-7 shrink-0 items-center justify-center rounded-lg font-mono text-xs font-bold transition-colors',
                    isActive
                      ? 'bg-[#ff9900] text-[#080b10]'
                      : isComplete
                        ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/40'
                        : unlocked
                          ? 'bg-white/[0.06] text-slate-300 border border-white/[0.1]'
                          : 'bg-white/[0.03] text-slate-500 border border-white/[0.06]',
                  ].join(' ')}
                >
                  {isComplete ? (
                    <CheckCircle2 className="h-4 w-4" />
                  ) : !unlocked ? (
                    <Lock className="h-3.5 w-3.5" />
                  ) : (
                    step.number
                  )}
                </span>

                <span className="flex min-w-0 flex-col">
                  <span className="truncate font-sans text-sm font-semibold leading-tight">
                    <span className="font-mono text-xs opacity-75 mr-1">
                      {step.number}.
                    </span>
                    {step.label}
                  </span>
                  <span
                    className={[
                      'truncate font-mono text-[11px] leading-tight mt-0.5',
                      isActive
                        ? 'text-[#ff9900]'
                        : isComplete
                          ? 'text-emerald-400/90'
                          : 'text-slate-400',
                    ].join(' ')}
                  >
                    {step.subtitle}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
