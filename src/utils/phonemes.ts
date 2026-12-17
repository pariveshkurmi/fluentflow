import { FearedWord, PhonemeCategory, TensionZone } from '../types/fluentflow';

export const PHONEME_LABELS: Record<
  PhonemeCategory,
  { label: string; plainLabel: string; hint: string; tip: string }
> = {
  plosive: {
    label: 'Lip or tongue stop (/p, b, t, d, k, g/)',
    plainLabel: 'Lip or tongue stop sound',
    hint: 'Your lips or tongue close for a moment to start the sound.',
    tip: 'Touch very lightly—never press hard. Keep air moving from the word before.',
  },
  vowel: {
    label: 'Open voice start (/a, e, i, o, u/)',
    plainLabel: 'Open throat start',
    hint: 'Your voice starts straight from your throat, which can squeeze shut when nervous.',
    tip: 'Let a tiny quiet breath out first, then start your voice softly.',
  },
  sibilant: {
    label: 'Air sound (/s, z, f, v, sh, th/)',
    plainLabel: 'Air-flow sound (s, f, sh)',
    hint: 'Air keeps moving out, which can sometimes feel stretched or tight.',
    tip: 'Keep air moving forward smoothly and keep your jaw loose.',
  },
  nasal_liquid: {
    label: 'Soft hum or glide (/m, n, l, r/)',
    plainLabel: 'Soft hum or glide (m, n, l, r)',
    hint: 'A gentle humming sound that flows easily when relaxed.',
    tip: 'Start with a soft hum and slide smoothly into the rest of the word.',
  },
  affricate: {
    label: 'Soft pop (/ch, j/)',
    plainLabel: 'Soft tongue pop (ch, j)',
    hint: 'Your tongue touches softly and lets out a small puff of air.',
    tip: 'Touch your tongue very lightly and move straight into the next sound.',
  },
  cluster: {
    label: 'Two sounds together (/st, pr, tr, bl, kr/)',
    plainLabel: 'Two letters together (pr, st, tr)',
    hint: 'Two starting sounds sit back-to-back at the front of the word.',
    tip: 'Blend the first letter softly into the second—do not squeeze the first letter.',
  },
  other: {
    label: 'Other starting sound',
    plainLabel: 'Other start sound',
    hint: 'A mixed or custom starting sound.',
    tip: 'Breathe out gently, drop your shoulders, and slide smoothly into the word.',
  },
};

export interface WordMechanicsInsight {
  phonemeCategory: PhonemeCategory;
  suggestedTensionZone: TensionZone;
  mouthActionTitle: string;
  plainExplanation: string;
  plainTip: string;
}

/**
 * Automatically classifies a word's initial sound into a PhonemeCategory.
 * Supports common English and Devanagari/Romanized Hindi word onsets.
 */
export function classifyPhoneme(rawWord: string): PhonemeCategory {
  const clean = rawWord.trim().toLowerCase().replace(/[^a-z\u0900-\u097f]/g, '');
  if (!clean) return 'other';

  const firstChar = clean[0];
  if (/[\u0915-\u0928\u092a-\u092d]/.test(firstChar)) {
    if (['\u091a', '\u091b', '\u091c', '\u091d'].includes(firstChar)) return 'affricate';
    if (['\u0919', '\u091e', '\u0923', '\u0928', '\u092e'].includes(firstChar)) return 'nasal_liquid';
    return 'plosive';
  }
  if (/[\u0905-\u0914]/.test(firstChar)) return 'vowel';
  if (/[\u0936-\u0938]/.test(firstChar)) return 'sibilant';
  if (/[\u092f-\u0935]/.test(firstChar)) return 'nasal_liquid';

  if (/^(ch|j|jh)/.test(clean)) return 'affricate';
  if (/^(sh|th|dh|ph|bh|kh|gh)/.test(clean)) {
    return /^(sh|th)/.test(clean) ? 'sibilant' : 'plosive';
  }
  if (/^(st|sp|sk|sc|sl|sm|sn|sw|pr|pl|tr|dr|cr|cl|br|bl|fr|fl|gr|gl|kr|kl|str|spr|scr)/.test(clean)) {
    return 'cluster';
  }

  if (/^[pbtdkgqc]/.test(clean)) return 'plosive';
  if (/^[aeiou]/.test(clean)) return 'vowel';
  if (/^[szfvxh]/.test(clean)) return 'sibilant';
  if (/^[mnlrwy]/.test(clean)) return 'nasal_liquid';

  return 'other';
}

