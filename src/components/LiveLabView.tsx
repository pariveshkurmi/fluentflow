import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  GitCommitHorizontal,
  Hand,
  Mic,
  MicOff,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Volume2,
} from 'lucide-react';
import {
  BlockType,
  DrillType,
  FearedWord,
  PracticeSession,
  TimelineEvent,
  WordAttempt,
} from '../types/fluentflow';
import {
  MicMonitor,
  OnsetSample,
  SpeechTagListener,
  isSpeechRecognitionSupported,
} from '../utils/audioEngine';
import {
  buildBridgeFromSentence,
  generateContinuationBridges,
  getNaturalSentenceForWord,
  inferWordMechanics,
} from '../utils/phonemes';
import { calculateBraveryScore, saveAudioRecording } from '../utils/storage';

interface LiveLabViewProps {
  words: FearedWord[];
  initialPrompt?: string;
  initialWord?: FearedWord;
  initialDrill?: DrillType;
  onQuickAddWord: (wordText: string) => void;
  onSaveSession: (session: PracticeSession) => void;
}

const DRILL_MODES: {
  id: DrillType;
  title: string;
  instruction: string;
}[] = [
  {
    id: 'continuation_flow',
    title: 'Flow in Sentences',
    instruction:
      'Keep your air moving from the word before into your hard word without stopping.',
  },
  {
    id: 'free_speak_detect',
    title: 'Just Talk (Auto Check)',
    instruction:
      'Talk freely about anything. The app marks where you froze or pushed hard.',
  },
  {
    id: 'easy_onset_visualizer',
    title: 'Guided Word Practice',
    instruction:
      'Practice soft breathing, light mouth touch, and relaxing if stuck—all in one place.',
  },
  {
    id: 'voluntary_stutter',
    title: 'Easy Practice Stutter',
    instruction:
      'Do a small, calm fake bounce on purpose (like "T - t - Tandoori") so getting stuck feels less scary.',
  },
];

type PracticeFocus = 'soft_start' | 'light_touch' | 'pause_relax';

const PRACTICE_FOCUSES: { id: PracticeFocus; label: string; tip: string }[] = [
  {
    id: 'soft_start',
    label: '1. Soft Start',
    tip: 'Let a tiny quiet breath out first, then start your word gently inside the green area.',
  },
  {
    id: 'light_touch',
    label: '2. Light 10% Touch',
    tip: 'Touch your lips or tongue very lightly—never press hard—and let air come out.',
  },
  {
    id: 'pause_relax',
    label: '3. Pause & Slide Out',
    tip: 'If you feel stuck while talking, hold Spacebar (or the button below), drop your shoulders, and slide out.',
  },
];

function buildBounceSteps(rawWord: string): { label: string; cue: string }[] {
  const w = rawWord.trim() || 'Tandoori';
  const lead = w.slice(0, /^[a-zA-Z]{2}/.test(w) && /^(ch|sh|th|ph|bh|kh|dh|pr|st|tr)/i.test(w) ? 2 : 1);
  return [
    { label: `${lead.toUpperCase()}...`, cue: '1st soft bounce (10% touch)' },
    { label: `${lead.toLowerCase()}...`, cue: '2nd relaxed bounce (no rush)' },
    { label: w, cue: 'Slide smoothly into the full word' },
  ];
}

const TRACE_LENGTH = 90;

