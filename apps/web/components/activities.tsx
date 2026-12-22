'use client';

import {
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  useId,
  useMemo,
  useState,
} from 'react';
import {
  checkShading,
  checkSolverStep,
  checkTick,
  type DragDrop,
  type FractionModel,
  formatFraction,
  type Message,
  type NumberLine,
  parseDragDrop,
  parseFractionModel,
  parseNumberLine,
  parseSolver,
  type Solver,
  tickValue,
  wrongPlacements,
} from '../lib/activities';
import type { MessageKey } from '../lib/i18n';
import { en } from '../lib/i18n/en';
import type { LessonStep } from '../lib/lesson';
import { useI18n } from './i18n-provider';
import { Button } from './ui';

const KEYS = new Set(Object.keys(en));

/** A dictionary message or author text, in the reader's language. */
function useMessage() {
  const { t } = useI18n();
  return (message: Message) =>
    'text' in message
      ? message.text
      : KEYS.has(message.key)
        ? t(message.key as MessageKey, message.values)
        : message.key;
}

/** Feedback under an activity: green with ✓ when right, amber with ! otherwise (UX §2). */
function Feedback({ tone, children }: { tone: 'success' | 'attention'; children: string }) {
  return (
    <div className={`feedback ${tone}`} role="status">
      <p className={tone === 'success' ? 'feedback-title' : undefined}>{children}</p>
    </div>
  );
}

/** Space and Enter press an SVG part, as they would a button. */
const pressKeys = (action: () => void) => (e: KeyboardEvent) => {
  if (e.key === 'Enter' || e.key === ' ') {
    e.preventDefault();
    action();
  }
};

/**
 * One interactive lesson step (PRD §5.2). Calls `onSolved` once the learner
 * gets it right, or, for a step without an answer, presses "Done".
 */
export function ActivityStep({ step, onSolved }: { step: LessonStep; onSolved(): void }) {
  const { t, locale } = useI18n();
  const prompt = step.prompt ? <p className="lead">{step.prompt}</p> : null;
  let body: ReactNode = null;
  if (step.activity === 'fraction_model') {
    const model = parseFractionModel(step.config);
    if (model) body = <FractionActivity model={model} onSolved={onSolved} />;
  } else if (step.activity === 'number_line') {
    const line = parseNumberLine(step.config);
    if (line) body = <NumberLineActivity line={line} onSolved={onSolved} />;
  } else if (step.activity === 'step_solver') {
    const solver = parseSolver(step.config, locale);
    const expression = typeof step.config?.expression === 'string' ? step.config.expression : null;
    if (solver) {
      body = <SolverActivity solver={solver} expression={expression} onSolved={onSolved} />;
    }
  } else if (step.activity === 'drag_drop') {
    const game = parseDragDrop(step.config, locale);
    if (game) body = <DragDropActivity game={game} onSolved={onSolved} />;
  }
  return (
    <section className="activity">
      {prompt}
      {body ?? <p className="hint">{t('activity.notSetUp')}</p>}
    </section>
  );
}

// ── Fraction model ─────────────────────────────────────────

function wedge(i: number, parts: number): string {
  const r = 90;
  const a0 = (i / parts) * 2 * Math.PI - Math.PI / 2;
  const a1 = ((i + 1) / parts) * 2 * Math.PI - Math.PI / 2;
  const p = (a: number) =>
    `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`;
  return `M100 100 L${p(a0)} A${r} ${r} 0 ${a1 - a0 > Math.PI ? 1 : 0} 1 ${p(a1)} Z`;
}

