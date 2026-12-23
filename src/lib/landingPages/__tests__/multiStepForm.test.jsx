// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { MultiStepFormView } from '../editor/MultiStepForm.jsx';
import { defaultFormDef } from '../editor/InteractiveFields.jsx';
import {
  sanitizeFormDef, visibleQuestions, validateStep, leadAnswers, progressPct, personalThanks, activeSteps, firstInvalidStep, checkQuestion,
} from '../interactive/forms.js';
import { scoreLead } from '../leadScoring.js';

afterEach(cleanup);
const def = () => sanitizeFormDef(defaultFormDef());

describe('form definition and validation (pure)', () => {
  it('sanitises: needs real questions, choices need two options, conditions only look backwards', () => {
    expect(sanitizeFormDef({ steps: [] })).toBeNull();
    const d = sanitizeFormDef({ steps: [{ questions: [{ label: 'Pick', type: 'select', options: ['only'] }, { label: 'Name', type: 'weird', showIf: { q: 'later', equals: 'x' } }, { id: 'later', label: 'Later' }] }] });
    expect(d.steps[0].questions.map((q) => q.label)).toEqual(['Name', 'Later']);
    expect(d.steps[0].questions[0].type).toBe('text');
    expect(d.steps[0].questions[0].showIf).toBeNull(); // can only depend on an earlier question
    expect(JSON.stringify(sanitizeFormDef({ steps: [{ questions: [{ label: 'A', webhook: 'https://h', email: 'a@b.co' }] }], webhook: 'https://h' }))).not.toMatch(/hook|a@b/);
  });
  it('conditional questions show only when the earlier answer matches', () => {
    const d = def();
    const step = d.steps[1];
    const q3 = step.questions[0].id; // budget
    expect(visibleQuestions(d, step, {}).map((q) => q.label)).toEqual(['Budget']);
    expect(visibleQuestions(d, step, { [q3]: 'over 5,000' }).map((q) => q.label)).toEqual(['Budget', 'What is your deadline?']);
  });
  it('validates required, email, phone and choices per step', () => {
    const d = def();
    const s1 = d.steps[0];
    expect(validateStep(d, s1, {}).valid).toBe(false);
    const [first, email] = s1.questions;
    expect(validateStep(d, s1, { [first.id]: 'Ann', [email.id]: 'nope' }).errors[email.id]).toMatch(/valid email/);
    expect(validateStep(d, s1, { [first.id]: 'Ann', [email.id]: 'ann@example.com' }).valid).toBe(true);
    expect(checkQuestion({ type: 'tel', options: [] }, '12')).toMatch(/phone/);
    expect(checkQuestion({ type: 'tel', options: [] }, '')).toBe('');
    expect(checkQuestion({ type: 'select', options: ['a', 'b'], required: true }, 'c')).toMatch(/options/);
    expect(checkQuestion({ type: 'checkbox', required: true }, '')).toMatch(/tick/);
  });
  it('progress is a whole percent and the last step is 100', () => {
    expect([0, 1, 2].map((i) => progressPct(i, 3))).toEqual([33, 67, 100]);
    expect(progressPct(5, 3)).toBe(100);
    expect(progressPct(0, 0)).toBe(0);
  });
  it('sends only visible, non-empty answers keyed by label, and these feed the existing rule-based score', () => {
    const d = def();
    const ids = Object.fromEntries(d.steps.flatMap((s) => s.questions).map((q) => [q.label, q.id]));
    const values = { [ids['First name']]: 'Ann', [ids.Email]: 'ann@bigco.com', [ids.Budget]: 'Under 1,000', [ids['What is your deadline?']]: 'hidden leftover', [ids.Phone]: '+1 555 123 4567' };
    const a = leadAnswers(d, values);
    expect(a).toEqual({ 'FIRST NAME': 'Ann', EMAIL: 'ann@bigco.com', BUDGET: 'Under 1,000', PHONE: '+1 555 123 4567' });
    expect(Object.keys(a).length).toBeLessThanOrEqual(20);
    const { score, reasons } = scoreLead(a, [{ type: 'answer_is', field: 'Budget', value: 'Over 5,000', points: 30 }, { type: 'business_email', points: 10 }, { type: 'phone_provided', points: 5 }]);
    expect(score).toBe(15);
    expect(reasons.map((r) => r.ruleId).length).toBe(2);
    expect(scoreLead({ ...a, BUDGET: 'Over 5,000' }, [{ type: 'answer_is', field: 'Budget', value: 'Over 5,000', points: 30 }]).score).toBe(30);
  });
  it('a step whose questions are all hidden is skipped, and the thank-you is personalised from answers', () => {
    const d = sanitizeFormDef({ thanks: 'Hi {{firstname|friend}}!', steps: [{ questions: [{ id: 'a', label: 'Do you own a home', type: 'radio', options: ['Yes', 'No'] }] }, { questions: [{ id: 'b', label: 'Mortgage', type: 'text', showIf: { q: 'a', equals: 'Yes' } }] }, { questions: [{ id: 'c', label: 'First name', type: 'text' }] }] });
    expect(activeSteps(d, { a: 'No' })).toHaveLength(2);
    expect(activeSteps(d, { a: 'Yes' })).toHaveLength(3);
    expect(personalThanks(d, { c: 'Ann' })).toBe('Hi Ann!');
    expect(personalThanks(d, {})).toBe('Hi friend!');
    expect(personalThanks(d, { c: '<b>x</b>' })).toBe('Hi <b>x</b>!'); // text only: the view renders it escaped
    expect(firstInvalidStep(def(), {})).toBe(0);
  });
});

