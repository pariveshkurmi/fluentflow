import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Gauge,
  HeartPulse,
  Play,
  Plus,
  Square,
} from 'lucide-react';
import {
  FearLadderItem,
  FearedWord,
  PracticeSession,
  TensionZone,
} from '../types/fluentflow';
import { playMetronomeTick } from '../utils/audioEngine';
import { splitIntoSyllables } from '../utils/phonemes';
import { LiveMeetingSim } from './LiveMeetingSim';

interface PressureSimViewProps {
  words: FearedWord[];
  ladder: FearLadderItem[];
  onUpdateLadder: (items: FearLadderItem[]) => void;
  onSaveSession: (session: PracticeSession) => void;
}

const TENSION_PROTOCOLS: Record<
  TensionZone,
  { title: string; cue: string; inhale: number; hold: number; exhale: number }
> = {
  chest: {
    title: 'Chest Tight → Deep Belly Breathing',
    cue: 'Let your belly push out as you breathe in, then breathe out slowly without lifting your shoulders.',
    inhale: 4,
    hold: 1,
    exhale: 8,
  },
  throat: {
    title: 'Throat Tight → Soft Sigh',
    cue: 'Let out a quiet, sleepy "haaa" sigh so your throat opens up before you talk.',
    inhale: 3,
    hold: 0,
    exhale: 6,
  },
  jaw: {
    title: 'Jaw Tight → Drop Your Jaw',
    cue: 'Let your bottom jaw hang slightly loose with your teeth apart while breathing through your nose.',
    inhale: 4,
    hold: 2,
    exhale: 6,
  },
  lips_tongue: {
    title: 'Lips / Tongue Tight → Soft Rest',
    cue: 'Rest your tongue gently behind your bottom teeth and keep your lips soft and loose.',
    inhale: 3,
    hold: 1,
    exhale: 5,
  },
};

