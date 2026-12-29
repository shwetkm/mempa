import { minutesLeftNow } from './minutesLeft';
import { useSyncExternalStore } from 'react';
import { isGoogleReader, signInAsGuest } from './googleAuth';
import { getChapterPages } from './chapterNav';
import type {
  GoalFit,
  AssistantMessage,
  AssistantScope,
  AssistantSourceGrounding,
  Book,
  ExternalCitation,
  Collection,
  CrossBookSpark,
  DerivedInsight,
  DerivedInsightKind,
  GraphNodeKind,
  HiddenAgentSignals,
  InlineNote,
  IntelligentQuestion,
  KnowledgeBrief,
  KnowledgeBriefSourceLink,
  LanguagePreferences,
  LivingThemeSynthesis,
  OntologyRelation,
  PersonalMemoryFacet,
  PrismRecallAnswers,
  ReaderBlock,
  ReaderType,
  ReadingGoal,
  ReadingMode,
  RecallSession,
  SarvamStatus,
  SarvamTelemetryEvent,
  StructuredMemoryItem,
  SupportedLanguageCode,
  ThemeEvolutionRelation,
  UserMemory,
  UserMemoryCategory,
  VoiceAgentToolCall,
  VoiceCompanionSurface,
  ReadingCommitment,
} from '../types/mempa';

type TelemetryListener = (event: SarvamTelemetryEvent) => void;

const listeners = new Set<TelemetryListener>();
let sessionApiKey = '';
let sessionTtsModel = 'bulbul:v4-flash';

export function setSessionSarvamConfig(opts: { apiKey?: string; ttsModel?: string }) {
  if (typeof opts.apiKey === 'string') sessionApiKey = opts.apiKey.trim();
  if (typeof opts.ttsModel === 'string' && opts.ttsModel.trim()) {
    sessionTtsModel = opts.ttsModel.trim();
  }
}

export function getSessionSarvamConfig() {
  return {
    hasSessionKey: Boolean(sessionApiKey),
    ttsModel: sessionTtsModel,
  };
}

export function subscribeTelemetry(listener: TelemetryListener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function reportSarvamTelemetry(event: Omit<SarvamTelemetryEvent, 'id' | 'timestamp'>) {
  emitTelemetry(event);
}

function emitTelemetry(event: Omit<SarvamTelemetryEvent, 'id' | 'timestamp'>) {
  const full: SarvamTelemetryEvent = {
    ...event,
    id: `tel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    timestamp: new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }),
  };
  listeners.forEach((fn) => fn(full));
}

/** The server's own words for each daily limit, so the screen can show them in the reader's language. */
const limitMessages = new Map<string, string>();
export const limitCodeOf = (message: string) => limitMessages.get(message) || null;

/** True once the server has refused for today, even if the device's own voice hid it. */
let isAtLimit = false;
const limitWatchers = new Set<() => void>();
const setAtLimit = (next: boolean) => {
  if (isAtLimit === next) return;
  isAtLimit = next;
  limitWatchers.forEach((fn) => fn());
};
const watchLimit = (fn: () => void) => {
  limitWatchers.add(fn);
  return () => void limitWatchers.delete(fn);
};
export const useIsAtLimit = () => useSyncExternalStore(watchLimit, () => isAtLimit);

async function callGateway<T>(path: string, body?: unknown, method: 'GET' | 'POST' = 'POST', isRetry = false): Promise<T> {
  const headers: Record<string, string> = {};
  if (method === 'POST') headers['Content-Type'] = 'application/json';
  if (sessionApiKey) headers['X-Sarvam-Api-Key'] = sessionApiKey;
  if (sessionTtsModel) headers['X-Sarvam-Tts-Model'] = sessionTtsModel;

  const cleanPath = path.replace(/^\/?api\/sarvam\//, '').replace(/^\/+/, '');
  const resp = await fetch(`/api/sarvam/${cleanPath}`, {
    method,
    headers,
    ...(method === 'POST' ? { body: JSON.stringify(body ?? {}) } : {}),
  });
  const data = await resp.json();
  // An older visit may not have a guest pass yet. Someone signed in with Google is never turned into a guest.
  if (resp.status === 401 && data?.code === 'signin' && !isRetry && !isGoogleReader()) {
    await signInAsGuest();
    return callGateway<T>(path, body, method, true);
  }
  if (resp.status === 429 && data?.code) {
    limitMessages.set(data.error, data.code);
    setAtLimit(true);
  } else if (resp.ok && data?.mode === 'live' && ['agent', 'recall', 'tts'].includes(cleanPath)) setAtLimit(false);
  if (!resp.ok) {
    throw new Error(data?.error || `Sarvam gateway returned HTTP ${resp.status}`);
  }
  return data as T;
}

export async function fetchSarvamStatus(): Promise<SarvamStatus> {
  return callGateway<SarvamStatus>('status', undefined, 'GET');
}

export async function scanBookPageWithVision(params: {
  fileBase64: string;
  filename: string;
  mimeType: string;
  language: string;
  contentType: 'mixed' | 'printed' | 'handwritten';
  isSampleDemo?: boolean;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    awaitingKey?: boolean;
    model: string;
    endpoint: string;
    latencyMs: number;
    title: string;
    detectedLanguage?: string;
    pageCount?: number;
    coverImage?: string;
    blocks: ReaderBlock[];
    marginNotes: Array<{ id: string; blockId?: string; text: string; source: 'handwritten-margin' }>;
    highlights: string[];
    note?: string;
  }>('vision', params);

  emitTelemetry({
    apiName: 'Sarvam Vision (Doc AI)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Parsed ${data.blocks.length} blocks & ${data.marginNotes.length} handwritten margin note(s)`,
    payloadPreview: { title: data.title, blocks: data.blocks.length, marginNotes: data.marginNotes.length },
  });
  return data;
}

export async function synthesizeBulbulSpeech(params: {
  text: string;
  languageCode: string;
  speaker: string;
  pace: number;
  dictId?: string | null;
  /** The language of the whole conversation. It decides whose voice this is, even for a line in English. */
  voiceLanguage?: string;
  /** Mempa's own words, not a book's. They may be said in a more relaxed way. */
  talk?: boolean;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    awaitingKey?: boolean;
    model: string;
    endpoint: string;
    latencyMs: number;
    speaker: string;
    audioBase64: string | null;
    mimeType?: string;
    fallbackBrowserSpeech?: boolean;
    limitMessage?: string;
  }>('tts', { ...params, model: sessionTtsModel }).catch((err) => {
    // Out of voice for today. The words stay on screen; a robot voice taking over would sound like someone else.
    if (!(err instanceof Error) || !limitCodeOf(err.message)) throw err;
    return { mode: 'preview' as const, model: 'device', endpoint: '/text-to-speech', latencyMs: 0, speaker: 'device', audioBase64: null, awaitingKey: false, limitMessage: err.message };
  });

  emitTelemetry({
    apiName: 'Bulbul TTS',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Speaker ${data.speaker} (${params.languageCode})${params.dictId ? ' · custom dict' : ''}`,
  });
  return data;
}

export async function createBookPronunciationDict(params: {
  bookTitle: string;
  excerpt: string;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    dictId: string | null;
    pronunciations: Record<string, Record<string, string>>;
  }>('pronunciation', params);

  const wordCount = Object.values(data.pronunciations || {}).reduce(
    (sum, m) => sum + Object.keys(m || {}).length,
    0,
  );
  emitTelemetry({
    apiName: 'Pronunciation Dict',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Registered ${wordCount} book terms (${data.dictId || 'local'})`,
    payloadPreview: data.pronunciations,
  });
  return data;
}

