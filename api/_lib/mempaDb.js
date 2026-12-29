/**
 * Optional Neon PostgreSQL + pgvector adapter for Mempa (`mempa.*` schema).
 * Gracefully reports `{ configured: false }` when DATABASE_URL is unset so
 * local browser storage remains 100% functional without a database.
 */
import {
  buildChunksFromSnapshot,
  cosineSimilarity,
  embedBatch,
  embedText,
  formatPgVectorLiteral,
  getEmbeddingProviderInfo,
} from './embeddings.js';

export function getMempaDatabaseUrl() {
  return (process.env.DATABASE_URL || process.env.NEON_DATABASE_URL || '').trim();
}

export async function getMempaSqlClient() {
  const url = getMempaDatabaseUrl();
  if (!url) return null;
  try {
    const mod = await import('@neondatabase/serverless');
    return mod.neon(url);
  } catch {
    return null;
  }
}

export async function checkVectorSupport(sql) {
  if (!sql) return false;
  try {
    const rows = await sql`
      SELECT 1
      FROM information_schema.columns
      WHERE table_schema = 'mempa'
        AND table_name = 'knowledge_embeddings'
        AND column_name = 'embedding'
      LIMIT 1
    `;
    return Array.isArray(rows) && rows.length > 0;
  } catch {
    return false;
  }
}

export async function fetchMempaSnapshot(sql, userId) {
  try {
    const rows = await sql`
      SELECT snapshot_json, updated_at
      FROM mempa.workspace_snapshots
      WHERE user_id = ${userId}
      LIMIT 1
    `;
    if (Array.isArray(rows) && rows.length > 0) {
      return {
        found: true,
        snapshot: rows[0].snapshot_json,
        updatedAt: rows[0].updated_at,
      };
    }
  } catch {
    // Table may not be migrated yet
  }
  return { found: false, snapshot: null, updatedAt: null };
}

export async function semanticSearchMempa(
  sql,
  { userId, query, scopeBookIds = [], limit = 6 },
) {
  const cleanQ = String(query || '').trim();
  if (!cleanQ) return { engine: 'local-semantic', hits: [] };

  const { vector } = await embedText(cleanQ);
  const topK = Math.min(20, Math.max(1, Number(limit) || 6));
  const hasScope = Array.isArray(scopeBookIds) && scopeBookIds.length > 0;
  const vectorEnabled = await checkVectorSupport(sql);

  if (vectorEnabled) {
    try {
      const vecLit = formatPgVectorLiteral(vector);
      const rows = hasScope
        ? await sql`
            SELECT id, item_id, chunk_kind, source_title, source_location, content_text,
                   (1 - (embedding <=> ${vecLit}::vector)) AS similarity
            FROM mempa.knowledge_embeddings
            WHERE user_id = ${userId}
              AND embedding IS NOT NULL
              AND item_id = ANY(${scopeBookIds})
            ORDER BY embedding <=> ${vecLit}::vector ASC
            LIMIT ${topK}
          `
        : await sql`
            SELECT id, item_id, chunk_kind, source_title, source_location, content_text,
                   (1 - (embedding <=> ${vecLit}::vector)) AS similarity
            FROM mempa.knowledge_embeddings
            WHERE user_id = ${userId}
              AND embedding IS NOT NULL
            ORDER BY embedding <=> ${vecLit}::vector ASC
            LIMIT ${topK}
          `;
      return {
        engine: 'pgvector',
        hits: (rows || []).map((r) => ({
          id: r.id,
          itemId: r.item_id,
          chunkKind: r.chunk_kind,
          sourceTitle: r.source_title,
          sourceLocation: r.source_location,
          contentText: r.content_text,
          similarity: Number(Number(r.similarity || 0).toFixed(4)),
          engine: 'pgvector',
        })),
      };
    } catch {
      // Fall back cleanly to embedding_json cosine ranking
    }
  }

  try {
    const rows = hasScope
      ? await sql`
          SELECT id, item_id, chunk_kind, source_title, source_location, content_text, embedding_json
          FROM mempa.knowledge_embeddings
          WHERE user_id = ${userId}
            AND item_id = ANY(${scopeBookIds})
          LIMIT 250
        `
      : await sql`
          SELECT id, item_id, chunk_kind, source_title, source_location, content_text, embedding_json
          FROM mempa.knowledge_embeddings
          WHERE user_id = ${userId}
          LIMIT 250
        `;
    const scored = (rows || [])
      .map((r) => ({
        id: r.id,
        itemId: r.item_id,
        chunkKind: r.chunk_kind,
        sourceTitle: r.source_title,
        sourceLocation: r.source_location,
        contentText: r.content_text,
        similarity: Number(cosineSimilarity(vector, Array.isArray(r.embedding_json) ? r.embedding_json : []).toFixed(4)),
        engine: 'local-semantic',
      }))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
    return { engine: 'local-semantic', hits: scored };
  } catch {
    return { engine: 'local-semantic', hits: [] };
  }
}

