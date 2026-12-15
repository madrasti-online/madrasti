/** Mobile / learner state model contracts for UI design (field-level, not live PII). */

export const MOBILE_APP_MODELS = {
  notes: [
    "These are schema/contracts for design and mock data — not live user rows.",
    "Self Study bookmarks are client presentation keys; there is no dedicated bookmarks SQL table.",
  ],
  study_progress: {
    table: "study_progress",
    fields: {
      learner_ref: "user / self_study_learner id",
      lesson_id: "number",
      percent: "0–100",
      completed: "boolean",
      resume_json: "opaque resume position (page/activity index)",
    },
  },
  study_attempts: {
    table: "study_attempts",
    fields: {
      activity_id: "number",
      result_json: "quiz answers / scores",
      completed_at: "ISO datetime",
    },
  },
  self_study_schedule: {
    table: "self_study_schedules",
    fields: {
      session_minutes: "daily goal minutes",
      study_days_json: "weekday flags",
    },
  },
  self_study_sessions: {
    table: "self_study_sessions",
    fields: {
      status: "in_progress | completed | abandoned",
      continue_position_json: "resume pointer",
    },
  },
  objective_evidence: {
    table: "self_study_objective_evidence",
    fields: {
      objective_id: "string",
      correct: "number",
      total: "number",
      status: "mastered | learning | not_started",
    },
  },
  daily_goals_ui: {
    client_props: {
      goalMinutes: "number — target study minutes for today",
      goalTarget: "number — progress toward goal",
      streak: "number — consecutive study days (UI)",
      streakDays: "number — SelfProgress streak display",
    },
    screens: ["SelfHome", "SelfProgress"],
  },
  quran_programme: {
    table: "quran_programmes",
    fields: {
      goal_kind: "surah | juz | juz_amma | full",
      session_minutes: "daily minutes",
      target_ayahs: "ayahs per session",
      reciter_id: "FK quran_reciters",
    },
  },
  quran_personal_sessions: {
    table: "quran_personal_sessions",
    fields: {
      step: "revision → … → done",
      payload: "session ayah range + progress",
    },
  },
  quran_ayah_mastery: {
    table: "quran_ayah_mastery",
    fields: {
      verse_key: "e.g. 2:255",
      status: "SRS card status",
      streak: "integer streak",
      due_at: "next review datetime",
    },
  },
  quran_bookmarks_client: {
    keys: ["lesson:<id>", "quran:<verse>", "quranrecent:<verse>", "quranolder:<verse>"],
    storage: "client SelfSavedItem presentation contract (not a SQL bookmarks table)",
  },
  guest_quran_cache: {
    async_storage_key: "guest-quran:{chapter}:{from}:{to}",
  },
  audio_playback_state: {
    source: "expo-audio + Quran player payload",
    fields: {
      audio_url: "chapter recitation URL from Quran Foundation via API",
      timestamps: "word/ayah timing segments",
      current_verse_key: "string",
      playing: "boolean",
      position_ms: "number",
    },
  },
  quiz_completion: {
    school: "study_item_progress",
    self_study: "study_attempts.result_json + objective evidence",
  },
} as const;
