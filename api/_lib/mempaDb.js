/**
 * Optional Neon PostgreSQL adapter for Mempa (`mempa.*` schema).
 * Gracefully reports `{ configured: false }` when DATABASE_URL is unset so
 * local browser storage remains 100% functional without a database.
 */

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

export async function upsertMempaSnapshot(sql, userId, snapshot) {
  const profile = snapshot.readerProfile || {};
  const goal = snapshot.goal || {};
  const lang = snapshot.languagePreferences || {};

  await sql`
    INSERT INTO mempa.reader_profiles (
      user_id, reader_types, topics, custom_topics, formats,
      default_reading_mode, preferred_explanation_language, preferred_audio_language,
      preferred_tts_speaker, yearly_book_goal, daily_goal_minutes,
      ritual_time, ritual_label, streak_freezes, onboarding_completed, updated_at
    ) VALUES (
      ${userId},
      ${Array.isArray(profile.readerTypes) ? profile.readerTypes : ['deep-learner']},
      ${Array.isArray(profile.topics) ? profile.topics : []},
      ${profile.customTopics || null},
      ${Array.isArray(profile.formats) ? profile.formats : ['Books & PDFs', 'Web Articles & Newsletters']},
      ${goal.defaultReadingMode || 'remember'},
      ${lang.preferredExplanationLanguage || 'hi-IN'},
      ${lang.preferredAudioLanguage || 'en-IN'},
      ${lang.preferredTtsSpeaker || 'simran_en_customer'},
      ${Math.max(1, Number(goal.targetBooks) || 12)},
      ${Math.max(5, Number(goal.dailyGoalMinutes) || 15)},
      ${goal.ritualTime || '21:00'},
      ${goal.ritualLabel || 'Before bed'},
      ${Math.max(0, Number(goal.streakFreezes) || 2)},
      ${Boolean(profile.onboardingCompleted)},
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
    await sql`
      INSERT INTO mempa.reading_items (
        id, user_id, collection_id, title, author, category, format, source_url,
        total_pages, current_page, progress_pct, book_metadata,
        source_language, preferred_explanation_language, preferred_audio_language,
        reading_mode, curiosity_hook, pronunciation_dict_id, finished, last_opened_at, updated_at
      ) VALUES (
        ${b.id}, ${userId}, ${b.collectionId || null}, ${b.title}, ${b.author || ''},
        ${b.category || 'Reading'}, ${fmt}, ${b.sourceUrl || null},
        ${b.totalPages ?? b.pdfPageCount ?? null}, ${b.currentPage ?? b.lastPdfPage ?? 0},
        ${Math.min(100, Math.max(0, Number(b.progressPct) || 0))}, ${meta}::jsonb,
        ${b.sourceLanguage || b.language || 'en-IN'},
        ${b.preferredExplanationLanguage || null},
        ${b.preferredAudioLanguage || null},
        ${b.readingMode || 'remember'}, ${b.curiosityHook || null},
        ${b.pronunciationDictId || null}, ${Boolean(b.finished)},
        ${b.lastOpenedAt || null}, NOW()
      )
      ON CONFLICT (id) DO UPDATE SET
        collection_id = EXCLUDED.collection_id, title = EXCLUDED.title, author = EXCLUDED.author,
        format = EXCLUDED.format, total_pages = EXCLUDED.total_pages, current_page = EXCLUDED.current_page,
        progress_pct = EXCLUDED.progress_pct, book_metadata = EXCLUDED.book_metadata,
        source_language = EXCLUDED.source_language,
        preferred_explanation_language = EXCLUDED.preferred_explanation_language,
        preferred_audio_language = EXCLUDED.preferred_audio_language,
        reading_mode = EXCLUDED.reading_mode, finished = EXCLUDED.finished,
        last_opened_at = EXCLUDED.last_opened_at, updated_at = NOW()
    `;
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

  return {
    collections: cols.length,
    items: books.length,
    takeaways: recalls.length,
    reviewEvents: events.length,
    reviewSchedules: schedules.length,
  };
}