export const LiveLabView: React.FC<LiveLabViewProps> = ({
  words,
  initialPrompt,
  initialWord,
  initialDrill,
  onQuickAddWord,
  onSaveSession,
}) => {
  const [drillType, setDrillType] = useState<DrillType>(
    initialDrill || 'continuation_flow'
  );
  const [selectedWordId, setSelectedWordId] = useState<string>(
    initialWord?.id || words[0]?.id || ''
  );
  const [customBridgeWord, setCustomBridgeWord] = useState<string>('');
  const [sentenceVariant, setSentenceVariant] = useState<number>(0);
  const [promptText, setPromptText] = useState<string>(
    initialPrompt ||
      getNaturalSentenceForWord(
        words[0]?.word || 'Discussion',
        words[0]?.contexts || ['general'],
        0
      )
  );
  const [clickedSentenceWord, setClickedSentenceWord] = useState<string>(
    initialWord?.word || words[0]?.word || ''
  );

  // Mic & visualizer state
  const [isMicActive, setIsMicActive] = useState(false);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [samples, setSamples] = useState<number[]>(() => Array(TRACE_LENGTH).fill(0));
  const [onsetFeedback, setOnsetFeedback] = useState<'neutral' | 'smooth' | 'hard'>('neutral');
  const [hardHitCount, setHardHitCount] = useState(0);
  const [smoothStartCount, setSmoothStartCount] = useState(0);

  // Freeze / Hard-Push timeline & Speech-to-Text auto-tagger
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [useSpeechTagger, setUseSpeechTagger] = useState(false);
  const [liveTranscript, setLiveTranscript] = useState('');
  const [addedQuickWords, setAddedQuickWords] = useState<string[]>([]);

  // Guided Word Practice focus & Easy Practice Stutter bounce state
  const [practiceFocus, setPracticeFocus] = useState<PracticeFocus>('soft_start');
  const [bounceStep, setBounceStep] = useState<number>(-1);
  const [bounceRunning, setBounceRunning] = useState<boolean>(false);
  const [bounceCount, setBounceCount] = useState<number>(0);

  // Pull-Out interactive hold state
  const [isHoldingPullOut, setIsHoldingPullOut] = useState(false);
  const [pullOutCount, setPullOutCount] = useState(0);

  // Session timing & recording
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [audioPreviewUrl, setAudioPreviewUrl] = useState<string | null>(null);

  // Post-drill reflection
  const [facedWithoutSwap, setFacedWithoutSwap] = useState(true);
  const [blockOccurred, setBlockOccurred] = useState(false);
  const [blockType, setBlockType] = useState<BlockType>('silent_block');
  const [tensionRating, setTensionRating] = useState<1 | 2 | 3 | 4 | 5>(2);
  const [easeRating, setEaseRating] = useState<1 | 2 | 3 | 4 | 5>(4);
  const [notes, setNotes] = useState('');
  const [savedToast, setSavedToast] = useState(false);

  const monitorRef = useRef<MicMonitor | null>(null);
  const speechRef = useRef<SpeechTagListener | null>(null);
  const latestWordRef = useRef<string>('');
  const startTimeRef = useRef<number>(0);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const speechSupported = useMemo(() => isSpeechRecognitionSupported(), []);

  useEffect(() => {
    if (initialPrompt) setPromptText(initialPrompt);
    if (initialWord) {
      setSelectedWordId(initialWord.id);
      setClickedSentenceWord(initialWord.word);
    }
    if (initialDrill) {
      setDrillType(
        initialDrill === 'light_contact' || initialDrill === 'pull_out'
          ? 'easy_onset_visualizer'
          : initialDrill
      );
    }
  }, [initialPrompt, initialWord, initialDrill]);

  useEffect(() => {
    return () => {
      if (audioPreviewUrl) URL.revokeObjectURL(audioPreviewUrl);
      speechRef.current?.stop();
    };
  }, [audioPreviewUrl]);

  // Easy Practice Stutter 3-step auto-pacer
  useEffect(() => {
    if (!bounceRunning) return;
    const id = window.setInterval(() => {
      setBounceStep((prev) => {
        if (prev >= 2) {
          setBounceRunning(false);
          setBounceCount((c) => c + 1);
          return -1;
        }
        return prev + 1;
      });
    }, 950);
    return () => window.clearInterval(id);
  }, [bounceRunning]);

  // Session timer (only runs for real mic or preview, tracked separately)
  useEffect(() => {
    if (!isMicActive && !isDemoMode) return;
    const interval = window.setInterval(() => {
      setElapsedSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(interval);
  }, [isMicActive, isDemoMode]);

  // Demo Preview animation (explicitly preview-only, never saves fake stats)
  useEffect(() => {
    if (!isDemoMode) return;
    let tick = 0;
    const interval = window.setInterval(() => {
      tick += 1;
      const cycle = tick % 45;
      let val = 0.02;
      if (cycle > 8 && cycle < 28) {
        val = Math.min(0.65, (cycle - 8) * 0.045);
        if (cycle === 11) setOnsetFeedback('smooth');
      } else if (cycle >= 32 && cycle < 38) {
        val = cycle === 33 ? 0.85 : 0.45;
        if (cycle === 33) setOnsetFeedback('hard');
      }
      setSamples((prev) => [...prev.slice(1), val]);
    }, 60);
    return () => window.clearInterval(interval);
  }, [isDemoMode]);

  const handleSample = useCallback((sample: OnsetSample) => {
    setSamples((prev) => [...prev.slice(1), sample.rms]);

    if (sample.isHardHit) {
      setOnsetFeedback('hard');
      setHardHitCount((c) => c + 1);
      setTimelineEvents((prev) => [
        ...prev,
        {
          id: `ev-hp-${Date.now()}-${Math.random()}`,
          type: 'hard_push',
          offsetMs: sample.offsetMs,
          associatedWord: latestWordRef.current || undefined,
        },
      ]);
    } else if (sample.isSmoothStart) {
      setOnsetFeedback('smooth');
      setSmoothStartCount((c) => c + 1);
    }

    if (sample.freezeDetected) {
      setBlockOccurred(true);
      setTimelineEvents((prev) => [
        ...prev,
        {
          id: `ev-fr-${Date.now()}-${Math.random()}`,
          type: 'freeze',
          offsetMs: sample.freezeDetected!.offsetMs,
          durationMs: sample.freezeDetected!.durationMs,
          associatedWord: latestWordRef.current || undefined,
        },
      ]);
    }
  }, []);

  const startMic = async () => {
    setMicError(null);
    setIsDemoMode(false);
    setPendingBlob(null);
    if (audioPreviewUrl) {
      URL.revokeObjectURL(audioPreviewUrl);
      setAudioPreviewUrl(null);
    }
    setElapsedSeconds(0);
    setRecordedDurationMs(0);
    setHardHitCount(0);
    setSmoothStartCount(0);
    setPullOutCount(0);
    setTimelineEvents([]);
    setLiveTranscript('');
    latestWordRef.current = '';

    try {
      const monitor = new MicMonitor();
      await monitor.start(handleSample, true);
      monitorRef.current = monitor;
      startTimeRef.current = Date.now();
      setIsMicActive(true);

      if (useSpeechTagger && speechSupported) {
        const stt = new SpeechTagListener();
        stt.start((fullText, latestWord) => {
          setLiveTranscript(fullText);
          if (latestWord) latestWordRef.current = latestWord;
        });
        speechRef.current = stt;
      }
    } catch (err) {
      setMicError(
        err instanceof Error
          ? `Microphone unavailable (${err.message}). You can preview the graph with "Demo Preview".`
          : 'Microphone permission denied. Use "Demo Preview" to see how the curve works.'
      );
    }
  };

  const stopMic = async () => {
    speechRef.current?.stop();
    speechRef.current = null;

    if (monitorRef.current) {
      const duration = startTimeRef.current > 0 ? Date.now() - startTimeRef.current : elapsedSeconds * 1000;
      setRecordedDurationMs(Math.max(1000, duration));
      const blob = await monitorRef.current.stop();
      monitorRef.current = null;
      if (blob) {
        setPendingBlob(blob);
        setAudioPreviewUrl(URL.createObjectURL(blob));
      }
    }
    setIsMicActive(false);
    setIsDemoMode(false);
  };

  const toggleDemoPreview = () => {
    if (isMicActive) return;
    setSamples(Array(TRACE_LENGTH).fill(0));
    setOnsetFeedback('neutral');
    setElapsedSeconds(0);
    setIsDemoMode((d) => !d);
  };

  const triggerPullOutStart = useCallback(() => {
    if (isHoldingPullOut) return;
    setIsHoldingPullOut(true);

    // Only log a Relaxed dot on the recording timeline when the live mic is actually recording
    if (!isMicActive) return;

    setBlockOccurred(true);
    setPullOutCount((c) => c + 1);
    const offsetMs =
      startTimeRef.current > 0 ? Date.now() - startTimeRef.current : elapsedSeconds * 1000;
    setTimelineEvents((prev) => [
      ...prev,
      {
        id: `ev-po-${Date.now()}`,
        type: 'pull_out',
        offsetMs,
        associatedWord: latestWordRef.current || undefined,
      },
    ]);
  }, [isHoldingPullOut, isMicActive, elapsedSeconds]);

  const triggerPullOutEnd = useCallback(() => {
    setIsHoldingPullOut(false);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code !== 'Space') return;
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (!isMicActive && !isDemoMode) return;
      e.preventDefault();
      triggerPullOutStart();
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') triggerPullOutEnd();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [isMicActive, isDemoMode, triggerPullOutStart, triggerPullOutEnd]);

  const seekAndPlayOffset = (offsetMs: number) => {
    if (!audioElRef.current) return;
    audioElRef.current.currentTime = Math.max(0, (offsetMs - 650) / 1000);
    void audioElRef.current.play();
  };

  const handleSaveSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemoMode) {
      setIsDemoMode(false);
      setSamples(Array(TRACE_LENGTH).fill(0));
      return;
    }
    if (isMicActive) {
      await stopMic();
    }

    const sessionId = `sess-${Date.now()}`;
    let audioRecordId: string | undefined;

    if (pendingBlob) {
      audioRecordId = `rec-${sessionId}`;
      await saveAudioRecording(audioRecordId, pendingBlob);
    }

    const activeWord = words.find((w) => w.id === selectedWordId);
    const firstBlockEvent = timelineEvents.find(
      (ev) => ev.type === 'freeze' || ev.type === 'pull_out'
    );
    const wordAttempts: WordAttempt[] = activeWord
      ? [
          {
            wordId: activeWord.id,
            wordText: activeWord.word,
            facedWithoutSubstitution: facedWithoutSwap,
            blockOccurred,
            blockType: blockOccurred ? blockType : undefined,
            usedPullOutRelease: pullOutCount > 0,
            tensionRating,
            audioOffsetMs: firstBlockEvent?.offsetMs,
          },
        ]
      : [];

    const baseSession: Omit<PracticeSession, 'braveryScore'> = {
      id: sessionId,
      timestamp: Date.now(),
      durationSeconds: Math.max(5, elapsedSeconds),
      drillType,
      tensionZoneTargeted: activeWord?.typicalTensionZone,
      wordAttempts,
      audioRecordId,
      selfAssessedEase: easeRating,
      notes: notes.trim(),
    };

    onSaveSession({
      ...baseSession,
      braveryScore: calculateBraveryScore(baseSession),
    });
    setNotes('');
    setSavedToast(true);
    window.setTimeout(() => setSavedToast(false), 3000);
  };

  const currentMode = DRILL_MODES.find((m) => m.id === drillType) || DRILL_MODES[0];
  const selectedWordObj = words.find((w) => w.id === selectedWordId);
  const bridgeWord = customBridgeWord.trim() || selectedWordObj?.word || 'Discussion';
  const bridgeContexts = selectedWordObj?.contexts || ['general'];
  const continuationBridges = useMemo(
    () => generateContinuationBridges(bridgeWord, bridgeContexts),
    [bridgeWord, bridgeContexts]
  );
  const sentenceBridge = useMemo(
    () => buildBridgeFromSentence(promptText, clickedSentenceWord || bridgeWord),
    [promptText, clickedSentenceWord, bridgeWord]
  );
  const bridgeInsight = useMemo(() => inferWordMechanics(bridgeWord), [bridgeWord]);

  const svgPoints = samples
    .map((v, i) => {
      const x = (i / (TRACE_LENGTH - 1)) * 600;
      const y = 135 - Math.min(1, v) * 115;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');

  const timelineTotalMs = Math.max(
    1000,
    recordedDurationMs || elapsedSeconds * 1000 || 10000
  );

  // Suspect words captured near freezes or hard pushes
  const suspectWords = useMemo(() => {
    const unique = new Set<string>();
    timelineEvents.forEach((ev) => {
      if (ev.associatedWord && ev.associatedWord.length > 2) {
        unique.add(ev.associatedWord.replace(/[.,!?]/g, ''));
      }
    });
    return Array.from(unique);
  }, [timelineEvents]);

  return (
    <div className="space-y-6">
      {/* Drill Selector */}
      <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
        {DRILL_MODES.map((m) => (
          <button
            key={m.id}
            onClick={() => setDrillType(m.id)}
            className={`rounded-2xl border p-3.5 text-left transition ${
              drillType === m.id
                ? 'border-calm-400 bg-calm-500/15 text-slate-100'
                : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-700'
            }`}
          >
            <div className="text-sm font-semibold">{m.title}</div>
            <p className="mt-1 line-clamp-2 text-xs text-slate-400">{m.instruction}</p>
          </button>
        ))}
      </div>

      {/* Main Live Stage */}
      <section
        className={`rounded-2xl border p-6 transition-colors duration-300 ${
          isHoldingPullOut
            ? 'border-sky-400/70 bg-sky-950/30'
            : 'border-slate-800 bg-slate-900/70'
        }`}
      >
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">{currentMode.title}</h2>
            <p className="mt-0.5 text-xs text-slate-400">{currentMode.instruction}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-lg bg-slate-950 px-3 py-1.5 font-mono text-xs text-slate-300">
              {Math.floor(elapsedSeconds / 60)}:{String(elapsedSeconds % 60).padStart(2, '0')}
            </span>
            {!isMicActive ? (
              <>
                <button
                  onClick={startMic}
                  className="inline-flex items-center gap-2 rounded-xl bg-calm-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-calm-400"
                >
                  <Mic className="h-4 w-4" /> Start Live Mic
                </button>
                <button
                  onClick={toggleDemoPreview}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-medium ${
                    isDemoMode
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                      : 'border-slate-700 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Activity className="h-3.5 w-3.5" />
                  {isDemoMode ? 'Stop Preview' : 'Demo Preview'}
                </button>
              </>
            ) : (
                <button
                  onClick={stopMic}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-500 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-400"
                >
                  <MicOff className="h-4 w-4" /> Stop & Listen
                </button>
            )}
          </div>
        </div>

        {isDemoMode && (
          <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
            <strong>Preview only:</strong> This moving line shows how a soft start vs. a hard push
            looks. It is not using your mic and will not save.
          </div>
        )}

        {micError && (
          <div className="mt-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
            {micError}
          </div>
        )}

        {/* Continuation Flow Dedicated Panel */}
        {drillType === 'continuation_flow' && (
          <div className="mt-4 space-y-4 rounded-2xl border border-calm-500/30 bg-slate-950/70 p-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-end">
              <div className="flex-1">
                <label className="block text-xs text-slate-400">
                  Pick a saved word or type any word you get stuck on in a sentence:
                </label>
                <div className="mt-1 flex gap-2">
                  <select
                    value={selectedWordId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedWordId(id);
                      setCustomBridgeWord('');
                      const w = words.find((item) => item.id === id);
                      if (w) {
                        setClickedSentenceWord(w.word);
                        setSentenceVariant(0);
                        setPromptText(getNaturalSentenceForWord(w.word, w.contexts, 0));
                      }
                    }}
                    className="rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                  >
                    {words.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.word}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={customBridgeWord}
                    onChange={(e) => {
                      const val = e.target.value;
                      setCustomBridgeWord(val);
                      if (val.trim()) {
                        setClickedSentenceWord(val.trim());
                        setSentenceVariant(0);
                        setPromptText(getNaturalSentenceForWord(val.trim(), ['general'], 0));
                      }
                    }}
                    placeholder="Or type any word (example: Parivesh, Report)"
                    className="flex-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-calm-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="text-xs text-calm-300">
                <span className="font-semibold">{bridgeInsight.mouthActionTitle}</span>
              </div>
            </div>

            {/* Dynamic Airflow Bridges */}
            <div className="grid gap-2.5 sm:grid-cols-3">
              {continuationBridges.map((bridge, i) => (
                <div
                  key={i}
                  className="rounded-xl border border-slate-800 bg-slate-900/90 p-3"
                >
                  <div className="flex items-center gap-1.5 text-sm font-semibold">
                    <span className="text-sky-300">{bridge.leadIn}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-calm-400" />
                    <span className="text-calm-300">{bridge.target}</span>
                  </div>
                  <p className="mt-1.5 text-[11px] text-slate-400">{bridge.cue}</p>
                </div>
              ))}
            </div>

            {/* Custom Sentence Word-Tapper */}
            <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-3.5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-xs font-medium text-slate-300">
                  Practice sentence (or type your own and tap the hard word):
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nextVar = sentenceVariant + 1;
                    setSentenceVariant(nextVar);
                    setPromptText(
                      getNaturalSentenceForWord(bridgeWord, bridgeContexts, nextVar)
                    );
                  }}
                  className="inline-flex items-center gap-1 self-start rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1 text-[11px] font-medium text-calm-300 hover:border-calm-500/50 hover:bg-slate-800"
                >
                  <RefreshCw className="h-3 w-3" /> New Sentence
                </button>
              </div>
              <input
                type="text"
                value={promptText}
                onChange={(e) => setPromptText(e.target.value)}
                className="mt-2 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-calm-500 focus:outline-none"
              />
              <div className="mt-2 flex flex-wrap gap-1.5">
                {promptText
                  .trim()
                  .split(/\s+/)
                  .filter(Boolean)
                  .map((tok, i) => {
                    const cleanTok = tok.replace(/[.,!?]/g, '');
                    const selected =
                      cleanTok.toLowerCase() === clickedSentenceWord.toLowerCase();
                    return (
                      <button
                        key={`${tok}-${i}`}
                        type="button"
                        onClick={() => setClickedSentenceWord(cleanTok)}
                        className={`rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                          selected
                            ? 'bg-calm-500 text-slate-950'
                            : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        }`}
                      >
                        {tok}
                      </button>
                    );
                  })}
              </div>
              {sentenceBridge && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-950 px-3 py-2 text-xs">
                  <div className="flex items-center gap-2 font-semibold">
                    <GitCommitHorizontal className="h-4 w-4 text-calm-400" />
                    <span className="text-sky-300">{sentenceBridge.leadIn}</span>
                    <ArrowRight className="h-3.5 w-3.5 text-calm-400" />
                    <span className="text-calm-300">{sentenceBridge.target}</span>
                  </div>
                  <span className="text-slate-400">{sentenceBridge.cue}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Free-Speak Auto-Detection Options */}
        {drillType === 'free_speak_detect' && (
          <div className="mt-4 space-y-3 rounded-2xl border border-amber-500/30 bg-slate-950/70 p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-amber-200">
                  <Radio className="h-4 w-4 text-amber-400" />
                  Just Talk — Automatic Freeze & Hard-Push Check
                </div>
                <p className="mt-0.5 text-xs text-slate-400">
                  Click <strong>Start Live Mic</strong> and talk normally for 20–60 seconds. Any
                  sudden pauses or hard pushes will show up as dots on the bar below.
                </p>
              </div>

              {speechSupported ? (
                <button
                  type="button"
                  onClick={() => setUseSpeechTagger((v) => !v)}
                  disabled={isMicActive}
                  className={`rounded-xl border px-3 py-2 text-xs font-medium transition ${
                    useSpeechTagger
                      ? 'border-calm-400 bg-calm-500/15 text-calm-200'
                      : 'border-slate-700 bg-slate-900 text-slate-300'
                  } disabled:opacity-50`}
                >
                  Show Spoken Words: {useSpeechTagger ? 'ON' : 'OFF'}
                </button>
              ) : (
                <span className="text-[11px] text-slate-500">
                  Word tagging works in Chrome/Edge; freeze dots still work here!
                </span>
              )}
            </div>

            {useSpeechTagger && (
              <p className="text-[11px] text-slate-400">
                Note: Detecting freezes stays 100% on your device. Turning on "Show Spoken Words"
                uses Chrome/Edge speech-to-text so you can see which word you were saying.
              </p>
            )}

            {liveTranscript && (
              <div className="rounded-xl border border-slate-800 bg-slate-900 p-3 text-xs text-slate-200">
                <span className="mr-2 font-semibold text-calm-400">Heard:</span>
                {liveTranscript}
              </div>
            )}

            {suspectWords.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs text-amber-300">Words near freezes/pushes:</span>
                {suspectWords.map((sw) => {
                  const alreadyAdded =
                    addedQuickWords.includes(sw.toLowerCase()) ||
                    words.some((w) => w.word.toLowerCase() === sw.toLowerCase());
                  return (
                    <button
                      key={sw}
                      type="button"
                      disabled={alreadyAdded}
                      onClick={() => {
                        onQuickAddWord(sw);
                        setAddedQuickWords((prev) => [...prev, sw.toLowerCase()]);
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-calm-500/40 bg-calm-500/10 px-2.5 py-1 text-xs text-calm-200 hover:bg-calm-500/20 disabled:opacity-50"
                    >
                      {alreadyAdded ? <Check className="h-3 w-3" /> : <Plus className="h-3 w-3" />}
                      {sw}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Guided Word Practice (Soft Start + Light Touch + Pause & Relax) */}
        {drillType === 'easy_onset_visualizer' && (
          <div className="mt-4 space-y-4">
            <div className="rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <div className="text-xs font-medium text-slate-400">
                Choose what to focus on while practicing this word:
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                {PRACTICE_FOCUSES.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setPracticeFocus(f.id)}
                    className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                      practiceFocus === f.id
                        ? 'border-calm-400 bg-calm-500/20 text-calm-200'
                        : 'border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
              <p className="mt-2.5 text-xs text-calm-300">
                {PRACTICE_FOCUSES.find((f) => f.id === practiceFocus)?.tip}
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <label className="block text-xs text-slate-400">Target Word</label>
                <select
                  value={selectedWordId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setSelectedWordId(id);
                    const w = words.find((item) => item.id === id);
                    if (w) setPromptText(getNaturalSentenceForWord(w.word, w.contexts, 0));
                  }}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-100 focus:border-calm-500 focus:outline-none"
                >
                  {words.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.word}
                    </option>
                  ))}
                  <option value="">Free / No specific word</option>
                </select>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs text-slate-400">Practice Sentence</label>
                <input
                  type="text"
                  value={promptText}
                  onChange={(e) => setPromptText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 focus:border-calm-500 focus:outline-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Dedicated Easy Practice Stutter (3-Step Calm Bounce Widget) */}
        {drillType === 'voluntary_stutter' && (
          <div className="mt-4 space-y-4 rounded-2xl border border-sky-500/30 bg-slate-950/70 p-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex flex-1 flex-wrap gap-2">
                <div>
                  <label className="block text-xs text-slate-400">Pick a word to bounce on</label>
                  <select
                    value={selectedWordId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setSelectedWordId(id);
                      setCustomBridgeWord('');
                    }}
                    className="mt-1 rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100"
                  >
                    {words.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.word}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex-1 min-w-[180px]">
                  <label className="block text-xs text-slate-400">Or type any word</label>
                  <input
                    type="text"
                    value={customBridgeWord}
                    onChange={(e) => setCustomBridgeWord(e.target.value)}
                    placeholder="Example: Tandoori, Parivesh"
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-slate-100 placeholder-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (bounceRunning) {
                      setBounceRunning(false);
                      setBounceStep(-1);
                    } else {
                      setBounceStep(0);
                      setBounceRunning(true);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-400 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-sky-300"
                >
                  <Play className="h-3.5 w-3.5" />
                  {bounceRunning ? 'Stop Guide' : 'Run 3-Step Bounce'}
                </button>
                <span className="rounded-xl border border-slate-800 bg-slate-900 px-3 py-2 text-xs text-slate-300">
                  Done: <strong className="text-sky-300">{bounceCount}</strong>
                </span>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              {buildBounceSteps(bridgeWord).map((step, idx) => {
                const active = bounceStep === idx;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setBounceStep(idx);
                      if (idx === 2) setBounceCount((c) => c + 1);
                    }}
                    className={`rounded-xl border-2 p-4 text-left transition ${
                      active
                        ? 'scale-[1.02] border-sky-400 bg-sky-500/20 text-white'
                        : 'border-slate-800 bg-slate-900/80 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="text-xs font-semibold uppercase tracking-wide text-sky-300">
                      Step {idx + 1}
                    </div>
                    <div className="mt-1 text-xl font-bold">{step.label}</div>
                    <div className="mt-1 text-xs text-slate-400">{step.cue}</div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Live Breath-to-Voice SVG Visualizer */}
        <div className="mt-5 rounded-2xl border border-slate-800 bg-slate-950/90 p-4">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-3">
              <span className="font-medium text-slate-300">Live Voice Curve</span>
              {!isDemoMode && (
                <>
                  <span className="text-emerald-400">Smooth starts: {smoothStartCount}</span>
                  <span className="text-rose-400">Hard pushes: {hardHitCount}</span>
                </>
              )}
            </div>
            <div>
              {onsetFeedback === 'hard' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/20 px-2.5 py-0.5 text-rose-300">
                  <ShieldAlert className="h-3 w-3" /> Hard push—exhale gently first
                </span>
              )}
              {onsetFeedback === 'smooth' && (
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 text-emerald-300">
                  <Sparkles className="h-3 w-3" /> Smooth Easy Start!
                </span>
              )}
              {onsetFeedback === 'neutral' && (
                <span className="text-slate-500">Aim for a gentle slope, not a sharp spike</span>
              )}
            </div>
          </div>

          <svg viewBox="0 0 600 150" className="h-36 w-full overflow-visible">
            <path
              d="M 0 135 Q 200 132, 320 95 T 600 72 L 600 135 Z"
              fill="rgba(20, 184, 166, 0.08)"
              stroke="rgba(45, 212, 191, 0.25)"
              strokeDasharray="4 4"
            />
            <line
              x1="0"
              y1="42"
              x2="600"
              y2="42"
              stroke="rgba(244, 63, 94, 0.25)"
              strokeDasharray="3 3"
            />
            <text x="8" y="36" fill="rgba(251, 113, 133, 0.7)" fontSize="10">
              Hard Push Zone
            </text>
            <text x="8" y="128" fill="rgba(94, 234, 212, 0.7)" fontSize="10">
              Gentle Breath Zone
            </text>

            <polyline
              fill="none"
              stroke={onsetFeedback === 'hard' ? '#fb7185' : '#2dd4bf'}
              strokeWidth="2.5"
              strokeLinejoin="round"
              strokeLinecap="round"
              points={svgPoints}
            />
          </svg>
        </div>

        {/* Freeze / Hard-Push Interactive Timeline Bar */}
        {(timelineEvents.length > 0 || isMicActive || audioPreviewUrl) && (
          <div className="mt-4 rounded-2xl border border-slate-800 bg-slate-950/80 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-200">
                Where You Froze or Pushed Hard
              </span>
              <div className="flex items-center gap-3 text-[11px] text-slate-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400" /> Froze (
                  {timelineEvents.filter((e) => e.type === 'freeze').length})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-400" /> Pushed Hard (
                  {timelineEvents.filter((e) => e.type === 'hard_push').length})
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2.5 w-2.5 rounded-full bg-sky-400" /> Relaxed (
                  {timelineEvents.filter((e) => e.type === 'pull_out').length})
                </span>
              </div>
            </div>

            <p className="mt-1.5 text-[11px] text-slate-400">
              {isMicActive
                ? 'Recording live: dots mark pauses (yellow), hard pushes (red), or when you hold Spacebar to relax (blue).'
                : audioPreviewUrl
                ? 'Tap any colored dot on this bar to jump to that exact second in your recording below.'
                : 'Start Live Mic first, talk, then stop to tap dots and hear those moments.'}
            </p>

            <div className="relative mt-2.5 h-7 w-full rounded-full border border-slate-800 bg-slate-900">
              {timelineEvents.map((ev) => {
                const pct = Math.min(97, Math.max(2, (ev.offsetMs / timelineTotalMs) * 100));
                const color =
                  ev.type === 'freeze'
                    ? 'bg-amber-400 hover:ring-amber-300'
                    : ev.type === 'hard_push'
                    ? 'bg-rose-400 hover:ring-rose-300'
                    : 'bg-sky-400 hover:ring-sky-300';
                const label = `${ev.type.replace('_', ' ')} at ${(ev.offsetMs / 1000).toFixed(1)}s${
                  ev.associatedWord ? ` (${ev.associatedWord})` : ''
                }`;
                return (
                  <button
                    key={ev.id}
                    type="button"
                    title={label}
                    onClick={() => seekAndPlayOffset(ev.offsetMs)}
                    style={{ left: `${pct}%` }}
                    className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full transition hover:scale-125 hover:ring-2 ${color}`}
                  />
                );
              })}
              {timelineEvents.length === 0 && (
                <div className="flex h-full items-center justify-center text-[11px] text-slate-500">
                  No freezes or hard pushes found yet
                </div>
              )}
            </div>
          </div>
        )}

        {/* Interactive Hold-to-Release Pull-Out Button */}
        <div className="mt-5 flex flex-col items-center gap-3 sm:flex-row">
          <button
            type="button"
            onMouseDown={triggerPullOutStart}
            onMouseUp={triggerPullOutEnd}
            onMouseLeave={triggerPullOutEnd}
            onTouchStart={triggerPullOutStart}
            onTouchEnd={triggerPullOutEnd}
            className={`flex w-full flex-1 items-center justify-center gap-3 rounded-2xl border-2 px-6 py-4 text-sm font-semibold transition select-none ${
              isHoldingPullOut
                ? 'scale-[0.99] border-sky-400 bg-sky-500/25 text-sky-100'
                : !isMicActive
                ? 'border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700'
                : 'border-slate-700 bg-slate-950 text-slate-200 hover:border-sky-500/60 hover:bg-slate-800/80'
            }`}
          >
            <Hand className="h-5 w-5 text-sky-400" />
            {isHoldingPullOut
              ? 'RELAX NOW: Drop shoulders → Soften lips/tongue → Slide out slowly...'
              : isMicActive
              ? 'Getting Stuck? HOLD HERE (or Spacebar) to Relax & Slide Out'
              : 'Start Live Mic first — then hold here (or Spacebar) if you get stuck while talking'}
          </button>
          <div className="rounded-xl border border-slate-800 bg-slate-950 px-4 py-3 text-center">
            <div className="text-[11px] text-slate-400">Relax Resets</div>
            <div className="font-mono text-lg font-bold text-sky-300">{pullOutCount}</div>
          </div>
        </div>

        {/* Audio Playback Preview */}
        {audioPreviewUrl && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-3">
            <div className="flex items-center gap-2 text-xs text-slate-300">
              <Volume2 className="h-4 w-4 text-calm-400" />
              <span>Session recording ready (stored locally only)</span>
            </div>
            <audio ref={audioElRef} controls src={audioPreviewUrl} className="h-8 max-w-full" />
          </div>
        )}
      </section>

      {/* Post-Drill Reflection & Save */}
      <form
        onSubmit={handleSaveSession}
        className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-100">
            Save This Practice
          </h3>
          {savedToast && (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-3 py-1 text-xs font-medium text-emerald-300">
              <Check className="h-3.5 w-3.5" /> Saved!
            </span>
          )}
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setFacedWithoutSwap((v) => !v)}
            className={`rounded-xl border p-3 text-left text-xs transition ${
              facedWithoutSwap
                ? 'border-emerald-500/50 bg-emerald-500/10 text-emerald-200'
                : 'border-amber-500/50 bg-amber-500/10 text-amber-200'
            }`}
          >
            <div className="font-semibold">
              {facedWithoutSwap ? 'Said the real word' : 'Changed to an easier word'}
            </div>
            <div className="mt-0.5 text-[11px] opacity-80">Tap to switch</div>
          </button>

          <button
            type="button"
            onClick={() => setBlockOccurred((v) => !v)}
            className={`rounded-xl border p-3 text-left text-xs transition ${
              blockOccurred
                ? 'border-sky-500/50 bg-sky-500/10 text-sky-200'
                : 'border-slate-700 bg-slate-950 text-slate-300'
            }`}
          >
            <div className="font-semibold">
              {blockOccurred ? 'Got stuck (That is okay!)' : 'Spoke smoothly'}
            </div>
            <div className="mt-0.5 text-[11px] opacity-80">Tap to switch</div>
          </button>

          {blockOccurred && (
            <div>
              <label className="block text-xs text-slate-400">How did it feel?</label>
              <select
                value={blockType}
                onChange={(e) => setBlockType(e.target.value as BlockType)}
                className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100"
              >
                <option value="silent_block">Voice completely stopped</option>
                <option value="repetition">Sound repeated (p-p-word)</option>
                <option value="prolongation">Sound stretched (ssss-word)</option>
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs text-slate-400">
              How tight did you feel? ({tensionRating}/5)
            </label>
            <input
              type="range"
              min={1}
              max={5}
              value={tensionRating}
              onChange={(e) => setTensionRating(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              className="mt-2.5 w-full accent-calm-400"
            />
          </div>

          <div>
            <label className="block text-xs text-slate-400">
              How easy did it feel? ({easeRating}/5)
            </label>
            <input
              type="range"
              min={1}
              max={5}
              value={easeRating}
              onChange={(e) => setEaseRating(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
              className="mt-2.5 w-full accent-calm-400"
            />
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-3 sm:flex-row">
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Quick note (e.g., Keeping airflow across 'is Parivesh' helped)"
            className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-3.5 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-calm-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={isDemoMode}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-slate-100 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            {pendingBlob ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />}
            {isDemoMode ? 'Stop Preview to Save' : 'Save Practice Log'}
          </button>
        </div>
      </form>
    </div>
  );
};