describe('MultiStepFormView', () => {
  const type = (label, value) => fireEvent.change(screen.getByLabelText(label, { exact: false }), { target: { value } });

  it('walks three steps with back/next, validates each step, tracks the funnel and submits once through onSubmit', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ error: null });
    const onStart = vi.fn(); const onStep = vi.fn();
    render(<MultiStepFormView def={defaultFormDef()} tokens={{}} onSubmit={onSubmit} onStart={onStart} onStep={onStep} />);
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('33');
    // step 1: next with nothing filled is blocked by validation
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getAllByRole('alert').length).toBeGreaterThan(0);
    expect(screen.getByText('Step 1 of 3')).toBeTruthy();
    type('First name', 'Ann'); type('Email', 'ann@bigco.com');
    expect(onStart).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('Step 2 of 3')).toBeTruthy());
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('67');
    expect(screen.queryByLabelText('What is your deadline?', { exact: false })).toBeNull();
    type('Budget', 'Over 5,000');
    expect(screen.getByLabelText('What is your deadline?', { exact: false })).toBeTruthy(); // conditional question appeared
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByText('Step 1 of 3')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('Step 2 of 3')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText('Step 3 of 3')).toBeTruthy());
    type('Notes', 'Call me');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit.mock.calls[0][0]).toEqual({ 'FIRST NAME': 'Ann', EMAIL: 'ann@bigco.com', BUDGET: 'Over 5,000', NOTES: 'Call me' });
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Thanks, Ann!'));
    expect(onStep.mock.calls.map((c) => c[0])).toEqual([1, 2, 3]); // each step reached once, counters only
    expect(JSON.stringify(onStep.mock.calls)).not.toContain('ann@');
  });

  it('uses the Constraint Validation API: the native validity of a bad control is set from our rules', () => {
    render(<MultiStepFormView def={defaultFormDef()} onSubmit={vi.fn()} />);
    const email = screen.getByLabelText('Email', { exact: false });
    const report = vi.spyOn(email, 'reportValidity');
    fireEvent.change(screen.getByLabelText('First name', { exact: false }), { target: { value: 'Ann' } });
    fireEvent.change(email, { target: { value: 'bad' } });
    fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    expect(email.checkValidity()).toBe(false);
    expect(email.validationMessage).toMatch(/valid email/);
    expect(report).toHaveBeenCalled();
  });

  it('shows an error and stays on the form when sending fails; preview sends nothing', async () => {
    const onSubmit = vi.fn().mockResolvedValue({ error: 'HTTP 500' });
    const small = { steps: [{ questions: [{ id: 'a', label: 'Email', type: 'email', required: true }] }] };
    const { unmount } = render(<MultiStepFormView def={small} onSubmit={onSubmit} />);
    type('Email', 'a@b.co');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(screen.getByRole('status').textContent).toContain('Could not send'));
    unmount();
    const spy = vi.fn();
    render(<MultiStepFormView def={small} onSubmit={spy} preview />);
    type('Email', 'a@b.co');
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    expect(spy).not.toHaveBeenCalled();
    expect(screen.getByRole('status').textContent).toContain('Preview only');
  });

  it('renders markup in labels and the thank-you as text, never as HTML', async () => {
    const evil = { thanks: '<img src=x onerror=window.__x=1> {{firstname|there}}', steps: [{ title: '<script>1</script>', questions: [{ id: 'a', label: '<b>Your name</b>', type: 'text', required: false }] }] };
    const { container } = render(<MultiStepFormView def={evil} onSubmit={vi.fn().mockResolvedValue({})} />);
    expect(container.querySelector('script, img, b')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Send' }));
    await waitFor(() => expect(container.querySelector('.pk-msf-thanks')).not.toBeNull());
    expect(container.querySelector('img')).toBeNull();
  });
});
