import { useState } from 'react';
import { CheckCircle2, Plus, Tag, Trash2, X } from 'lucide-react';
import type { Book, RecallSession, ReviewSchedule } from '../types/mempa';
import { computePrismSrsSchedule, formatDueLabel, formatTimestamp, RECALL_PASS_THRESHOLD } from '../lib/srs';
import { addTagToList, removeTagFromList } from '../lib/tags';
import { detectIndicScriptClass, LANG_SHORT_NATIVE } from '../lib/indicTypography';
import { OrganicThreadMark } from './BrandMarks';

type MultilingualKnowledgeCardProps = {
  recall: RecallSession;
  book?: Book;
  relatedBookTitles?: string[];
  schedule?: ReviewSchedule;
  attempts?: number;
  onOpenBook: (bookId: string) => void;
  onUpdateExample: (recallId: string, example: string) => void;
  onToggleApplied: (recallId: string) => void;
  onUpdateTags: (recallId: string, tags: string[]) => void;
  onDelete: (recallId: string) => void;
};

export function MultilingualKnowledgeCard({
  recall,
  book,
  relatedBookTitles = [],
  schedule,
  attempts = 1,
  onOpenBook,
  onUpdateExample,
  onToggleApplied,
  onUpdateTags,
  onDelete,
}: MultilingualKnowledgeCardProps) {
  const [editingExample, setEditingExample] = useState(false);
  const [exampleDraft, setExampleDraft] = useState(recall.userApplicationExample || '');
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');

  const srs = computePrismSrsSchedule(recall.prismAnswers);
  const sourceAnchor = [
    recall.chapterOrSection || recall.chapterTitle,
    recall.pageNumber && recall.pageNumber > 0 ? `p. ${recall.pageNumber}` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const sourceLangLabel = LANG_SHORT_NATIVE[book?.sourceLanguage || book?.language || 'en-IN'] || 'EN';
  const reflectionScript = detectIndicScriptClass(recall.transcript);
  const crystalScript = detectIndicScriptClass(recall.memoryCrystal || recall.companionReply);
  const sourceQuote = recall.sourceQuote || recall.promptQuestion || book?.coverQuote || '';

  const scriptsPresent = new Set<string>([sourceLangLabel]);
  if (reflectionScript === 'font-kn' || crystalScript === 'font-kn') scriptsPresent.add('ಕನ್ನಡ');
  if (reflectionScript === 'font-hi' || crystalScript === 'font-hi') scriptsPresent.add('हिन्दी');
  if (reflectionScript === 'font-ta' || crystalScript === 'font-ta') scriptsPresent.add('தமிழ்');
  if (reflectionScript === 'font-te' || crystalScript === 'font-te') scriptsPresent.add('తెలుగు');
  if (reflectionScript === 'font-bn' || crystalScript === 'font-bn') scriptsPresent.add('বাংলা');
  if (reflectionScript === 'font-ml' || crystalScript === 'font-ml') scriptsPresent.add('മലയാളം');

  return (
    <article className="mkc-card">
      {/* Header */}
      <div className="mkc-header">
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem', minInlineSize: 0, flex: 1 }}>
          <span className="font-mono-sm" style={{ color: 'var(--brand-periwinkle)', textTransform: 'uppercase' }}>
            Knowledge Card · {sourceAnchor || recall.bookTitle}
          </span>
          <button
            type="button"
            onClick={() => onOpenBook(recall.bookId)}
            className={detectIndicScriptClass(recall.bookTitle)}
            style={{
              border: 'none',
              background: 'transparent',
              padding: 0,
              textAlign: 'left',
              fontSize: '1.12rem',
              fontWeight: 600,
              color: 'var(--ink-primary)',
              lineHeight: 1.32,
            }}
          >
            {recall.bookTitle}
          </button>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
          <span
            className="font-mono-sm"
            style={{
              background: 'var(--bg-surface-low)',
              color: 'var(--ink-secondary)',
              padding: '0.22rem 0.6rem',
              borderRadius: '6px',
            }}
          >
            {[...scriptsPresent].join(' · ')}
          </span>
          {recall.retentionPct > 0 && (
            <span className={`pill ${recall.retentionPct >= RECALL_PASS_THRESHOLD ? 'pill-sage' : 'pill-amber'}`}>
              {srs.masteryLabel} · {recall.retentionPct}%
            </span>
          )}
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            style={{ padding: '0.2rem', color: 'var(--ink-muted)' }}
            aria-label={`Delete takeaway from ${recall.bookTitle}`}
            onClick={() => onDelete(recall.id)}
          >
            <Trash2 size={13} />
          </button>
        </div>
      </div>

      {/* 3-Column Multilingual Synthesis (Source Idea | Personal Reflection | Companion Understanding) */}
      <div className="mkc-columns">
        {/* 01 · Source Idea */}
        <div className="mkc-col-source">
          <span className="font-mono-sm" style={{ color: 'var(--brand-forest)', textTransform: 'uppercase' }}>
            01 · {sourceLangLabel} Source Idea
          </span>
          <p
            className={`font-reading-md italic ${detectIndicScriptClass(sourceQuote)}`}
            style={{ margin: 0, fontSize: '0.96rem', lineHeight: 1.56, color: 'var(--ink-primary)' }}
          >
            “{sourceQuote || recall.memoryCrystal}”
          </p>
          <span style={{ fontSize: '0.76rem', color: 'var(--ink-muted)', paddingBlockStart: '0.15rem' }}>
            {recall.bookTitle}
            {sourceAnchor ? ` · ${sourceAnchor}` : ''}
          </span>
        </div>

        {/* 02 · Personal Reflection & Application */}
        <div className="mkc-col-reflection">
          <span className="font-mono-sm" style={{ color: 'var(--brand-coral)', textTransform: 'uppercase' }}>
            02 · Personal Reflection
          </span>
          <p
            className={reflectionScript}
            style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.62, color: 'var(--ink-primary)' }}
          >
            {recall.transcript}
          </p>

          {/* Real-life application example */}
          {editingExample ? (
            <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap', paddingBlockStart: '0.25rem' }}>
              <input
                type="text"
                autoFocus
                placeholder="Where will you apply this idea?"
                value={exampleDraft}
                onChange={(e) => setExampleDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    onUpdateExample(recall.id, exampleDraft.trim());
                    setEditingExample(false);
                  }
                  if (e.key === 'Escape') setEditingExample(false);
                }}
                style={{
                  flex: 1,
                  minInlineSize: '140px',
                  padding: '0.3rem 0.5rem',
                  borderRadius: '6px',
                  border: '1px solid var(--brand-forest)',
                  background: 'var(--bg-paper)',
                  color: 'var(--ink-primary)',
                  fontSize: '0.78rem',
                }}
              />
              <button
                type="button"
                className="btn btn-primary btn-sm"
                style={{ padding: '0.2rem 0.5rem', fontSize: '0.72rem' }}
                onClick={() => {
                  onUpdateExample(recall.id, exampleDraft.trim());
                  setEditingExample(false);
                }}
              >
                Save
              </button>
            </div>
          ) : recall.userApplicationExample ? (
            <div style={{ fontSize: '0.78rem', color: 'var(--ink-secondary)', paddingBlockStart: '0.2rem' }}>
              <strong style={{ color: 'var(--ink-primary)' }}>Applied example:</strong> {recall.userApplicationExample}{' '}
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                style={{ padding: '0 0.25rem', fontSize: '0.72rem', textDecoration: 'underline' }}
                onClick={() => {
                  setExampleDraft(recall.userApplicationExample || '');
                  setEditingExample(true);
                }}
              >
                Edit
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ alignSelf: 'flex-start', padding: '0.1rem 0', fontSize: '0.74rem', color: 'var(--ink-muted)' }}
              onClick={() => {
                setExampleDraft('');
                setEditingExample(true);
              }}
            >
              + Add real-life example
            </button>
          )}

          <span style={{ fontSize: '0.74rem', color: 'var(--ink-muted)' }}>
            {recall.inputModality === 'voice' ? 'Voice reflection' : 'Written note'} · {formatTimestamp(recall.createdAt)}
          </span>
        </div>

        {/* 03 · Companion Understanding */}
        <div className="mkc-col-companion">
          <span className="font-mono-sm" style={{ color: 'var(--brand-periwinkle)', textTransform: 'uppercase' }}>
            03 · Companion Takeaway
          </span>
          <p
            className={crystalScript}
            style={{ margin: 0, fontSize: '0.88rem', lineHeight: 1.62, color: 'var(--ink-primary)', fontWeight: 500 }}
          >
            {recall.memoryCrystal}
          </p>
          {recall.understood && (
            <span style={{ fontSize: '0.78rem', color: 'var(--ink-periwinkle)', lineHeight: 1.48 }}>
              {recall.understood}
            </span>
          )}
        </div>
      </div>

      {/* Butter Cross-Source Thread Footer + Tags & Applied Toggle */}
      <div className="mkc-footer-thread">
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', flexWrap: 'wrap' }}>
          <OrganicThreadMark state="connected" size="sm" />
          <strong>Cross-source thread:</strong>
          <span>
            {relatedBookTitles.length > 0
              ? `${recall.bookTitle} ↔ ${relatedBookTitles.slice(0, 2).join(' ↔ ')}`
              : `${schedule ? `Next review: ${formatDueLabel(schedule.dueAt)}` : `Next review: ${recall.nextReviewLabel}`} · ${attempts} ${attempts === 1 ? 'review' : 'reviews'}`}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          {(recall.tags || []).map((t) => (
            <span key={t} className="pill" style={{ fontSize: '0.68rem', padding: '0.08rem 0.4rem', gap: '0.2rem' }}>
              #{t}
              <button
                type="button"
                aria-label={`Remove tag ${t}`}
                onClick={() => onUpdateTags(recall.id, removeTagFromList(recall.tags, t))}
                style={{ background: 'transparent', border: 'none', padding: 0, color: 'inherit', display: 'inline-flex' }}
              >
                <X size={9} />
              </button>
            </span>
          ))}

          {addingTag ? (
            <input
              type="text"
              autoFocus
              placeholder="tag…"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onBlur={() => {
                if (tagDraft.trim()) onUpdateTags(recall.id, addTagToList(recall.tags, tagDraft));
                setTagDraft('');
                setAddingTag(false);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && tagDraft.trim()) {
                  onUpdateTags(recall.id, addTagToList(recall.tags, tagDraft));
                  setTagDraft('');
                  setAddingTag(false);
                }
                if (e.key === 'Escape') {
                  setTagDraft('');
                  setAddingTag(false);
                }
              }}
              style={{ inlineSize: '90px', padding: '0.16rem 0.4rem', borderRadius: '6px', border: '1px solid var(--ink-butter)', background: 'var(--bg-card)', color: 'var(--ink-primary)', fontSize: '0.72rem' }}
            />
          ) : (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              style={{ padding: '0.14rem 0.35rem', fontSize: '0.72rem', color: 'var(--ink-butter)' }}
              onClick={() => setAddingTag(true)}
            >
              <Tag size={11} /> <Plus size={10} />
            </button>
          )}

          <button
            type="button"
            className={`btn btn-sm ${recall.appliedConfirmed ? 'btn-primary' : 'btn-ghost'}`}
            style={{ padding: '0.16rem 0.5rem', fontSize: '0.72rem', color: recall.appliedConfirmed ? undefined : 'var(--ink-butter)' }}
            onClick={() => onToggleApplied(recall.id)}
          >
            <CheckCircle2 size={11} /> {recall.appliedConfirmed ? 'Applied' : 'Mark applied'}
          </button>
        </div>
      </div>
    </article>
  );
}
