export type NavTab = 'today' | 'plan' | 'library' | 'memory' | 'talk' | 'reader' | 'assistant';
export type BookshelfLayout = 'cards' | 'moodboard' | 'list';
export type ReaderTheme = 'paper' | 'sepia' | 'night';
export type AppTheme = 'daylight' | 'candlelight';
export type FontSizeKey = 'S' | 'M' | 'L' | 'XL';
export type ReadingMode = 'remember' | 'reflect' | 'leisure';
export type HighlightColor = 'amber' | 'sage' | 'rose' | 'sky';
export type UserMemoryCategory = 'goal' | 'taste' | 'style' | 'fact' | 'tension';
export type MemoryProvenanceType = 'explicit' | 'observed' | 'inferred';
export type MemoryConfirmationStatus = 'confirmed' | 'pending_confirmation' | 'dismissed';

export type SourceType =
  | 'book_nonfiction'
  | 'fiction'
  | 'research_paper'
  | 'article_essay'
  | 'textbook_pdf'
  | 'physical_book';

export type ReadingStatus = 'to_read' | 'planned' | 'reading' | 'finished' | 'archived';

export type CommitmentScopeType = 'whole_item' | 'selected_sections' | 'time_boxed';
export type CommitmentCadence = 'daily' | 'weekdays' | 'three_per_week' | 'weekends' | 'custom';
export type CommitmentStatus = 'active' | 'paused' | 'completed' | 'cancelled';

export type ReadingBookmark = {
  id: string;
  chapterId?: string;
  chapterTitle?: string;
  blockId?: string;
  pageNumber?: number;
  scrollPct?: number;
  excerpt?: string;
  label?: string;
  createdAt: string;
};

export type ReadingCommitment = {
  id: string;
  bookId: string;
  scopeType: CommitmentScopeType;
  scopeLabel: string;
  targetChapterIds?: string[];
  targetMinutesPerSession: number;
  cadence: CommitmentCadence;
  /** 0=Sun..6=Sat */
  scheduleDays?: number[];
  preferredTimeWindow: string;
  targetDate: string | null;
  estimatedSessions: number;
  obstacle?: string;
  obstacleNote?: string;
  checkInEnabled: boolean;
  status: CommitmentStatus;
  pausedUntil?: string | null;
  rescheduleCount: number;
  /** Hidden internal log of target-date pushes used only by the voice agent (never displayed in UI) */
  rescheduleHistory?: Array<{
    movedAt: string;
    fromDate: string | null;
    toDate: string | null;
    source: 'modal' | 'checkin' | 'voice';
  }>;
  createdAt: string;
  updatedAt: string;
};

/** Hidden behavioral signals computed strictly for the Mempa agent — never rendered in UI */
export type HiddenAgentSignals = {
  procrastination: {
    totalTargetMoves: number;
    recentMoves14d: number;
    escalationTier: 'gentle' | 'firm' | 'strict';
    perBook: Array<{
      bookId: string;
      bookTitle: string;
      moveCount: number;
      progressPct: number;
      lastMovedAt?: string;
      targetDate?: string | null;
    }>;
  };
  checkpointCandidates: Array<{
    bookId: string;
    bookTitle: string;
    estimatedMinutes: number;
    totalPages?: number;
    currentSections: number;
    suggestedCheckpoints: number;
    minutesPerCheckpoint: number;
    pagesPerCheckpoint?: number;
  }>;
};

export type VoiceCompanionSurface = 'today' | 'plan' | 'library' | 'reader' | 'talk' | 'memory' | 'commitment_onboarding';

export type VoiceAgentToolCall = {
  tool:
    | 'open_book'
    | 'navigate_to'
    | 'set_reading_commitment'
    | 'adjust_commitment'
    | 'update_book_status'
    | 'organize_collection'
    | 'save_note_or_highlight'
    | 'save_memory'
    | 'update_or_delete_memory'
    | 'log_reading_progress'
    | 'update_preferences'
    | 'triage_backlog'
    | 'control_voice_agent'
    | 'split_into_sections'
    | 'save_derived_insight'
    | 'manage_memory_theme'
    | 'start_recall'
    | 'start_reading_session'
    | 'skip_book'
    | 'plan_reading'
    | 'schedule_call'
    | 'end_call'
    | 'adjust_reader'
    | 'add_book';
  args: Record<string, unknown>;
};

