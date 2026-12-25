import { useEffect, useId, useRef, useState } from 'react';
import {
  BookHeart,
  CheckCircle2,
  Lightbulb,
  Mic,
  RefreshCw,
  Square,
  Volume2,
  X,
} from 'lucide-react';
import { OrganicThreadMark } from './BrandMarks';
import { OneToConsider, SomethingConnects, ThoughtWorthKeeping } from './AiMoments';
import { detectIndicScriptClass } from '../lib/indicTypography';
import type {
  Book,
  IntelligentQuestion,
  LanguagePreferences,
  PrismRecallAnswers,
  ReadingMode,
  RecallSession,
  SupportedLanguageCode,
  UserMemory,
} from '../types/mempa';
import { WavVoiceRecorder } from '../lib/audioRecorder';
import {
  buildMemoryContextSummary,
  evaluateRecallWithPrismAndCompanion,
  generateIntelligentQuestions,
  transcribeRecallWithSaaras,
} from '../lib/sarvamApi';
import { computePrismSrsSchedule, isBookDueNow } from '../lib/srs';
import { computePrismRecallXp, getBookActiveChapter } from '../lib/gamification';

type VoiceRecallDialogProps = {
  book: Book | null;
  userMemories?: UserMemory[];
  languagePreferences: LanguagePreferences;
  onClose: () => void;
  onSaveSession: (session: RecallSession) => void;
  onSaveReflection: (
    bookId: string,
    question: string,
    answer: string,
    meta?: { chapterOrSection?: string; pageNumber?: number; userApplicationExample?: string },
  ) => void;
  onUpdateRecallExample: (recallId: string, example: string) => void;
  onToggleRecallApplied?: (recallId: string) => void;
  onSaveQuestions: (bookId: string, questions: IntelligentQuestion[]) => void;
  onChangeReadingMode: (bookId: string, mode: ReadingMode) => void;
};