export async function translateParagraphWithSarvam(params: {
  input: string;
  sourceLanguageCode: string;
  targetLanguageCode: string;
  style: 'modern-colloquial' | 'code-mixed' | 'formal';
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    translatedText: string;
    sourceLanguageCode: string;
    targetLanguageCode: string;
  }>('translate', params);

  emitTelemetry({
    apiName: data.model.startsWith('mayura') ? 'Mayura Translate' : 'Sarvam Translate',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `${params.sourceLanguageCode} → ${params.targetLanguageCode} (${params.style})`,
  });
  return data;
}

export async function transcribeRecallWithSaaras(params: {
  audioBase64: string;
  mimeType: string;
  languageCode: string;
  mode: 'codemix' | 'transcribe' | 'translate';
  keyterms: string[];
  bookTitle: string;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    transcript: string;
    detectedLanguage: string;
    keytermsCount: number;
  }>('stt', params);

  emitTelemetry({
    apiName: 'Saaras v4 STT',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `${params.mode} · ${data.detectedLanguage} · ${data.keytermsCount} book keyterms`,
    payloadPreview: { transcript: data.transcript.slice(0, 120) },
  });
  return data;
}

export function buildMemoryContextSummary(memories?: UserMemory[]): string {
  if (!memories || memories.length === 0) return '';
  const ordered = [...memories].sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)));
  return ordered
    .slice(0, 6)
    .map((m) => `[${m.category}] ${m.content}`)
    .join('\n');
}

/** `unsure` means it could not be checked; it must never be shown as praise. */
export type RecallVerdict = 'correct' | 'partly' | 'incorrect' | 'no_answer' | 'unsure';

export async function evaluateRecallWithPrismAndCompanion(params: {
  bookTitle: string;
  chapterTitle: string;
  sourcePassage: string;
  highlights: string[];
  question: string;
  userRecall: string;
  preferredLanguage: string;
  audioLanguage?: string;
  memoryContext?: string;
  speakReply: boolean;
  speaker: string;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    verdict: RecallVerdict;
    prism: {
      model: string;
      endpoint: string;
      latencyMs: number;
      outputTokens: number;
      answers: PrismRecallAnswers;
    };
    companion: {
      model: string;
      endpoint: string;
      latencyMs: number;
      understood: string;
      missedNuance: string;
      reply: string;
      followUpQuestion: string;
      memoryCrystal: string;
    };
    tts: {
      model: string;
      endpoint: string;
      latencyMs: number;
      audioBase64: string | null;
      fallbackBrowserSpeech?: boolean;
    } | null;
  }>('recall', params);

  emitTelemetry({
    apiName: 'Sarvam Prism (System-1)',
    model: data.prism.model,
    endpoint: data.prism.endpoint,
    latencyMs: data.prism.latencyMs,
    outputTokens: data.prism.outputTokens,
    mode: data.mode,
    summary: `Mastery ${data.prism.answers.mastery_level?.score?.toFixed(2) ?? '—'}/4 · core=${Math.round((data.prism.answers.core_idea_grasped?.noul ?? 0) * 100)}%`,
    payloadPreview: data.prism.answers,
  });

  emitTelemetry({
    apiName: 'Sarvam 105B Conversations',
    model: data.companion.model,
    endpoint: data.companion.endpoint,
    latencyMs: data.companion.latencyMs,
    mode: data.mode,
    summary: 'Generated Socratic recall debrief + Memory Crystal',
  });

  return data;
}

export async function pickBestReadWithPrism(mood: string, books: Book[]) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    outputTokens: number;
    answers: {
      best_book?: { choice: string; confidence: number; probabilities: Record<string, number> };
      should_use_audio?: { noul: number };
      engagement_fit?: { score: number; confidence: number };
    };
  }>('prism', {
    task: 'pick-read',
    mood,
    books: books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      category: b.category,
      sourceKind: b.sourceKind,
      format: b.format,
      language: b.language,
      minutesLeft: minutesLeftNow(b),
      progressPct: b.progressPct,
      retentionPct: b.retentionPct,
    })),
  });

  emitTelemetry({
    apiName: 'Sarvam Prism (Read Router)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    outputTokens: data.outputTokens,
    mode: data.mode,
    summary: `Mood "${mood}" → ${data.answers.best_book?.choice || 'book'} (audio=${Math.round((data.answers.should_use_audio?.noul ?? 0) * 100)}%)`,
    payloadPreview: data.answers,
  });

  return data;
}

export async function classifyOntologyLinkWithPrism(params: {
  source: { kind: GraphNodeKind; label: string; summary: string };
  target: { kind: GraphNodeKind; label: string; summary: string };
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    outputTokens?: number;
    answers: {
      relation_type?: { type: 'choice'; choice: OntologyRelation | 'unrelated'; confidence: number };
      connection_strength?: { type: 'score'; score: number; confidence: number };
      worth_connecting?: { type: 'noul'; noul: number };
    };
  }>('prism', {
    task: 'classify-link',
    source: params.source,
    target: params.target,
  });

  emitTelemetry({
    apiName: 'Sarvam Prism (Ontology Classifier)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    outputTokens: data.outputTokens ?? 0,
    summary: `Relation → ${data.answers.relation_type?.choice || 'reinforces'} (${Math.round((data.answers.relation_type?.confidence ?? 0.7) * 100)}%)`,
  });

  return data;
}

export async function suggestGraphTargetWithPrism(params: {
  newNode: { kind: GraphNodeKind; label: string; summary: string };
  candidates: Array<{ id: string; kind: GraphNodeKind; label: string; summary: string }>;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    outputTokens?: number;
    answers: {
      best_target?: { type: 'choice'; choice: string; confidence: number };
      relation_type?: { type: 'choice'; choice: OntologyRelation; confidence: number };
      connection_strength?: { type: 'score'; score: number; confidence: number };
    };
  }>('prism', {
    task: 'suggest-target',
    newNode: params.newNode,
    candidates: params.candidates,
  });

  emitTelemetry({
    apiName: 'Sarvam Prism (Graph Placement)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    outputTokens: data.outputTokens ?? 0,
    summary: `Suggested target ${data.answers.best_target?.choice || ''} (${data.answers.relation_type?.choice || 'reinforces'})`,
  });

  return data;
}

export async function generateLinkRationale(params: {
  sourceLabel: string;
  sourceSummary: string;
  targetLabel: string;
  targetSummary: string;
  relation: OntologyRelation;
}) {
  return callGateway<{ mode: 'live' | 'preview'; note: string }>('synthesize', {
    action: 'link-rationale',
    ...params,
  });
}