/**
 * Explains in very simple everyday words what your mouth does on a word and how to say it easily.
 */
export function inferWordMechanics(rawWord: string): WordMechanicsInsight {
  const word = rawWord.trim();
  const clean = word.toLowerCase().replace(/[^a-z\u0900-\u097f]/g, '');
  const category = classifyPhoneme(word);
  const firstLetter = (word.trim()[0] || '').toUpperCase();

  if (/^(p|b|m|ph|bh|\u092a|\u092b|\u092c|\u092d|\u092e)/.test(clean)) {
    return {
      phonemeCategory: category,
      suggestedTensionZone: 'lips_tongue',
      mouthActionTitle: `Starts with "${firstLetter}" — Your lips press together`,
      plainExplanation:
        'To say this letter, your two lips close. When you hurry in a sentence, your lips press shut too hard and trap the air.',
      plainTip:
        'Barely touch your lips together—like a light kiss—and keep air moving from the word before.',
    };
  }

  if (/^(t|d|n|l|s|z|ch|j|th|dh|sh|\u0924|\u0925|\u0926|\u0927|\u0928|\u091f|\u0920|\u0921|\u0922|\u0932|\u0938|\u0936)/.test(clean)) {
    return {
      phonemeCategory: category,
      suggestedTensionZone: 'lips_tongue',
      mouthActionTitle: `Starts with "${firstLetter}" — Your tongue touches behind top teeth`,
      plainExplanation:
        'Your tongue tip touches the roof of your mouth behind your top teeth. When stressed, your tongue locks there and stops the air.',
      plainTip:
        'Let your tongue tap very lightly, relax your jaw, and slide straight into the next sound.',
    };
  }

  if (/^(k|g|c|q|h|a|e|i|o|u|\u0915|\u0916|\u0917|\u0918|\u0905-\u0914)/.test(clean)) {
    return {
      phonemeCategory: category,
      suggestedTensionZone: 'throat',
      mouthActionTitle: `Starts with "${firstLetter}" — Starts from your throat`,
      plainExplanation:
        'This sound starts back in your throat. When nervous, your throat squeezes shut before air can come out.',
      plainTip:
        'Let a tiny quiet sigh of air out first, then let your voice come out gently on that air.',
    };
  }

  return {
    phonemeCategory: category,
    suggestedTensionZone: 'throat',
    mouthActionTitle: firstLetter
      ? `Starts with "${firstLetter}" — ${PHONEME_LABELS[category].plainLabel}`
      : 'Everyday speaking flow',
    plainExplanation: PHONEME_LABELS[category].hint,
    plainTip: PHONEME_LABELS[category].tip,
  };
}

export interface ContinuationBridge {
  leadIn: string;
  target: string;
  fullPhrase: string;
  cue: string;
}

type WordRole = 'person_name' | 'event_talk' | 'process_work' | 'food_drink' | 'general';

const KNOWN_NAMES = new Set([
  'parivesh', 'pariv', 'aarav', 'rahul', 'rohan', 'amit', 'priya', 'ananya', 'neha',
  'maya', 'liam', 'john', 'sarah', 'david', 'raj', 'vikram', 'pooja', 'kiran', 'arjun',
]);

const EVENT_TALK_WORDS = new Set([
  'discussion', 'presentation', 'meeting', 'interview', 'call', 'session', 'chat',
  'update', 'demo', 'review', 'standup', 'talk', 'speech', 'intro', 'introduction',
]);

const PROCESS_WORK_WORDS = new Set([
  'disposal', 'delivery', 'payment', 'approval', 'testing', 'deployment', 'booking',
  'refund', 'transfer', 'login', 'setup', 'repair', 'cleaning', 'training', 'planning',
  'report', 'account', 'ticket', 'project', 'document', 'schedule', 'process', 'system',
]);