export type VoiceAgentToolReceipt = {
  id: string;
  tool: VoiceAgentToolCall['tool'];
  label: string;
  detail?: string;
  bookId?: string;
  tab?: NavTab;
};

export type VoiceCompanionTurn = {
  id: string;
  role: 'user' | 'mempa';
  text: string;
  modality: 'voice' | 'text';
  languageCode?: SupportedLanguageCode;
  surface: VoiceCompanionSurface;
  bookId?: string;
  bookTitle?: string;
  citations?: Array<{ bookId: string; title: string; location?: string; quote?: string }>;
  toolActions?: VoiceAgentToolReceipt[];
  createdAt: string;
};

export type VoiceChatSession = {
  id: string;
  title: string;
  startedAt: string;
  updatedAt: string;
  summary?: string;
  turns: VoiceCompanionTurn[];
};

export type StructuredMemoryCategory = 'learned' | 'personal' | 'connected' | 'evolving' | 'applied';
export type StructuredMemoryOrigin = 'user_said' | 'observed_activity' | 'system_inferred';
export type EpistemicStage = 'saved' | 'read' | 'understood' | 'recalled' | 'applied';
export type PersonalMemoryFacet = 'priority' | 'pattern' | 'working_style';

export type DerivedInsightKind = 'pattern' | 'playbook' | 'question' | 'connection';

export type ThemeEvolutionRelation = 'reinforces' | 'nuances' | 'contradicts' | 'extends';

export type ThemeEvolutionEntry = {
  id: string;
  relation: ThemeEvolutionRelation;
  summary: string;
  fromBookId?: string;
  fromBookTitle?: string;
  toBookId?: string;
  toBookTitle?: string;
  createdAt: string;
};

export type LivingThemeSynthesis = {
  theme: string;
  currentUnderstanding: string;
  evolutionLog: ThemeEvolutionEntry[];
  sourceBookIds: string[];
  sourceBookTitles: string[];
  lastTriggerBookId?: string;
  lastReviewedAt?: string;
  reviewCount?: number;
  updatedAt: string;
};

export type DerivedInsight = {
  id: string;
  kind: DerivedInsightKind;
  /** Durable Living Theme pillar (e.g., "Decision & Mind", "AI Systems", "Philosophy & Leverage") */
  theme?: string;
  title: string;
  insight: string;
  actionableStep?: string;
  sourceBookIds: string[];
  sourceBookTitles: string[];
  applied?: boolean;
  appliedAt?: string;
  createdBy: 'voice_agent' | 'synthesize_button' | 'auto_distill';
  createdAt: string;
  updatedAt: string;
};

export type StructuredMemoryItem = {
  id: string;
  category: StructuredMemoryCategory;
  /** Personalization pillar: Current Priorities, Reading Patterns (finish vs drop-off), or Ways of Working & Preferences */
  profileFacet?: PersonalMemoryFacet;
  /** Strictly distinguishes what the user explicitly said vs observed activity vs system inference */
  origin: StructuredMemoryOrigin;
  /** Never promoted to recalled/applied without real supporting evidence */
  epistemicStage: EpistemicStage;
  content: string;
  evidenceQuote?: string;
  sourceBookId?: string;
  sourceBookTitle?: string;
  relatedBookIds?: string[];
  confidence: number;
  userConfirmed: boolean;
  userCorrected?: boolean;
  /** A goal the reader moved on from. Kept, but it no longer shapes the plan. */
  replacedAt?: string;
  createdAt: string;
  updatedAt: string;
};

export type AccountabilityTriggerReason =
  | 'missed_session'
  | 'approaching_target'
  | 'weekly_rhythm'
  | 'user_requested';

export type AccountabilityResolution =
  | 'rescheduled'
  | 'lighter_today'
  | 'paused'
  | 'resumed_reading'
  | 'logged_obstacle'
  | 'dismissed';

export type AccountabilityCheckInRecord = {
  id: string;
  commitmentId: string;
  bookId: string;
  checkinDate: string; // YYYY-MM-DD
  triggerReason: AccountabilityTriggerReason;
  resolution: AccountabilityResolution;
  userNote?: string;
  previousTargetDate?: string | null;
  newTargetDate?: string | null;
  createdAt: string;
};