export async function generateIntelligentQuestions(params: {
  book: Book;
  chapterTitle: string;
  excerpt: string;
  readingMode?: ReadingMode;
  excludeQuestions?: string[];
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    questions: IntelligentQuestion[];
  }>('synthesize', {
    action: 'recall-questions',
    bookTitle: params.book.title,
    chapterTitle: params.chapterTitle,
    excerpt: params.excerpt.slice(0, 1800),
    highlights: params.book.highlights.slice(0, 4),
    readingMode: params.readingMode || params.book.readingMode || 'remember',
    language: params.book.language,
    excludeQuestions: params.excludeQuestions || [],
  });

  emitTelemetry({
    apiName: 'Sarvam 105B (Intelligent Questions)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Generated ${data.questions?.length || 0} tailored questions for ${params.book.title}`,
  });

  return data;
}

export async function generateCuriosityHook(book: Book, memoryContext?: string) {
  const unreadExcerpt = book.blocks.map((b) => b.text).join(' ').slice(0, 900);
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    hook: string;
  }>('synthesize', {
    action: 'curiosity-hook',
    bookTitle: book.title,
    chapterTitle: book.chapterTitle,
    unreadExcerpt,
    memoryContext: memoryContext || '',
  });

  emitTelemetry({
    apiName: 'Sarvam 105B (Curiosity)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Crafted curiosity pull hook for ${book.title}`,
  });

  return data;
}

export async function synthesizeCrossBookSparks(books: Book[]) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    sparks: CrossBookSpark[];
  }>('synthesize', {
    action: 'cross-book-sparks',
    books: books.map((b) => ({
      title: b.title,
      author: b.author,
      highlights: b.highlights,
      excerpt: b.blocks[0]?.text || b.coverQuote,
    })),
  });

  emitTelemetry({
    apiName: 'Sarvam 105B (Cross-Book)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Synthesized ${data.sparks.length} cross-book connections`,
  });

  return data;
}

export async function generateBookClubPodcast(params: {
  bookTitle: string;
  chapterTitle: string;
  excerpt: string;
  highlights: string[];
  languageCode: string;
  dictId?: string | null;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    models: string[];
    endpoint: string;
    latencyMs: number;
    turns: Array<{
      host: 'Aanya' | 'Kabir';
      speaker: string;
      text: string;
      audioBase64: string | null;
    }>;
    fallbackBrowserSpeech?: boolean;
  }>('podcast', params);

  emitTelemetry({
    apiName: '2-Host Book Club Recap',
    model: data.models.join(' + '),
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `${data.turns.length} dual-voice turns (${params.languageCode})`,
  });

  return data;
}

export function buildMarginInlineNotes(
  marginNotes: Array<{ id: string; blockId?: string; text: string }>,
  fallbackBlockId: string,
): InlineNote[] {
  return marginNotes.map((n, idx) => ({
    id: n.id || `margin-${Date.now()}-${idx}`,
    blockId: n.blockId || fallbackBlockId,
    author: 'Handwritten Margin Note',
    text: n.text,
    createdAt: 'Just scanned',
    source: 'handwritten-margin',
  }));
}

export async function importWebUrlAsBook(url: string): Promise<{
  url: string;
  title: string;
  author: string;
  heroImage?: string;
  coverImage?: string;
  blocks: ReaderBlock[];
}> {
  const resp = await fetch('/api/readloop-fetch-page', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url }),
  });
  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error || `Could not import URL (HTTP ${resp.status})`);
  }
  return data;
}

export function parsePlainTextToBlocks(rawText: string): ReaderBlock[] {
  const lines = rawText.split(/\r?\n/);
  const blocks: ReaderBlock[] = [];
  let buf: string[] = [];
  let idx = 0;
  const flush = () => {
    if (!buf.length) return;
    const text = buf.join(' ').replace(/\s+/g, ' ').trim();
    buf = [];
    if (!text) return;
    blocks.push({ id: `paste-b-${++idx}`, type: 'paragraph', text });
  };
  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      flush();
      continue;
    }
    if (/^#{1,3}\s+/.test(line)) {
      flush();
      blocks.push({
        id: `paste-b-${++idx}`,
        type: 'heading',
        level: 2,
        text: line.replace(/^#{1,3}\s+/, '').trim(),
      });
    } else if (/^>\s+/.test(line)) {
      flush();
      blocks.push({
        id: `paste-b-${++idx}`,
        type: 'quote',
        text: line.replace(/^>\s+/, '').trim(),
      });
    } else if (/^[-*•]\s+/.test(line)) {
      flush();
      blocks.push({
        id: `paste-b-${++idx}`,
        type: 'list-item',
        text: line.replace(/^[-*•]\s+/, '').trim(),
      });
    } else {
      buf.push(line);
    }
  }
  flush();
  return blocks;
}

export type DesignedCollectionGroup = {
  tempId: string;
  name: string;
  tone: Book['coverTone'];
  defaultReadingMode?: ReadingMode;
  children: Array<{
    tempId: string;
    name: string;
    tone: Book['coverTone'];
    defaultReadingMode?: ReadingMode;
  }>;
};

export async function designPersonalizedCollections(params: {
  readerTypes: ReaderType[];
  topics: string[];
  customTopics?: string;
  formats: string[];
  existingCollections?: Collection[];
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    latencyMs: number;
    summary: string;
    recommendedReadingMode: ReadingMode;
    recommendedDailyMinutes: number;
    collections: DesignedCollectionGroup[];
  }>('synthesize', {
    action: 'design-collections',
    readerTypes: params.readerTypes,
    topics: params.topics,
    customTopics: params.customTopics || '',
    formats: params.formats,
    existingCollections: (params.existingCollections || []).map((c) => ({
      id: c.id,
      name: c.name,
      parentId: c.parentId || null,
    })),
  });

  emitTelemetry({
    apiName: 'Sarvam 105B (Library Architect)',
    model: data.model,
    endpoint: '/v2/chat/completions',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Designed ${data.collections.length} nested collection groups`,
  });

  return data;
}

export type BacklogRescueResult = {
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  summary: string;
  picks: Array<{
    bookId: string;
    fitTag: string;
    reason: string;
  }>;
};

export async function runBacklogRescue(params: {
  books: Book[];
  availableMinutes: number;
  dailyGoalMinutes: number;
  targetBooks: number;
  memoryContext?: string;
}): Promise<BacklogRescueResult> {
  const data = await callGateway<BacklogRescueResult>('synthesize', {
    action: 'backlog-rescue',
    availableMinutes: params.availableMinutes,
    dailyGoalMinutes: params.dailyGoalMinutes,
    targetBooks: params.targetBooks,
    memoryContext: params.memoryContext || '',
    items: params.books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      category: b.category,
      format: b.format,
      sourceKind: b.sourceKind,
      progressPct: b.progressPct,
      minutesLeft: minutesLeftNow(b),
      finished: Boolean(b.finished),
      readingMode: b.readingMode || 'remember',
      dueForRecall: Boolean(b.dueForRecall),
    })),
  });

  emitTelemetry({
    apiName: 'Sarvam 105B (Backlog Rescue)',
    model: data.model,
    endpoint: '/v2/chat/completions',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Ranked ${data.picks.length} next-read picks (${params.availableMinutes}m window)`,
  });

  return data;
}

