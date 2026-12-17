import React, { useMemo, useState } from 'react';
import { BarChart3, Play, Trash2, Volume2 } from 'lucide-react';
import {
  FearedWord,
  PhonemeCategory,
  PracticeSession,
} from '../types/fluentflow';
import { PHONEME_LABELS } from '../utils/phonemes';
import { getAudioRecording } from '../utils/storage';

interface InsightsViewProps {
  words: FearedWord[];
  sessions: PracticeSession[];
  onDeleteSession: (id: string) => void;
}

export const InsightsView: React.FC<InsightsViewProps> = ({
  words,
  sessions,
  onDeleteSession,
}) => {
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  const phonemeStats = useMemo(() => {
    const map = new Map<
      PhonemeCategory,
      { attempts: number; blocks: number; pullOuts: number; avgTension: number }
    >();

    for (const s of sessions) {
      for (const att of s.wordAttempts) {
        const w = words.find((item) => item.id === att.wordId);
        const cat: PhonemeCategory = w?.phonemeCategory || 'other';
        const cur = map.get(cat) || { attempts: 0, blocks: 0, pullOuts: 0, avgTension: 0 };
        const nextAttempts = cur.attempts + 1;
        const nextAvg =
          (cur.avgTension * cur.attempts + att.tensionRating) / nextAttempts;
        map.set(cat, {
          attempts: nextAttempts,
          blocks: cur.blocks + (att.blockOccurred ? 1 : 0),
          pullOuts: cur.pullOuts + (att.usedPullOutRelease ? 1 : 0),
          avgTension: nextAvg,
        });
      }
    }
    return Array.from(map.entries());
  }, [sessions, words]);

  const handlePlayRecording = async (session: PracticeSession) => {
    if (!session.audioRecordId) return;
    if (audioUrl) URL.revokeObjectURL(audioUrl);
    const blob = await getAudioRecording(session.audioRecordId);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    setAudioUrl(url);
    setPlayingId(session.id);
  };

  return (
    <div className="space-y-6">
      {/* Starting Sound Breakdown */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5 text-calm-400" />
          <h2 className="text-lg font-semibold text-slate-100">
            Which Sounds Feel Hardest
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Updated automatically from the words you practice.
        </p>

        {phonemeStats.length === 0 ? (
          <div className="mt-4 rounded-xl border border-slate-800 bg-slate-950/60 p-5 text-center text-xs text-slate-400">
            Do one practice in <strong>Practice Lab</strong> or <strong>Real-Life Practice</strong>{' '}
            to see your results here.
          </div>
        ) : (
          <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {phonemeStats.map(([cat, stat]) => (
              <div
                key={cat}
                className="rounded-xl border border-slate-800 bg-slate-950/70 p-4"
              >
                <div className="text-sm font-semibold text-slate-100">
                  {PHONEME_LABELS[cat].plainLabel}
                </div>
                <div className="mt-2 space-y-1 text-xs text-slate-400">
                  <div>Times practiced: {stat.attempts}</div>
                  <div>Times stuck: {stat.blocks} (Relaxed resets: {stat.pullOuts})</div>
                  <div>Average tightness: {stat.avgTension.toFixed(1)} / 5</div>
                </div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full bg-calm-400"
                    style={{ width: `${Math.min(100, (stat.avgTension / 5) * 100)}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Session & Voice Journal */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <h3 className="text-base font-semibold text-slate-100">
          Your Saved Recordings ({sessions.length})
        </h3>
        <p className="mt-1 text-xs text-slate-400">
          Listen to older and newer recordings to hear how far you have come. Saved only on this
          device.
        </p>

        {audioUrl && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-calm-500/40 bg-slate-950 p-2.5">
            <Volume2 className="h-4 w-4 text-calm-400" />
            <audio controls autoPlay src={audioUrl} className="h-8 flex-1" />
          </div>
        )}

        <div className="mt-4 space-y-2.5">
          {sessions.length === 0 ? (
            <p className="text-xs text-slate-500">No practice sessions logged yet.</p>
          ) : (
            sessions.slice(0, 10).map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold capitalize text-slate-100">
                      {s.drillType.replace(/_/g, ' ')}
                    </span>
                    <span className="rounded bg-calm-500/15 px-2 py-0.5 font-mono text-[11px] text-calm-300">
                      Courage {s.braveryScore}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {new Date(s.timestamp).toLocaleString()} • {s.durationSeconds}s
                    {s.notes ? ` • ${s.notes}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {s.audioRecordId && (
                    <button
                      onClick={() => void handlePlayRecording(s)}
                      className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium ${
                        playingId === s.id
                          ? 'bg-calm-500 text-slate-950'
                          : 'bg-slate-800 text-slate-200 hover:bg-slate-700'
                      }`}
                    >
                      <Play className="h-3 w-3" /> Play
                    </button>
                  )}
                  <button
                    onClick={() => onDeleteSession(s.id)}
                    aria-label="Delete session"
                    className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