export const PressureSimView: React.FC<PressureSimViewProps> = ({
  words,
  ladder,
  onUpdateLadder,
  onSaveSession,
}) => {
  const [selectedZone, setSelectedZone] = useState<TensionZone>('throat');
  const [pacerActive, setPacerActive] = useState(false);
  const [pacerTick, setPacerTick] = useState(0);

  const [bpm, setBpm] = useState(65);
  const [metroRunning, setMetroRunning] = useState(false);
  const [syllableIndex, setSyllableIndex] = useState(0);
  const [customPacingText, setCustomPacingText] = useState(
    words[0]
      ? `We were talking about ${words[0].word} earlier today.`
      : 'Speaking calmly one gentle syllable at a time.'
  );

  const [newLadderTitle, setNewLadderTitle] = useState('');
  const [newLadderSuds, setNewLadderSuds] = useState(50);

  const protocol = TENSION_PROTOCOLS[selectedZone];
  const cycleLength = protocol.inhale + protocol.hold + protocol.exhale;

  useEffect(() => {
    if (!pacerActive) return;
    const id = window.setInterval(() => {
      setPacerTick((t) => t + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [pacerActive]);

  const cyclePos = pacerTick % cycleLength;
  const pacerPhase =
    cyclePos < protocol.inhale
      ? `Breathe in (${protocol.inhale - cyclePos}s)`
      : cyclePos < protocol.inhale + protocol.hold
      ? `Hold softly (${protocol.inhale + protocol.hold - cyclePos}s)`
      : `Breathe out slowly (${cycleLength - cyclePos}s)`;

  const syllables = useMemo(() => splitIntoSyllables(customPacingText), [customPacingText]);

  useEffect(() => {
    if (!metroRunning) return;
    const intervalMs = Math.round(60000 / bpm);
    const id = window.setInterval(() => {
      setSyllableIndex((idx) => {
        const next = (idx + 1) % Math.max(1, syllables.length);
        playMetronomeTick(next === 0);
        return next;
      });
    }, intervalMs);
    return () => window.clearInterval(id);
  }, [metroRunning, bpm, syllables.length]);

  const handleAddLadder = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLadderTitle.trim()) return;
    const item: FearLadderItem = {
      id: `lad-${Date.now()}`,
      title: newLadderTitle.trim(),
      context: 'general',
      sudsScore: newLadderSuds,
      completedCount: 0,
    };
    onUpdateLadder([...ladder, item].sort((a, b) => a.sudsScore - b.sudsScore));
    setNewLadderTitle('');
  };

  return (
    <div className="space-y-6">
      {/* Real-Time Mock Video Meeting & Real-Call Corner Helper */}
      <LiveMeetingSim
        words={words}
        onSaveSession={onSaveSession}
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Relax Where You Feel Tight */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <HeartPulse className="h-5 w-5 text-calm-400" />
              <h2 className="text-lg font-semibold text-slate-100">
                Relax Where You Feel Tight
              </h2>
            </div>
            <button
              onClick={() => {
                setPacerTick(0);
                setPacerActive((a) => !a);
              }}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                pacerActive
                  ? 'bg-rose-500/20 text-rose-300 hover:bg-rose-500/30'
                  : 'bg-calm-500 text-slate-950 hover:bg-calm-400'
              }`}
            >
              {pacerActive ? 'Stop' : 'Start Relax'}
            </button>
          </div>

          <p className="mt-1 text-xs text-slate-400">
            Tap where your body feels tight right now for a quick breathing reset:
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {(Object.keys(TENSION_PROTOCOLS) as TensionZone[]).map((z) => (
              <button
                key={z}
                onClick={() => setSelectedZone(z)}
                className={`rounded-xl border px-3 py-2 text-xs font-medium capitalize transition ${
                  selectedZone === z
                    ? 'border-calm-400 bg-calm-500/15 text-calm-200'
                    : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                }`}
              >
                {z.replace('_', ' / ')}
              </button>
            ))}
          </div>

          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/80 p-4">
            <div className="text-sm font-semibold text-calm-300">{protocol.title}</div>
            <p className="mt-1 text-xs text-slate-400">{protocol.cue}</p>

            <div className="mt-4 flex items-center gap-4">
              <div
                className={`flex h-16 w-16 items-center justify-center rounded-full border-2 transition-all duration-700 ${
                  pacerActive
                    ? cyclePos < protocol.inhale
                      ? 'scale-110 border-calm-400 bg-calm-500/20'
                      : 'scale-95 border-sky-400 bg-sky-500/10'
                    : 'border-slate-700 bg-slate-900'
                }`}
              >
                <Activity className="h-6 w-6 text-calm-300" />
              </div>
              <div>
                <div className="text-base font-semibold text-slate-100">
                  {pacerActive ? pacerPhase : 'Ready when you are'}
                </div>
                <div className="text-xs text-slate-400">
                  Cycle: {protocol.inhale}s in • {protocol.hold}s pause • {protocol.exhale}s out
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Slow Beat Reading */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Gauge className="h-5 w-5 text-sky-400" />
              <h2 className="text-lg font-semibold text-slate-100">
                Slow Beat Reading
              </h2>
            </div>
            <button
              onClick={() => {
                setSyllableIndex(0);
                setMetroRunning((r) => !r);
              }}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold ${
                metroRunning
                  ? 'bg-rose-500 text-white'
                  : 'bg-sky-400 text-slate-950 hover:bg-sky-300'
              }`}
            >
              {metroRunning ? <Square className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {metroRunning ? 'Stop' : 'Start Beat'}
            </button>
          </div>

          <div className="mt-3 flex items-center gap-3">
            <span className="text-xs text-slate-400">Speed:</span>
            <input
              type="range"
              min={40}
              max={90}
              value={bpm}
              onChange={(e) => setBpm(Number(e.target.value))}
              className="flex-1 accent-sky-400"
            />
            <span className="w-16 text-right font-mono text-xs font-semibold text-sky-300">
              {bpm} BPM
            </span>
          </div>

          <input
            type="text"
            value={customPacingText}
            onChange={(e) => setCustomPacingText(e.target.value)}
            className="mt-3 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-sky-400 focus:outline-none"
          />

          <div className="mt-4 flex flex-wrap gap-2 rounded-xl border border-slate-800 bg-slate-950/90 p-4">
            {syllables.map((syl, idx) => (
              <span
                key={`${syl}-${idx}`}
                className={`rounded-lg px-2.5 py-1 text-sm font-medium transition ${
                  metroRunning && idx === syllableIndex
                    ? 'scale-105 bg-sky-400 text-slate-950 shadow-sm'
                    : 'bg-slate-900 text-slate-300'
                }`}
              >
                {syl}
              </span>
            ))}
          </div>
        </section>
      </div>

      {/* Step-by-Step Courage List */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <h3 className="text-base font-semibold text-slate-100">
          Step-by-Step Courage List (Easy to Hard)
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Move up slowly from easy moments to harder ones.
        </p>

        <div className="mt-4 space-y-2.5">
          {ladder.map((item) => (
            <div
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 px-4 py-3"
            >
              <div className="flex items-center gap-3">
                <span className="rounded-lg bg-slate-900 px-2.5 py-1 font-mono text-xs font-bold text-amber-300">
                  Level {item.sudsScore}
                </span>
                <div>
                  <div className="text-sm font-medium text-slate-200">{item.title}</div>
                  <div className="text-[11px] text-slate-400">
                    Completed {item.completedCount} time{item.completedCount === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
              <button
                onClick={() =>
                  onUpdateLadder(
                    ladder.map((l) =>
                      l.id === item.id ? { ...l, completedCount: l.completedCount + 1 } : l
                    )
                  )
                }
                className="rounded-lg border border-calm-500/40 bg-calm-500/10 px-3 py-1.5 text-xs font-semibold text-calm-300 hover:bg-calm-500/20"
              >
                + Log Attempt
              </button>
            </div>
          ))}
        </div>

        <form onSubmit={handleAddLadder} className="mt-4 flex flex-wrap gap-2">
          <input
            type="text"
            value={newLadderTitle}
            onChange={(e) => setNewLadderTitle(e.target.value)}
            placeholder="Add your own step (e.g., Introduce myself in Monday standup)"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-calm-500 focus:outline-none"
          />
          <div className="flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-slate-300">
            <span>Stress: {newLadderSuds}</span>
            <input
              type="range"
              min={10}
              max={100}
              step={5}
              value={newLadderSuds}
              onChange={(e) => setNewLadderSuds(Number(e.target.value))}
              className="w-20 accent-amber-400"
            />
          </div>
          <button
            type="submit"
            className="inline-flex items-center gap-1 rounded-xl bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-950 hover:bg-white"
          >
            <Plus className="h-3.5 w-3.5" /> Add Step
          </button>
        </form>
      </section>
    </div>
  );
};