export type AskMemoryResponse = {
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  notFound: boolean;
  answer: string;
  citations: Array<{ bookId: string; title: string; snippet: string }>;
  followUpPrompt?: string;
};

export async function extractUserMemories(params: {
  books: Book[];
  recalls: RecallSession[];
  existingMemories: UserMemory[];
  goal: ReadingGoal;
  languagePreferences?: LanguagePreferences;
}): Promise<{
  mode: 'live' | 'preview';
  latencyMs: number;
  memories: Array<{
    category: UserMemoryCategory;
    content: string;
    evidence: string;
    sourceBookId?: string;
    tags?: string[];
    confidence?: number;
  }>;
}> {
  return callGateway('synthesize', {
    action: 'extract-memories',
    books: params.books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      category: b.category,
      readingMode: b.readingMode,
      tags: b.tags || [],
      highlights: b.highlights.slice(0, 3),
    })),
    recalls: params.recalls.slice(0, 8).map((r) => ({
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      memoryCrystal: r.memoryCrystal,
      transcript: r.transcript,
      userApplicationExample: r.userApplicationExample,
      tags: r.tags || [],
    })),
    existingMemories: params.existingMemories.map((m) => ({
      category: m.category,
      content: m.content,
    })),
    goal: {
      dailyGoalMinutes: params.goal.dailyGoalMinutes,
      ritualTime: params.goal.ritualTime,
    },
    languagePreferences: params.languagePreferences || {},
  });
}

export async function askMyMemory(params: {
  question: string;
  responseLanguage: string;
  books: Book[];
  recalls: RecallSession[];
  userMemories: UserMemory[];
}): Promise<AskMemoryResponse> {
  return callGateway('synthesize', {
    action: 'ask-memory',
    question: params.question,
    responseLanguage: params.responseLanguage,
    books: params.books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      category: b.category,
      tags: b.tags || [],
      coverQuote: b.coverQuote,
      highlights: b.highlights.slice(0, 5),
      notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 4),
    })),
    recalls: params.recalls.slice(0, 14).map((r) => ({
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      chapterTitle: r.chapterTitle,
      chapterOrSection: r.chapterOrSection,
      pageNumber: r.pageNumber,
      memoryCrystal: r.memoryCrystal,
      transcript: r.transcript,
      userApplicationExample: r.userApplicationExample,
    })),
    userMemories: params.userMemories.map((m) => ({
      category: m.category,
      content: m.content,
      evidence: m.evidence,
    })),
  });
}

export async function capturePersonalMemory(params: {
  thought: string;
  books: Book[];
}): Promise<{
  mode: 'live' | 'preview';
  latencyMs: number;
  memory: {
    category: UserMemoryCategory;
    content: string;
    evidence: string;
    sourceBookId?: string;
    tags?: string[];
    confidence?: number;
  };
}> {
  return callGateway('synthesize', {
    action: 'capture-voice-memory',
    thought: params.thought,
    books: params.books.map((b) => ({
      id: b.id,
      title: b.title,
      category: b.category,
    })),
  });
}

export type LibraryOrganizeProposal = {
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  summary: string;
  newCollections: Array<{
    tempId: string;
    name: string;
    parentRef: string | null;
    tone: Book['coverTone'];
  }>;
  assignments: Array<{
    bookId: string;
    targetRef: string;
    targetPath: string;
    reason: string;
  }>;
};

export async function organizeLibraryCollections(params: {
  books: Book[];
  collections: Array<{ id: string; name: string; parentId?: string | null; path: string }>;
  onlyUnsorted?: boolean;
  instruction?: string;
}) {
  const data = await callGateway<LibraryOrganizeProposal>('synthesize', {
    action: 'organize-library',
    onlyUnsorted: Boolean(params.onlyUnsorted),
    instruction: params.instruction || '',
    collections: params.collections,
    books: params.books.map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      category: b.category,
      sourceKind: b.sourceKind,
      collectionId: b.collectionId || null,
      excerpt: b.blocks[0]?.text || b.coverQuote,
    })),
  });

  emitTelemetry({
    apiName: 'Sarvam 105B (Library Organizer)',
    model: data.model,
    endpoint: '/v2/chat/completions',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Proposed ${data.newCollections.length} folder(s) & ${data.assignments.length} filing move(s)`,
  });

  return data;
}

export async function suggestCollectionWithPrism(params: {
  item: {
    title: string;
    author?: string;
    sourceKind?: Book['sourceKind'];
    category?: string;
    excerpt?: string;
  };
  collections: Array<{ id: string; path: string }>;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    outputTokens?: number;
    answers: {
      best_collection?: { type: 'choice'; choice: string; confidence: number };
      fit_quality?: { type: 'score'; score: number; confidence: number };
      needs_new_collection?: { type: 'noul'; noul: number };
    };
  }>('prism', {
    task: 'suggest-collection',
    item: params.item,
    collections: params.collections,
  });

  emitTelemetry({
    apiName: 'Sarvam Prism (Collection Auto-Filer)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    mode: data.mode,
    outputTokens: data.outputTokens ?? 0,
    summary: `Suggested ${data.answers.best_collection?.choice || 'new'} (fit=${data.answers.fit_quality?.score?.toFixed(1) ?? '—'}/4)`,
  });

  return data;
}

export type ContextualDiscussResponse = {
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  answer: string;
  sourceGrounding: AssistantSourceGrounding[];
  userNotesReferenced: string[];
  analysisNote: string;
  externalKnowledgeUsed: boolean;
  externalSources: string[];
  externalCitations?: ExternalCitation[];
  uncertaintyNote: string;
  suggestedTakeaway: string;
  spoilerWarning: boolean;
};

export async function discussWithAssistant(params: {
  message: string;
  history?: Array<Pick<AssistantMessage, 'role' | 'content'>>;
  scope: AssistantScope;
  activeBook?: Book | null;
  selectedPassage?: string;
  libraryBooks: Book[];
  recalls: RecallSession[];
  userMemories?: UserMemory[];
  allowExternal?: boolean;
  allowSpoilers?: boolean;
  responseLanguage?: string;
}): Promise<ContextualDiscussResponse> {
  const serializeBook = (b: Book, includeFullText: boolean) => ({
    id: b.id,
    title: b.title,
    author: b.author,
    category: b.category,
    sourceType: b.sourceType || (b.format === 'physical_book' ? 'physical_book' : 'book_nonfiction'),
    chapterTitle: b.chapterTitle,
    progressPct: b.progressPct,
    currentPage: b.currentPage,
    totalPages: b.totalPages,
    coverQuote: b.coverQuote,
    bookMetadata: b.bookMetadata,
    sourceText: includeFullText
      ? b.blocks.map((blk) => blk.text).join('\n').slice(0, 3200)
      : b.blocks.slice(0, 4).map((blk) => blk.text).join(' ').slice(0, 700),
    highlights: b.highlights.slice(0, 6),
    notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 5),
  });

  const data = await callGateway<ContextualDiscussResponse>('synthesize', {
    action: 'contextual-discuss',
    message: params.message,
    history: (params.history || []).slice(-6).map((h) => ({ role: h.role, content: h.content })),
    scope: params.scope,
    activeBook: params.activeBook ? serializeBook(params.activeBook, true) : null,
    selectedPassage: params.selectedPassage || '',
    libraryBooks: params.libraryBooks.slice(0, 12).map((b) => serializeBook(b, false)),
    recalls: params.recalls.slice(0, 12).map((r) => ({
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      chapterTitle: r.chapterTitle,
      memoryCrystal: r.memoryCrystal,
      userApplicationExample: r.userApplicationExample,
    })),
    userMemories: (params.userMemories || []).slice(0, 10).map((m) => ({
      category: m.category,
      content: m.content,
      provenanceType: m.provenanceType,
      confirmationStatus: m.confirmationStatus,
    })),
    allowExternal: Boolean(params.allowExternal),
    allowSpoilers: Boolean(params.allowSpoilers),
    responseLanguage: params.responseLanguage || 'en-IN',
  });

  emitTelemetry({
    apiName: 'mempa Assistant (Grounded)',
    model: data.model,
    endpoint: '/v2/chat/completions',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Scope: ${params.scope} · ${data.sourceGrounding.length} citation(s)`,
  });

  return data;
}