export type CoachStyle = 'gentle' | 'balanced' | 'accountable';

export type CoachPreferences = {
  style: CoachStyle;
  habitCue?: string;
  quietHoursEnabled?: boolean;
  quietHoursStart?: string;
  quietHoursEnd?: string;
  reminderFrequency?: 'daily' | 'weekdays' | 'weekly' | 'off';
  notificationsEnabled?: boolean;
  personalizationEnabled?: boolean;
  skippedDates?: string[];
};

export type ReadingSessionRecord = {
  id: string;
  bookId: string;
  localDate: string;
  durationSeconds: number;
  startedAt: string;
  endedAt: string;
  completedMeaningfully: boolean;
  format?: BookFormat;
};

/** One real sitting: what was planned and what actually happened. Sets the length of the next one. */
export type GuidedSession = {
  id: string;
  bookId: string;
  localDate: string;
  startedAt: string;
  plannedMinutes: number;
  readMinutes: number;
  pagesRead: number;
  outcome: 'finished' | 'extended' | 'stopped';
  viaCall: boolean;
};

/** One call from Mempa. Reading time and words are looked up, not copied here. */
export type CallLogEntry = {
  id: string;
  at: string;
  /** On a real phone only the answer is known. The words are never kept. */
  where: 'screen' | 'phone';
  bookId: string;
  title: string;
  outcome: 'yes' | 'later' | 'no' | 'answered' | 'missed';
  endedAt?: string;
};

export type BookSkipReason = 'boring' | 'hard' | 'mood';

/** "Not this one", and why. At most one per book. */
export type BookSkip = { bookId: string; reason: BookSkipReason; at: string };

/** The exam everything is being read for */
export type ExamGoal = {
  name: string;
  /** YYYY-MM-DD */
  date: string;
  /** When the date was last set. The days kept for revision are worked out from here, so they do not shrink every day. */
  setOn: string;
  /** Books on the shelf that are not for this exam */
  leftOut: string[];
};

export type ReadingPlannerSettings = {
  exam?: ExamGoal | null;
  /** Null while Mempa chooses, from how they really read */
  minutesPerDay: number | null;
  /** 0=Sun..6=Sat */
  daysOff: number[];
  /** Books the reader moved to a day. Not planned before it. */
  startOn: Array<{ bookId: string; date: string }>;
  /** Kept out of the plan until the reader brings them back */
  later: string[];
  /** Books that felt too long, read a few minutes at a time */
  short?: string[];
  /** How often each book was put off to a later day since Mempa last asked why */
  putOff?: Array<{ bookId: string; times: number }>;
  /** The one book that comes first on every reading day */
  top?: string | null;
  /** Added to one day on top of its usual reading */
  extra?: Array<{ bookId: string; date: string }>;
  /** Swapped for something else on one day, but still in the plan on others */
  notOn?: Array<{ bookId: string; date: string }>;
};

export type GoalFit = { bookId: string; goal: string; strength: number };

export type AppFeedbackEntry = {
  id: string;
  rating: 'helpful' | 'okay' | 'friction';
  note?: string;
  surface: string;
  createdAt: string;
};

export type UserMemory = {
  id: string;
  category: UserMemoryCategory;
  content: string;
  evidence: string;
  sourceBookId?: string;
  tags?: string[];
  pinned?: boolean;
  autoLearned?: boolean;
  provenanceType?: MemoryProvenanceType;
  confirmationStatus?: MemoryConfirmationStatus;
  sourceExplanation?: string;
  confidence?: number;
  /** A goal the reader moved on from. Kept, but it no longer shapes the plan. */
  replacedAt?: string;
  createdAt: string;
  updatedAt: string;
};
export type ReaderType = 'deep-learner' | 'essay-collector' | 'researcher' | 'leisure' | 'bilingual';
export type SupportedLanguageCode =
  | 'en-IN' | 'hi-IN' | 'bn-IN' | 'gu-IN' | 'kn-IN' | 'ml-IN' | 'mr-IN' | 'od-IN' | 'pa-IN' | 'ta-IN' | 'te-IN';
