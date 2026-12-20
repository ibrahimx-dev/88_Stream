-- ============================================================================
-- 88_Stream Stage 7: Reel Intelligence (Categories & Review Workflow)
-- Additive migration in `stream88` schema. Safe to run on existing databases.
-- ============================================================================

alter table stream88.reels
  add column if not exists category text
    check (
      category is null or category in (
        'Entertainment',
        'Education',
        'Lifestyle',
        'Product Promotion',
        'Comedy',
        'Behind the Scenes',
        'Festive',
        'Offer',
        'Recipe',
        'Other'
      )
    ),
  add column if not exists category_source text
    check (category_source is null or category_source in ('manual', 'ai')),
  add column if not exists category_status text not null default 'unassigned'
    check (category_status in ('unassigned', 'suggested', 'approved')),
  add column if not exists category_updated_at timestamptz,
  add column if not exists category_updated_by uuid references auth.users(id) on delete set null;

create index if not exists idx_reels_workspace_category
  on stream88.reels(workspace_id, category, category_status);
