import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  GitCommitHorizontal,
  Play,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  BlockType,
  DrillType,
  FearedWord,
  PhonemeCategory,
  WordLanguage,
} from '../types/fluentflow';
import {
  PHONEME_LABELS,
  generateAdaptiveSentences,
  getNaturalSentenceForWord,
  inferWordMechanics,
} from '../utils/phonemes';

interface WordBankViewProps {
  words: FearedWord[];
  onAddWord: (word: FearedWord) => void;
  onDeleteWord: (id: string) => void;
  onPracticeWord: (promptText: string, word: FearedWord, drill?: DrillType) => void;
}

const CONTEXT_OPTIONS = [
  { id: 'meetings', label: 'Meetings' },
  { id: 'introductions', label: 'Introductions / Saying My Name' },
  { id: 'ordering_food', label: 'Ordering Food' },
  { id: 'phone_calls', label: 'Phone Calls' },
  { id: 'general', label: 'Everyday Chat' },
];

const PLAIN_BLOCK_LABELS: Record<BlockType, string> = {
  silent_block: 'Voice freezes / stops completely',
  repetition: 'First sound repeats (p-p-word)',
  prolongation: 'First sound stretches (ssss-word)',
};

export const WordBankView: React.FC<WordBankViewProps> = ({
  words,
  onAddWord,
  onDeleteWord,
  onPracticeWord,
}) => {
  const [newWord, setNewWord] = useState('');
  const [showOptional, setShowOptional] = useState(false);
  const [language, setLanguage] = useState<WordLanguage>('en');
  const [blockFeel, setBlockFeel] = useState<BlockType | 'unsure'>('unsure');
  const [difficulty, setDifficulty] = useState<1 | 2 | 3 | 4 | 5>(3);
  const [context, setContext] = useState('meetings');
  const [filterCategory, setFilterCategory] = useState<PhonemeCategory | 'all'>('all');

  const liveInsight = useMemo(
    () => (newWord.trim() ? inferWordMechanics(newWord) : null),
    [newWord]
  );

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newWord.trim();
    if (!trimmed) return;

    const insight = inferWordMechanics(trimmed);
    const item: FearedWord = {
      id: `w-${Date.now()}`,
      word: trimmed,
      language,
      phonemeCategory: insight.phonemeCategory,
      commonBlockType: blockFeel === 'unsure' ? undefined : blockFeel,
      typicalTensionZone: insight.suggestedTensionZone,
      difficultyRating: difficulty,
      contexts: [context],
      createdAt: Date.now(),
    };
    onAddWord(item);
    setNewWord('');
    setBlockFeel('unsure');
  };

  const filteredWords = useMemo(() => {
    if (filterCategory === 'all') return words;
    return words.filter((w) => w.phonemeCategory === filterCategory);
  }, [words, filterCategory]);

  const adaptiveScripts = useMemo(() => generateAdaptiveSentences(words, 4), [words]);

  return (
    <div className="space-y-6">
      {/* Simple 1-Step Word Adder */}
      <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-6">
        <div className="flex items-center gap-2">
          <BookOpen className="h-5 w-5 text-calm-400" />
          <h2 className="text-lg font-semibold text-slate-100">
            Add Any Word You Get Stuck On
          </h2>
        </div>
        <p className="mt-1 text-xs text-slate-400">
          Just type your word below. The app automatically explains what your mouth does and how to
          say it easily.
        </p>

        <form onSubmit={handleAdd} className="mt-4 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={newWord}
              onChange={(e) => setNewWord(e.target.value)}
              placeholder="Type a word (example: Parivesh, Discussion, Coffee)"
              className="flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:border-calm-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!newWord.trim()}
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-calm-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-calm-400 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Add Word
            </button>
          </div>

          {/* Live Plain-English Auto-Detection Preview */}
          {liveInsight && (
            <div className="rounded-xl border border-calm-500/30 bg-calm-500/10 p-3.5 text-xs">
              <div className="font-semibold text-calm-300">
                What your mouth does: {liveInsight.mouthActionTitle}
              </div>
              <p className="mt-1 text-slate-300">{liveInsight.plainExplanation}</p>
              <p className="mt-1 font-medium text-emerald-300">
                Easy tip: {liveInsight.plainTip}
              </p>
            </div>
          )}

          {/* Optional Everyday Questions */}
          <div>
            <button
              type="button"
              onClick={() => setShowOptional((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-slate-200"
            >
              {showOptional ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
              Optional: Tell us where you say it & how it feels
            </button>

            {showOptional && (
              <div className="mt-3 grid gap-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4 sm:grid-cols-2 lg:grid-cols-4">
                <div>
                  <label className="block text-xs text-slate-400">
                    What happens when you try to say it?
                  </label>
                  <select
                    value={blockFeel}
                    onChange={(e) => setBlockFeel(e.target.value as BlockType | 'unsure')}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-calm-500 focus:outline-none"
                  >
                    <option value="unsure">Not sure — let the app figure it out</option>
                    <option value="silent_block">Voice completely stops / freezes</option>
                    <option value="repetition">First sound repeats (p-p-parivesh)</option>
                    <option value="prolongation">First sound stretches (ssssun)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400">Where do you say this?</label>
                  <select
                    value={context}
                    onChange={(e) => setContext(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-calm-500 focus:outline-none"
                  >
                    {CONTEXT_OPTIONS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400">Language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value as WordLanguage)}
                    className="mt-1 w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-xs text-slate-100 focus:border-calm-500 focus:outline-none"
                  >
                    <option value="en">English</option>
                    <option value="hi">Hindi / Romanized</option>
                    <option value="mixed">English + Hindi mixed</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs text-slate-400">
                    How hard does it feel? ({difficulty}/5)
                  </label>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    value={difficulty}
                    onChange={(e) => setDifficulty(Number(e.target.value) as 1 | 2 | 3 | 4 | 5)}
                    className="mt-3 w-full accent-calm-400"
                  />
                </div>
              </div>
            )}
          </div>
        </form>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Word List */}
        <section className="space-y-3 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-base font-semibold text-slate-100">
              Your Hard Words ({filteredWords.length})
            </h3>
            <div className="flex flex-wrap gap-1.5">
              <button
                onClick={() => setFilterCategory('all')}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  filterCategory === 'all'
                    ? 'bg-slate-100 text-slate-950'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                All
              </button>
              {(['plosive', 'vowel', 'sibilant', 'cluster', 'nasal_liquid'] as const).map((cat) => (
                <button
                  key={cat}
                  onClick={() => setFilterCategory(cat)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                    filterCategory === cat
                      ? 'bg-calm-500 text-slate-950'
                      : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                  }`}
                >
                  {PHONEME_LABELS[cat].plainLabel.split(' (')[0]}
                </button>
              ))}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {filteredWords.map((word) => {
              const insight = inferWordMechanics(word.word);
              return (
                <div
                  key={word.id}
                  className="flex flex-col justify-between rounded-2xl border border-slate-800 bg-slate-900/70 p-4"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-lg font-semibold text-slate-100">{word.word}</span>
                        <span className="ml-2 rounded bg-slate-800 px-1.5 py-0.5 text-[10px] uppercase text-slate-300">
                          {word.language}
                        </span>
                      </div>
                      <button
                        onClick={() => onDeleteWord(word.id)}
                        aria-label={`Remove ${word.word}`}
                        className="rounded-lg p-1 text-slate-500 hover:bg-slate-800 hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>

                    <p className="mt-1 text-xs font-medium text-calm-400">
                      {insight.mouthActionTitle}
                    </p>
                    <p className="mt-1.5 text-xs text-slate-400">{insight.plainTip}</p>

                    <div className="mt-3 flex flex-wrap gap-1.5 text-[11px]">
                      <span className="rounded-md bg-slate-950 px-2 py-0.5 text-slate-300">
                        Hardness {word.difficultyRating}/5
                      </span>
                      {word.commonBlockType && (
                        <span className="rounded-md bg-slate-950 px-2 py-0.5 text-slate-400">
                          {PLAIN_BLOCK_LABELS[word.commonBlockType]}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <button
                      onClick={() =>
                        onPracticeWord(
                          getNaturalSentenceForWord(word.word, word.contexts, 0),
                          word,
                          'continuation_flow'
                        )
                      }
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-calm-500/40 bg-calm-500/15 py-2 text-xs font-semibold text-calm-300 hover:bg-calm-500/25"
                    >
                      <GitCommitHorizontal className="h-3.5 w-3.5" /> Mid-Sentence
                    </button>
                    <button
                      onClick={() => onPracticeWord(word.word, word, 'easy_onset_visualizer')}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border border-slate-700 bg-slate-800/80 py-2 text-xs font-medium text-slate-200 hover:bg-slate-800"
                    >
                      <Play className="h-3.5 w-3.5" /> Word Practice
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Adaptive Sentence Generator */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/70 p-5">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            <h3 className="text-base font-semibold text-slate-100">
              Easy Practice Sentences
            </h3>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Practice saying your hard words inside normal sentences.
          </p>

          <div className="mt-4 space-y-3">
            {adaptiveScripts.length === 0 ? (
              <p className="text-xs text-slate-500">Add a word to see practice sentences.</p>
            ) : (
              adaptiveScripts.map((item, idx) => (
                <div
                  key={`${item.word.id}-${idx}`}
                  className="rounded-xl border border-slate-800 bg-slate-950/70 p-3.5"
                >
                  <div className="flex items-center justify-between text-[11px] uppercase tracking-wide text-slate-400">
                    <span>{item.context.replace('_', ' ')}</span>
                    <span className="text-calm-400">{item.word.word}</span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-200">{item.sentence}</p>
                  <button
                    onClick={() =>
                      onPracticeWord(item.sentence, item.word, 'continuation_flow')
                    }
                    className="mt-2.5 inline-flex items-center gap-1 text-xs font-medium text-calm-400 hover:text-calm-300"
                  >
                    <Play className="h-3 w-3" /> Practice in a Sentence →
                  </button>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