export type ExplanationStyle = 'code-mixed' | 'modern-colloquial' | 'formal';

export type BookFormat =
  | 'physical_book'
  | 'digital_book'
  | 'pdf'
  | 'epub'
  | 'kindle'
  | 'scanned_page'
  | 'web_article';

export type BookMetadata = {
  isbn?: string;
  publisher?: string;
  edition?: string;
  shelfLocation?: string;
  publicationDate?: string;
  abstract?: string;
  researchQuestion?: string;
  methodology?: string;
  datasetOrSample?: string;
  results?: string;
  limitations?: string;
  references?: string;
  spoilerBoundaryLabel?: string;
  spoilerBoundaryPct?: number;
  charactersOrEntities?: string[];
};

export type ReaderJumpTarget = {
  bookId: string;
  anchor?: string;
  snippet?: string;
  blockId?: string;
  pageNumber?: number;
  viewMode?: 'pdf' | 'text';
};

export type WeeklyReflectionEntry = {
  id: string;
  weekKey: string;
  whatStoodOut: string;
  ideaToCarryForward?: string;
  paceFeeling: 'too_fast' | 'just_right' | 'room_for_more';
  createdAt: string;
};

export type KnowledgeBriefSourceLink = {
  bookId: string;
  title: string;
  anchor?: string;
  snippet?: string;
};

export type KnowledgeBrief = {
  id: string;
  title: string;
  question: string;
  scope: 'selected' | 'library';
  sourceBookIds: string[];
  overview: string;
  keyThemes: string[];
  agreements: string[];
  disagreements: string[];
  userNotesSection: string[];
  knowledgeGaps: string[];
  sourceLinks: KnowledgeBriefSourceLink[];
  createdAt: string;
  updatedAt: string;
};

export type AssistantScope = 'source' | 'selected' | 'library';

export type AssistantSourceGrounding = {
  bookId: string;
  title: string;
  location?: string;
  quote?: string;
};

export type ExternalCitation = {
  title: string;
  url: string;
  snippet: string;
  provider: string;
};

export type AssistantMessage = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  createdAt: string;
  scope?: AssistantScope;
  sourceBookIds?: string[];
  selectedPassage?: string;
  sourceGrounding?: AssistantSourceGrounding[];
  userNotesReferenced?: string[];
  analysisNote?: string;
  externalKnowledgeUsed?: boolean;
  externalSources?: string[];
  externalCitations?: ExternalCitation[];
  uncertaintyNote?: string;
  suggestedTakeaway?: string;
  spoilerWarning?: boolean;
  savedAs?: 'note' | 'takeaway' | 'brief' | null;
};

export type AssistantConversation = {
  id: string;
  title: string;
  scope: AssistantScope;
  sourceBookIds: string[];
  messages: AssistantMessage[];
  createdAt: string;
  updatedAt: string;
};

export type LanguagePreferences = {
  preferredExplanationLanguage: SupportedLanguageCode;
  preferredExplanationStyle: ExplanationStyle;
  preferredAudioLanguage: SupportedLanguageCode;
  preferredTtsSpeaker: string;
  /** The screen language these were last matched to */
  screenLang?: string;
};

export type ReviewSurface =
  | 'chapter_recall'
  | 'daily_ritual'
  | 'blitz_60s'
  | 'scheduled_checkin';

export type ReviewEvent = {
  id: string;
  bookId: string;
  takeawayId?: string | null;
  reviewSurface: ReviewSurface;
  /** The reader judged this themselves, because Mempa has no text to check it against */
  isSelfChecked?: boolean;
  chapterOrSection?: string;
  pageNumber?: number;
  tags?: string[];
  promptQuestion?: string;
  userResponse: string;
  detectedLanguage?: string;
  inputModality: 'voice' | 'text';
  coreIdeaProb?: number;
  masteryScore?: number;
  memoryGap?: string;
  understood?: string;
  missedNuance?: string;
  retentionPct: number;
  passed: boolean;
  intervalBeforeDays?: number;
  intervalAfterDays?: number;
  modelLatencyMs?: number;
  reviewedAt: string;
};