export async function upsertMempaSnapshot(sql, userId, snapshot) {
  const profile = snapshot.readerProfile || {};
  const goal = snapshot.goal || {};
  const lang = snapshot.languagePreferences || {};
  const coach = snapshot.coachPreferences || {};

  await sql`
    INSERT INTO mempa.reader_profiles (
      user_id, reader_types, topics, custom_topics, formats,
      default_reading_mode, preferred_explanation_language, preferred_audio_language,
      preferred_tts_speaker, yearly_book_goal, daily_goal_minutes,
      ritual_time, ritual_label, streak_freezes, onboarding_completed,
      coach_style, habit_cue, quiet_hours_enabled, quiet_hours_start, quiet_hours_end,
      reminder_frequency, notifications_enabled, personalization_enabled, updated_at
    ) VALUES (
      ${userId},
      ${Array.isArray(profile.readerTypes) ? profile.readerTypes : ['deep-learner']},
      ${Array.isArray(profile.topics) ? profile.topics : []},
      ${profile.customTopics || null},
      ${Array.isArray(profile.formats) ? profile.formats : ['Books & PDFs', 'Web Articles & Newsletters']},
      ${goal.defaultReadingMode || 'remember'},
      ${lang.preferredExplanationLanguage || 'hi-IN'},
      ${lang.preferredAudioLanguage || 'en-IN'},
      ${lang.preferredTtsSpeaker || 'shalini_enhi_companion'},
      ${Math.max(1, Number(goal.targetBooks) || 12)},
      ${Math.max(5, Number(goal.dailyGoalMinutes) || 15)},
      ${goal.ritualTime || '21:00'},
      ${goal.ritualLabel || 'Before bed'},
      ${Math.max(0, Number(goal.streakFreezes) || 2)},
      ${Boolean(profile.onboardingCompleted)},
      ${coach.style || 'gentle'},
      ${coach.habitCue || 'After dinner, read for 10 minutes'},
      ${coach.quietHoursEnabled !== false},
      ${coach.quietHoursStart || '22:30'},
      ${coach.quietHoursEnd || '07:00'},
      ${coach.reminderFrequency || 'daily'},
      ${Boolean(coach.notificationsEnabled)},
      ${coach.personalizationEnabled !== false},
      NOW()
    )
    ON CONFLICT (user_id) DO UPDATE SET
      reader_types = EXCLUDED.reader_types,
      topics = EXCLUDED.topics,
      custom_topics = EXCLUDED.custom_topics,
      formats = EXCLUDED.formats,
      default_reading_mode = EXCLUDED.default_reading_mode,
      preferred_explanation_language = EXCLUDED.preferred_explanation_language,
      preferred_audio_language = EXCLUDED.preferred_audio_language,
      preferred_tts_speaker = EXCLUDED.preferred_tts_speaker,
      yearly_book_goal = EXCLUDED.yearly_book_goal,
      daily_goal_minutes = EXCLUDED.daily_goal_minutes,
      ritual_time = EXCLUDED.ritual_time,
      ritual_label = EXCLUDED.ritual_label,
      streak_freezes = EXCLUDED.streak_freezes,
      onboarding_completed = EXCLUDED.onboarding_completed,
      coach_style = EXCLUDED.coach_style,
      habit_cue = EXCLUDED.habit_cue,
      quiet_hours_enabled = EXCLUDED.quiet_hours_enabled,
      quiet_hours_start = EXCLUDED.quiet_hours_start,
      quiet_hours_end = EXCLUDED.quiet_hours_end,
      reminder_frequency = EXCLUDED.reminder_frequency,
      notifications_enabled = EXCLUDED.notifications_enabled,
      personalization_enabled = EXCLUDED.personalization_enabled,
      updated_at = NOW()
  `;

  // Upsert collections (parents first, then children)
  const cols = Array.isArray(snapshot.collections) ? snapshot.collections : [];
  for (const col of cols.filter((c) => !c.parentId)) {
    await sql`
      INSERT INTO mempa.collections (id, user_id, parent_id, name, tone, default_reading_mode, updated_at)
      VALUES (${col.id}, ${userId}, ${null}, ${col.name}, ${col.tone || 'forest'}, ${col.defaultReadingMode || null}, NOW())
      ON CONFLICT (id) DO UPDATE SET
        name = EXCLUDED.name, tone = EXCLUDED.tone,
        default_reading_mode = EXCLUDED.default_reading_mode, updated_at = NOW()
    `;
  }
  for (const col of cols.filter((c) => Boolean(c.parentId))) {
    await sql`
      INSERT INTO mempa.collections (id, user_id, parent_id, name, tone, default_reading_mode, updated_at)
      VALUES (${col.id}, ${userId}, ${col.parentId}, ${col.name}, ${col.tone || 'forest'}, ${col.defaultReadingMode || null}, NOW())
      ON CONFLICT (id) DO UPDATE SET
        parent_id = EXCLUDED.parent_id, name = EXCLUDED.name, tone = EXCLUDED.tone,
        default_reading_mode = EXCLUDED.default_reading_mode, updated_at = NOW()
    `;
  }

  // Upsert reading items (books, physical books, PDFs, web articles)
  const books = Array.isArray(snapshot.books) ? snapshot.books : [];
  for (const b of books) {
    const fmt =
      b.format ||
      (b.sourceKind === 'web-article'
        ? 'web_article'
        : b.pdfStorageKey
          ? 'pdf'
          : b.sourceKind === 'scanned-page'
            ? 'scanned_page'
            : 'digital_book');
    const meta = JSON.stringify({
      ...(b.bookMetadata || {}),
      keyterms: b.keyterms || [],
      chapterTitle: b.chapterTitle || '',
    });
    const status = b.archived
      ? 'archived'
      : b.finished || (Number(b.progressPct) || 0) >= 100
        ? 'finished'
        : (Number(b.progressPct) || 0) > 0 || (Number(b.currentPage) || 0) > 0
          ? 'reading'
          : 'to_read';
    const colIds = Array.isArray(b.collectionIds)
      ? b.collectionIds.filter(Boolean)
      : b.collectionId
        ? [b.collectionId]
        : [];
    await sql`
      INSERT INTO mempa.reading_items (
        id, user_id, collection_id, title, author, category, format, source_type, status,
        archived_at, snoozed_until, first_encountered_at, source_url,
        total_pages, current_page, progress_pct, book_metadata, source_metadata,
        source_language, preferred_explanation_language, preferred_audio_language,
        reading_mode, curiosity_hook, pronunciation_dict_id, finished, last_opened_at, updated_at
      ) VALUES (
        ${b.id}, ${userId}, ${colIds[0] || null}, ${b.title}, ${b.author || ''},
        ${b.category || 'Reading'}, ${fmt}, ${b.sourceType || 'book_nonfiction'}, ${status},
        ${b.archivedAt || null}, ${b.snoozedUntil || null},
        ${b.firstEncounteredAt || b.lastOpenedAt || new Date().toISOString()},
        ${b.sourceUrl || null},
        ${b.totalPages ?? b.pdfPageCount ?? null}, ${b.currentPage ?? b.lastPdfPage ?? 0},
        ${Math.min(100, Math.max(0, Number(b.progressPct) || 0))}, ${meta}::jsonb, ${meta}::jsonb,
        ${b.sourceLanguage || b.language || 'en-IN'},
        ${b.preferredExplanationLanguage || null},
        ${b.preferredAudioLanguage || null},
        ${b.readingMode || 'remember'}, ${b.curiosityHook || null},
        ${b.pronunciationDictId || null}, ${Boolean(b.finished)},
        ${b.lastOpenedAt || null}, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        collection_id = EXCLUDED.collection_id, title = EXCLUDED.title, author = EXCLUDED.author,
        format = EXCLUDED.format, source_type = EXCLUDED.source_type, status = EXCLUDED.status,
        archived_at = EXCLUDED.archived_at, snoozed_until = EXCLUDED.snoozed_until,
        total_pages = EXCLUDED.total_pages, current_page = EXCLUDED.current_page,
        progress_pct = EXCLUDED.progress_pct, book_metadata = EXCLUDED.book_metadata,
        source_metadata = EXCLUDED.source_metadata,
        source_language = EXCLUDED.source_language,
        preferred_explanation_language = EXCLUDED.preferred_explanation_language,
        preferred_audio_language = EXCLUDED.preferred_audio_language,
        reading_mode = EXCLUDED.reading_mode, finished = EXCLUDED.finished,
        last_opened_at = EXCLUDED.last_opened_at, updated_at = NOW()
    `;
    for (const cid of colIds) {
      await sql`
        INSERT INTO mempa.item_collections (user_id, item_id, collection_id)
        VALUES (${userId}, ${b.id}, ${cid})
        ON CONFLICT DO NOTHING
      `;
    }
  }

  // Upsert takeaways (anchored with chapter_or_section, page_number, user_application_example)
  const recalls = Array.isArray(snapshot.recalls) ? snapshot.recalls : [];
  for (const r of recalls) {
    await sql`
      INSERT INTO mempa.takeaways (
        id, user_id, item_id, kind, chapter_or_section, page_number,
        prompt_question, distilled_takeaway, user_explanation,
        user_application_example, understood_summary, missed_nuance,
        companion_feedback, detected_language, created_at
      ) VALUES (
        ${r.id}, ${userId}, ${r.bookId}, 'recall_takeaway',
        ${r.chapterOrSection || r.chapterTitle || null}, ${r.pageNumber ?? null},
        ${r.promptQuestion || null}, ${r.memoryCrystal || r.transcript},
        ${r.transcript || null}, ${r.userApplicationExample || null},
        ${r.understood || null}, ${r.missedNuance || null},
        ${r.companionReply || null}, ${r.detectedLanguage || null},
        ${r.createdAt || new Date().toISOString()}
      )
      ON CONFLICT (id) DO UPDATE SET
        chapter_or_section = EXCLUDED.chapter_or_section,
        page_number = EXCLUDED.page_number,
        user_application_example = EXCLUDED.user_application_example
    `;
  }

  // Append immutable review events (idempotent ON CONFLICT DO NOTHING)
  const events = Array.isArray(snapshot.reviewEvents) ? snapshot.reviewEvents : [];
  for (const ev of events) {
    await sql`
      INSERT INTO mempa.review_events (
        id, user_id, item_id, takeaway_id, review_surface,
        chapter_or_section, page_number, prompt_question, user_response,
        detected_language, input_modality, core_idea_prob, mastery_score,
        memory_gap, understood_summary, missed_nuance, retention_pct, passed,
        interval_before_d, interval_after_d, model_latency_ms, reviewed_at
      ) VALUES (
        ${ev.id}, ${userId}, ${ev.bookId}, ${ev.takeawayId || null},
        ${ev.reviewSurface || 'chapter_recall'}, ${ev.chapterOrSection || null},
        ${ev.pageNumber ?? null}, ${ev.promptQuestion || null}, ${ev.userResponse || ''},
        ${ev.detectedLanguage || null}, ${ev.inputModality || 'text'},
        ${ev.coreIdeaProb ?? null}, ${ev.masteryScore ?? null}, ${ev.memoryGap || null},
        ${ev.understood || null}, ${ev.missedNuance || null},
        ${ev.retentionPct}, ${Boolean(ev.passed)},
        ${ev.intervalBeforeDays ?? null}, ${ev.intervalAfterDays ?? null},
        ${ev.modelLatencyMs ?? null}, ${ev.reviewedAt || new Date().toISOString()}
      )
      ON CONFLICT (id) DO NOTHING
    `;
  }

  // Upsert review schedules
  const schedules = Array.isArray(snapshot.reviewSchedules) ? snapshot.reviewSchedules : [];
  for (const sc of schedules) {
    await sql`
      INSERT INTO mempa.review_schedules (
        id, user_id, item_id, takeaway_id, last_review_event_id,
        status, interval_days, stability, review_count, lapse_count,
        last_retention_pct, last_reviewed_at, due_at, updated_at
      ) VALUES (
        ${sc.id}, ${userId}, ${sc.bookId}, ${sc.takeawayId || null},
        ${sc.lastReviewEventId || null}, ${sc.status || 'active'},
        ${Math.max(1, Number(sc.intervalDays) || 1)}, ${Number(sc.stability) || 1.8},
        ${Number(sc.reviewCount) || 0}, ${Number(sc.lapseCount) || 0},
        ${sc.lastRetentionPct ?? null}, ${sc.lastReviewedAt || null},
        ${sc.dueAt || new Date().toISOString()}, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        last_review_event_id = EXCLUDED.last_review_event_id,
        status = EXCLUDED.status,
        interval_days = EXCLUDED.interval_days,
        stability = EXCLUDED.stability,
        review_count = EXCLUDED.review_count,
        lapse_count = EXCLUDED.lapse_count,
        last_retention_pct = EXCLUDED.last_retention_pct,
        last_reviewed_at = EXCLUDED.last_reviewed_at,
        due_at = EXCLUDED.due_at,
        updated_at = NOW()
    `;
  }

  // Upsert editable Knowledge Briefs
  const briefs = Array.isArray(snapshot.knowledgeBriefs) ? snapshot.knowledgeBriefs : [];
  for (const br of briefs) {
    await sql`
      INSERT INTO mempa.knowledge_briefs (
        id, user_id, title, question, scope, source_item_ids,
        overview, key_themes, agreements, disagreements,
        user_notes_section, knowledge_gaps, source_links, created_at, updated_at
      ) VALUES (
        ${br.id}, ${userId}, ${br.title || 'Knowledge Brief'}, ${br.question || ''},
        ${br.scope === 'library' ? 'library' : 'selected'},
        ${Array.isArray(br.sourceBookIds) ? br.sourceBookIds : []},
        ${br.overview || ''},
        ${JSON.stringify(br.keyThemes || [])}::jsonb,
        ${JSON.stringify(br.agreements || [])}::jsonb,
        ${JSON.stringify(br.disagreements || [])}::jsonb,
        ${JSON.stringify(br.userNotesSection || [])}::jsonb,
        ${JSON.stringify(br.knowledgeGaps || [])}::jsonb,
        ${JSON.stringify(br.sourceLinks || [])}::jsonb,
        ${br.createdAt || new Date().toISOString()},
        ${br.updatedAt || new Date().toISOString()}
      )
      ON CONFLICT (id) DO UPDATE SET
        title = EXCLUDED.title,
        overview = EXCLUDED.overview,
        key_themes = EXCLUDED.key_themes,
        agreements = EXCLUDED.agreements,
        disagreements = EXCLUDED.disagreements,
        user_notes_section = EXCLUDED.user_notes_section,
        knowledge_gaps = EXCLUDED.knowledge_gaps,
        source_links = EXCLUDED.source_links,
        updated_at = NOW()
    `;
  }

  // Upsert personal context memories with explicit provenance & confirmation status
  const memories = Array.isArray(snapshot.userMemories) ? snapshot.userMemories : [];
  for (const m of memories) {
    await sql`
      INSERT INTO mempa.user_memories (
        id, workspace_id, user_id, category, content, evidence, source_book_id,
        tags, pinned, auto_learned, provenance_type, confirmation_status,
        source_explanation, confidence, created_at, updated_at
      ) VALUES (
        ${m.id}, ${userId}, ${userId}, ${m.category || 'fact'}, ${m.content || ''},
        ${m.evidence || ''}, ${m.sourceBookId || null}, ${Array.isArray(m.tags) ? m.tags : []},
        ${Boolean(m.pinned)}, ${Boolean(m.autoLearned)},
        ${m.provenanceType || (m.autoLearned ? 'inferred' : 'explicit')},
        ${m.confirmationStatus || 'confirmed'},
        ${m.sourceExplanation || m.evidence || ''},
        ${m.confidence ?? null},
        ${m.createdAt || new Date().toISOString()},
        ${m.updatedAt || new Date().toISOString()}
      )
      ON CONFLICT (id) DO UPDATE SET
        content = EXCLUDED.content,
        pinned = EXCLUDED.pinned,
        provenance_type = EXCLUDED.provenance_type,
        confirmation_status = EXCLUDED.confirmation_status,
        source_explanation = EXCLUDED.source_explanation,
        updated_at = NOW()
    `;
  }

  // Upsert lossless workspace snapshot for cross-device pull (migration 0006)
  try {
    await sql`
      INSERT INTO mempa.workspace_snapshots (user_id, schema_version, snapshot_json, updated_at)
      VALUES (${userId}, 6, ${JSON.stringify(snapshot)}::jsonb, NOW())
      ON CONFLICT (user_id) DO UPDATE SET
        schema_version = EXCLUDED.schema_version,
        snapshot_json = EXCLUDED.snapshot_json,
        updated_at = NOW()
    `;
  } catch {
    // Migration 0006 optional
  }

  // Upsert reading sessions & weekly reflections (migration 0006)
  const sessions = Array.isArray(snapshot.readingSessions) ? snapshot.readingSessions : [];
  for (const s of sessions.slice(0, 60)) {
    try {
      await sql`
        INSERT INTO mempa.reading_sessions (
          id, user_id, item_id, started_at, ended_at, duration_seconds, local_date, completed_meaningfully
        ) VALUES (
          ${s.id}, ${userId}, ${s.bookId && s.bookId !== 'general' ? s.bookId : null},
          ${s.startedAt || new Date().toISOString()}, ${s.endedAt || new Date().toISOString()},
          ${Math.max(60, Number(s.durationSeconds) || 60)},
          ${s.localDate || new Date().toISOString().slice(0, 10)},
          ${s.completedMeaningfully !== false}
        )
        ON CONFLICT (id) DO NOTHING
      `;
    } catch {
      // ignore if 0006 not applied
    }
  }

  const reflections = Array.isArray(snapshot.weeklyReflections) ? snapshot.weeklyReflections : [];
  for (const wr of reflections.slice(0, 26)) {
    try {
      await sql`
        INSERT INTO mempa.weekly_reflections (
          id, user_id, week_key, what_stood_out, idea_to_carry_forward, pace_feeling, created_at
        ) VALUES (
          ${wr.id}, ${userId}, ${wr.weekKey}, ${wr.whatStoodOut || ''},
          ${wr.ideaToCarryForward || null}, ${wr.paceFeeling || 'just_right'},
          ${wr.createdAt || new Date().toISOString()}
        )
        ON CONFLICT (user_id, week_key) DO UPDATE SET
          what_stood_out = EXCLUDED.what_stood_out,
          idea_to_carry_forward = EXCLUDED.idea_to_carry_forward,
          pace_feeling = EXCLUDED.pace_feeling
      `;
    } catch {
      // ignore if 0006 not applied
    }
  }

  // Upsert Phase 2 Living Themes & Derived Insights (migration 0008, optional/additive)
  const livingMap =
    snapshot.livingThemeSyntheses && typeof snapshot.livingThemeSyntheses === 'object'
      ? snapshot.livingThemeSyntheses
      : {};
  let livingThemesSynced = 0;
  for (const [themeKey, lt] of Object.entries(livingMap).slice(0, 30)) {
    if (!lt || typeof lt !== 'object' || !lt.currentUnderstanding) continue;
    try {
      const cleanKey = String(themeKey || lt.theme || 'core ideas').toLowerCase().trim();
      const id = `lt-${userId}-${cleanKey.replace(/[^a-z0-9]+/g, '-').slice(0, 48)}`;
      await sql`
        INSERT INTO mempa.living_themes (
          id, user_id, theme_key, theme_name, current_understanding,
          evolution_json, source_book_ids, source_book_titles, last_trigger_book_id, updated_at
        ) VALUES (
          ${id}, ${userId}, ${cleanKey}, ${String(lt.theme || themeKey).slice(0, 80)},
          ${String(lt.currentUnderstanding).slice(0, 1200)},
          ${JSON.stringify(Array.isArray(lt.evolutionLog) ? lt.evolutionLog.slice(0, 20) : [])}::jsonb,
          ${JSON.stringify(Array.isArray(lt.sourceBookIds) ? lt.sourceBookIds.slice(0, 20) : [])}::jsonb,
          ${JSON.stringify(Array.isArray(lt.sourceBookTitles) ? lt.sourceBookTitles.slice(0, 20) : [])}::jsonb,
          ${lt.lastTriggerBookId || null},
          ${lt.updatedAt || new Date().toISOString()}
        )
        ON CONFLICT (user_id, theme_key) DO UPDATE SET
          theme_name = EXCLUDED.theme_name,
          current_understanding = EXCLUDED.current_understanding,
          evolution_json = EXCLUDED.evolution_json,
          source_book_ids = EXCLUDED.source_book_ids,
          source_book_titles = EXCLUDED.source_book_titles,
          last_trigger_book_id = EXCLUDED.last_trigger_book_id,
          updated_at = EXCLUDED.updated_at
      `;
      livingThemesSynced += 1;
    } catch {
      // ignore if migration 0008 not applied yet
    }
  }

  const derivedInsightsList = Array.isArray(snapshot.derivedInsights) ? snapshot.derivedInsights : [];
  let derivedInsightsSynced = 0;
  for (const ins of derivedInsightsList.slice(0, 60)) {
    if (!ins?.id || !ins?.title) continue;
    try {
      const themeName = String(ins.theme || 'Core Ideas').slice(0, 80);
      const themeKey = themeName.toLowerCase().trim();
      await sql`
        INSERT INTO mempa.derived_insights (
          id, user_id, theme_key, theme_name, kind, title, insight, actionable_step,
          source_book_ids, source_book_titles, applied, created_by, created_at, updated_at
        ) VALUES (
          ${ins.id}, ${userId}, ${themeKey}, ${themeName},
          ${ins.kind || 'pattern'}, ${String(ins.title).slice(0, 200)},
          ${String(ins.insight || '').slice(0, 1000)},
          ${ins.actionableStep ? String(ins.actionableStep).slice(0, 400) : null},
          ${JSON.stringify(Array.isArray(ins.sourceBookIds) ? ins.sourceBookIds.slice(0, 10) : [])}::jsonb,
          ${JSON.stringify(Array.isArray(ins.sourceBookTitles) ? ins.sourceBookTitles.slice(0, 10) : [])}::jsonb,
          ${Boolean(ins.applied)},
          ${ins.createdBy || 'synthesize_button'},
          ${ins.createdAt || new Date().toISOString()},
          ${ins.updatedAt || new Date().toISOString()}
        )
        ON CONFLICT (id) DO UPDATE SET
          theme_key = EXCLUDED.theme_key,
          theme_name = EXCLUDED.theme_name,
          title = EXCLUDED.title,
          insight = EXCLUDED.insight,
          actionable_step = EXCLUDED.actionable_step,
          applied = EXCLUDED.applied,
          updated_at = EXCLUDED.updated_at
      `;
      derivedInsightsSynced += 1;
    } catch {
      // ignore if migration 0008 not applied yet
    }
  }

  // Upsert semantic knowledge embeddings (pgvector when enabled + JSONB fallback)
  let embeddingsIndexed = 0;
  try {
    const chunks = buildChunksFromSnapshot(snapshot);
    if (chunks.length > 0) {
      const { vectors, model } = await embedBatch(chunks.map((c) => c.contentText));
      const vectorEnabled = await checkVectorSupport(sql);
      for (let i = 0; i < chunks.length; i += 1) {
        const ch = chunks[i];
        const vec = vectors[i];
        if (!vec) continue;
        if (vectorEnabled) {
          const vecLit = formatPgVectorLiteral(vec);
          await sql`
            INSERT INTO mempa.knowledge_embeddings (
              id, user_id, item_id, chunk_kind, source_title, source_location,
              content_text, embedding_model, embedding_json, embedding, updated_at
            ) VALUES (
              ${ch.id}, ${userId}, ${ch.itemId || null}, ${ch.chunkKind},
              ${ch.sourceTitle}, ${ch.sourceLocation}, ${ch.contentText},
              ${model}, ${JSON.stringify(vec)}::jsonb, ${vecLit}::vector, NOW()
            )
            ON CONFLICT (id) DO UPDATE SET
              source_title = EXCLUDED.source_title,
              source_location = EXCLUDED.source_location,
              content_text = EXCLUDED.content_text,
              embedding_model = EXCLUDED.embedding_model,
              embedding_json = EXCLUDED.embedding_json,
              embedding = EXCLUDED.embedding,
              updated_at = NOW()
          `;
        } else {
          await sql`
            INSERT INTO mempa.knowledge_embeddings (
              id, user_id, item_id, chunk_kind, source_title, source_location,
              content_text, embedding_model, embedding_json, updated_at
            ) VALUES (
              ${ch.id}, ${userId}, ${ch.itemId || null}, ${ch.chunkKind},
              ${ch.sourceTitle}, ${ch.sourceLocation}, ${ch.contentText},
              ${model}, ${JSON.stringify(vec)}::jsonb, NOW()
            )
            ON CONFLICT (id) DO UPDATE SET
              source_title = EXCLUDED.source_title,
              source_location = EXCLUDED.source_location,
              content_text = EXCLUDED.content_text,
              embedding_model = EXCLUDED.embedding_model,
              embedding_json = EXCLUDED.embedding_json,
              updated_at = NOW()
          `;
        }
        embeddingsIndexed += 1;
      }
    }
  } catch {
    // Non-blocking if embeddings table not migrated yet
  }

  return {
    collections: cols.length,
    items: books.length,
    takeaways: recalls.length,
    reviewEvents: events.length,
    reviewSchedules: schedules.length,
    knowledgeBriefs: briefs.length,
    userMemories: memories.length,
    livingThemesSynced,
    derivedInsightsSynced,
    embeddingsIndexed,
    embeddingProvider: getEmbeddingProviderInfo().provider,
  };
}