function FractionActivity({ model, onSolved }: { model: FractionModel; onSolved(): void }) {
  const { t } = useI18n();
  const [shaded, setShaded] = useState<boolean[]>(() => Array(model.parts).fill(false));
  const [result, setResult] = useState<ReturnType<typeof checkShading> | null>(null);
  const count = shaded.filter(Boolean).length;
  const solved = result === 'correct';

  const toggle = (i: number) => {
    if (solved) return;
    setResult(null);
    setShaded((s) => s.map((v, j) => (j === i ? !v : v)));
  };
  const check = () => {
    const next = checkShading(model, count);
    setResult(next);
    if (next === 'correct') onSolved();
  };

  const partProps = (i: number) => ({
    role: 'button',
    tabIndex: solved ? -1 : 0,
    'aria-pressed': shaded[i],
    'aria-label': t('fraction.part', { n: i + 1 }),
    onClick: () => toggle(i),
    onKeyDown: pressKeys(() => toggle(i)),
  });

  return (
    <>
      <p className="hint">{t('fraction.tapHint')}</p>
      {model.shape === 'circle' ? (
        <svg className="fraction-circle" viewBox="0 0 200 200">
          {shaded.map((on, i) => (
            <path
              key={i}
              d={wedge(i, model.parts)}
              className={`part ${on ? 'on' : ''}`}
              {...partProps(i)}
            />
          ))}
        </svg>
      ) : (
        <div
          className={`fraction-bar shape-${model.shape}`}
          style={
            model.shape === 'grid'
              ? { gridTemplateColumns: `repeat(${Math.ceil(Math.sqrt(model.parts))}, 1fr)` }
              : { gridTemplateColumns: `repeat(${model.parts}, 1fr)` }
          }
        >
          {shaded.map((on, i) => (
            <span key={i} className={`part ${on ? 'on' : ''}`} {...partProps(i)} />
          ))}
        </div>
      )}
      <p className="activity-status" aria-live="polite">
        {t('fraction.shaded', { n: count, d: model.parts })}
      </p>
      {result === 'too_many' && <Feedback tone="attention">{t('fraction.tooMany')}</Feedback>}
      {result === 'too_few' && <Feedback tone="attention">{t('fraction.tooFew')}</Feedback>}
      {solved && <Feedback tone="success">{t('activity.correct')}</Feedback>}
      {!solved && (
        <div className="row">
          <Button type="button" onClick={check} disabled={model.target !== null && count === 0}>
            {model.target ? t('activity.check') : t('activity.done')}
          </Button>
          {count > 0 && (
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setShaded(Array(model.parts).fill(false));
                setResult(null);
              }}
            >
              {t('activity.reset')}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

// ── Number line ────────────────────────────────────────────

function NumberLineActivity({ line, onSolved }: { line: NumberLine; onSolved(): void }) {
  const { t } = useI18n();
  const [picked, setPicked] = useState<number | null>(null);
  const [result, setResult] = useState<ReturnType<typeof checkTick> | null>(null);
  const solved = result === 'correct';
  const label = (i: number) => formatFraction(tickValue(line, i));
  const ticks = Array.from({ length: line.ticks + 1 }, (_, i) => i);

  const check = () => {
    if (picked === null) return;
    const next = checkTick(line, picked);
    setResult(next);
    if (next === 'correct') onSolved();
  };

  return (
    <>
      <p className="hint">{t('line.tapHint')}</p>
      <div
        className="number-line"
        role="group"
        aria-label={t('line.label', { min: line.min, max: line.max })}
        style={
          {
            gridTemplateColumns: `repeat(${ticks.length}, 1fr)`,
            '--cols': ticks.length,
          } as CSSProperties
        }
      >
        {ticks.map((i) => (
          <button
            key={i}
            type="button"
            className={`tick ${picked === i ? 'picked' : ''}`}
            aria-pressed={picked === i}
            aria-label={t('line.mark', { value: label(i) })}
            disabled={solved}
            onClick={() => {
              setPicked(i);
              setResult(null);
            }}
          >
            <span className="tick-dot" aria-hidden="true" />
            <span className="tick-label" aria-hidden="true">
              {line.ticks <= 12 || i % 2 === 0 || i === line.ticks ? label(i) : ''}
            </span>
          </button>
        ))}
      </div>
      <p className="activity-status" aria-live="polite">
        {picked !== null && t('line.chosen', { value: label(picked) })}
      </p>
      {result === 'left' && <Feedback tone="attention">{t('line.left')}</Feedback>}
      {result === 'right' && <Feedback tone="attention">{t('line.right')}</Feedback>}
      {solved && (
        <Feedback tone="success">
          {line.answer === null
            ? t('line.chosen', { value: label(picked!) })
            : t('activity.correct')}
        </Feedback>
      )}
      {!solved && (
        <Button type="button" onClick={check} disabled={picked === null}>
          {line.answer === null ? t('activity.done') : t('activity.check')}
        </Button>
      )}
    </>
  );
}

// ── Step solver ────────────────────────────────────────────

function SolverActivity({
  solver,
  expression,
  onSolved,
}: {
  solver: Solver;
  expression: string | null;
  onSolved(): void;
}) {
  const { t } = useI18n();
  const message = useMessage();
  const inputId = useId();
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<string[]>([]);
  const [input, setInput] = useState('');
  const [misses, setMisses] = useState(0);
  const [hint, setHint] = useState(false);
  const done = index >= solver.steps.length;
  const step = solver.steps[index];

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!step || !input.trim()) return;
    if (checkSolverStep(step, input)) {
      setAnswers((a) => [...a, input.trim()]);
      setInput('');
      setMisses(0);
      setHint(false);
      setIndex(index + 1);
      if (index + 1 >= solver.steps.length) onSolved();
    } else {
      setMisses(misses + 1);
      // After two misses the hint opens by itself, so nobody is stuck.
      if (misses + 1 >= 2) setHint(true);
    }
  };

  return (
    <>
      {expression && <p className="solver-expression">{expression}</p>}
      {answers.length > 0 && (
        <ol className="solver-done">
          {answers.map((answer, i) => (
            <li key={i}>
              <span>{message(solver.steps[i]!.prompt)}</span>
              <b>{answer}</b>
            </li>
          ))}
        </ol>
      )}
      {done ? (
        <Feedback tone="success">
          {solver.summary ? t('solver.solved', { summary: solver.summary }) : t('activity.correct')}
        </Feedback>
      ) : (
        step && (
          <form className="solver-step" onSubmit={submit} noValidate>
            <p className="hint">
              {t('solver.stepOf', { n: index + 1, total: solver.steps.length })}
            </p>
            <label htmlFor={inputId} className="solver-prompt">
              {message(step.prompt)}
            </label>
            <input
              id={inputId}
              className="answer-input"
              inputMode="text"
              autoComplete="off"
              value={input}
              aria-describedby={`${inputId}-hint`}
              onChange={(e) => setInput(e.target.value)}
            />
            <p id={`${inputId}-hint`} className="hint">
              {t('solver.answerHint')}
            </p>
            {misses > 0 && <Feedback tone="attention">{t('solver.wrong')}</Feedback>}
            {hint && step.hint && <p className="solver-hint">{message(step.hint)}</p>}
            <div className="row">
              <Button type="submit" disabled={!input.trim()}>
                {t('activity.check')}
              </Button>
              {!hint && step.hint && (
                <Button type="button" variant="secondary" onClick={() => setHint(true)}>
                  {t('solver.showHint')}
                </Button>
              )}
            </div>
          </form>
        )
      )}
    </>
  );
}

// ── Drag and drop (tap a card, then its box) ───────────────

function DragDropActivity({ game, onSolved }: { game: DragDrop; onSolved(): void }) {
  const { t } = useI18n();
  const [placed, setPlaced] = useState<(number | null)[]>(() => game.items.map(() => null));
  const [selected, setSelected] = useState<number | null>(null);
  const [checked, setChecked] = useState<number[] | null>(null);
  const [unplaced, setUnplaced] = useState(false);
  const solved = checked !== null && checked.length === 0;
  const wrong = useMemo(() => new Set(checked ?? []), [checked]);

  const card = (i: number) => (
    <button
      key={i}
      type="button"
      className={`drag-card ${wrong.has(i) ? 'wrong' : ''}`}
      aria-pressed={selected === i}
      disabled={solved}
      onClick={() => setSelected(selected === i ? null : i)}
    >
      {wrong.has(i) && (
        <span className="drag-mark" aria-hidden="true">
          !
        </span>
      )}
      {game.items[i]!.label}
    </button>
  );

  const place = (target: number) => {
    if (selected === null) return;
    setPlaced((p) => p.map((v, i) => (i === selected ? target : v)));
    setSelected(null);
    setChecked(null);
    setUnplaced(false);
  };

  const check = () => {
    if (placed.some((v) => v === null)) {
      setUnplaced(true);
      return;
    }
    const next = wrongPlacements(game, placed);
    setChecked(next);
    if (next.length === 0) onSolved();
  };

  const loose = game.items.map((_, i) => i).filter((i) => placed[i] === null);
  const selectedLabel = selected === null ? '' : game.items[selected]!.label;

  return (
    <>
      <p className="hint">{t('drag.tapHint')}</p>
      {loose.length > 0 && (
        <div className="drag-pool" role="group" aria-label={t('drag.cards')}>
          {loose.map(card)}
        </div>
      )}
      <div className="drag-targets">
        {game.targets.map((label, target) => (
          <div key={target} className="drag-target">
            <button
              type="button"
              className="drag-target-head"
              disabled={selected === null}
              aria-label={selected === null ? label : t('drag.placeHere', { item: selectedLabel })}
              onClick={() => place(target)}
            >
              {label}
            </button>
            <div className="drag-target-body">
              {game.items.map((_, i) => (placed[i] === target ? card(i) : null))}
            </div>
          </div>
        ))}
      </div>
      {unplaced && <Feedback tone="attention">{t('drag.unplaced')}</Feedback>}
      {checked && checked.length > 0 && (
        <Feedback tone="attention">{t('drag.wrong', { n: checked.length })}</Feedback>
      )}
      {solved && <Feedback tone="success">{t('activity.correct')}</Feedback>}
      {!solved && (
        <Button type="button" onClick={check}>
          {t('activity.check')}
        </Button>
      )}
    </>
  );
}