export type ReviewSchedule = {
  id: string;
  bookId: string;
  takeawayId?: string | null;
  lastReviewEventId?: string | null;
  status: 'active' | 'paused' | 'mastered';
  intervalDays: number;
  stability: number;
  reviewCount: number;
  lapseCount: number;
  lastRetentionPct: number | null;
  lastReviewedAt?: string;
  dueAt: string;
  updatedAt: string;
};

export type ReaderProfile = {
  readerTypes: ReaderType[];
  /** Legacy single-select field preserved for backwards compatibility */
  readerType?: ReaderType;
  topics: string[];
  customTopics?: string;
  formats: string[];
  importSources?: string[];
  readingLanguages?: SupportedLanguageCode[];
  preferredExplainAudioLanguage?: SupportedLanguageCode;
  onboardingCompleted: boolean;
  updatedAt: string;
};

export type GraphNodeKind = 'book' | 'idea' | 'theme';

export type Collection = {
  id: string;
  name: string;
  parentId?: string | null;
  tone: Book['coverTone'];
  defaultReadingMode?: ReadingMode;
};
export type OntologyRelation =
  | 'reinforces'
  | 'contradicts'
  | 'extends'
  | 'applies_to'
  | 'example_of'
  | 'learned_from';

export type KnowledgeNode = {
  id: string;
  kind: GraphNodeKind;
  label: string;
  summary: string;
  bookId?: string;
  tone?: Book['coverTone'];
  x?: number; // normalized 0..720 canvas coords when user drags
  y?: number; // normalized 0..300 canvas coords when user drags
  custom?: boolean;
  createdAt: string;
};

export type KnowledgeEdge = {
  id: string;
  sourceId: string;
  targetId: string;
  relation: OntologyRelation;
  strength: number; // 0..1 calibrated strength
  confidence?: number; // 0..1 from decision model
  note: string;
  provenance?: 'user' | 'inferred';
  inferredReason?: string;
  custom?: boolean;
  createdAt: string;
};

export type KnowledgeGraphState = {
  customNodes: KnowledgeNode[];
  edges: KnowledgeEdge[];
  nodePositions: Record<string, { x: number; y: number }>;
};

export type IntelligentQuestion = {
  id: string;
  angle: 'why' | 'apply' | 'challenge';
  angleLabel: string;
  question: string;
};

export type ReaderBlock = {
  id: string;
  type: 'heading' | 'paragraph' | 'quote' | 'list-item' | 'code' | 'image' | 'chart' | 'math' | 'table';
  level?: number;
  text: string;
  latex?: string;
  imageUrl?: string;
  alt?: string;
  caption?: string;
  aspectRatio?: number;
  embedUrl?: string;
  tableHeaders?: string[];
  tableRows?: string[][];
};

export type BookChapter = {
  id: string;
  title: string;
  minutes: number;
  completed: boolean;
  mastered?: boolean;
  tags?: string[];
  blocks: ReaderBlock[];
  heroImage?: string;
  scannedImageUrl?: string;
};

export type PdfHighlightRect = {
  left: number; // 0..1 normalized relative to page width
  top: number; // 0..1 normalized relative to page height
  width: number; // 0..1
  height: number; // 0..1
};

export type PdfHighlight = {
  id: string;
  pageNumber: number;
  text: string;
  rects: PdfHighlightRect[];
  color?: 'amber' | 'sage';
  createdAt: string;
};

export type InlineNote = {
  id: string;
  blockId: string;
  author: string;
  text: string;
  createdAt: string;
  source?: 'reader' | 'handwritten-margin' | 'physical_photo';
  chapterOrSection?: string;
  pageNumber?: number;
  tags?: string[];
  userApplicationExample?: string;
  deleted?: boolean;
};

export type PrismRecallAnswers = {
  core_idea_grasped?: {
    type: 'noul';
    noul: number;
  };
  mastery_level?: {
    type: 'score';
    score: number;
    confidence: number;
    probabilities: Record<string, number>;
  };
  memory_gap?: {
    type: 'choice';
    choice: string;
    confidence: number;
    probabilities: Record<string, number>;
  };
};

