-- ============================================================================
-- 88_Stream Stage 8: Hook Intelligence & Reel Retention Metrics
-- Additive migration in `stream88` schema. Safe to run on existing databases.
-- ============================================================================

alter table stream88.reels
  add column if not exists duration_seconds integer;

alter table stream88.reel_metrics
  add column if not exists skip_rate_pct numeric(5,2),
  add column if not exists retention_3s_pct numeric(5,2),
  add column if not exists retention_5s_pct numeric(5,2),
  add column if not exists retention_10s_pct numeric(5,2),
  add column if not exists avg_watch_time_ms bigint,
  add column if not exists total_view_time_ms bigint,
  add column if not exists completion_rate_pct numeric(5,2),
  add column if not exists retention_points jsonb,
  add column if not exists saved bigint,
  add column if not exists total_interactions bigint,
  add column if not exists reshares bigint;
