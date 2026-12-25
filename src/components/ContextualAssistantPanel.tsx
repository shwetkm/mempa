import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BookMarked,
  BookOpen,
  BookmarkPlus,
  Check,
  Loader2,
  MessageSquarePlus,
  Mic,
  Send,
  ShieldAlert,
  Square,
  X,
} from 'lucide-react';
import type {
  AssistantMessage,
  AssistantScope,
  Book,
  ReaderJumpTarget,
  RecallSession,
  SourceType,
  SupportedLanguageCode,
  UserMemory,
} from '../types/mempa';
import { inferSourceType } from '../lib/coach';
import { discussWithAssistant, transcribeRecallWithSaaras } from '../lib/sarvamApi';
import { WavVoiceRecorder } from '../lib/audioRecorder';
import { detectIndicScriptClass, LANG_SHORT_NATIVE } from '../lib/indicTypography';
import { OrganicThreadMark } from './BrandMarks';

type ContextualAssistantPanelProps = {
  open: boolean;
  book: Book;
  chapterTitle: string;
  currentPage?: number;
  selectedPassage?: string;
  selectedBlockId?: string;
  allBooks: Book[];
  recalls: RecallSession[];
  userMemories: UserMemory[];
  personalizationEnabled: boolean;
  responseLanguage: SupportedLanguageCode;
  onChangeResponseLanguage?: (lang: SupportedLanguageCode) => void;
  onClearSelectedPassage: () => void;
  onClose: () => void;
  onSaveAsNote: (text: string, blockId?: string, pageNumber?: number) => void;
  onSaveAsTakeaway: (params: {
    bookId: string;
    chapterOrSection: string;
    pageNumber?: number;
    sourceQuote?: string;
    blockId?: string;
    takeawayText: string;
    userNote?: string;
  }) => void;
  onOpenBook?: (bookId: string, jump?: Omit<ReaderJumpTarget, 'bookId'>) => void;
};

const INLINE_EXPLAIN_LANGS: SupportedLanguageCode[] = ['en-IN', 'kn-IN', 'hi-IN'];

const SOURCE_STARTERS: Record<SourceType, string[]> = {
  book_nonfiction: [
    'Explain this passage simply',
    'Give me a concrete example',
    'What assumptions are being made?',
    'Ask me a question about this chapter',
  ],
  fiction: [
    'What motivates the characters in this scene?',
    'What themes or symbolism stand out so far?',
    'Explore an interpretation (spoiler-safe)',
  ],
  research_paper: [
    'Evaluate the central claim and evidence',
    'Explain the methodology clearly',
    'What are the key limitations here?',
  ],
  article_essay: [
    'What is the author really arguing?',
    'What assumptions are hidden in this argument?',
    'Give me the strongest counterargument',
  ],
  textbook_pdf: [
    'Explain this concept step by step',
    'Walk through a worked example',
    'Give me a practice question to test my grasp',
  ],
  physical_book: [
    'Summarize the key threads from my notes so far',
    'Challenge the main idea I highlighted',
    'What questions should I watch for in the next pages?',
  ],
};

const LIBRARY_STARTERS = [
  'How does this connect to another book in my library?',
  'Have I read a conflicting view elsewhere?',
  'What else have I learned about this topic?',
];