const FOOD_DRINK_WORDS = new Set([
  'coffee', 'tea', 'water', 'lunch', 'dinner', 'breakfast', 'pizza', 'burger',
  'sandwich', 'juice', 'milk', 'food', 'chai', 'latte', 'espresso', 'snack', 'meal',
]);

function inferWordRole(word: string, contexts: string[] = []): WordRole {
  const lower = word.trim().toLowerCase().replace(/[^a-z\u0900-\u097f]/g, '');
  if (!lower) return 'general';
  if (KNOWN_NAMES.has(lower)) return 'person_name';
  if (EVENT_TALK_WORDS.has(lower)) return 'event_talk';
  if (PROCESS_WORK_WORDS.has(lower)) return 'process_work';
  if (FOOD_DRINK_WORDS.has(lower)) return 'food_drink';

  // Common English noun endings for processes/actions (e.g. disposal, arrival, proposal, approval)
  if (/(tion|sion|ment|ance|ence|ness|al)$/.test(lower) && !contexts.includes('introductions')) {
    return 'process_work';
  }

  if (contexts.includes('introductions')) return 'person_name';
  if (contexts.includes('ordering_food')) return 'food_drink';
  return 'general';
}

const ROLE_SENTENCES: Record<WordRole, string[]> = {
  person_name: [
    'Hi everyone, my name is {word}, nice to meet you.',
    'I was just speaking with {word} a few minutes ago.',
    'Please let {word} know once the meeting starts.',
  ],
  event_talk: [
    'Let us have a quick {word} about this today.',
    'Are we ready to start the {word} now?',
    'Thank you all for joining this {word}.',
  ],
  process_work: [
    'We need to complete the {word} before today ends.',
    'Please double-check the {word} details on your screen.',
    'I am taking care of the {word} right now.',
  ],
  food_drink: [
    'Hi, could I please get some {word}?',
    'I would like to order {word}, thank you.',
    'Let us grab {word} right after this call.',
  ],
  general: [
    'We were just talking about {word} earlier today.',
    'I wanted to ask you about {word} when you have a minute.',
    'Could you share a quick update on {word}?',
  ],
};

const ROLE_BRIDGES: Record<WordRole, { leadIn: string; cue: string }[]> = {
  person_name: [
    { leadIn: 'my name izzz', cue: 'Stretch the "z" softly and do not stop before your name.' },
    { leadIn: 'speaking withhh', cue: 'Keep air moving softly straight into the name.' },
    { leadIn: 'please askkk', cue: 'Slide softly off "ask" with a very light mouth touch.' },
  ],
  event_talk: [
    { leadIn: 'have aaaa', cue: 'Float gently off "a" without squeezing the next sound.' },
    { leadIn: 'join theee', cue: 'Keep air moving on "the" and glide across the arrow.' },
    { leadIn: 'during ourrr', cue: 'Slide softly off "our" at 10% mouth pressure.' },
  ],
  process_work: [
    { leadIn: 'finish theee', cue: 'Keep air moving off "the" and touch lightly on the first letter.' },
    { leadIn: 'check thisss', cue: 'Keep a soft hiss on "s" and glide straight into the word.' },
    { leadIn: 'about theee', cue: 'Keep your jaw loose as you slide off "the".' },
  ],
  food_drink: [
    { leadIn: 'get someee', cue: 'Hum lightly on "m" so your air never stops.' },
    { leadIn: 'order someee', cue: 'Keep air moving gently straight into your order.' },
    { leadIn: 'have aaaa', cue: 'Stay loose on "a" and touch lightly on the first letter.' },
  ],
  general: [
    { leadIn: 'talking abouttt', cue: 'Keep air moving smoothly across the arrow.' },
    { leadIn: 'checking onnn', cue: 'Hum lightly on "n" and glide straight into the word.' },
    { leadIn: 'asking abouttt', cue: 'Softly release "t" and slide right into your word.' },
  ],
};