/**
 * Paginated server-side Memory query for large libraries (500–1,000+ books).
 * Returns bounded Living Themes + paginated structured memories without loading full workspace snapshots.
 */
export async function queryPaginatedMemoryFeed(
  sql,
  { userId, category = null, theme = null, limit = 12, offset = 0 },
) {
  const safeLimit = Math.min(50, Math.max(1, Number(limit) || 12));
  const safeOffset = Math.max(0, Number(offset) || 0);

  let themes = [];
  try {
    const tRows = theme
      ? await sql`
          SELECT theme_name, current_understanding, evolution_json, source_book_ids, source_book_titles, last_trigger_book_id, updated_at
          FROM mempa.living_themes
          WHERE user_id = ${userId} AND theme_key = ${theme.toLowerCase().trim()}
          ORDER BY updated_at DESC
          LIMIT 16
        `
      : await sql`
          SELECT theme_name, current_understanding, evolution_json, source_book_ids, source_book_titles, last_trigger_book_id, updated_at
          FROM mempa.living_themes
          WHERE user_id = ${userId}
          ORDER BY updated_at DESC
          LIMIT 16
        `;
    themes = (tRows || []).map((r) => ({
      theme: r.theme_name,
      currentUnderstanding: r.current_understanding,
      evolutionLog: Array.isArray(r.evolution_json) ? r.evolution_json : [],
      sourceBookIds: Array.isArray(r.source_book_ids) ? r.source_book_ids : [],
      sourceBookTitles: Array.isArray(r.source_book_titles) ? r.source_book_titles : [],
      lastTriggerBookId: r.last_trigger_book_id || undefined,
      updatedAt: r.updated_at,
    }));
  } catch {
    themes = [];
  }

  let items = [];
  let totalCount = 0;
  try {
    const countRows = category
      ? await sql`
          SELECT COUNT(*)::int AS total
          FROM mempa.structured_memories
          WHERE user_id = ${userId} AND deleted_at IS NULL AND category = ${category}
        `
      : await sql`
          SELECT COUNT(*)::int AS total
          FROM mempa.structured_memories
          WHERE user_id = ${userId} AND deleted_at IS NULL
        `;
    totalCount = Number(countRows?.[0]?.total || 0);

    const rows = category
      ? await sql`
          SELECT id, category, origin, epistemic_stage, content, evidence_quote,
                 source_book_id, source_book_title, confidence, user_confirmed, user_corrected,
                 created_at, updated_at
          FROM mempa.structured_memories
          WHERE user_id = ${userId} AND deleted_at IS NULL AND category = ${category}
          ORDER BY updated_at DESC
          LIMIT ${safeLimit} OFFSET ${safeOffset}
        `
      : await sql`
          SELECT id, category, origin, epistemic_stage, content, evidence_quote,
                 source_book_id, source_book_title, confidence, user_confirmed, user_corrected,
                 created_at, updated_at
          FROM mempa.structured_memories
          WHERE user_id = ${userId} AND deleted_at IS NULL
          ORDER BY updated_at DESC
          LIMIT ${safeLimit} OFFSET ${safeOffset}
        `;
    items = (rows || []).map((r) => ({
      id: r.id,
      category: r.category,
      origin: r.origin,
      epistemicStage: r.epistemic_stage,
      content: r.content,
      evidenceQuote: r.evidence_quote || undefined,
      sourceBookId: r.source_book_id || undefined,
      sourceBookTitle: r.source_book_title || undefined,
      confidence: Number(r.confidence || 0.85),
      userConfirmed: Boolean(r.user_confirmed),
      userCorrected: Boolean(r.user_corrected),
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    }));
  } catch {
    items = [];
    totalCount = 0;
  }

  const hasMore = safeOffset + items.length < totalCount;
  return {
    themes,
    items,
    totalCount,
    hasMore,
    nextOffset: hasMore ? safeOffset + items.length : null,
  };
}