export type SynthesizedBriefDraft = {
  title: string;
  overview: string;
  keyThemes: string[];
  agreements: string[];
  disagreements: string[];
  userNotesSection: string[];
  knowledgeGaps: string[];
  sourceLinks: KnowledgeBriefSourceLink[];
};

export async function generateKnowledgeBrief(params: {
  question: string;
  scope: 'selected' | 'library';
  books: Book[];
  recalls: RecallSession[];
  userMemories?: UserMemory[];
  existingBrief?: KnowledgeBrief | null;
}): Promise<{
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  brief: SynthesizedBriefDraft;
}> {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    latencyMs: number;
    brief: SynthesizedBriefDraft;
  }>('synthesize', {
    action: 'knowledge-synthesis',
    question: params.question,
    scope: params.scope,
    books: params.books.slice(0, 10).map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      category: b.category,
      sourceType: b.sourceType || 'book_nonfiction',
      chapterTitle: b.chapterTitle,
      currentPage: b.currentPage,
      coverQuote: b.coverQuote,
      excerpt: b.blocks.slice(0, 5).map((blk) => blk.text).join(' ').slice(0, 750),
      highlights: b.highlights.slice(0, 6),
      notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 5),
    })),
    recalls: params.recalls.slice(0, 14).map((r) => ({
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      chapterTitle: r.chapterTitle,
      chapterOrSection: r.chapterOrSection,
      memoryCrystal: r.memoryCrystal,
      transcript: r.transcript,
      userApplicationExample: r.userApplicationExample,
    })),
    userMemories: (params.userMemories || []).slice(0, 8).map((m) => ({
      category: m.category,
      content: m.content,
      confirmationStatus: m.confirmationStatus,
    })),
    existingBrief: params.existingBrief
      ? { title: params.existingBrief.title, overview: params.existingBrief.overview }
      : null,
  });

  emitTelemetry({
    apiName: 'Knowledge Synthesis Brief',
    model: data.model,
    endpoint: '/v2/chat/completions',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Synthesized brief across ${params.books.length} source(s)`,
  });

  return data;
}

export async function gradeSingleRecallWithPrism(params: {
  bookTitle: string;
  sourcePassage: string;
  highlights: string[];
  userRecall: string;
}) {
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    endpoint: string;
    latencyMs: number;
    outputTokens: number;
    answers: PrismRecallAnswers;
  }>('prism', {
    task: 'grade-recall',
    ...params,
  });

  emitTelemetry({
    apiName: 'Sarvam Prism (Recall Blitz)',
    model: data.model,
    endpoint: data.endpoint,
    latencyMs: data.latencyMs,
    outputTokens: data.outputTokens,
    mode: data.mode,
    summary: `Blitz score ${data.answers.mastery_level?.score?.toFixed(2) ?? '—'}/4 · core=${Math.round((data.answers.core_idea_grasped?.noul ?? 0) * 100)}%`,
    payloadPreview: data.answers,
  });
  return data;
}

export type SemanticMemoryHit = {
  id: string;
  kind: 'insight' | 'memory' | 'takeaway' | 'highlight' | 'note' | 'book';
  title: string;
  text: string;
  theme?: string;
  sourceBookId?: string;
  sourceBookTitle?: string;
  similarity: number;
};

export async function searchMemorySemantically(params: {
  query: string;
  books: Book[];
  collections: Collection[];
  memories: StructuredMemoryItem[];
  derivedInsights: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  recalls: RecallSession[];
  limit?: number;
}): Promise<{
  engine: string;
  latencyMs: number;
  hits: SemanticMemoryHit[];
}> {
  const colNameById = new Map(params.collections.map((c) => [c.id, c.name]));
  const data = await callGateway<{
    engine: string;
    latencyMs: number;
    hits: SemanticMemoryHit[];
  }>('memory-search', {
    query: params.query,
    limit: params.limit ?? 10,
    books: params.books.slice(0, 120).map((b) => {
      const colIds = Array.from(
        new Set([...(b.collectionIds || []), ...(b.collectionId ? [b.collectionId] : [])]),
      );
      return {
        id: b.id,
        title: b.title,
        author: b.author,
        category: b.category,
        chapterTitle: b.chapterTitle,
        collectionNames: colIds.map((cid) => colNameById.get(cid)).filter(Boolean),
        highlights: b.highlights.slice(0, 12),
        notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 8),
      };
    }),
    memories: params.memories.slice(0, 100).map((m) => ({
      id: m.id,
      category: m.category,
      content: m.content,
      sourceBookId: m.sourceBookId,
      sourceBookTitle: m.sourceBookTitle,
    })),
    derivedInsights: params.derivedInsights.slice(0, 60).map((d) => ({
      id: d.id,
      kind: d.kind,
      theme: d.theme,
      title: d.title,
      insight: d.insight,
      actionableStep: d.actionableStep,
      sourceBookIds: d.sourceBookIds,
      sourceBookTitles: d.sourceBookTitles,
    })),
    livingThemeSyntheses: params.livingThemeSyntheses || {},
    recalls: params.recalls.slice(0, 50).map((r) => ({
      id: r.id,
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      memoryCrystal: r.memoryCrystal,
    })),
  });
  return data;
}

export async function distillLivingTheme(params: {
  triggerBook?: Book | null;
  themeName?: string;
  triggerReason: 'chapter_completed' | 'book_finished' | 'highlights_milestone' | 'manual_evolve';
  books: Book[];
  collections: Collection[];
  memories: StructuredMemoryItem[];
  recalls: RecallSession[];
  existingInsights: DerivedInsight[];
  existingSynthesis?: LivingThemeSynthesis | null;
  existingThemes?: string[];
  responseLanguage?: SupportedLanguageCode;
}): Promise<{
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  theme: string;
  currentUnderstanding: string;
  evolutionEntry: {
    relation: ThemeEvolutionRelation;
    summary: string;
    fromBookId?: string;
    fromBookTitle?: string;
    toBookId?: string;
    toBookTitle?: string;
  } | null;
  newInsight: {
    kind: DerivedInsightKind;
    theme: string;
    title: string;
    insight: string;
    actionableStep?: string;
    sourceBookIds: string[];
    sourceBookTitles: string[];
  } | null;
  sourceBookIds: string[];
  sourceBookTitles: string[];
}> {
  const colNameById = new Map(params.collections.map((c) => [c.id, c.name]));
  const serializeBook = (b: Book) => {
    const colIds = Array.from(
      new Set([...(b.collectionIds || []), ...(b.collectionId ? [b.collectionId] : [])]),
    );
    return {
      id: b.id,
      title: b.title,
      category: b.category,
      chapterTitle: b.chapterTitle,
      progressPct: b.progressPct,
      collectionNames: colIds.map((cid) => colNameById.get(cid)).filter(Boolean),
      highlights: b.highlights.slice(0, 8),
      notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 6),
    };
  };

  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    latencyMs: number;
    theme: string;
    currentUnderstanding: string;
    evolutionEntry: {
      relation: ThemeEvolutionRelation;
      summary: string;
      fromBookId?: string;
      fromBookTitle?: string;
      toBookId?: string;
      toBookTitle?: string;
    } | null;
    newInsight: {
      kind: DerivedInsightKind;
      theme: string;
      title: string;
      insight: string;
      actionableStep?: string;
      sourceBookIds: string[];
      sourceBookTitles: string[];
    } | null;
    sourceBookIds: string[];
    sourceBookTitles: string[];
  }>('distill-theme', {
    triggerBook: params.triggerBook ? serializeBook(params.triggerBook) : null,
    themeName: params.themeName || '',
    triggerReason: params.triggerReason,
    books: params.books.slice(0, 120).map(serializeBook),
    memories: params.memories.slice(0, 60).map((m) => ({
      category: m.category,
      content: m.content,
      sourceBookId: m.sourceBookId,
      sourceBookTitle: m.sourceBookTitle,
    })),
    recalls: params.recalls.slice(0, 30).map((r) => ({
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      memoryCrystal: r.memoryCrystal,
    })),
    existingInsights: params.existingInsights.slice(0, 20).map((d) => ({
      title: d.title,
      theme: d.theme,
      kind: d.kind,
      insight: d.insight,
    })),
    existingSynthesis: params.existingSynthesis || null,
    existingThemes: params.existingThemes || [],
    responseLanguage: params.responseLanguage || 'en-IN',
  });

  emitTelemetry({
    apiName: 'Living Theme Distillation',
    model: data.model,
    endpoint: '/api/sarvam/distill-theme',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Evolved “${data.theme}” (${params.triggerReason})${data.evolutionEntry ? ` · ${data.evolutionEntry.relation}` : ''}`,
  });
  return data;
}

