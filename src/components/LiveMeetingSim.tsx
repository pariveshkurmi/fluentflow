import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  MessageSquare,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  Radio,
  Sparkles,
  Users,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import {
  FearedWord,
  PracticeSession,
  TimelineEvent,
} from '../types/fluentflow';
import {
  CafeNoiseEngine,
  MicMonitor,
  OnsetSample,
  SpeechTagListener,
  isSpeechRecognitionSupported,
  isSpeechSynthesisSupported,
  playCueChime,
  speakAsParticipant,
  stopSpeaking,
} from '../utils/audioEngine';
import { generateContinuationBridges } from '../utils/phonemes';
import { calculateBraveryScore, saveAudioRecording } from '../utils/storage';

interface LiveMeetingSimProps {
  words: FearedWord[];
  onSaveSession: (session: PracticeSession) => void;
}

type MeetingScenarioId = 'standup' | 'client_call' | 'interview' | 'phone_order';
type MeetingPhase = 'setup' | 'waiting_turn' | 'user_turn' | 'ai_replying' | 'review';
type SubMode = 'video_meeting' | 'corner_helper';

interface Participant {
  id: string;
  name: string;
  role: string;
  initials: string;
  color: string;
  pitch: number;
}

const PARTICIPANTS: Participant[] = [
  { id: 'p1', name: 'Vikram', role: 'Manager', initials: 'VK', color: 'bg-sky-500/20 text-sky-300', pitch: 0.9 },
  { id: 'p2', name: 'Priya', role: 'Product Lead', initials: 'PR', color: 'bg-amber-500/20 text-amber-300', pitch: 1.15 },
  { id: 'p3', name: 'Sarah', role: 'Client / Reviewer', initials: 'SR', color: 'bg-emerald-500/20 text-emerald-300', pitch: 1.08 },
  { id: 'p4', name: 'Aarav', role: 'Tech Lead', initials: 'AR', color: 'bg-purple-500/20 text-purple-300', pitch: 0.96 },
];

interface ScenarioRound {
  speakerId: string;
  spokenLine: (w1: string, w2: string) => string;
  bullets: (w1: string, w2: string) => string[];
  curveball: string;
  seconds: number;
}

const SCENARIO_CONFIG: Record<
  MeetingScenarioId,
  { label: string; desc: string; introSpeakerId: string; introLine: string; rounds: ScenarioRound[] }
