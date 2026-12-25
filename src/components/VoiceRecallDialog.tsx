import { useEffect, useId, useRef, useState } from 'react';
import {
  BookHeart,
  CheckCircle2,
  Lightbulb,
  Mic,
  RefreshCw,
  Sparkles,
  Square,
  Volume2,
  X,
} from 'lucide-react';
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
            {/* Intelligent Chapter-Grounded Questions */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.76rem', fontWeight: 700, color: 'var(--brand-forest)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                  <Lightbulb size={14} /> Intelligent Questions from This Chapter
                </span>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => loadQuestions(book, true)}
                  disabled={loadingQuestions}
                >
                  <RefreshCw size={12} className={loadingQuestions ? 'spin-icon' : ''} />{' '}
                  {loadingQuestions ? 'Crafting…' : 'New questions'}
                </button>
              </div>

              {questionNotice && (
                <div style={{ fontSize: '0.75rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                  {questionNotice}
                </div>
              )}

              {loadingQuestions ? (
                <div style={{ padding: '0.9rem', borderRadius: '10px', background: 'var(--bg-paper)', fontSize: '0.82rem', color: 'var(--ink-muted)' }}>
                  Crafting 3 fresh questions from what you read…
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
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
                          padding: '0.68rem 0.85rem',
                          borderRadius: '11px',
                          border: selected ? '1.5px solid var(--brand-forest)' : '1px solid var(--border-hairline)',
                          background: selected ? 'var(--bg-sage-soft)' : 'var(--bg-paper)',
                          textAlign: 'left',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '0.22rem',
                        }}
                      >
                        <span style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.68rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: selected ? 'var(--brand-forest)' : 'var(--ink-muted)' }}>
                          <span>{q.angleLabel}</span>
                          {answered && <span style={{ color: 'var(--brand-forest)' }}>✓ Answered</span>}
                        </span>
                        <span style={{ fontFamily: 'var(--font-serif)', fontSize: '0.94rem', lineHeight: 1.42, color: 'var(--ink-primary)' }}>
                          {q.question}
                        </span>
                      </button>
                    );
                  })}

                  <button
                    type="button"
                    onClick={() => setSelectedQuestionId('free')}
                    style={{
                      padding: '0.48rem 0.8rem',
                      borderRadius: '9px',
                      border: selectedQuestionId === 'free' ? '1.5px solid var(--brand-forest)' : '1px dashed var(--border-strong)',
                      background: selectedQuestionId === 'free' ? 'var(--bg-sage-soft)' : 'transparent',
                      textAlign: 'left',
                      fontSize: '0.78rem',
                      color: 'var(--ink-secondary)',
                      fontWeight: 600,
                    }}
                  >
                    Or skip the prompt and summarize in your own words
                  </button>
                </div>
              )}
            </div>

            {/* Voice Mic Capture */}
            <div className="mic-record-box" style={{ padding: '0.95rem 1.1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.95rem', inlineSize: '100%', justifyContent: 'center', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  className={`mic-circle-btn ${recording ? 'recording voice-orb-active' : ''}`}
                  style={{ inlineSize: '56px', blockSize: '56px' }}
                  onClick={handleToggleRecord}
                  aria-label={recording ? 'Stop recording' : 'Speak your answer'}
                >
                  {recording ? <Square size={18} /> : <Mic size={20} />}
                </button>

                <div style={{ textAlign: 'left' }}>
                  <div style={{ fontSize: '0.86rem', fontWeight: 600 }}>
                    {recording
                      ? 'Listening… tap again when finished'
                      : transcribing
                        ? 'Turning your voice into text…'
                        : 'Tap to speak your answer (or type below)'}
                  </div>
                  <details style={{ fontSize: '0.73rem', color: 'var(--ink-muted)', marginBlockStart: '0.2rem' }}>
                    <summary style={{ cursor: 'pointer' }}>Voice language options</summary>
                    <div style={{ marginBlockStart: '0.35rem' }}>
                      <select
                        aria-label="Spoken language preference"
                        value={sttMode}
                        onChange={(e) => setSttMode(e.target.value as 'codemix' | 'transcribe' | 'translate')}
                        style={{
                          padding: '0.26rem 0.5rem',
                          borderRadius: '8px',
                          border: '1px solid var(--border-hairline)',
                          background: 'var(--bg-card)',
                          fontSize: '0.75rem',
                        }}
                      >
                        <option value="codemix">Auto (English + Hindi / Hinglish)</option>
                        <option value="transcribe">Keep original script</option>
                        <option value="translate">Translate speech to English</option>
                      </select>
                    </div>
                  </details>
                </div>

                {recording && (
                  <div className="wave-bars" aria-hidden="true">
                    {[0.5, 0.9, 1.2, 0.8, 1.3, 1.0, 0.6].map((mult, i) => (
                      <div
                        key={i}
                        className="wave-bar"
                        style={{ height: `${Math.max(6, Math.min(26, Math.round(micLevel * 28 * mult + 5)))}px` }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Source Anchor (Chapter/Section + Page #) */}
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
              <label style={{ flex: '1 1 200px', display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                Chapter / Section Anchor
                <input
                  type="text"
                  value={anchorChapter}
                  onChange={(e) => setAnchorChapter(e.target.value)}
                  placeholder="e.g., Chapter 4 · Barbell Strategy"
                  style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', color: 'var(--ink-primary)', fontSize: '0.8rem' }}
                />
              </label>
              <label style={{ inlineSize: '105px', display: 'flex', flexDirection: 'column', gap: '0.2rem', fontSize: '0.72rem', fontWeight: 600, color: 'var(--ink-muted)' }}>
                Page # (opt.)
                <input
                  type="number"
                  min={1}
                  value={anchorPage}
                  onChange={(e) => setAnchorPage(e.target.value)}
                  placeholder="e.g., 42"
                  style={{ padding: '0.4rem 0.6rem', borderRadius: '8px', border: '1px solid var(--border-hairline)', background: 'var(--bg-paper)', color: 'var(--ink-primary)', fontSize: '0.8rem' }}
                />
              </label>
            </div>

            <div>
              <label
                htmlFor="recall-transcript"
                style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 600, marginBlockEnd: '0.35rem' }}
              >
                <span>{isReflectMode ? 'Your Reflection' : 'Your Answer'}</span>
                {!isReflectMode && (
                  <label style={{ fontWeight: 500, color: 'var(--ink-secondary)', display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                    <input type="checkbox" checked={speakReply} onChange={(e) => setSpeakReply(e.target.checked)} />
                    Read feedback aloud
                  </label>
                )}
              </label>
              <textarea
                id="recall-transcript"
                rows={3}
                placeholder={
                  activeQuestionObj
                    ? `Answer: ${activeQuestionObj.question}`
                    : 'Share the main idea that stood out to you…'
                }
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                style={{
                  inlineSize: '100%',
                  padding: '0.75rem',
                  borderRadius: '12px',
                  border: '1px solid var(--border-strong)',
                  background: 'var(--bg-card)',
                  fontSize: '0.88rem',
                  lineHeight: 1.5,
                  resize: 'vertical',
                }}
              />
            </div>

            {error && (
              <div style={{ padding: '0.65rem 0.85rem', borderRadius: '10px', background: '#fcebe8', color: '#992d1f', fontSize: '0.82rem' }}>
                {error}
              </div>
            )}

            {reflectionSaved && (
              <div className="surface-card" style={{ padding: '0.95rem 1.05rem', background: 'var(--bg-sage-soft)', borderColor: 'rgba(35,93,70,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.55rem', fontSize: '0.86rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem' }}>
                  <BookHeart size={17} /> Saved to Book Notes &amp; Ideas.
                </span>
              </div>
            )}

            {result && srs && (
              <div className="surface-card" style={{ padding: '1.05rem 1.15rem', background: 'var(--bg-sage-soft)', borderColor: 'rgba(35,93,70,0.25)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBlockEnd: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                    <CheckCircle2 size={16} color="#235D46" />
                    <strong style={{ fontSize: '0.94rem', color: 'var(--brand-forest)' }}>
                      {srs.masteryLabel} · {srs.retentionPct}% recall
                    </strong>
                  </div>
                  <span className="pill pill-sage">Next review: {srs.nextReviewLabel}</span>
                </div>

                <p style={{ margin: '0 0 0.65rem', fontSize: '0.9rem', lineHeight: 1.55, color: 'var(--ink-primary)' }}>
                  {srs.plainSummary}
                </p>

                <div style={{ padding: '0.78rem 0.92rem', borderRadius: '10px', background: 'var(--bg-card)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.74rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--brand-forest)' }}>
                      Source-Grounded Evaluation
                    </span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => playCompanionAudio(result.audioBase64, result.reply, feedbackLang)}
                    >
                      <Volume2 size={12} /> Replay Voice
                    </button>
                  </div>
                  <div style={{ fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--ink-primary)' }}>
                    <strong style={{ color: 'var(--brand-forest)' }}>Understood:</strong> {result.understood}
                  </div>
                  <div style={{ fontSize: '0.84rem', lineHeight: 1.5, color: 'var(--ink-secondary)' }}>
                    <strong style={{ color: 'var(--brand-amber)' }}>Missed / Nuance to Add:</strong> {result.missedNuance}
                  </div>
                  <div style={{ paddingTop: '0.35rem', borderBlockStart: '1px solid var(--border-hairline)', fontSize: '0.86rem', lineHeight: 1.5, fontWeight: 500 }}>
                    <strong>Saved Takeaway:</strong> “{result.memoryCrystal}”
                  </div>
                </div>

                {/* Anchor a Personal Real-World Application Example + Applied Confirmation */}
                {savedSessionId && (
                  <div style={{ marginBlockStart: '0.7rem', padding: '0.72rem 0.9rem', borderRadius: '10px', background: 'var(--bg-amber-soft)', border: '1px solid rgba(217, 130, 43, 0.28)', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                      <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#824b17' }}>
                        Anchor With Your Own Real-Life Example (Optional)
                      </div>
                      {onToggleRecallApplied && (
                        <button
                          type="button"
                          className={`btn btn-sm ${appliedConfirmed ? 'btn-primary' : ''}`}
                          style={{ fontSize: '0.71rem', padding: '0.18rem 0.55rem' }}
                          onClick={() => {
                            onToggleRecallApplied(savedSessionId);
                            setAppliedConfirmed((v) => !v);
                          }}
                        >
                          <CheckCircle2 size={12} />{' '}
                          {appliedConfirmed ? 'Applied in real life' : 'Mark as applied'}
                        </button>
                      )}
                    </div>
                    {applicationSaved ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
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
                          style={{
                            flex: 1,
                            minInlineSize: '180px',
                            padding: '0.4rem 0.65rem',
                            borderRadius: '8px',
                            border: '1px solid var(--border-strong)',
                            background: 'var(--bg-card)',
                            fontSize: '0.82rem',
                          }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          disabled={!applicationDraft.trim()}
                          onClick={() => {
                            onUpdateRecallExample(savedSessionId, applicationDraft.trim());
                            setApplicationSaved(true);
                          }}
                        >
                          Save Example
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {/* Turn 2: Optional Conversational Follow-Up */}
                {result.followUpQuestion && (
                  <div style={{ marginBlockStart: '0.7rem', padding: '0.75rem 0.9rem', borderRadius: '10px', background: 'var(--bg-paper)', border: '1px solid var(--border-hairline)', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: 'var(--brand-amber)' }}>
                      Go One Layer Deeper
                    </div>
                    <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.92rem', color: 'var(--ink-primary)' }}>
                      “{result.followUpQuestion}”
                    </div>
                    {followUpSaved ? (
                      <div style={{ fontSize: '0.8rem', color: 'var(--brand-forest)', fontWeight: 600 }}>
                        ✓ Follow-up thought saved to your Book Notes.
                      </div>
                    ) : (
                      <div style={{ display: 'flex', gap: '0.4rem' }}>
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
                          style={{
                            flex: 1,
                            padding: '0.42rem 0.65rem',
                            borderRadius: '8px',
                            border: '1px solid var(--border-strong)',
                            background: 'var(--bg-card)',
                            fontSize: '0.82rem',
                          }}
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
                          Save Reply
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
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
                    <Sparkles size={14} />{' '}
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