export type ReadingMemorySpark = {
  id: string;
  relation: 'contradicts' | 'nuances' | 'reinforces' | 'extends' | 'connection' | 'memory';
  theme?: string;
  sourceBookId: string;
  sourceBookTitle: string;
  snippet: string;
  similarity: number;
};

export async function fetchReadingMemorySparks(params: {
  activeBook: Book;
  chapterTitle: string;
  excerpt: string;
  books: Book[];
  collections: Collection[];
  memories: StructuredMemoryItem[];
  derivedInsights: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  recalls: RecallSession[];
}): Promise<{ latencyMs: number; sparks: ReadingMemorySpark[] }> {
  const colNameById = new Map(params.collections.map((c) => [c.id, c.name]));
  return callGateway('reading-sparks', {
    activeBookId: params.activeBook.id,
    activeBookTitle: params.activeBook.title,
    chapterTitle: params.chapterTitle,
    excerpt: params.excerpt.slice(0, 1400),
    books: params.books.slice(0, 120).map((b) => {
      const colIds = Array.from(
        new Set([...(b.collectionIds || []), ...(b.collectionId ? [b.collectionId] : [])]),
      );
      return {
        id: b.id,
        title: b.title,
        author: b.author,
        category: b.category,
        chapterTitle: b.chapterTitle,
        archived: Boolean(b.archived),
        collectionNames: colIds.map((cid) => colNameById.get(cid)).filter(Boolean),
        highlights: b.highlights.slice(0, 8),
        notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 6),
      };
    }),
    memories: params.memories.slice(0, 80).map((m) => ({
      id: m.id,
      category: m.category,
      content: m.content,
      sourceBookId: m.sourceBookId,
      sourceBookTitle: m.sourceBookTitle,
    })),
    derivedInsights: params.derivedInsights.slice(0, 50).map((d) => ({
      id: d.id,
      kind: d.kind,
      theme: d.theme,
      title: d.title,
      insight: d.insight,
      sourceBookIds: d.sourceBookIds,
      sourceBookTitles: d.sourceBookTitles,
    })),
    livingThemeSyntheses: params.livingThemeSyntheses || {},
    recalls: params.recalls.slice(0, 40).map((r) => ({
      id: r.id,
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      memoryCrystal: r.memoryCrystal,
    })),
  });
}

export async function fetchPaginatedMemoryFeed(params: {
  category?: string;
  theme?: string;
  limit?: number;
  offset?: number;
}): Promise<{
  source: 'neon' | 'local';
  configured: boolean;
  themes: LivingThemeSynthesis[];
  items: StructuredMemoryItem[];
  totalCount: number;
  hasMore: boolean;
  nextOffset: number | null;
}> {
  return callGateway('memory-feed', params);
}