> = {
  standup: {
    label: 'Office Team Call',
    desc: 'Manager & team wait while you give a long unscripted work update + follow-ups.',
    introSpeakerId: 'p4',
    introLine: 'Morning everyone. My API changes are done and tested. Passing to you next.',
    rounds: [
      {
        speakerId: 'p1',
        spokenLine: (w1, w2) =>
          `Hey, can you walk us through your full update? Cover what you finished, what is still pending around ${w1}, and include ${w2}.`,
        bullets: (w1, w2) => [
          'Say what you finished yesterday in 2–3 sentences',
          `Explain what is pending around "${w1}"`,
          `Mention "${w2}" and today’s main goal`,
        ],
        curveball: 'Priya: Quick check — also mention when this will be ready!',
        seconds: 45,
      },
      {
        speakerId: 'p2',
        spokenLine: (w1) =>
          `Thanks! Sorry, your audio cut out slightly—could you repeat the part about ${w1} and tell us why it took extra time?`,
        bullets: (w1) => [
          `Repeat the key point using "${w1}" calmly (do not rush!)`,
          'Give 1–2 sentences explaining why it took extra time',
        ],
        curveball: 'Vikram: Take your time—just give us the clear reason.',
        seconds: 35,
      },
      {
        speakerId: 'p3',
        spokenLine: () =>
          'Got it, that makes sense. Before we wrap up, is there any help or decision you need from us today?',
        bullets: () => [
          'State clearly what help you need (or confirm you are good to go)',
          'Keep your jaw loose and finish calmly',
        ],
        curveball: 'Aarav: Also let us know if we should sync after lunch.',
        seconds: 25,
      },
    ],
  },
  client_call: {
    label: 'Client / Stakeholder Call',
    desc: 'Explain a plan to a client who asks sudden follow-up questions.',
    introSpeakerId: 'p1',
    introLine: 'Thanks for joining Sarah. Let me hand over to walk through the details.',
    rounds: [
      {
        speakerId: 'p3',
        spokenLine: (w1, w2) =>
          `Hi! Can you introduce yourself and explain how you are handling ${w1} and ${w2} this week?`,
        bullets: (w1, w2) => [
          'Introduce yourself slowly without rushing',
          `Explain the current status of "${w1}"`,
          `Share the next step for "${w2}"`,
        ],
        curveball: 'Sarah: Could you explain that in simpler steps for our team?',
        seconds: 45,
      },
      {
        speakerId: 'p3',
        spokenLine: (w1) =>
          `Interesting—wait, what happens if ${w1} runs into a delay? Walk me through your backup plan.`,
        bullets: (w1) => [
          `Start smoothly into "${w1}" using a breath bridge`,
          'Give a 2–3 sentence backup plan off the top of your head',
        ],
        curveball: 'Vikram: Keep breathing out slowly—you are doing great.',
        seconds: 35,
      },
      {
        speakerId: 'p1',
        spokenLine: () => 'Great, can you summarize the final takeaway in two sentences?',
        bullets: () => ['Give a clean 2-sentence wrap-up without rushing the last word'],
        curveball: 'Sarah: Thank you, sounds clear!',
        seconds: 25,
      },
    ],
  },
  interview: {
    label: 'Job / Panel Interview',
    desc: 'Answer multi-part interview questions on the spot with eyes watching.',
    introSpeakerId: 'p2',
    introLine: 'Welcome! We are glad you could join today. Vikram will start with the first question.',
    rounds: [
      {
        speakerId: 'p1',
        spokenLine: (w1) =>
          `Tell us about yourself, a recent project you worked on, and how you handled ${w1}.`,
        bullets: (w1) => [
          'Say your name & role clearly',
          'Describe one real project in 3–4 sentences',
          `Naturally include "${w1}" in your story`,
        ],
        curveball: 'Priya: Give us one specific example of a problem you solved!',
        seconds: 50,
      },
      {
        speakerId: 'p2',
        spokenLine: (w1, w2) =>
          `Nice example. If you had to redo ${w1} or explain ${w2} to a new teammate, what would you change?`,
        bullets: (w1, w2) => [
          `Mention "${w1}" or "${w2}" without swapping the word`,
          'Explain your thinking step-by-step',
        ],
        curveball: 'Aarav: Keep it focused on what you learned.',
        seconds: 35,
      },
      {
        speakerId: 'p4',
        spokenLine: () => 'Last question: why are you excited about this role, and do you have any questions for us?',
        bullets: () => ['Share 2 honest sentences and ask one quick question back'],
        curveball: 'Vikram: Thanks for sharing!',
        seconds: 30,
      },
    ],
  },
  phone_order: {
    label: 'Live Phone / Counter Call',
    desc: 'Fast back-and-forth call with room noise and "Sorry, say that again?" tests.',
    introSpeakerId: 'p3',
    introLine: 'Hello! Thanks for calling—how can I help you today?',
    rounds: [
      {
        speakerId: 'p3',
        spokenLine: (w1) =>
          `Sure, I can check that for you. Can you give me your name, what you need for ${w1}, and your preferred time?`,
        bullets: (w1) => [
          'Say your name clearly',
          `Ask for "${w1}" in a full sentence`,
          'Add your preferred time or extra detail',
        ],
        curveball: 'Caller: Sorry, it is noisy here—could you say that word one more time?',
        seconds: 35,
      },
      {
        speakerId: 'p3',
        spokenLine: (w1, w2) =>
          `Got it! Did you say ${w1}, or did you also want ${w2} included? Please confirm clearly.`,
        bullets: (w1, w2) => [
          `Confirm "${w1}" and "${w2}" without rushing`,
          'Say thank you and close the call calmly',
        ],
        curveball: 'Caller: Perfect, repeating it back helped—thank you!',
        seconds: 30,
      },
    ],
  },
};

