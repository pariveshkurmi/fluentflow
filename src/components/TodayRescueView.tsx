import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Flame,
  HeartHandshake,
  ListChecks,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Wind,
} from 'lucide-react';
import {
  AppSettings,
  FearedWord,
  PracticeSession,
} from '../types/fluentflow';
import { playCueChime } from '../utils/audioEngine';
import { getNaturalSentenceForWord } from '../utils/phonemes';

interface TodayRescueViewProps {
  words: FearedWord[];
  sessions: PracticeSession[];
  settings: AppSettings;
  onUpdateSettings: (settings: AppSettings) => void;
  onStartLiveDrill: (promptText: string, word?: FearedWord) => void;
}

export const TodayRescueView: React.FC<TodayRescueViewProps> = ({
  words,
  sessions,
  settings,
  onUpdateSettings,
  onStartLiveDrill,
}) => {
  const [rescueInput, setRescueInput] = useState(
    words[0]
      ? getNaturalSentenceForWord(words[0].word, words[0].contexts, 0)
      : 'Hi, my name is...'
  );
  const [rescueStep, setRescueStep] = useState<'idle' | 'breathe' | 'warmup' | 'ready'>('idle');
  const [breathSeconds, setBreathSeconds] = useState(18);
  const [warmupRep, setWarmupRep] = useState(1);

  useEffect(() => {
    if (rescueStep !== 'breathe') return;
    if (breathSeconds <= 0) {
      playCueChime('exhale');
      setRescueStep('warmup');
      setWarmupRep(1);
      return;
    }
    const timer = window.setTimeout(() => {
      if (breathSeconds % 6 === 0) playCueChime('inhale');
      setBreathSeconds((s) => s - 1);
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [rescueStep, breathSeconds]);

  const startPreCallRescue = () => {
    setBreathSeconds(18);
    setWarmupRep(1);
    setRescueStep('breathe');
    playCueChime('inhale');
  };

  const totalMinutes = Math.round(
    sessions.reduce((acc, s) => acc + s.durationSeconds, 0) / 60
  );
  const totalAttempts = sessions.reduce((acc, s) => acc + s.wordAttempts.length, 0);
  const facedAttempts = sessions.reduce(
    (acc, s) => acc + s.wordAttempts.filter((a) => a.facedWithoutSubstitution).length,
    0
  );
  const confrontationRate =
    totalAttempts > 0 ? Math.round((facedAttempts / totalAttempts) * 100) : 100;

  const avgBravery =
    sessions.length > 0
      ? Math.round(sessions.reduce((acc, s) => acc + s.braveryScore, 0) / sessions.length)
      : 0;

  const breathPhase =
    breathSeconds % 6 >= 4 ? 'Breathe in slowly (2s)' : 'Breathe out slowly (4s)';

  return (
    <div className="space-y-6">
      {/* Grounded Persona Welcome & Bravery Metrics */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-slate-900 to-calm-900/30 p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full bg-calm-500/15 px-3 py-1 text-xs font-medium text-calm-400">
              <HeartHandshake className="h-3.5 w-3.5" />
              Speak Freely • 100% Private
            </div>
            <h2 className="mt-2 text-2xl font-semibold text-slate-100">
              Say what you want today—even if you get stuck.
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-400">
              Getting stuck only means your mouth muscles got tight. It is not a failure. Saying
              your real word without changing it—or pausing to relax when stuck—is a big win.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start rounded-xl border border-slate-800 bg-slate-950/60 p-2">
            <span className="px-2 text-xs text-slate-400">Daily Goal:</span>
            {([5, 10, 20] as const).map((min) => (
              <button
                key={min}
                onClick={() => onUpdateSettings({ ...settings, dailyGoalMinutes: min })}
                className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                  settings.dailyGoalMinutes === min
                    ? 'bg-calm-500 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800'
                }`}
              >
                {min}m
              </button>
            ))}
          </div>
        </div>

        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Flame className="h-3.5 w-3.5 text-amber-400" />
              Courage Score
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-100">
              {sessions.length > 0 ? `${avgBravery}/100` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <ShieldCheck className="h-3.5 w-3.5 text-calm-400" />
              Real Words Faced
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-100">
              {totalAttempts > 0 ? `${confrontationRate}%` : '—'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <Sparkles className="h-3.5 w-3.5 text-sky-400" />
              Practice Time
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-100">{totalMinutes} min</div>
          </div>
          <div className="rounded-xl border border-slate-800/80 bg-slate-950/50 p-3.5">
            <div className="flex items-center gap-1.5 text-xs text-slate-400">
              <ListChecks className="h-3.5 w-3.5 text-emerald-400" />
              Sessions Done
            </div>
            <div className="mt-1 text-2xl font-bold text-slate-100">{sessions.length}</div>
          </div>
        </div>
      </div>

      {/* 1-Minute Calm Before Speaking */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-calm-500/15 text-calm-400">
              <Wind className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-lg font-semibold text-slate-100">
                1-Minute Calm Before Speaking
              </h3>
              <p className="text-xs text-slate-400">
                Use right before a call, meeting, or ordering food
              </p>
            </div>
          </div>
          {rescueStep !== 'idle' && (
            <button
              onClick={() => setRescueStep('idle')}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-2.5 py-1 text-xs text-slate-300 hover:bg-slate-800"
            >
              <RotateCcw className="h-3 w-3" /> Reset
            </button>
          )}
        </div>

        <div className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-400">
              Type what you are about to say:
            </label>
            <textarea
              rows={2}
              value={rescueInput}
              onChange={(e) => setRescueInput(e.target.value)}
              placeholder="Example: Hi, I am calling about..."
              className="mt-1.5 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-calm-500 focus:outline-none"
            />
            {words.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {words.slice(0, 5).map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() =>
                      setRescueInput(
                        getNaturalSentenceForWord(w.word, w.contexts, 0)
                      )
                    }
                    className="rounded-full border border-slate-700 bg-slate-800/70 px-2.5 py-0.5 text-xs text-slate-300 hover:border-calm-500/60 hover:text-calm-300"
                  >
                    + {w.word}
                  </button>
                ))}
              </div>
            )}
          </div>

          {rescueStep === 'idle' && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={startPreCallRescue}
                className="inline-flex items-center gap-2 rounded-xl bg-calm-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-calm-400"
              >
                <Play className="h-4 w-4" /> Start 1-Min Calm
              </button>
              <button
                onClick={() => onStartLiveDrill(rescueInput)}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-sm font-medium text-slate-200 transition hover:bg-slate-800"
              >
                Open in Practice Lab
              </button>
            </div>
          )}

          {rescueStep === 'breathe' && (
            <div className="rounded-xl border border-calm-500/40 bg-slate-950/80 p-5 text-center">
              <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full border-2 border-calm-400/60 bg-calm-500/10 transition-transform duration-1000">
                <span className="font-mono text-2xl font-bold text-calm-300">
                  {breathSeconds}s
                </span>
              </div>
              <p className="mt-3 text-sm font-semibold text-calm-300">{breathPhase}</p>
              <p className="mt-1 text-xs text-slate-400">
                Drop your shoulders. Relax your jaw. Let the air out slowly.
              </p>
              <button
                onClick={() => setRescueStep('warmup')}
                className="mt-3 text-xs text-slate-400 underline hover:text-slate-200"
              >
                Skip to 3 Practice Tries →
              </button>
            </div>
          )}

          {rescueStep === 'warmup' && (
            <div className="rounded-xl border border-amber-500/30 bg-slate-950/80 p-5">
              <div className="flex items-center justify-between text-xs text-amber-300">
                <span className="font-semibold">Step 2: Soft Practice (3 Times)</span>
                <span>Try {warmupRep} of 3</span>
              </div>
              <p className="mt-3 rounded-lg bg-slate-900 p-3 text-base font-medium text-slate-100">
                “{rescueInput}”
              </p>
              <p className="mt-2 text-xs text-slate-400">
                Let a tiny breath out before the first word. Keep your lips and tongue very soft.
              </p>
              <button
                onClick={() => {
                  if (warmupRep < 3) {
                    setWarmupRep((r) => r + 1);
                  } else {
                    setRescueStep('ready');
                  }
                }}
                className="mt-4 w-full rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-amber-300"
              >
                {warmupRep < 3 ? `Done Try ${warmupRep} → Next` : 'Finish Practice'}
              </button>
            </div>
          )}

          {rescueStep === 'ready' && (
            <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-5 text-center">
              <CheckCircle2 className="mx-auto h-8 w-8 text-emerald-400" />
              <h4 className="mt-2 text-base font-semibold text-emerald-200">
                You are ready. Go say what you want.
              </h4>
              <p className="mt-1 text-xs text-emerald-100/80">
                If you get stuck, pause for a second, relax your mouth, and keep going. No need to
                change your words.
              </p>
              <button
                onClick={() => setRescueStep('idle')}
                className="mt-3 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-medium text-emerald-200 hover:bg-emerald-500/30"
              >
                Done
              </button>
            </div>
          )}
        </div>
      </section>
    </div>
  );
};