export async function synthesizeDerivedInsights(params: {
  books: Book[];
  collections?: Collection[];
  memories: StructuredMemoryItem[];
  recalls: RecallSession[];
  existingTitles?: string[];
  existingThemes?: string[];
  focusTheme?: string;
  responseLanguage?: SupportedLanguageCode;
}): Promise<{
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  insights: Array<{
    kind: DerivedInsightKind;
    theme?: string;
    title: string;
    insight: string;
    actionableStep?: string;
    sourceBookIds: string[];
    sourceBookTitles: string[];
  }>;
}> {
  const colNameById = new Map((params.collections || []).map((c) => [c.id, c.name]));
  const topLevelColNames = (params.collections || [])
    .filter((c) => !c.parentId)
    .map((c) => c.name);
  const combinedThemes = Array.from(
    new Set([...(params.existingThemes || []), ...topLevelColNames]),
  ).slice(0, 14);

  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    latencyMs: number;
    insights: Array<{
      kind: DerivedInsightKind;
      theme?: string;
      title: string;
      insight: string;
      actionableStep?: string;
      sourceBookIds: string[];
      sourceBookTitles: string[];
    }>;
  }>('insights', {
    books: params.books.slice(0, 80).map((b) => {
      const colIds = Array.from(
        new Set([...(b.collectionIds || []), ...(b.collectionId ? [b.collectionId] : [])]),
      );
      return {
        id: b.id,
        title: b.title,
        category: b.category,
        progressPct: b.progressPct,
        collectionNames: colIds.map((cid) => colNameById.get(cid)).filter(Boolean),
        highlights: b.highlights.slice(0, 6),
        notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 5),
      };
    }),
    memories: params.memories.slice(0, 40).map((m) => ({
      category: m.category,
      content: m.content,
      sourceBookTitle: m.sourceBookTitle,
    })),
    recalls: params.recalls.slice(0, 24).map((r) => ({
      bookTitle: r.bookTitle,
      memoryCrystal: r.memoryCrystal,
    })),
    existingTitles: params.existingTitles || [],
    existingThemes: combinedThemes,
    focusTheme: params.focusTheme || '',
    responseLanguage: params.responseLanguage || 'en-IN',
  });

  emitTelemetry({
    apiName: 'Mempa Insight Synthesis',
    model: data.model,
    endpoint: '/api/sarvam/insights',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Synthesized ${data.insights.length} themed insight(s)${params.focusTheme ? ` · ${params.focusTheme}` : ''}`,
  });
  return data;
}

export async function refreshPersonalizationMemory(params: {
  books: Book[];
  commitments: ReadingCommitment[];
  recentChats: string[];
  existingItems: string[];
  dailyGoalMinutes: number;
  preferredLanguage: SupportedLanguageCode;
}): Promise<{
  mode: 'live' | 'preview';
  model: string;
  latencyMs: number;
  memories: Array<{ facet: PersonalMemoryFacet; content: string }>;
}> {
  const bookTitleById = new Map(params.books.map((b) => [b.id, b.title]));
  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    latencyMs: number;
    memories: Array<{ facet: PersonalMemoryFacet; content: string }>;
  }>('personalize-memory', {
    books: params.books.slice(0, 30).map((b) => ({
      title: b.title,
      category: b.category,
      sourceKind: b.sourceKind,
      progressPct: b.progressPct,
      finished: Boolean(b.finished),
      archived: Boolean(b.archived),
      minutesLeft: minutesLeftNow(b),
      partCount: (b.chapters || []).length,
      highlightCount: (b.highlights || []).length,
      noteCount: (b.notes || []).filter((n) => !n.deleted).length,
    })),
    commitments: params.commitments.slice(0, 10).map((c) => ({
      bookTitle: bookTitleById.get(c.bookId) || c.bookId,
      status: c.status,
      targetMinutesPerSession: c.targetMinutesPerSession,
      cadence: c.cadence,
      preferredTimeWindow: c.preferredTimeWindow,
      obstacle: c.obstacle,
    })),
    recentChats: params.recentChats.slice(-12),
    existingItems: params.existingItems.slice(0, 20),
    dailyGoalMinutes: params.dailyGoalMinutes,
    preferredLanguage: params.preferredLanguage,
  });

  emitTelemetry({
    apiName: 'Personalization Memory',
    model: data.model,
    endpoint: '/api/sarvam/personalize-memory',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `Refreshed ${data.memories.length} personalization insight(s)`,
  });
  return data;
}

/** Null means "no live answer", so the caller keeps its own matching. */
export async function matchGoalsToBooks(goals: string[], books: Book[]): Promise<GoalFit[] | null> {
  const sent = goals.slice(0, 8);
  const { fits } = await callGateway<{
    fits: Array<{ bookId: string; goalIndex: number; strength: number }> | null;
  }>('match-goals', {
    goals: sent,
    books: books.slice(0, 40).map((b) => ({
      id: b.id,
      title: b.title,
      author: b.author,
      topic: [b.category, ...(b.tags || [])].filter(Boolean).join(', '),
    })),
  });
  return fits && fits.map((f) => ({ bookId: f.bookId, goal: sent[f.goalIndex], strength: f.strength }));
}

export async function runVoiceAgentTurn(params: {
  message: string;
  history: Array<{ role: 'user' | 'mempa'; text: string }>;
  surface: VoiceCompanionSurface;
  activeBook: Book | null;
  selectedPassage?: string;
  books: Book[];
  collections: Collection[];
  commitments: ReadingCommitment[];
  memories: StructuredMemoryItem[];
  personalizationProfile?: {
    priorities: string[];
    patterns: string[];
    workingStyles: string[];
  };
  hiddenSignals?: HiddenAgentSignals;
  derivedInsights?: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  recalls?: RecallSession[];
  pastSessions?: Array<{ id: string; title: string; updatedAt: string; summary: string }>;
  preferences: {
    dailyGoalMinutes: number;
    minutesToday: number;
    daysReadThisWeek: number;
    skippedToday: boolean;
    appTheme: 'daylight' | 'candlelight';
    nextSession?: string;
    todayPick?: string;
    nextPick?: string;
    weekPlan?: string;
    sessionInProgress?: boolean;
    callContext?: string;
    pageLook?: string;
    todayIso: string;
  };
  responseLanguage: SupportedLanguageCode;
}) {
  const colNameById = new Map(params.collections.map((c) => [c.id, c.name]));
  const bookTitleById = new Map(params.books.map((b) => [b.id, b.title]));

  const data = await callGateway<{
    mode: 'live' | 'preview';
    model: string;
    latencyMs: number;
    reply: string;
    toolCalls: VoiceAgentToolCall[];
    citations: Array<{ bookId: string; title: string; location?: string }>;
    fallbackReason?: string;
  }>('agent', {
    message: params.message,
    history: params.history.slice(-8).map((h) => ({
      role: h.role === 'mempa' ? 'assistant' : 'user',
      content: h.text,
    })),
    surface: params.surface,
    selectedPassage: params.selectedPassage || '',
    activeBook: params.activeBook
      ? (() => {
          const chapters = params.activeBook.chapters || [];
          const activeCh =
            chapters.find((c) => c.id === params.activeBook!.activeChapterId) ||
            chapters[0];
          const sourceBlocks =
            activeCh?.blocks && activeCh.blocks.length > 0
              ? activeCh.blocks
              : params.activeBook.blocks;
          const siblingChapters = chapters
            .map((c, idx) => ({ ch: c, index: idx + 1 }))
            .filter(({ ch }) => ch.id !== activeCh?.id && (ch.blocks?.length || 0) > 0)
            .slice(0, 3)
            .map(({ ch, index }) => ({
              index,
              title: ch.title,
              excerpt: (ch.blocks || [])
                .slice(0, 14)
                .map((b) => b.text)
                .join('\n')
                .slice(0, 1400),
            }));
          const reachedEndPendingConfirmation =
            !params.activeBook.finished &&
            (params.activeBook.progressPct >= 100 ||
              Boolean(
                params.activeBook.pdfPageCount &&
                  (params.activeBook.lastPdfPage || 1) >= params.activeBook.pdfPageCount,
              ) ||
              Boolean(
                params.activeBook.totalPages &&
                  (params.activeBook.currentPage || 0) >= params.activeBook.totalPages,
              ));
          const activePdfPage = params.activeBook.lastPdfPage || params.activeBook.currentPage;
          let sourceText = sourceBlocks
            .slice(0, 45)
            .map((b) => b.text)
            .join('\n')
            .slice(0, 9500);
          let effectiveSiblingChapters = siblingChapters;
          if (params.activeBook.pdfStorageKey && activePdfPage) {
            const allPdfBlocks = [
              ...chapters.flatMap((c) => c.blocks || []),
              ...(params.activeBook.blocks || []),
            ];
            const pageRe = new RegExp(`(?:-p|page-)${activePdfPage}$`, 'i');
            const curPageBlk = allPdfBlocks.find((b) => pageRe.test(b.id));
            if (curPageBlk?.text) {
              // Strictly scope PDF verbatim text to the currently visible PDF page so Mempa NEVER
              // confuses sentences from earlier chapters/pages (like Page 14) with Page 75!
              sourceText = `--- [CURRENTLY VISIBLE PDF PAGE ${activePdfPage} — ONLY HIGHLIGHT VERBATIM SENTENCES FROM THIS EXACT PAGE] ---\n${curPageBlk.text}`.slice(0, 9500);
              effectiveSiblingChapters = [];
            }
          }
          return {
            id: params.activeBook.id,
            title: params.activeBook.title,
            author: params.activeBook.author,
            format: params.activeBook.format || (params.activeBook.pdfStorageKey ? 'pdf' : undefined),
            sourceType: params.activeBook.sourceType,
            isPdf: Boolean(params.activeBook.pdfStorageKey),
            dateAdded: params.activeBook.firstEncounteredAt || null,
            lastOpenedAt: params.activeBook.lastOpenedAt || null,
            lastReviewedAt: params.activeBook.lastReviewedAt || null,
            progressPct: params.activeBook.progressPct,
            finished: Boolean(params.activeBook.finished),
            reachedEndPendingConfirmation,
            chapterTitle: activeCh?.title || params.activeBook.chapterTitle,
            chapters: chapters.slice(0, 14).map((c) => ({
              id: c.id,
              title: c.title,
              startPage: getChapterPages(c)?.start,
              minutes: c.minutes,
              completed: Boolean(c.completed),
              isActive: c.id === activeCh?.id,
            })),
            checkpoints: (params.activeBook.checkpoints || []).slice(0, 10).map((cp) => ({
              index: cp.index,
              title: cp.title,
              rangeLabel: cp.rangeLabel,
              startPage: cp.startPage,
              endPage: cp.endPage,
              minutes: cp.minutes,
              completed: Boolean(cp.completed),
            })),
            currentPage: activePdfPage,
            totalPages: params.activeBook.pdfPageCount || params.activeBook.totalPages,
            sourceText,
            siblingChapters: effectiveSiblingChapters,
            highlights: params.activeBook.highlights.slice(0, 14),
            notes: params.activeBook.notes
              .filter((n) => !n.deleted)
              .map((n) => n.text)
              .slice(0, 6),
          };
        })()
      : null,
    books: params.books.slice(0, 120).map((b) => {
      const colIds = Array.from(
        new Set([...(b.collectionIds || []), ...(b.collectionId ? [b.collectionId] : [])]),
      );
      const status = b.archived
        ? 'archived'
        : b.finished
          ? 'finished'
          : b.planned
            ? 'planned'
            : b.progressPct > 0
              ? 'reading'
              : 'waiting';
      return {
        id: b.id,
        title: b.title,
        author: b.author,
        category: b.category,
        format: b.format || (b.pdfStorageKey ? 'pdf' : undefined),
        sourceType: b.sourceType,
        isPdf: Boolean(b.pdfStorageKey),
        status,
        progressPct: b.progressPct,
        currentPage: b.lastPdfPage || b.currentPage || undefined,
        totalPages: b.pdfPageCount || b.totalPages || undefined,
        dateAdded: b.firstEncounteredAt || null,
        lastOpenedAt: b.lastOpenedAt || null,
        lastReviewedAt: b.lastReviewedAt || null,
        archivedAt: b.archivedAt || null,
        chapterTitle: b.chapterTitle,
        chapters: (b.chapters || []).slice(0, 12).map((c) => ({
          id: c.id,
          title: c.title,
          minutes: c.minutes,
          completed: Boolean(c.completed),
        })),
        checkpoints: (b.checkpoints || []).slice(0, 10).map((cp) => ({
          index: cp.index,
          title: cp.title,
          rangeLabel: cp.rangeLabel,
          startPage: cp.startPage,
          endPage: cp.endPage,
          minutes: cp.minutes,
          completed: Boolean(cp.completed),
        })),
        minutesLeft: minutesLeftNow(b),
        tags: (b.tags || []).slice(0, 8),
        collectionNames: colIds.map((cid) => colNameById.get(cid)).filter(Boolean),
        highlights: b.highlights.slice(0, 8),
        notes: b.notes.filter((n) => !n.deleted).map((n) => n.text).slice(0, 6),
      };
    }),
    collections: params.collections.map((c) => ({
      id: c.id,
      name: c.name,
      parentName: c.parentId ? colNameById.get(c.parentId) || null : null,
    })),
    commitments: params.commitments.map((c) => ({
      id: c.id,
      bookId: c.bookId,
      bookTitle: bookTitleById.get(c.bookId) || c.bookId,
      status: c.status,
      targetMinutesPerSession: c.targetMinutesPerSession,
      cadence: c.cadence,
      targetDate: c.targetDate || null,
      preferredTimeWindow: c.preferredTimeWindow,
      obstacle: c.obstacle,
      rescheduleCount: c.rescheduleCount || 0,
    })),
    memories: params.memories.slice(0, 100).map((m) => ({
      id: m.id,
      category: m.category,
      profileFacet: m.profileFacet,
      origin: m.origin,
      content: m.content,
      sourceBookId: m.sourceBookId,
      sourceBookTitle: m.sourceBookTitle,
    })),
    personalizationProfile: params.personalizationProfile || undefined,
    hiddenSignals: params.hiddenSignals || undefined,
    derivedInsights: (params.derivedInsights || []).slice(0, 40).map((d) => ({
      id: d.id,
      kind: d.kind,
      theme: d.theme,
      title: d.title,
      insight: d.insight,
      actionableStep: d.actionableStep,
      sourceBookIds: d.sourceBookIds,
      sourceBookTitles: d.sourceBookTitles,
      applied: Boolean(d.applied),
    })),
    livingThemeSyntheses: params.livingThemeSyntheses || {},
    recalls: (params.recalls || []).slice(0, 50).map((r) => ({
      id: r.id,
      bookId: r.bookId,
      bookTitle: r.bookTitle,
      memoryCrystal: r.memoryCrystal,
    })),
    pastSessions: (params.pastSessions || []).slice(0, 6),
    preferences: params.preferences,
    responseLanguage: params.responseLanguage,
  });

  emitTelemetry({
    apiName: 'Mempa Voice Agent',
    model: data.model,
    endpoint: '/api/sarvam/agent',
    latencyMs: data.latencyMs,
    mode: data.mode,
    summary: `${data.toolCalls.length} tool(s) executed · ${params.surface}`,
    payloadPreview: { toolCalls: data.toolCalls },
  });
  return data;
}

/** What a short reply on a call means, in any language. "other" when unsure or offline. */
export async function readCallIntent(text: string, line: string): Promise<{ intent: string; minutes?: number }> {
  try {
    const resp = await fetch('/api/sarvam/call-intent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, line }),
      signal: AbortSignal.timeout(5000),
    });
    if (!resp.ok) return { intent: 'other' };
    const data = await resp.json();
    return { intent: String(data.intent || 'other'), minutes: Number(data.minutes) || undefined };
  } catch {
    return { intent: 'other' };
  }
}