export const LiveMeetingSim: React.FC<LiveMeetingSimProps> = ({
  words,
  onSaveSession,
}) => {
  const [subMode, setSubMode] = useState<SubMode>('video_meeting');

  // Setup & toggles
  const [scenarioId, setScenarioId] = useState<MeetingScenarioId>('standup');
  const [selectedWordIds, setSelectedWordIds] = useState<string[]>(() =>
    words.slice(0, 2).map((w) => w.id)
  );
  const [spokenVoicesOn, setSpokenVoicesOn] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [cafeNoiseOn, setCafeNoiseOn] = useState(false);
  const [curveballsOn, setCurveballsOn] = useState(true);
  const [cameraNote, setCameraNote] = useState<string | null>(null);

  // Live meeting state
  const [phase, setPhase] = useState<MeetingPhase>('setup');
  const [roundIdx, setRoundIdx] = useState(0);
  const [activeSpeakerId, setActiveSpeakerId] = useState<string | null>(null);
  const [turnSecondsLeft, setTurnSecondsLeft] = useState(45);
  const [totalSeconds, setTotalSeconds] = useState(0);
  const [chatLog, setChatLog] = useState<{ sender: string; text: string; isCurveball?: boolean }[]>([]);
  const [curveballFiredForRound, setCurveballFiredForRound] = useState(false);
  const [liveRms, setLiveRms] = useState(0);
  const [spokenTranscript, setSpokenTranscript] = useState('');
  const [usedWordTexts, setUsedWordTexts] = useState<string[]>([]);
  const [timelineEvents, setTimelineEvents] = useState<TimelineEvent[]>([]);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [recordedDurationMs, setRecordedDurationMs] = useState(0);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  // Corner helper breathing & quick check-in
  const [helperBreathTick, setHelperBreathTick] = useState(0);
  const [helperSaved, setHelperSaved] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const videoStreamRef = useRef<MediaStream | null>(null);
  const monitorRef = useRef<MicMonitor | null>(null);
  const speechTagRef = useRef<SpeechTagListener | null>(null);
  const cafeRef = useRef<CafeNoiseEngine | null>(null);
  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const startTimeRef = useRef<number>(0);
  const latestSpokenWordRef = useRef<string>('');
  const roundTimerRef = useRef<number | null>(null);

  const scenario = SCENARIO_CONFIG[scenarioId];
  const targetWords = useMemo(() => {
    const picked = words.filter((w) => selectedWordIds.includes(w.id));
    return picked.length > 0 ? picked : words.slice(0, 2);
  }, [words, selectedWordIds]);

  const w1 = targetWords[0]?.word || 'Discussion';
  const w2 = targetWords[1]?.word || targetWords[0]?.word || 'Parivesh';

  const stopWebcam = useCallback(() => {
    if (videoStreamRef.current) {
      videoStreamRef.current.getTracks().forEach((t) => t.stop());
      videoStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const cleanupAllMedia = useCallback(async () => {
    stopSpeaking();
    cafeRef.current?.stop();
    speechTagRef.current?.stop();
    speechTagRef.current = null;
    stopWebcam();
    if (monitorRef.current) {
      await monitorRef.current.stop();
      monitorRef.current = null;
    }
  }, [stopWebcam]);

  useEffect(() => {
    return () => {
      void cleanupAllMedia();
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [cleanupAllMedia, audioUrl]);

  // Attach webcam stream when cameraOn toggles
  useEffect(() => {
    if (!cameraOn || phase === 'setup' || phase === 'review') {
      stopWebcam();
      return;
    }
    let cancelled = false;
    navigator.mediaDevices
      ?.getUserMedia({ video: true, audio: false })
      .then((stream) => {
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        videoStreamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraNote(null);
      })
      .catch(() => {
        setCameraNote('Camera unavailable — continuing with avatar tile.');
        setCameraOn(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cameraOn, phase, stopWebcam]);

  // Corner helper slow breathing timer (4s in, 6s out)
  useEffect(() => {
    if (subMode !== 'corner_helper') return;
    const id = window.setInterval(() => {
      setHelperBreathTick((t) => (t + 1) % 10);
    }, 1000);
    return () => window.clearInterval(id);
  }, [subMode]);

  // Café ambience noise toggle
  useEffect(() => {
    if (!cafeRef.current) cafeRef.current = new CafeNoiseEngine();
    if (cafeNoiseOn && (phase === 'waiting_turn' || phase === 'user_turn' || phase === 'ai_replying')) {
      cafeRef.current.start(0.055);
    } else {
      cafeRef.current.stop();
    }
  }, [cafeNoiseOn, phase]);

  // Total call duration timer
  useEffect(() => {
    if (phase !== 'waiting_turn' && phase !== 'user_turn' && phase !== 'ai_replying') return;
    const id = window.setInterval(() => setTotalSeconds((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  const handleMicSample = useCallback((sample: OnsetSample) => {
    setLiveRms(sample.rms);
    if (sample.isHardHit) {
      setTimelineEvents((prev) => [
        ...prev,
        {
          id: `m-hp-${Date.now()}-${Math.random()}`,
          type: 'hard_push',
          offsetMs: sample.offsetMs,
          associatedWord: latestSpokenWordRef.current || undefined,
        },
      ]);
    }
    if (sample.freezeDetected) {
      setTimelineEvents((prev) => [
        ...prev,
        {
          id: `m-fr-${Date.now()}-${Math.random()}`,
          type: 'freeze',
          offsetMs: sample.freezeDetected!.offsetMs,
          durationMs: sample.freezeDetected!.durationMs,
          associatedWord: latestSpokenWordRef.current || undefined,
        },
      ]);
    }
  }, []);

  const speakRoundPrompt = useCallback(
    (idx: number) => {
      const round = scenario.rounds[idx];
      if (!round) return;
      const speaker = PARTICIPANTS.find((p) => p.id === round.speakerId) || PARTICIPANTS[0];
      const line = round.spokenLine(w1, w2);

      setPhase('ai_replying');
      setActiveSpeakerId(speaker.id);
      setCurveballFiredForRound(false);
      setChatLog((prev) => [...prev, { sender: speaker.name, text: line }]);

      const enterUserTurn = () => {
        setActiveSpeakerId('you');
        setTurnSecondsLeft(round.seconds);
        setPhase('user_turn');
      };

      if (spokenVoicesOn && isSpeechSynthesisSupported()) {
        speakAsParticipant(line, { pitch: speaker.pitch, onEnd: enterUserTurn });
      } else {
        window.setTimeout(enterUserTurn, 2200);
      }
    },
    [scenario.rounds, spokenVoicesOn, w1, w2]
  );

  // User turn countdown & mid-sentence curveball injection
  useEffect(() => {
    if (phase !== 'user_turn') return;
    const round = scenario.rounds[roundIdx];
    if (!round) return;

    const id = window.setInterval(() => {
      setTurnSecondsLeft((s) => {
        if (s <= 1) {
          window.clearInterval(id);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    roundTimerRef.current = id;

    return () => window.clearInterval(id);
  }, [phase, roundIdx, scenario.rounds]);

  // Trigger mid-answer curveball ~12s into turn
  useEffect(() => {
    if (phase !== 'user_turn' || !curveballsOn || curveballFiredForRound) return;
    const round = scenario.rounds[roundIdx];
    if (!round) return;
    const triggerAt = Math.max(10, round.seconds - 12);
    if (turnSecondsLeft <= triggerAt) {
      setCurveballFiredForRound(true);
      playCueChime('inhale');
      setChatLog((prev) => [
        ...prev,
        { sender: 'Ping', text: round.curveball, isCurveball: true },
      ]);
    }
  }, [phase, curveballsOn, curveballFiredForRound, turnSecondsLeft, roundIdx, scenario.rounds]);

  const endMeetingAndReview = useCallback(async () => {
    stopSpeaking();
    cafeRef.current?.stop();
    speechTagRef.current?.stop();
    speechTagRef.current = null;
    stopWebcam();
    setActiveSpeakerId(null);

    if (monitorRef.current) {
      const duration = startTimeRef.current > 0 ? Date.now() - startTimeRef.current : totalSeconds * 1000;
      setRecordedDurationMs(Math.max(1000, duration));
      const blob = await monitorRef.current.stop();
      monitorRef.current = null;
      if (blob) {
        setPendingBlob(blob);
        setAudioUrl(URL.createObjectURL(blob));
      }
    }
    setPhase('review');
  }, [stopWebcam, totalSeconds]);

  const startMeeting = async () => {
    setSavedMsg(null);
    setChatLog([]);
    setTimelineEvents([]);
    setSpokenTranscript('');
    setUsedWordTexts([]);
    setPendingBlob(null);
    if (audioUrl) {
      URL.revokeObjectURL(audioUrl);
      setAudioUrl(null);
    }
    setTotalSeconds(0);
    setRoundIdx(0);
    setPhase('waiting_turn');

    try {
      const monitor = new MicMonitor();
      await monitor.start(handleMicSample, true);
      monitorRef.current = monitor;
      startTimeRef.current = Date.now();
    } catch {
      // Allow running call simulation even if mic is denied
    }

    if (isSpeechRecognitionSupported()) {
      const stt = new SpeechTagListener();
      stt.start((fullText, latestWord) => {
        setSpokenTranscript(fullText);
        if (latestWord) latestSpokenWordRef.current = latestWord;
        const lower = fullText.toLowerCase();
        targetWords.forEach((tw) => {
          if (lower.includes(tw.word.toLowerCase())) {
            setUsedWordTexts((prev) =>
              prev.includes(tw.word) ? prev : [...prev, tw.word]
            );
          }
        });
      });
      speechTagRef.current = stt;
    }

    const introSpeaker =
      PARTICIPANTS.find((p) => p.id === scenario.introSpeakerId) || PARTICIPANTS[3];
    setActiveSpeakerId(introSpeaker.id);
    setChatLog([{ sender: introSpeaker.name, text: scenario.introLine }]);

    if (spokenVoicesOn && isSpeechSynthesisSupported()) {
      speakAsParticipant(scenario.introLine, {
        pitch: introSpeaker.pitch,
        onEnd: () => speakRoundPrompt(0),
      });
    } else {
      window.setTimeout(() => speakRoundPrompt(0), 2200);
    }
  };

  const handlePassTurn = () => {
    if (roundIdx + 1 < scenario.rounds.length) {
      const nextIdx = roundIdx + 1;
      setRoundIdx(nextIdx);
      speakRoundPrompt(nextIdx);
    } else {
      void endMeetingAndReview();
    }
  };

  const handleSaveMeetingLog = async () => {
    const id = `meet-${Date.now()}`;
    let audioRecordId: string | undefined;
    if (pendingBlob) {
      audioRecordId = `rec-${id}`;
      await saveAudioRecording(audioRecordId, pendingBlob);
    }

    const freezeCount = timelineEvents.filter((e) => e.type === 'freeze').length;
    const base: Omit<PracticeSession, 'braveryScore'> = {
      id,
      timestamp: Date.now(),
      durationSeconds: Math.max(15, totalSeconds),
      drillType: 'pressure_sim',
      wordAttempts: targetWords.map((w) => ({
        wordId: w.id,
        wordText: w.word,
        facedWithoutSubstitution: usedWordTexts.includes(w.word) || usedWordTexts.length === 0,
        blockOccurred: freezeCount > 0,
        usedPullOutRelease: false,
        tensionRating: 3,
      })),
      audioRecordId,
      selfAssessedEase: 4,
      notes: `Live Meeting Sim (${scenario.label}) — ${scenario.rounds.length} unscripted rounds.`,
    };
    onSaveSession({ ...base, braveryScore: calculateBraveryScore(base) });
    setSavedMsg('Saved to My Progress!');
  };

  const seekAndPlay = (offsetMs: number) => {
    if (!audioElRef.current) return;
    audioElRef.current.currentTime = Math.max(0, (offsetMs - 650) / 1000);
    void audioElRef.current.play();
  };

  const currentRound = scenario.rounds[roundIdx] || scenario.rounds[0];
  const timelineTotalMs = Math.max(1000, recordedDurationMs || totalSeconds * 1000);

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
      {/* Header + Sub-mode Switch */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-100">
            Live Meeting Simulator & Real-Call Helper
          </h2>
          <p className="text-xs text-slate-400">
            Train speaking long, unscripted answers in front of people—with real spoken questions and
            surprise follow-ups.
          </p>
        </div>

        <div className="flex rounded-xl border border-slate-800 bg-slate-950 p-1">
          <button
            type="button"
            onClick={() => setSubMode('video_meeting')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              subMode === 'video_meeting'
                ? 'bg-calm-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Mock Video Meeting
          </button>
          <button
            type="button"
            onClick={() => setSubMode('corner_helper')}
            className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
              subMode === 'corner_helper'
                ? 'bg-calm-500 text-slate-950'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Real Call Corner Helper
          </button>
        </div>
      </div>

      {/* MODE 1: MOCK VIDEO MEETING */}
      {subMode === 'video_meeting' && (
        <div className="mt-5 space-y-5">
          {/* Setup Controls */}
          {phase === 'setup' && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950/70 p-5">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                {(Object.keys(SCENARIO_CONFIG) as MeetingScenarioId[]).map((id) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setScenarioId(id)}
                    className={`rounded-xl border p-3 text-left text-xs transition ${
                      scenarioId === id
                        ? 'border-calm-400 bg-calm-500/15 text-slate-100'
                        : 'border-slate-800 bg-slate-900 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <div className="font-semibold">{SCENARIO_CONFIG[id].label}</div>
                    <p className="mt-1 text-[11px] text-slate-400">{SCENARIO_CONFIG[id].desc}</p>
                  </button>
                ))}
              </div>

              {/* Pick Must-Use Hard Words */}
              <div>
                <div className="text-xs font-medium text-slate-300">
                  Pick 1–3 hard words you MUST include naturally in your answers:
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {words.map((w) => {
                    const active = selectedWordIds.includes(w.id);
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => {
                          setSelectedWordIds((prev) =>
                            prev.includes(w.id)
                              ? prev.filter((x) => x !== w.id)
                              : prev.length < 3
                              ? [...prev, w.id]
                              : [...prev.slice(1), w.id]
                          );
                        }}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                          active
                            ? 'border-calm-400 bg-calm-500/20 text-calm-200'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {active ? '✓ ' : '+ '}
                        {w.word}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Realism Toggles */}
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSpokenVoicesOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    spokenVoicesOn
                      ? 'border-calm-400 bg-calm-500/15 text-calm-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {spokenVoicesOn ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                  Spoken Voices: {spokenVoicesOn ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => setCameraOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    cameraOn
                      ? 'border-sky-400 bg-sky-500/15 text-sky-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  {cameraOn ? <Video className="h-3.5 w-3.5" /> : <VideoOff className="h-3.5 w-3.5" />}
                  My Camera: {cameraOn ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => setCafeNoiseOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    cafeNoiseOn
                      ? 'border-amber-400 bg-amber-500/15 text-amber-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  <Radio className="h-3.5 w-3.5" />
                  Room Noise: {cafeNoiseOn ? 'ON' : 'OFF'}
                </button>

                <button
                  type="button"
                  onClick={() => setCurveballsOn((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium ${
                    curveballsOn
                      ? 'border-rose-400 bg-rose-500/15 text-rose-200'
                      : 'border-slate-700 bg-slate-900 text-slate-400'
                  }`}
                >
                  <AlertCircle className="h-3.5 w-3.5" />
                  Surprise Interruptions: {curveballsOn ? 'ON' : 'OFF'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => void startMeeting()}
                className="inline-flex items-center gap-2 rounded-xl bg-calm-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-calm-400"
              >
                <Play className="h-4 w-4" /> Join Live Mock Meeting
              </button>
            </div>
          )}

          {/* LIVE CALL STAGE */}
          {(phase === 'waiting_turn' || phase === 'user_turn' || phase === 'ai_replying') && (
            <div className="space-y-4 rounded-2xl border border-slate-800 bg-slate-950 p-4 sm:p-5">
              {/* Top Call Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/20 px-2.5 py-1 font-semibold text-rose-300">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
                    LIVE CALL • Round {roundIdx + 1} of {scenario.rounds.length}
                  </span>
                  <span className="font-mono text-slate-400">
                    {Math.floor(totalSeconds / 60)}:{String(totalSeconds % 60).padStart(2, '0')}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => void endMeetingAndReview()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-500 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-rose-400"
                >
                  <PhoneOff className="h-3.5 w-3.5" /> End Call & Review
                </button>
              </div>

              {cameraNote && (
                <div className="text-[11px] text-amber-300">{cameraNote}</div>
              )}

              {/* Video Call Grid + Chat */}
              <div className="grid gap-4 lg:grid-cols-3">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:col-span-2">
                  {PARTICIPANTS.map((p) => {
                    const speaking = activeSpeakerId === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`relative flex flex-col items-center justify-center rounded-2xl border p-4 transition ${
                          speaking
                            ? 'border-calm-400 bg-slate-900 ring-2 ring-calm-400/30'
                            : 'border-slate-800 bg-slate-900/60'
                        }`}
                      >
                        <div
                          className={`flex h-12 w-12 items-center justify-center rounded-full text-sm font-bold ${p.color}`}
                        >
                          {p.initials}
                        </div>
                        <div className="mt-2 text-xs font-semibold text-slate-100">{p.name}</div>
                        <div className="text-[10px] text-slate-400">{p.role}</div>
                        <div className="mt-1.5 text-[10px] font-medium">
                          {speaking ? (
                            <span className="text-calm-300">Speaking aloud...</span>
                          ) : phase === 'user_turn' ? (
                            <span className="text-slate-400">Listening to you</span>
                          ) : (
                            <span className="text-slate-500">On call</span>
                          )}
                        </div>
                      </div>
                    );
                  })}

                  {/* YOUR CAMERA / UNMUTED TILE */}
                  <div
                    className={`relative flex flex-col items-center justify-center overflow-hidden rounded-2xl border p-3 transition sm:col-span-2 ${
                      phase === 'user_turn'
                        ? 'border-emerald-400 bg-slate-900 ring-2 ring-emerald-400/30'
                        : 'border-slate-800 bg-slate-900/60'
                    }`}
                  >
                    {cameraOn ? (
                      <video
                        ref={videoRef}
                        autoPlay
                        muted
                        playsInline
                        className="h-28 w-full rounded-xl object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-12 w-12 items-center justify-center rounded-full border-2 border-emerald-400 bg-emerald-500/20 text-xs font-bold text-emerald-200 transition-transform"
                        style={{ transform: `scale(${1 + liveRms * 0.28})` }}
                      >
                        YOU
                      </div>
                    )}
                    <div className="mt-2 flex items-center gap-2 text-xs">
                      {phase === 'user_turn' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-2.5 py-0.5 font-semibold text-emerald-300">
                          <Mic className="h-3 w-3" /> UNMUTED • YOUR TURN ({turnSecondsLeft}s)
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-slate-400">
                          <MicOff className="h-3 w-3" /> Listen & wait for your turn...
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Meeting Chat Strip */}
                <div className="flex flex-col rounded-2xl border border-slate-800 bg-slate-900/60 p-3.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-300">
                    <MessageSquare className="h-3.5 w-3.5 text-calm-400" />
                    Live Meeting Chat
                  </div>
                  <div className="mt-2.5 flex-1 space-y-2 overflow-y-auto max-h-56 text-xs">
                    {chatLog.map((item, idx) => (
                      <div
                        key={idx}
                        className={`rounded-xl p-2.5 ${
                          item.isCurveball
                            ? 'border border-amber-500/40 bg-amber-500/10 text-amber-200'
                            : 'bg-slate-950/80 text-slate-200'
                        }`}
                      >
                        <div className="text-[10px] font-bold uppercase text-slate-400">
                          {item.sender}
                        </div>
                        <div className="mt-0.5">{item.text}</div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Unscripted Answer Bullets (No Script to Read!) */}
              <div className="rounded-2xl border border-calm-500/30 bg-slate-900/80 p-4">
                {phase === 'user_turn' ? (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold uppercase tracking-wide text-emerald-300">
                        Speak naturally in your own words (no script!):
                      </span>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] text-slate-400">Must-use words:</span>
                        {targetWords.map((tw) => {
                          const used = usedWordTexts.includes(tw.word);
                          return (
                            <button
                              key={tw.id}
                              type="button"
                              onClick={() =>
                                setUsedWordTexts((prev) =>
                                  prev.includes(tw.word) ? prev : [...prev, tw.word]
                                )
                              }
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                                used
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-slate-800 text-amber-300'
                              }`}
                            >
                              {used && <Check className="h-3 w-3" />}
                              {tw.word}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <ul className="space-y-1.5 text-sm text-slate-100">
                      {currentRound.bullets(w1, w2).map((b, i) => (
                        <li key={i} className="flex items-start gap-2">
                          <span className="mt-1 h-1.5 w-1.5 rounded-full bg-calm-400" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>

                    {spokenTranscript && (
                      <div className="rounded-xl bg-slate-950 px-3 py-2 text-xs text-slate-400">
                        <strong className="text-slate-300">Live heard:</strong> {spokenTranscript}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-slate-400">
                        Tip: Do not hurry. If a word locks, pause 1 beat, drop your shoulders, and keep going.
                      </span>
                      <button
                        type="button"
                        onClick={handlePassTurn}
                        className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                      >
                        {roundIdx + 1 < scenario.rounds.length
                          ? 'Done Answering → Next Question'
                          : 'Finish Meeting'}
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center gap-3 text-xs text-slate-300">
                    <Users className="h-4 w-4 text-calm-400" />
                    <span>
                      Teammate is speaking... Keep your jaw relaxed and breathe slowly while waiting
                      for your turn.
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* POST-MEETING REVIEW & FREEZE TIMELINE */}
          {phase === 'review' && (
            <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-slate-950/90 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                  <h3 className="text-base font-semibold text-slate-100">
                    Mock Meeting Complete ({totalSeconds}s)
                  </h3>
                </div>
                <div className="flex items-center gap-2">
                  {savedMsg && <span className="text-xs text-emerald-300">{savedMsg}</span>}
                  <button
                    type="button"
                    onClick={() => void handleSaveMeetingLog()}
                    className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
                  >
                    Save to My Progress
                  </button>
                  <button
                    type="button"
                    onClick={() => setPhase('setup')}
                    className="rounded-xl border border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                  >
                    New Call
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-amber-300">
                  Silent Freezes: {timelineEvents.filter((e) => e.type === 'freeze').length}
                </span>
                <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-rose-300">
                  Hard Pushes: {timelineEvents.filter((e) => e.type === 'hard_push').length}
                </span>
                <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-emerald-300">
                  Hard Words Said: {usedWordTexts.length > 0 ? usedWordTexts.join(', ') : 'Tap words in your notes'}
                </span>
              </div>

              {/* Clickable Freeze & Hard-Push Timeline */}
              <div className="rounded-xl border border-slate-800 bg-slate-900/70 p-4">
                <div className="text-xs font-semibold text-slate-200">
                  Where You Froze or Pushed Hard During the Meeting
                </div>
                <p className="mt-0.5 text-[11px] text-slate-400">
                  Tap any dot below to jump straight to that moment in your meeting recording.
                </p>
                <div className="relative mt-3 h-7 w-full rounded-full border border-slate-800 bg-slate-950">
                  {timelineEvents.map((ev) => {
                    const pct = Math.min(97, Math.max(2, (ev.offsetMs / timelineTotalMs) * 100));
                    const color =
                      ev.type === 'freeze'
                        ? 'bg-amber-400'
                        : 'bg-rose-400';
                    return (
                      <button
                        key={ev.id}
                        type="button"
                        title={`${ev.type} at ${(ev.offsetMs / 1000).toFixed(1)}s${
                          ev.associatedWord ? ` (${ev.associatedWord})` : ''
                        }`}
                        onClick={() => seekAndPlay(ev.offsetMs)}
                        style={{ left: `${pct}%` }}
                        className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full transition hover:scale-125 ${color}`}
                      />
                    );
                  })}
                  {timelineEvents.length === 0 && (
                    <div className="flex h-full items-center justify-center text-[11px] text-slate-500">
                      No sudden freezes or hard pushes detected!
                    </div>
                  )}
                </div>

                {audioUrl && (
                  <div className="mt-3 flex items-center gap-3">
                    <Volume2 className="h-4 w-4 text-calm-400" />
                    <audio ref={audioElRef} controls src={audioUrl} className="h-8 flex-1" />
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE 2: REAL MEETING CORNER HELPER */}
      {subMode === 'corner_helper' && (
        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-calm-500/30 bg-slate-950/80 p-5">
            <div className="flex items-center gap-2 text-sm font-semibold text-calm-300">
              <Wind className="h-4 w-4" />
              Keep This Open During Real Zoom / Teams Calls
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Watch this circle while waiting for your turn so your chest and shoulders stay loose.
            </p>

            <div className="mt-5 flex items-center gap-5">
              <div
                className={`flex h-20 w-20 items-center justify-center rounded-full border-2 transition-all duration-1000 ${
                  helperBreathTick < 4
                    ? 'scale-110 border-calm-400 bg-calm-500/20'
                    : 'scale-95 border-sky-400 bg-sky-500/10'
                }`}
              >
                <span className="font-mono text-sm font-bold text-slate-100">
                  {helperBreathTick < 4 ? `${4 - helperBreathTick}s` : `${10 - helperBreathTick}s`}
                </span>
              </div>
              <div>
                <div className="text-base font-semibold text-slate-100">
                  {helperBreathTick < 4 ? 'Breathe in gently...' : 'Long slow exhale...'}
                </div>
                <p className="mt-1 text-xs text-slate-400">
                  Drop your shoulders. Let your jaw hang loose before you unmute.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-950/80 p-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <Sparkles className="h-4 w-4 text-amber-400" />
                Your Quick Entry Bridges
              </div>
              {helperSaved && (
                <span className="text-xs font-medium text-emerald-300">Saved!</span>
              )}
            </div>
            <p className="mt-1 text-xs text-slate-400">
              Glance at one of these right before saying your hard word in a live call:
            </p>

            <div className="mt-3 space-y-2">
              {words.slice(0, 3).map((w) => {
                const bridge = generateContinuationBridges(w.word, w.contexts)[0];
                return (
                  <div
                    key={w.id}
                    className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 px-3.5 py-2.5 text-xs"
                  >
                    <span className="font-semibold text-slate-100">{w.word}</span>
                    <span className="text-calm-300">
                      {bridge ? `${bridge.leadIn} ➔ ${bridge.target}` : w.word}
                    </span>
                  </div>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => {
                const topWord = words[0];
                onSaveSession({
                  id: `corner-${Date.now()}`,
                  timestamp: Date.now(),
                  durationSeconds: 30,
                  drillType: 'pre_call_rescue',
                  wordAttempts: topWord
                    ? [
                        {
                          wordId: topWord.id,
                          wordText: topWord.word,
                          facedWithoutSubstitution: true,
                          blockOccurred: false,
                          usedPullOutRelease: false,
                          tensionRating: 3,
                        },
                      ]
                    : [],
                  selfAssessedEase: 4,
                  braveryScore: 90,
                  notes: 'Spoke during live call using Corner Helper',
                });
                setHelperSaved(true);
                window.setTimeout(() => setHelperSaved(false), 2500);
              }}
              className="mt-4 w-full rounded-xl bg-emerald-500/20 py-2 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/30"
            >
              Just Spoke in a Real Call — Save Win
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