export function ContextualAssistantPanel({
  open,
  book,
  chapterTitle,
  currentPage,
  selectedPassage = '',
  selectedBlockId,
  allBooks,
  recalls,
  userMemories,
  personalizationEnabled,
  responseLanguage,
  onChangeResponseLanguage,
  onClearSelectedPassage,
  onClose,
  onSaveAsNote,
  onSaveAsTakeaway,
  onOpenBook,
}: ContextualAssistantPanelProps) {
  const [scope, setScope] = useState<'source' | 'library'>('source');
  const [activeExplainLang, setActiveExplainLang] = useState<SupportedLanguageCode>(responseLanguage);
  const [messages, setMessages] = useState<AssistantMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [recording, setRecording] = useState(false);
  const [allowSpoilers, setAllowSpoilers] = useState(false);
  const [allowExternal, setAllowExternal] = useState(false);
  const [error, setError] = useState('');
  const recorderRef = useRef<WavVoiceRecorder | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setActiveExplainLang(responseLanguage);
  }, [responseLanguage]);

  const explainLangOptions = useMemo<SupportedLanguageCode[]>(() => {
    if (INLINE_EXPLAIN_LANGS.includes(activeExplainLang)) return INLINE_EXPLAIN_LANGS;
    return [...INLINE_EXPLAIN_LANGS, activeExplainLang];
  }, [activeExplainLang]);

  const sourceType = inferSourceType(book);
  const isFiction = sourceType === 'fiction';
  const isPhysical = sourceType === 'physical_book';

  useEffect(() => {
    setMessages([]);
    setAllowSpoilers(false);
    setError('');
  }, [book.id]);

  useEffect(() => {
    if (open) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, open]);

  const starterActions = useMemo(
    () => (scope === 'source' ? SOURCE_STARTERS[sourceType] : LIBRARY_STARTERS),
    [scope, sourceType],
  );

  if (!open) return null;

  const handleSend = async (promptOverride?: string, spoilerOverride?: boolean) => {
    const text = (promptOverride ?? draft).trim();
    if (!text || busy) return;
    setError('');
    const userMsg: AssistantMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: text,
      createdAt: new Date().toISOString(),
      scope: scope as AssistantScope,
      sourceBookIds: [book.id],
      selectedPassage: selectedPassage || undefined,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    if (!promptOverride) setDraft('');
    setBusy(true);

    try {
      const res = await discussWithAssistant({
        message: text,
        history: nextHistory.slice(-6),
        scope: scope === 'source' ? 'source' : 'library',
        activeBook: book,
        selectedPassage,
        libraryBooks: allBooks.filter((b) => !b.archived),
        recalls,
        userMemories: personalizationEnabled ? userMemories : [],
        allowExternal,
        allowSpoilers: spoilerOverride ?? allowSpoilers,
        responseLanguage: activeExplainLang,
      });

      const assistantMsg: AssistantMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: res.answer,
        createdAt: new Date().toISOString(),
        scope: scope as AssistantScope,
        sourceBookIds: [book.id],
        sourceGrounding: res.sourceGrounding,
        userNotesReferenced: res.userNotesReferenced,
        analysisNote: res.analysisNote,
        externalKnowledgeUsed: res.externalKnowledgeUsed,
        externalSources: res.externalSources,
        externalCitations: res.externalCitations,
        uncertaintyNote: res.uncertaintyNote,
        suggestedTakeaway: res.suggestedTakeaway,
        spoilerWarning: res.spoilerWarning,
        savedAs: null,
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Assistant could not respond right now.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleVoice = async () => {
    if (recording) {
      setRecording(false);
      setBusy(true);
      try {
        const wav = await recorderRef.current!.stop();
        const stt = await transcribeRecallWithSaaras({
          audioBase64: wav.base64,
          mimeType: wav.mimeType,
          languageCode: 'auto',
          mode: 'codemix',
          keyterms: book.keyterms || [],
          bookTitle: book.title,
        });
        if (stt.transcript?.trim()) {
          setDraft((prev) => (prev ? `${prev} ${stt.transcript.trim()}` : stt.transcript.trim()));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not transcribe voice input.');
      } finally {
        setBusy(false);
      }
      return;
    }

    setError('');
    try {
      const rec = new WavVoiceRecorder();
      await rec.start();
      recorderRef.current = rec;
      setRecording(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Microphone unavailable — type your question below.');
    }
  };

  const markSaved = (msgId: string, kind: 'note' | 'takeaway') => {
    setMessages((prev) => prev.map((m) => (m.id === msgId ? { ...m, savedAs: kind } : m)));
  };

  return (
    <aside className="contextual-assistant-panel" aria-label="Contextual reading assistant">
      {/* Header: Organic Thread Mark + Inline Explain in EN / ಕನ್ನಡ / हिन्दी (Stitch DirAReader.html) */}
      <div className="cap-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', flex: 1 }}>
          <OrganicThreadMark state={busy ? 'thinking' : 'connected'} startTone="coral" size="sm" />
          <span style={{ fontSize: '0.72rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand-periwinkle)' }}>
            Explain in
          </span>
          <div className="cap-lang-switcher" role="group" aria-label="Explanation language">
            {explainLangOptions.map((code) => {
              const label = LANG_SHORT_NATIVE[code] || code;
              const isActive = activeExplainLang === code;
              return (
                <button
                  key={code}
                  type="button"
                  className={`cap-lang-btn ${isActive ? 'active' : ''} ${detectIndicScriptClass(label)}`}
                  aria-pressed={isActive}
                  onClick={() => {
                    setActiveExplainLang(code);
                    onChangeResponseLanguage?.(code);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose} aria-label="Close contextual assistant">
          <X size={15} />
        </button>
      </div>

      {/* Scope Underline Tabs: This source vs My library */}
      <div className="cap-scope-bar">
        <div className="underline-tabs" role="tablist" aria-label="Assistant scope">
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'source'}
            className={`underline-tab ${scope === 'source' ? 'active' : ''}`}
            onClick={() => setScope('source')}
          >
            This source
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scope === 'library'}
            className={`underline-tab ${scope === 'library' ? 'active' : ''}`}
            onClick={() => setScope('library')}
          >
            My library
          </button>
        </div>

        <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.28rem', fontSize: '0.72rem', color: 'var(--ink-muted)', cursor: 'pointer', whiteSpace: 'nowrap', paddingBlockEnd: '0.35rem' }}>
          <input
            type="checkbox"
            checked={allowExternal}
            onChange={(e) => setAllowExternal(e.target.checked)}
          />
          Outside info
        </label>
      </div>

      {/* Source-specific trust banners (Fiction spoiler guard & Physical book honesty notice) */}
      {isFiction && (
        <div className="cap-guard-banner cap-guard-amber">
          <ShieldAlert size={13} style={{ flexShrink: 0 }} />
          <span style={{ flex: 1 }}>
            {allowSpoilers
              ? 'Spoilers enabled for this chat.'
              : `Spoiler boundary: ${book.bookMetadata?.spoilerBoundaryLabel || chapterTitle} (${book.progressPct}%).`}
          </span>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '0.1rem 0.35rem', fontSize: '0.68rem', color: 'inherit', textDecoration: 'underline' }}
            onClick={() => setAllowSpoilers((v) => !v)}
          >
            {allowSpoilers ? 'Re-enable guard' : 'Allow spoilers'}
          </button>
        </div>
      )}

      {isPhysical && scope === 'source' && (
        <div className="cap-guard-banner cap-guard-sage">
          <BookMarked size={13} style={{ flexShrink: 0 }} />
          <span>
            Physical book: answers use only your highlights, notes, and scanned pages — never unseen book text.
          </span>
        </div>
      )}

      {/* Selected passage chip */}
      {selectedPassage && (
        <div className="cap-passage-chip">
          <div style={{ flex: 1, minInlineSize: 0 }}>
            <div style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--brand-forest)' }}>
              Selected passage {currentPage ? `· p. ${currentPage}` : ''}
            </div>
            <div style={{ fontFamily: 'var(--font-serif)', fontSize: '0.8rem', color: 'var(--ink-primary)', lineHeight: 1.4, marginBlockStart: '0.15rem' }}>
              “{selectedPassage.slice(0, 170)}{selectedPassage.length > 170 ? '…' : ''}”
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-sm" style={{ padding: '0.15rem' }} onClick={onClearSelectedPassage} aria-label="Clear selected passage">
            <X size={12} />
          </button>
        </div>
      )}

      {/* Messages / Starter actions */}
      <div className="cap-messages">
        {messages.length === 0 ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', lineHeight: 1.5 }}>
              {scope === 'source'
                ? `Ask a grounded question about “${book.title}”. Your reading position stays right where you are.`
                : `Connect ideas in “${book.title}” with the rest of your library and saved notes.`}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              {starterActions.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  className="cap-starter-btn"
                  onClick={() => void handleSend(prompt)}
                  disabled={busy}
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg) => (
            <div key={msg.id} className={`cap-msg cap-msg-${msg.role}`}>
              <div
                className={detectIndicScriptClass(msg.content)}
                style={{ fontSize: '0.88rem', lineHeight: 1.62, whiteSpace: 'pre-wrap' }}
              >
                {msg.role === 'user' ? `“${msg.content}”` : msg.content}
              </div>

              {msg.role === 'assistant' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginBlockStart: '0.55rem' }}>
                  {msg.spoilerWarning && (
                    <button
                      type="button"
                      className="btn btn-sm"
                      style={{ alignSelf: 'flex-start', fontSize: '0.72rem', borderColor: 'var(--brand-amber)', color: 'var(--ink-butter)' }}
                      onClick={() => {
                        setAllowSpoilers(true);
                        const lastUser = [...messages].reverse().find((m) => m.role === 'user');
                        if (lastUser) void handleSend(lastUser.content, true);
                      }}
                    >
                      Reveal later plot events anyway
                    </button>
                  )}

                  {msg.sourceGrounding && msg.sourceGrounding.length > 0 && (
                    <div className="cap-connect-box">
                      <span style={{ fontSize: '0.68rem', fontWeight: 600, letterSpacing: '0.06em', textTransform: 'uppercase', color: 'var(--brand-periwinkle)' }}>
                        Something connects · From source
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', marginBlockStart: '0.15rem' }}>
                        {msg.sourceGrounding.map((g, idx) => (
                          <button
                            key={idx}
                            type="button"
                            className="book-col-tag"
                            style={{ marginBlockStart: 0 }}
                            title={g.quote || g.location}
                            onClick={() => onOpenBook?.(g.bookId, { anchor: g.location, snippet: g.quote })}
                          >
                            <BookOpen size={10} />
                            <span>
                              {g.title}
                              {g.location ? ` · ${g.location}` : ''}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {msg.userNotesReferenced && msg.userNotesReferenced.length > 0 && (
                    <div className="cap-attr-box">
                      <span className="cap-attr-label">From your notes &amp; takeaways</span>
                      {msg.userNotesReferenced.map((n, i) => (
                        <div key={i} style={{ fontSize: '0.74rem', color: 'var(--ink-secondary)', marginBlockStart: '0.15rem' }}>
                          • {n}
                        </div>
                      ))}
                    </div>
                  )}

                  {msg.analysisNote && (
                    <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)' }}>
                      <strong>Assistant analysis:</strong> {msg.analysisNote}
                    </div>
                  )}

                  {msg.externalKnowledgeUsed && (
                    <div style={{ fontSize: '0.71rem', color: '#7a4412', background: 'var(--bg-amber-soft)', padding: '0.35rem 0.55rem', borderRadius: '7px', display: 'flex', flexDirection: 'column', gap: '0.28rem' }}>
                      <div style={{ fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', fontSize: '0.64rem' }}>
                        External Web Sources (Outside Your Library)
                      </div>
                      {msg.externalCitations && msg.externalCitations.length > 0 ? (
                        msg.externalCitations.map((c, idx) => (
                          <a
                            key={`${c.url}-${idx}`}
                            href={c.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: 'inherit', textDecoration: 'underline', display: 'block', lineHeight: 1.38 }}
                          >
                            {c.title} <span style={{ opacity: 0.72 }}>({c.provider})</span>
                          </a>
                        ))
                      ) : (
                        <span>
                          Includes general knowledge outside your library
                          {msg.externalSources && msg.externalSources.length > 0
                            ? ` (${msg.externalSources.join(', ')})`
                            : ''}
                          .
                        </span>
                      )}
                    </div>
                  )}

                  {msg.uncertaintyNote && (
                    <div style={{ fontSize: '0.71rem', color: 'var(--ink-muted)', display: 'inline-flex', alignItems: 'center', gap: '0.28rem' }}>
                      <AlertTriangle size={11} /> {msg.uncertaintyNote}
                    </div>
                  )}

                  {/* Explicit Save Controls (Chat is NEVER silently saved to long-term memory) */}
                  <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', paddingTop: '0.25rem', borderBlockStart: '1px solid var(--border-hairline)' }}>
                    {msg.savedAs ? (
                      <span className="pill pill-sage" style={{ fontSize: '0.68rem' }}>
                        <Check size={10} /> Saved as {msg.savedAs}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.16rem 0.45rem', fontSize: '0.7rem' }}
                          onClick={() => {
                            onSaveAsNote(msg.content, selectedBlockId, currentPage);
                            markSaved(msg.id, 'note');
                          }}
                        >
                          <MessageSquarePlus size={11} /> Save as note
                        </button>
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm"
                          style={{ padding: '0.16rem 0.45rem', fontSize: '0.7rem', color: 'var(--brand-forest)' }}
                          onClick={() => {
                            onSaveAsTakeaway({
                              bookId: book.id,
                              chapterOrSection: chapterTitle,
                              pageNumber: currentPage,
                              sourceQuote: selectedPassage || undefined,
                              blockId: selectedBlockId,
                              takeawayText: msg.suggestedTakeaway || msg.content.slice(0, 220),
                              userNote: msg.content,
                            });
                            markSaved(msg.id, 'takeaway');
                          }}
                        >
                          <BookmarkPlus size={11} /> Save as takeaway
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}
            </div>
          ))
        )}

        {busy && (
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.78rem', color: 'var(--brand-forest)', padding: '0.4rem' }}>
            <Loader2 size={14} className="spin" /> Reading context…
          </div>
        )}

        {error && (
          <div style={{ padding: '0.48rem 0.65rem', borderRadius: '8px', background: '#fcebe8', color: '#992d1f', fontSize: '0.76rem' }}>
            {error}
          </div>
        )}
        <div ref={scrollEndRef} />
      </div>

      {/* Input Footer */}
      <div className="cap-input-bar">
        <input
          type="text"
          aria-label="Ask contextual assistant"
          placeholder={
            scope === 'source'
              ? 'Ask in ಕನ್ನಡ, Hinglish, or EN…'
              : 'Connect ideas across your library…'
          }
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void handleSend();
            }
          }}
          style={{
            flex: 1,
            minInlineSize: 0,
            padding: '0.46rem 0.68rem',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--border-hairline)',
            background: 'var(--bg-card)',
            color: 'var(--ink-primary)',
            fontSize: '0.84rem',
          }}
        />
        <button
          type="button"
          className={`btn btn-sm ${recording ? 'btn-amber' : ''}`}
          onClick={handleToggleVoice}
          disabled={busy}
          aria-label={recording ? 'Stop dictation' : 'Record voice reflection'}
          title="Voice input"
          style={{ padding: '0.42rem', color: recording ? undefined : 'var(--brand-periwinkle)' }}
        >
          {recording ? <Square size={14} /> : <Mic size={15} />}
        </button>
        <button
          type="button"
          className="btn btn-primary btn-sm"
          disabled={busy || !draft.trim()}
          onClick={() => void handleSend()}
          aria-label="Send question"
        >
          <Send size={13} />
        </button>
      </div>
    </aside>
  );
}