export type RecallSession = {
  id: string;
  bookId: string;
  bookTitle: string;
  chapterTitle: string;
  chapterOrSection?: string;
  pageNumber?: number;
  tags?: string[];
  promptQuestion?: string;
  userApplicationExample?: string;
  appliedConfirmed?: boolean;
  sourceQuote?: string;
  blockId?: string;
  approvedByUser?: boolean;
  transcript: string;
  detectedLanguage?: string;
  inputModality?: 'voice' | 'text';
  prismLatencyMs: number;
  prismAnswers: PrismRecallAnswers;
  retentionPct: number;
  nextReviewDays: number;
  nextReviewLabel: string;
  understood?: string;
  missedNuance?: string;
  companionReply: string;
  followUpQuestion: string;
  memoryCrystal: string;
  xpEarned?: number;
  createdAt: string;
  mode: 'live' | 'preview';
};

export type ReadingCheckpoint = {
  id: string;
  index: number;
  title: string;
  rangeLabel: string;
  chapterIds?: string[];
  startPage?: number;
  endPage?: number;
  targetPct: number;
  minutes: number;
  completed: boolean;
  completedAt?: string;
};

export type Book = {
  id: string;
  title: string;
  author: string;
  chapterTitle: string;
  category: string;
  language: SupportedLanguageCode;
  languageLabel: string;
  /** Explicit per-book language preferences (override global defaults when set) */
  sourceLanguage?: SupportedLanguageCode;
  preferredExplanationLanguage?: SupportedLanguageCode;
  preferredAudioLanguage?: SupportedLanguageCode;
  coverTone: 'forest' | 'amber' | 'terracotta' | 'indigo' | 'plum';
  coverImage?: string;
  coverQuote: string;
  sourceKind: 'book' | 'scanned-page' | 'bilingual-classic' | 'web-article';
  /** Granular format including physical books */
  format?: BookFormat;
  /** Semantic source type driving source-aware AI behavior & metadata */
  sourceType?: SourceType;
  totalPages?: number;
  currentPage?: number;
  bookMetadata?: BookMetadata;
  sourceUrl?: string;
  collectionId?: string | null;
  /** Lightweight multi-collection membership without duplicating the item */
  collectionIds?: string[];
  /** Book/article-level tags (e.g. ["mental-models", "decision-making"]) */
  tags?: string[];
  /** Page/section-level tags keyed by "page:<N>" or "section:<chapterId>" */
  pageTags?: Record<string, string[]>;
  progressPct: number;
  minutesLeft: number;
  /** null means the book has never been recall-tested yet */
  retentionPct: number | null;
  nextReviewDays: number;
  dueForRecall: boolean;
  snoozedUntil?: string;
  lastReviewedAt?: string;
  dueAt?: string;
  lastOpenedAt?: string;
  firstEncounteredAt?: string;
  lastPdfPage?: number;
  /** Pages already read when page-by-page tracking began, and the pages read since (see pdfProgress.ts) */
  pdfReadBase?: number;
  pdfReadPages?: number[];
  lastScrollPct?: number;
  lastBlockId?: string;
  finished?: boolean;
  planned?: boolean;
  archived?: boolean;
  archivedAt?: string;
  finishedRewarded?: boolean;
  rewardedHighlights?: string[];
  /** Per-book user preference: remember (spaced recall), reflect (light journal), leisure (pure reading) */
  readingMode?: ReadingMode;
  recallQuestions?: string[];
  intelligentQuestions?: IntelligentQuestion[];
  curiosityHook: string;
  reminderTime: string;
  keyterms: string[];
  pronunciationDictId?: string | null;
  pronunciationMap?: Record<string, Record<string, string>>;
  activeChapterId?: string;
  chapters: BookChapter[];
  /** Non-destructive reading checkpoints/milestones layered over original chapters & pages */
  checkpoints?: ReadingCheckpoint[];
  blocks: ReaderBlock[];
  highlights: string[];
  highlightColors?: Record<string, HighlightColor>;
  pdfStorageKey?: string;
  pdfPageCount?: number;
  pdfHighlights?: PdfHighlight[];
  bookmarks?: ReadingBookmark[];
  notes: InlineNote[];
  scannedImageUrl?: string;
};

export type CrossBookSpark = {
  id: string;
  type: 'tension' | 'echo';
  books: string[];
  headline: string;
  insight: string;
  appliedPrompt: string;
};