export function VoiceRecallDialog({
  book,
  userMemories = [],
  languagePreferences,
  onClose,
  onSaveSession,
  onSaveReflection,
  onUpdateRecallExample,
  onToggleRecallApplied,
  onSaveQuestions,
  onChangeReadingMode,
}: VoiceRecallDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const recorderRef = useRef<WavVoiceRecorder | null>(null);
  const titleId = useId();

  const [questions, setQuestions] = useState<IntelligentQuestion[]>([]);
  const [loadingQuestions, setLoadingQuestions] = useState(false);
  const [selectedQuestionId, setSelectedQuestionId] = useState<string>('free');
  const [answeredQuestionIds, setAnsweredQuestionIds] = useState<string[]>([]);
  const [questionNotice, setQuestionNotice] = useState('');

  const [recording, setRecording] = useState(false);
  const [micLevel, setMicLevel] = useState(0);
  const [sttMode, setSttMode] = useState<'codemix' | 'transcribe' | 'translate'>('codemix');
  const [transcribing, setTranscribing] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [usedVoice, setUsedVoice] = useState(false);
  const [anchorChapter, setAnchorChapter] = useState('');
  const [anchorPage, setAnchorPage] = useState('');
  const [applicationDraft, setApplicationDraft] = useState('');
  const [applicationSaved, setApplicationSaved] = useState(false);
  const [appliedConfirmed, setAppliedConfirmed] = useState(false);
  const [savedSessionId, setSavedSessionId] = useState<string | null>(null);
  const [detectedLang, setDetectedLang] = useState('auto');
  const [speakReply, setSpeakReply] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [reflectionSaved, setReflectionSaved] = useState(false);
  const [followUpDraft, setFollowUpDraft] = useState('');
  const [followUpSaved, setFollowUpSaved] = useState(false);
  const [error, setError] = useState('');

  const [feedbackLang, setFeedbackLang] = useState<SupportedLanguageCode>(
    languagePreferences.preferredExplanationLanguage || 'en-IN',
  );
  const [result, setResult] = useState<{
    mode: 'live' | 'preview';
    prismLatencyMs: number;
    answers: PrismRecallAnswers;
    understood: string;
    missedNuance: string;
    reply: string;
    followUpQuestion: string;
    memoryCrystal: string;
    audioBase64: string | null;
    xpEarned: number;
    xpTier: string;
    saved: boolean;
  } | null>(null);

  const mode: ReadingMode = book?.readingMode || 'remember';
  const isReflectMode = mode === 'reflect';

  const loadQuestions = async (targetBook: Book, forceRefresh = false) => {
    setQuestionNotice('');
    if (!forceRefresh && targetBook.intelligentQuestions && targetBook.intelligentQuestions.length > 0) {
      setQuestions(targetBook.intelligentQuestions);
      setSelectedQuestionId(targetBook.intelligentQuestions[0].id);
      return;
    }
    setLoadingQuestions(true);
    try {
      const ch = getBookActiveChapter(targetBook);
      const excerpt =
        ch.blocks.map((b) => b.text).join('\n').trim() ||
        targetBook.highlights.join('\n') ||
        targetBook.coverQuote;
      const excludeQuestions = forceRefresh ? questions.map((q) => q.question) : [];
      const res = await generateIntelligentQuestions({
        book: targetBook,
        chapterTitle: ch.title,
        excerpt,
        readingMode: targetBook.readingMode || 'remember',
        excludeQuestions,
      });
      if (res.questions && res.questions.length > 0) {
        setQuestions(res.questions);
        setSelectedQuestionId(res.questions[0].id);
        setAnsweredQuestionIds([]);
        setReflectionSaved(false);
        setResult(null);
        setTranscript('');
        onSaveQuestions(targetBook.id, res.questions);
        if (forceRefresh) setQuestionNotice('Generated 3 fresh questions.');
      } else {
        setQuestionNotice('Could not generate new questions right now — try again or write your own takeaway.');
      }
    } catch (err) {
      setQuestionNotice(
        err instanceof Error ? err.message : 'Could not load new questions right now.',
      );
    } finally {
      setLoadingQuestions(false);
    }
  };

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (book && !dialog.open) {
      setQuestions([]);
      setAnsweredQuestionIds([]);
      setQuestionNotice('');
      setTranscript('');
      setUsedVoice(false);
      setAnchorChapter(getBookActiveChapter(book).title || book.chapterTitle);
      setAnchorPage(String(book.currentPage || book.lastPdfPage || ''));
      setApplicationDraft('');
      setApplicationSaved(false);
      setAppliedConfirmed(false);
      setSavedSessionId(null);
      setFeedbackLang(
        book.preferredExplanationLanguage ||
          languagePreferences.preferredExplanationLanguage ||
          book.language ||
          'en-IN',
      );
      setResult(null);
      setReflectionSaved(false);
      setFollowUpDraft('');
      setFollowUpSaved(false);
      setError('');
      setRecording(false);
      dialog.showModal();
      void loadQuestions(book, false);
    } else if (!book && dialog.open) {
      dialog.close();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [book?.id]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;
    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => { pressedOutside = isOutside(e); };
    const onUp = (e: PointerEvent) => { if (pressedOutside && isOutside(e)) dialog.close(); };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const activeQuestionObj = questions.find((q) => q.id === selectedQuestionId) || null;

  const handleToggleRecord = async () => {
    if (!book) return;
    setError('');
    if (!recording) {
      try {
        const rec = new WavVoiceRecorder();
        recorderRef.current = rec;
        await rec.start((lvl) => setMicLevel(lvl));
        setRecording(true);
      } catch (err) {
        setError(
          err instanceof Error
            ? `${err.message} You can also type your thoughts directly below.`
            : 'Microphone unavailable — type your thoughts below.',
        );
      }
      return;
    }

    setRecording(false);
    setMicLevel(0);
    setTranscribing(true);
    try {
      const audio = await recorderRef.current!.stop();
      const stt = await transcribeRecallWithSaaras({
        audioBase64: audio.base64,
        mimeType: audio.mimeType,
        languageCode: 'auto',
        mode: sttMode,
        keyterms: book.keyterms,
        bookTitle: book.title,
      });
      setTranscript(stt.transcript);
      setUsedVoice(true);
      setDetectedLang(stt.detectedLanguage);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not transcribe audio.');
    } finally {
      setTranscribing(false);
    }
  };

  const playCompanionAudio = (audioBase64: string | null, fallbackText: string, lang: string) => {
    if (audioBase64) {
      const a = new Audio(`data:audio/wav;base64,${audioBase64}`);
      a.play().catch(() => {});
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(fallbackText);
      u.lang = lang;
      window.speechSynthesis.speak(u);
    }
  };

  const handleSubmit = async () => {
    if (!book || !transcript.trim()) return;
    setError('');

    const parsedPage = anchorPage.trim() ? Math.max(0, Number(anchorPage) || 0) : undefined;
    const cleanChapter = anchorChapter.trim() || getBookActiveChapter(book).title;

    // In Light Reflection mode: save straight to personal Reflection Journal — no score, no spaced-review pressure
    if (isReflectMode) {
      const promptUsed = activeQuestionObj?.question || 'My reflection on this chapter';
      onSaveReflection(book.id, promptUsed, transcript.trim(), {
        chapterOrSection: cleanChapter,
        pageNumber: parsedPage || undefined,
        userApplicationExample: applicationDraft.trim() || undefined,
      });
      if (activeQuestionObj) {
        setAnsweredQuestionIds((prev) =>
          prev.includes(activeQuestionObj.id) ? prev : [...prev, activeQuestionObj.id],
        );
      }
      setReflectionSaved(true);
      return;
    }

    setEvaluating(true);
    try {
      const ch = getBookActiveChapter(book);
      const sourcePassage = ch.blocks.map((b) => b.text).join('\n');
      const contextualRecall = activeQuestionObj
        ? `Question: ${activeQuestionObj.question}\nReader answer: ${transcript.trim()}`
        : transcript.trim();
      const audioLang = feedbackLang || book.preferredAudioLanguage || languagePreferences.preferredAudioLanguage || 'en-IN';
      const chosenSpeaker =
        audioLang === 'hi-IN' || audioLang === 'mr-IN'
          ? 'kavya_hi_conversational'
          : languagePreferences.preferredTtsSpeaker || 'simran_en_customer';

      const res = await evaluateRecallWithPrismAndCompanion({
        bookTitle: book.title,
        chapterTitle: cleanChapter,
        sourcePassage,
        highlights: book.highlights,
        userRecall: contextualRecall,
        preferredLanguage: feedbackLang,
        audioLanguage: audioLang,
        memoryContext: buildMemoryContextSummary(userMemories),
        speakReply,
        speaker: chosenSpeaker,
      });

      const srs = computePrismSrsSchedule(res.prism.answers, book.nextReviewDays);
      const wasDue = isBookDueNow(book) || book.retentionPct === null;
      const xpReward = computePrismRecallXp(srs.masteryScore, 1, wasDue);
      const sessionId = `rec-${Date.now()}`;
      setSavedSessionId(sessionId);

      // Auto-save immediately so clicking Close / Esc never loses a graded recall
      onSaveSession({
        id: sessionId,
        bookId: book.id,
        bookTitle: book.title,
        chapterTitle: ch.title,
        chapterOrSection: cleanChapter,
        pageNumber: parsedPage || undefined,
        promptQuestion: activeQuestionObj?.question,
        userApplicationExample: applicationDraft.trim() || undefined,
        transcript: transcript.trim(),
        detectedLanguage: detectedLang,
        inputModality: usedVoice ? 'voice' : 'text',
        prismLatencyMs: res.prism.latencyMs,
        prismAnswers: res.prism.answers,
        retentionPct: srs.retentionPct,
        nextReviewDays: srs.nextReviewDays,
        nextReviewLabel: srs.nextReviewLabel,
        understood: res.companion.understood,
        missedNuance: res.companion.missedNuance,
        companionReply: res.companion.reply,
        followUpQuestion: res.companion.followUpQuestion,
        memoryCrystal: res.companion.memoryCrystal,
        xpEarned: xpReward.xp,
        createdAt: new Date().toISOString(),
        mode: res.mode,
      });

      const evalResult = {
        mode: res.mode,
        prismLatencyMs: res.prism.latencyMs,
        answers: res.prism.answers,
        understood: res.companion.understood,
        missedNuance: res.companion.missedNuance,
        reply: res.companion.reply,
        followUpQuestion: res.companion.followUpQuestion,
        memoryCrystal: res.companion.memoryCrystal,
        audioBase64: res.tts?.audioBase64 || null,
        xpEarned: xpReward.xp,
        xpTier: xpReward.tier,
        saved: true,
      };
      setResult(evalResult);
      if (activeQuestionObj) {
        setAnsweredQuestionIds((prev) =>
          prev.includes(activeQuestionObj.id) ? prev : [...prev, activeQuestionObj.id],
        );
      }

      if (speakReply) {
        playCompanionAudio(evalResult.audioBase64, evalResult.reply, book.language);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check your recall right now.');
    } finally {
      setEvaluating(false);
    }
  };

  const handleAnswerAnother = () => {
    const nextUnanswered = questions.find((q) => !answeredQuestionIds.includes(q.id));
    if (nextUnanswered) {
      setSelectedQuestionId(nextUnanswered.id);
    } else if (book) {
      void loadQuestions(book, true);
      return;
    }
    setTranscript('');
    setApplicationDraft('');
    setApplicationSaved(false);
    setAppliedConfirmed(false);
    setSavedSessionId(null);
    setReflectionSaved(false);
    setFollowUpDraft('');
    setFollowUpSaved(false);
    setResult(null);
    setError('');
  };

  const srs = result ? computePrismSrsSchedule(result.answers, book?.nextReviewDays || 1) : null;

  return (
    <dialog
      ref={dialogRef}
      className="mempa-dialog"
      style={{ inlineSize: 'min(900px, calc(100dvw - 1.5rem))' }}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      {book && (
        <>
          <div className="dialog-header">
            <div>
              <div className="section-kicker">
                {isReflectMode ? 'Light Reflection · Unscored' : 'Recall & Self-Explanation'}
              </div>
              <h1 id={titleId} className="dialog-title">
                {book.title}
              </h1>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBlockStart: '0.25rem', fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
                <span>Explain in your own words before peeking — English, Hindi, Kannada, Tamil &amp; more.</span>
                <select
                  aria-label="Feedback and audio language"
                  value={feedbackLang}
                  onChange={(e) => setFeedbackLang(e.target.value as SupportedLanguageCode)}
                  style={{ padding: '0.16rem 0.42rem', borderRadius: '7px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', color: 'var(--ink-primary)', fontSize: '0.73rem' }}
                >
                  <option value="en-IN">Feedback: English</option>
                  <option value="hi-IN">Feedback: Hindi / Hinglish</option>
                  <option value="kn-IN">Feedback: Kannada (ಕನ್ನಡ)</option>
                  <option value="ta-IN">Feedback: Tamil (தமிழ்)</option>
                  <option value="te-IN">Feedback: Telugu (తెలుగు)</option>
                  <option value="bn-IN">Feedback: Bengali (বাংলা)</option>
                  <option value="mr-IN">Feedback: Marathi (मराठी)</option>
                </select>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  style={{ padding: '0.12rem 0.45rem', fontSize: '0.72rem', textDecoration: 'underline' }}
                  onClick={() => {
                    onChangeReadingMode(book.id, 'leisure');
                    onClose();
                  }}
                >
                  Skip recall for this book (Just Enjoy)
                </button>
              </div>
            </div>
            <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close dialog">
              <X size={16} />
            </button>
          </div>

          <div className="dialog-body">
            <div className="voice-reflection-grid">
              {/* LEFT 6 COLS: Calm Voice Capture, Questions & Transcript */}
              <div className="voice-capture-panel">
                {/* Intelligent Chapter-Grounded Questions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                    <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', textTransform: 'uppercase' }}>
                      Chapter prompts
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => loadQuestions(book, true)}
                      disabled={loadingQuestions}
                    >
                      <RefreshCw size={12} className={loadingQuestions ? 'spin-icon' : ''} />{' '}
                      {loadingQuestions ? 'Crafting…' : 'New prompts'}
                    </button>
                  </div>

                  {questionNotice && (
                    <div style={{ fontSize: '0.75rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                      {questionNotice}
                    </div>
                  )}

                  {loadingQuestions ? (
                    <div style={{ padding: '0.8rem', borderRadius: '8px', background: 'var(--bg-card)', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                      Crafting 3 fresh prompts from what you read…
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                      {questions.map((q) => {
                        const selected = selectedQuestionId === q.id;
                        const answered = answeredQuestionIds.includes(q.id);
                        return (
                          <button
                            key={q.id}
                            type="button"
                            onClick={() => {
                              setSelectedQuestionId(q.id);
                              if (reflectionSaved || result) {
                                setReflectionSaved(false);
                                setResult(null);
                                setTranscript('');
                              }
                            }}
                            style={{
                              padding: '0.6rem 0.78rem',
                              borderRadius: 'var(--radius-sm)',
                              border: selected ? '1.5px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                              background: selected ? 'var(--bg-card)' : 'transparent',
                              textAlign: 'left',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '0.18rem',
                            }}
                          >
                            <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.68rem', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.06em', color: selected ? 'var(--brand-forest)' : 'var(--ink-muted)' }}>
                              <span>{q.angleLabel}</span>
                              {answered && <span style={{ color: 'var(--brand-forest)' }}>✓ Answered</span>}
                            </span>
                            <span style={{ fontFamily: 'var(--font-serif)', fontSize: '0.92rem', lineHeight: 1.44, color: 'var(--ink-primary)' }}>
                              {q.question}
                            </span>
                          </button>
                        );
                      })}

                      <button
                        type="button"
                        onClick={() => setSelectedQuestionId('free')}
                        style={{
                          padding: '0.42rem 0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          border: selectedQuestionId === 'free' ? '1.5px solid var(--brand-forest)' : '1px dashed var(--border-strong)',
                          background: selectedQuestionId === 'free' ? 'var(--bg-card)' : 'transparent',
                          textAlign: 'left',
                          fontSize: '0.76rem',
                          color: 'var(--ink-secondary)',
                          fontWeight: 500,
                        }}
                      >
                        Or summarize freely in your own words
                      </button>
                    </div>
                  )}
                </div>

                {/* Quiet Periwinkle Voice Capture Row (Stitch VoiceReflection.html) */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', padding: '0.7rem 0.85rem', borderRadius: 'var(--radius-sm)', background: 'var(--bg-card)', border: '1px solid var(--border-hairline)', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${recording ? 'btn-amber' : ''}`}
                      style={{
                        inlineSize: '40px',
                        blockSize: '40px',
                        borderRadius: '999px',
                        padding: 0,
                        background: recording ? 'var(--brand-coral)' : 'var(--bg-periwinkle-soft)',
                        color: recording ? '#fff' : 'var(--brand-periwinkle)',
                        borderColor: 'transparent',
                      }}
                      onClick={handleToggleRecord}
                      aria-label={recording ? 'Stop recording' : 'Speak your reflection'}
                    >
                      {recording ? <Square size={15} /> : <Mic size={18} />}
                    </button>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        {recording && (
                          <span className="quiet-wave" aria-hidden="true">
                            <span style={{ height: `${Math.max(8, Math.min(20, Math.round(micLevel * 22 + 8)))}px` }} />
                            <span style={{ height: `${Math.max(10, Math.min(22, Math.round(micLevel * 26 + 10)))}px` }} />
                            <span style={{ height: `${Math.max(8, Math.min(18, Math.round(micLevel * 20 + 8)))}px` }} />
                            <span style={{ height: `${Math.max(6, Math.min(16, Math.round(micLevel * 18 + 6)))}px` }} />
                          </span>
                        )}
                        <span className="font-mono-sm" style={{ color: recording ? 'var(--brand-periwinkle)' : 'var(--ink-primary)', fontWeight: 600 }}>
                          {recording ? 'Listening…' : transcribing ? 'Transcribing…' : 'Speak across languages'}
                        </span>
                      </div>
                      <span style={{ fontSize: '0.72rem', color: 'var(--ink-muted)' }}>
                        Auto-detects script &amp; Romanized terms
                      </span>
                    </div>
                  </div>

                  <select
                    aria-label="Spoken language preference"
                    value={sttMode}
                    onChange={(e) => setSttMode(e.target.value as 'codemix' | 'transcribe' | 'translate')}
                    style={{ padding: '0.24rem 0.45rem', borderRadius: '6px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', color: 'var(--ink-primary)', fontSize: '0.73rem' }}
                  >
                    <option value="codemix">Code-mixed (Indic + EN)</option>
                    <option value="transcribe">Keep original script</option>
                    <option value="translate">Translate to English</option>
                  </select>
                </div>

                {/* Source Anchor (Chapter/Section + Page #) */}
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                  <label style={{ flex: '1 1 160px', display: 'flex', flexDirection: 'column', gap: '0.18rem', fontSize: '0.71rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                    Chapter / Section
                    <input
                      type="text"
                      value={anchorChapter}
                      onChange={(e) => setAnchorChapter(e.target.value)}
                      placeholder="e.g., Ch. IV"
                      style={{ padding: '0.36rem 0.55rem', borderRadius: '7px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', color: 'var(--ink-primary)', fontSize: '0.78rem' }}
                    />
                  </label>
                  <label style={{ inlineSize: '92px', display: 'flex', flexDirection: 'column', gap: '0.18rem', fontSize: '0.71rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                    Page #
                    <input
                      type="number"
                      min={1}
                      value={anchorPage}
                      onChange={(e) => setAnchorPage(e.target.value)}
                      placeholder="opt."
                      style={{ padding: '0.36rem 0.55rem', borderRadius: '7px', border: '1px solid var(--border-hairline)', background: 'var(--bg-card)', color: 'var(--ink-primary)', fontSize: '0.78rem' }}
                    />
                  </label>
                </div>

                <div>
                  <label
                    htmlFor="recall-transcript"
                    style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.76rem', fontWeight: 600, marginBlockEnd: '0.3rem' }}
                  >
                    <span>{isReflectMode ? 'Your Reflection' : 'Your Answer'}</span>
                    {!isReflectMode && (
                      <label style={{ fontWeight: 500, color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.3rem', cursor: 'pointer' }}>
                        <input type="checkbox" checked={speakReply} onChange={(e) => setSpeakReply(e.target.checked)} />
                        Read feedback aloud
                      </label>
                    )}
                  </label>
                  <textarea
                    id="recall-transcript"
                    rows={4}
                    className={detectIndicScriptClass(transcript)}
                    placeholder={
                      activeQuestionObj
                        ? `Answer in English, ಕನ್ನಡ, हिन्दी, or Hinglish…`
                        : 'Share the main idea that stood out to you…'
                    }
                    value={transcript}
                    onChange={(e) => setTranscript(e.target.value)}
                    style={{
                      inlineSize: '100%',
                      padding: '0.7rem 0.8rem',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--border-strong)',
                      background: 'var(--bg-card)',
                      color: 'var(--ink-primary)',
                      fontSize: '0.88rem',
                      lineHeight: 1.6,
                      resize: 'vertical',
                    }}
                  />
                </div>

                {error && (
                  <div style={{ padding: '0.55rem 0.75rem', borderRadius: '8px', background: 'var(--bg-coral-soft)', color: 'var(--brand-coral)', fontSize: '0.8rem' }}>
                    {error}
                  </div>
                )}
              </div>

              {/* RIGHT 6 COLS: mempa Understanding Feedback (Stitch VoiceReflection.html) */}
              <div className="voice-understanding-panel">
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                    <OrganicThreadMark state={evaluating ? 'thinking' : 'connected'} startTone="coral" size="sm" />
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand-periwinkle)' }}>
                      mempa understood
                    </span>
                  </div>
                  {result && srs && (
                    <span className="font-mono-sm" style={{ color: 'var(--brand-forest)' }}>
                      {srs.masteryLabel} · {srs.retentionPct}% · Next: {srs.nextReviewLabel}
                    </span>
                  )}
                </div>

                {reflectionSaved && (
                  <div className="ai-moment-periwinkle">
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontWeight: 600, color: 'var(--brand-forest)' }}>
                      <BookHeart size={16} /> Saved to Book Notes &amp; Ideas.
                    </span>
                  </div>
                )}

                {!result && !reflectionSaved && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem', paddingBlockStart: '0.25rem' }}>
                    <ThoughtWorthKeeping
                      eyebrow="Thought worth keeping"
                      excerpt="Speak or write naturally in English, Hindi, Kannada, Tamil, or code-mixed Hinglish — mempa will distill your takeaway without losing your voice."
                      italic={false}
                    />
                    <SomethingConnects eyebrow="Something connects">
                      <p style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.55, color: 'var(--ink-secondary)' }}>
                        Once you check your answer, mempa highlights what you grasped, any missed nuance from the chapter, and a gentle follow-up to anchor the idea.
                      </p>
                    </SomethingConnects>
                  </div>
                )}

                {result && srs && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                    <ThoughtWorthKeeping
                      eyebrow="Thought worth keeping"
                      excerpt={result.memoryCrystal}
                      meta={result.understood}
                      italic={false}
                      action={
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.12rem 0.35rem', fontSize: '0.74rem' }}
                          onClick={() => playCompanionAudio(result.audioBase64, result.reply, feedbackLang)}
                        >
                          <Volume2 size={12} /> Replay Voice
                        </button>
                      }
                    />

                    <SomethingConnects eyebrow="Nuance & connection">
                      <p className={detectIndicScriptClass(result.missedNuance)} style={{ margin: 0, fontSize: '0.84rem', lineHeight: 1.56, color: 'var(--ink-primary)' }}>
                        {result.missedNuance}
                      </p>
                    </SomethingConnects>

                    {/* Anchor Real-Life Application Example */}
                    {savedSessionId && (
                      <div className="ai-moment-butter" style={{ padding: '0.8rem 0.95rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                          <span className="ai-moment-eyebrow ai-eyebrow-butter">Anchor with a real-life example</span>
                          {onToggleRecallApplied && (
                            <button
                              type="button"
                              className={`btn btn-sm ${appliedConfirmed ? 'btn-primary' : ''}`}
                              style={{ fontSize: '0.71rem', padding: '0.16rem 0.5rem' }}
                              onClick={() => {
                                onToggleRecallApplied(savedSessionId);
                                setAppliedConfirmed((v) => !v);
                              }}
                            >
                              <CheckCircle2 size={12} /> {appliedConfirmed ? 'Applied' : 'Mark applied'}
                            </button>
                          )}
                        </div>
                        {applicationSaved ? (
                          <div style={{ fontSize: '0.78rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                            ✓ Personal application saved to this takeaway.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                            <input
                              type="text"
                              placeholder="Where will you use this idea this week?"
                              value={applicationDraft}
                              onChange={(e) => setApplicationDraft(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && applicationDraft.trim()) {
                                  onUpdateRecallExample(savedSessionId, applicationDraft.trim());
                                  setApplicationSaved(true);
                                }
                              }}
                              style={{ flex: 1, minInlineSize: '150px', padding: '0.36rem 0.55rem', borderRadius: '6px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', color: 'var(--ink-primary)', fontSize: '0.8rem' }}
                            />
                            <button
                              type="button"
                              className="btn-butter-primary"
                              style={{ padding: '0.28rem 0.65rem', fontSize: '0.76rem' }}
                              disabled={!applicationDraft.trim()}
                              onClick={() => {
                                onUpdateRecallExample(savedSessionId, applicationDraft.trim());
                                setApplicationSaved(true);
                              }}
                            >
                              Save
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* One for you to consider (Follow-Up) */}
                    {result.followUpQuestion && (
                      <OneToConsider
                        question={result.followUpQuestion}
                        action={
                          followUpSaved ? (
                            <span style={{ fontSize: '0.78rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                              ✓ Saved to Book Notes.
                            </span>
                          ) : (
                            <div style={{ display: 'flex', gap: '0.4rem', inlineSize: '100%' }}>
                              <input
                                type="text"
                                placeholder="Reply with a quick thought…"
                                value={followUpDraft}
                                onChange={(e) => setFollowUpDraft(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' && followUpDraft.trim()) {
                                    onSaveReflection(book.id, result.followUpQuestion, followUpDraft.trim(), {
                                      chapterOrSection: anchorChapter.trim() || undefined,
                                      pageNumber: anchorPage.trim() ? Number(anchorPage) || undefined : undefined,
                                    });
                                    setFollowUpSaved(true);
                                  }
                                }}
                                style={{ flex: 1, padding: '0.38rem 0.6rem', borderRadius: '6px', border: '1px solid var(--border-strong)', background: 'var(--bg-card)', color: 'var(--ink-primary)', fontSize: '0.8rem' }}
                              />
                              <button
                                type="button"
                                className="btn btn-primary btn-sm"
                                disabled={!followUpDraft.trim()}
                                onClick={() => {
                                  onSaveReflection(book.id, result.followUpQuestion, followUpDraft.trim(), {
                                    chapterOrSection: anchorChapter.trim() || undefined,
                                    pageNumber: anchorPage.trim() ? Number(anchorPage) || undefined : undefined,
                                  });
                                  setFollowUpSaved(true);
                                }}
                              >
                                Save
                              </button>
                            </div>
                          )
                        }
                      />
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          <div className="dialog-footer">
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-muted)' }}>
              {result?.saved || reflectionSaved
                ? 'Saved automatically.'
                : isReflectMode
                  ? 'Saved privately as a reading note (unscored).'
                  : 'Saves automatically once checked.'}
            </span>
            <div style={{ display: 'flex', gap: '0.45rem' }}>
              {!result && !reflectionSaved ? (
                <>
                  <button type="button" className="btn btn-ghost" onClick={onClose}>
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSubmit}
                    disabled={evaluating || !transcript.trim()}
                  >
                    <OrganicThreadMark state={evaluating ? 'thinking' : 'connected'} size="sm" />{' '}
                    {evaluating ? 'Checking…' : isReflectMode ? 'Save Reflection' : 'Check My Answer'}
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn" onClick={handleAnswerAnother}>
                    {questions.some((q) => !answeredQuestionIds.includes(q.id))
                      ? 'Answer Next Question →'
                      : 'Generate 3 Fresh Questions'}
                  </button>
                  <button type="button" className="btn btn-primary" onClick={onClose}>
                    <CheckCircle2 size={15} /> Done
                  </button>
                </>
              )}
            </div>
          </div>
        </>
      )}
    </dialog>
  );
}