/**
 * Picks a natural, meaningful sentence for ANY word based on what kind of word it is.
 */
export function getNaturalSentenceForWord(
  targetWord: string,
  contexts: string[] = ['general'],
  variantIndex = 0
): string {
  const w = targetWord.trim();
  if (!w) return 'We were just talking about this earlier today.';
  const role = inferWordRole(w, contexts);
  const templates = ROLE_SENTENCES[role];
  const tpl = templates[Math.abs(variantIndex) % templates.length];
  return tpl.replace('{word}', w);
}

/**
 * Builds simple 2-3 word bridges for any word so you keep air moving from the word before.
 */
export function generateContinuationBridges(
  targetWord: string,
  contexts: string[] = ['general']
): ContinuationBridge[] {
  const w = targetWord.trim();
  if (!w) return [];

  const role = inferWordRole(w, contexts);
  const list = ROLE_BRIDGES[role];
  return list.map((b) => ({
    leadIn: b.leadIn,
    target: w,
    fullPhrase: `${b.leadIn.replace(/(.)\1{2,}$/, '$1')} ${w}`,
    cue: b.cue,
  }));
}

export function buildBridgeFromSentence(
  sentence: string,
  targetWord: string
): ContinuationBridge | null {
  const words = sentence.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0 || !targetWord.trim()) return null;

  const cleanTarget = targetWord.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, '');
  const idx = words.findIndex(
    (token) => token.toLowerCase().replace(/[^a-z0-9\u0900-\u097f]/g, '') === cleanTarget
  );

  if (idx <= 0) {
    return {
      leadIn: 'soooo',
      target: words[idx === 0 ? 0 : words.length - 1],
      fullPhrase: `so ${words[idx === 0 ? 0 : words.length - 1]}`,
      cue: 'Start with a soft "soooo" breath and slide straight into your word.',
    };
  }

  const prevStart = Math.max(0, idx - 2);
  const leadTokens = words.slice(prevStart, idx);
  const lastLead = leadTokens[leadTokens.length - 1];
  const lastChar = lastLead.slice(-1);
  const stretchedLead = /[a-zA-Z]/.test(lastChar) ? `${lastLead}${lastChar}${lastChar}` : lastLead;
  const leadIn = [...leadTokens.slice(0, -1), stretchedLead].join(' ');

  return {
    leadIn,
    target: words[idx],
    fullPhrase: `${leadTokens.join(' ')} ${words[idx]}`,
    cue: `Keep air moving softly out of "${lastLead}" and touch "${words[idx]}" very lightly.`,
  };
}

export function generateAdaptiveSentences(
  words: FearedWord[],
  count = 5
): { word: FearedWord; sentence: string; context: string }[] {
  if (words.length === 0) return [];
  const results: { word: FearedWord; sentence: string; context: string }[] = [];

  for (let i = 0; i < count; i++) {
    const word = words[i % words.length];
    const primaryContext = word.contexts[0] || 'general';
    results.push({
      word,
      context: primaryContext,
      sentence: getNaturalSentenceForWord(word.word, word.contexts, i),
    });
  }

  return results;
}

export function splitIntoSyllables(sentence: string): string[] {
  const tokens = sentence.trim().split(/\s+/);
  const syllables: string[] = [];

  for (const token of tokens) {
    const match = token.match(/^([^a-zA-Z]*)([a-zA-Z]+)([^a-zA-Z]*)$/);
    if (!match) {
      syllables.push(token);
      continue;
    }
    const [, prefix, core, suffix] = match;
    if (core.length <= 3) {
      syllables.push(token);
      continue;
    }
    const parts = core.match(/[^aeiouy]*[aeiouy]+(?:[^aeiouy](?![aeiouy]))*/gi);
    if (!parts || parts.length <= 1) {
      syllables.push(token);
      continue;
    }
    parts.forEach((part, idx) => {
      const p = idx === 0 ? prefix : '';
      const s = idx === parts.length - 1 ? suffix : '-';
      syllables.push(`${p}${part}${s}`);
    });
  }

  return syllables;
}