export type SarvamTelemetryEvent = {
  id: string;
  timestamp: string;
  apiName: string;
  model: string;
  endpoint: string;
  latencyMs: number;
  mode: 'live' | 'preview';
  outputTokens?: number;
  summary: string;
  payloadPreview?: unknown;
};

export type SarvamStatus = {
  configured: boolean;
  mode: 'live' | 'preview';
  keySource: 'session-header' | 'server-env' | 'none';
  region: string;
};

export type ReadingGoal = {
  targetBooks: number;
  booksFinished: number;
  streakDays: number;
  streakFreezes: number;
  minutesToday: number;
  dailyGoalMinutes: number;
  ritualTime?: string; // e.g. '21:00'
  /** Every reading time of the day, up to three, when there is more than one. ritualTime is the first. */
  callTimes?: string[];
  ritualLabel?: string; // e.g. 'Before bed'
  defaultReadingMode?: ReadingMode;
  lastActiveDate: string;
  /** Local YYYY-MM-DD when the user last met the daily streak requirement (>=5 min or 1 recall) */
  lastQualifiedDate?: string;
};

export type DailyLogEntry = {
  minutes: number;
  recalls: number;
  captures?: number;
  ritualDone?: boolean;
  freezeUsed?: boolean;
};

export type DailyQuestState = {
  date: string;
  minutesLogged: number;
  recallsPassed: number;
  capturesLogged: number;
  audioSessionsToday?: number;
  readingXpToday?: number;
  captureXpCountToday?: number;
  chestClaimed: boolean;
};

export type GamificationState = {
  xp: number;
  bestBlitzCombo: number;
  totalRecalls: number;
  totalTranslations: number;
  totalScans: number;
  totalAudioSessions: number;
  unlockedBadges: string[];
  dailyQuests: DailyQuestState;
};

export type XpToast = {
  id: string;
  xp: number;
  label: string;
  badgeTitle?: string;
};

export type ReaderPreferences = {
  theme: ReaderTheme;
  fontSize: FontSizeKey;
  appTheme?: AppTheme;
};

export type MempaReadState = {
  goal: ReadingGoal;
  gamification: GamificationState;
  preferences?: ReaderPreferences;
  languagePreferences?: LanguagePreferences;
  dailyLog?: Record<string, DailyLogEntry>;
  knowledgeGraph?: KnowledgeGraphState;
  collections?: Collection[];
  readerProfile?: ReaderProfile;
  userMemories?: UserMemory[];
  autoLearnMemory?: boolean;
  reviewEvents?: ReviewEvent[];
  reviewSchedules?: ReviewSchedule[];
  knowledgeBriefs?: KnowledgeBrief[];
  assistantThreads?: AssistantConversation[];
  readingSessions?: ReadingSessionRecord[];
  guidedSessions?: GuidedSession[];
  /** Books the reader removed, so an older copy of the library cannot bring them back */
  removedBooks?: Array<{ id: string; at: string }>;
  callLog?: CallLogEntry[];
  /** So a cleared phone call does not come back from the server */
  callLogClearedAt?: string;
  bookSkips?: BookSkip[];
  readingPlanner?: ReadingPlannerSettings;
  /** Sarvam's matches, kept until the goals or the shelf change */
  goalFits?: { key: string; fits: GoalFit[] };
  /** The reader deleted the learned rhythm, so Mempa stops writing it down */
  rhythmMemoryOff?: boolean;
  readingCommitments?: ReadingCommitment[];
  voiceCompanionTurns?: VoiceCompanionTurn[];
  voiceChatSessions?: VoiceChatSession[];
  activeVoiceSessionId?: string | null;
  structuredMemories?: StructuredMemoryItem[];
  derivedInsights?: DerivedInsight[];
  livingThemeSyntheses?: Record<string, LivingThemeSynthesis>;
  accountabilityCheckIns?: AccountabilityCheckInRecord[];
  coachPreferences?: CoachPreferences;
  feedbackLog?: AppFeedbackEntry[];
  weeklyReflections?: WeeklyReflectionEntry[];
  isSampleShelf?: boolean;
  books: Book[];
  recalls: RecallSession[];
  sparks: CrossBookSpark[];
};
