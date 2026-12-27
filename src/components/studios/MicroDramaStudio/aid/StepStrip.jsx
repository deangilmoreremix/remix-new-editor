// Ported and adapted from aid-studio (https://github.com/shijue-aid/aid-studio),
// components/create/create-flow-shell/CreateFlowStepStrip.tsx.
// MIT License, Copyright (c) 2026 光子讯息(杭州)科技有限公司. See THIRD_PARTY_NOTICES.md.
// Changes: English text, antd Tooltip replaced by the app's hover help, TypeScript removed, "Next step" added here.
import { useEffect, useLayoutEffect, useRef } from 'react';
import './aid.css';

const checkIcon = (
  <svg className="flow-step__check" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="9" fill="currentColor" />
    <path d="m5.2 10.1 3.1 3.2 6.5-6.6" fill="none" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

const ringIcon = (
  <svg className="flow-step__ring" viewBox="0 0 20 20" aria-hidden="true">
    <circle className="flow-step__ring-track" cx="10" cy="10" r="8.5" />
    <circle className="flow-step__ring-arc" cx="10" cy="10" r="8.5" />
  </svg>
);

/** steps: [{ id, label, help, done, disabled, generating }] */
export function StepStrip({ steps, current, onStep }) {
  const scrollRef = useRef(null);

  useLayoutEffect(() => {
    const rail = scrollRef.current;
    if (!rail) return undefined;
    const measure = () => {
      const active = rail.querySelector('[aria-current="step"]')?.parentElement;
      if (active) {
        rail.style.setProperty('--flow-tx', `${active.offsetLeft}px`);
        rail.style.setProperty('--flow-tw', `${active.offsetWidth}px`);
      }
    };
    measure();
    const observer = window.ResizeObserver ? new window.ResizeObserver(measure) : null;
    observer?.observe(rail);
    rail.querySelectorAll('.flow-step').forEach((node) => observer?.observe(node));
    return () => observer?.disconnect();
  }, [current, steps]);

  useEffect(() => {
    scrollRef.current?.querySelector('[aria-current="step"]')?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'auto' });
  }, [current]);

  const next = steps[steps.findIndex((s) => s.id === current) + 1];

  return (
    <div className="md-aid md-aid-stepbar">
      <div className="create-workflow" aria-label="Creation steps">
        <div className="create-workflow__scroll flow-rail" ref={scrollRef}>
          <span className="flow-rail__thumb" aria-hidden="true" />
          {steps.map((step) => {
            const isActive = step.id === current;
            const state = isActive ? 'active' : step.disabled ? 'locked' : step.done ? 'done' : 'open';
            const status = step.generating ? 'Generating' : step.done ? 'Completed' : step.disabled ? 'Create a project first' : isActive ? 'Current step' : 'Open';
            return (
              <div className="flow-step-slot" key={step.id}>
                <button
                  type="button"
                  className={`flow-step${step.generating ? ' is-generating' : ''}`}
                  data-state={state}
                  data-done={step.done || undefined}
                  data-help-name={`${step.label} step`}
                  data-help-text={`${step.help} ${status}.`}
                  aria-current={isActive ? 'step' : undefined}
                  aria-busy={step.generating || false}
                  disabled={step.disabled}
                  onClick={() => onStep(step.id)}
                >
                  <span className="flow-step__hover" aria-hidden="true" />
                  <span className="flow-step__sheen" aria-hidden="true" />
                  <span className="flow-step__mark">{ringIcon}{checkIcon}</span>
                  <span className="flow-step__label">{step.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
      <button
        type="button"
        className="md-aid-next"
        data-help-name="Next step"
        data-help-text="Goes to the next step. Generates nothing."
        disabled={!next || next.disabled}
        onClick={() => onStep(next.id)}
      >
        Next step
      </button>
    </div>
  );
}
