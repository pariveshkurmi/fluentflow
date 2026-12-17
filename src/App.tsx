import React, { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  BookOpen,
  Compass,
  Gauge,
  Shield,
} from 'lucide-react';
import { TodayRescueView } from './components/TodayRescueView';
import { WordBankView } from './components/WordBankView';
import { LiveLabView } from './components/LiveLabView';
import { PressureSimView } from './components/PressureSimView';
import { InsightsView } from './components/InsightsView';
import {
  AppSettings,
  DrillType,
  FearLadderItem,
  FearedWord,
  PracticeSession,
} from './types/fluentflow';
import { inferWordMechanics } from './utils/phonemes';
import {
  deleteAudioRecording,
  loadLadder,
  loadSessions,
  loadSettings,
  loadWords,
  saveLadder,
  saveSessions,
  saveSettings,
  saveWords,
} from './utils/storage';

type TabId = 'today' | 'words' | 'lab' | 'pressure' | 'insights';

const TABS: { id: TabId; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'today', label: 'Quick Help', icon: Compass },
  { id: 'words', label: 'Hard Words', icon: BookOpen },
  { id: 'lab', label: 'Practice Lab', icon: Activity },
  { id: 'pressure', label: 'Real-Life Practice', icon: Gauge },
  { id: 'insights', label: 'My Progress', icon: BarChart3 },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>('today');
  const [words, setWords] = useState<FearedWord[]>(() => loadWords());
  const [sessions, setSessions] = useState<PracticeSession[]>(() => loadSessions());
  const [ladder, setLadder] = useState<FearLadderItem[]>(() => loadLadder());
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());

  // Cross-tab drill handoff
  const [labPrompt, setLabPrompt] = useState<string | undefined>(undefined);
  const [labWord, setLabWord] = useState<FearedWord | undefined>(undefined);
  const [labDrill, setLabDrill] = useState<DrillType | undefined>(undefined);

  useEffect(() => {
    saveWords(words);
  }, [words]);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    saveLadder(ladder);
  }, [ladder]);

  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  const handleStartLiveDrill = (promptText: string, word?: FearedWord, drill?: DrillType) => {
    setLabPrompt(promptText);
    setLabWord(word);
    setLabDrill(drill);
    setActiveTab('lab');
  };

  const handleQuickAddWord = (rawWord: string) => {
    const clean = rawWord.trim();
    if (!clean) return;
    const exists = words.some((w) => w.word.toLowerCase() === clean.toLowerCase());
    if (exists) return;
    const insight = inferWordMechanics(clean);
    const created: FearedWord = {
      id: `w-${Date.now()}`,
      word: clean,
      language: 'en',
      phonemeCategory: insight.phonemeCategory,
      typicalTensionZone: insight.suggestedTensionZone,
      difficultyRating: 3,
      contexts: ['general'],
      createdAt: Date.now(),
    };
    setWords((prev) => [created, ...prev]);
  };

  const handleDeleteSession = async (id: string) => {
    const target = sessions.find((s) => s.id === id);
    if (target?.audioRecordId) {
      await deleteAudioRecording(target.audioRecordId);
    }
    setSessions((prev) => prev.filter((s) => s.id !== id));
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Top Header */}
      <header className="sticky top-0 z-20 border-b border-slate-800/80 bg-slate-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-calm-500/20 text-calm-400">
              <Activity className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-bold tracking-tight text-slate-100">FluentFlow</h1>
                <span className="rounded-full border border-calm-500/30 bg-calm-500/10 px-2 py-0.5 text-[10px] font-semibold text-calm-300">
                  Daily Practice
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Simple voice practice, live mic help & real-life confidence
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <Shield className="h-3.5 w-3.5 text-emerald-400" />
            <span>Works offline • Your voice stays private on your device</span>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pb-2.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-calm-500 text-slate-950 font-semibold'
                    : 'text-slate-300 hover:bg-slate-900 hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4" />
                {tab.label}
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main className="mx-auto max-w-6xl px-4 py-6">
        {activeTab === 'today' && (
          <TodayRescueView
            words={words}
            sessions={sessions}
            settings={settings}
            onUpdateSettings={setSettings}
            onStartLiveDrill={handleStartLiveDrill}
          />
        )}

        {activeTab === 'words' && (
          <WordBankView
            words={words}
            onAddWord={(w) => setWords((prev) => [w, ...prev])}
            onDeleteWord={(id) => setWords((prev) => prev.filter((w) => w.id !== id))}
            onPracticeWord={handleStartLiveDrill}
          />
        )}

        {activeTab === 'lab' && (
          <LiveLabView
            words={words}
            initialPrompt={labPrompt}
            initialWord={labWord}
            initialDrill={labDrill}
            onQuickAddWord={handleQuickAddWord}
            onSaveSession={(s) => setSessions((prev) => [s, ...prev])}
          />
        )}

        {activeTab === 'pressure' && (
          <PressureSimView
            words={words}
            ladder={ladder}
            onUpdateLadder={setLadder}
            onSaveSession={(s) => setSessions((prev) => [s, ...prev])}
          />
        )}

        {activeTab === 'insights' && (
          <InsightsView
            words={words}
            sessions={sessions}
            onDeleteSession={(id) => void handleDeleteSession(id)}
          />
        )}
      </main>
    </div>
  );
}
