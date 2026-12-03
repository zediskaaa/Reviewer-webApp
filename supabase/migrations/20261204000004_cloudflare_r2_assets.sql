-- 004: Cloudflare R2 Private Object Storage Metadata, Atomic Quota Reservation,
-- Lifecycle Management, and Non-Destructive Legacy Preservation
-- Supabase PostgreSQL stores ONLY lightweight metadata & ownership records;
-- all new binary images and future attachments are stored privately in Cloudflare R2.

-- 1. Minimal media_assets table (extensible for future PDF/document/audio attachments)
create table if not exists public.media_assets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  object_key text not null unique,
  storage_provider text not null default 'r2',
  asset_kind text not null default 'image',
  original_filename text,
  mime_type text not null,
  size_bytes bigint not null,
  width integer,
  height integer,
  sha256 text,
  alt_text text,
  status text not null default 'pending',
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),

  constraint media_assets_provider_chk check (
    storage_provider in ('r2', 'supabase_legacy')
  ),
  constraint media_assets_kind_chk check (
    asset_kind in ('image', 'document', 'audio')
  ),
  constraint media_assets_mime_chk check (
    mime_type in ('image/jpeg', 'image/png', 'image/webp')
  ),
  constraint media_assets_size_chk check (
    size_bytes > 0 and size_bytes <= 2097152
  ),
  constraint media_assets_width_chk check (
    width is null or (width > 0 and width <= 4096)
  ),
  constraint media_assets_height_chk check (
    height is null or (height > 0 and height <= 4096)
  ),
  constraint media_assets_status_chk check (
    status in ('pending', 'ready', 'failed', 'deleted')
  ),
  constraint media_assets_filename_len_chk check (
    original_filename is null or char_length(original_filename) <= 255
  ),
  constraint media_assets_alt_len_chk check (
    alt_text is null or char_length(alt_text) <= 300
  ),
  constraint media_assets_object_key_owner_chk check (
    (storage_provider = 'r2' and object_key like ('users/' || user_id::text || '/%'))
    or (storage_provider = 'supabase_legacy' and object_key like (user_id::text || '/%'))
  )
);

drop trigger if exists trg_media_assets_immutable_owner on public.media_assets;
create trigger trg_media_assets_immutable_owner
  before update on public.media_assets
  for each row execute function public.prevent_user_id_change();

drop trigger if exists trg_media_assets_updated_at on public.media_assets;
create trigger trg_media_assets_updated_at
  before update on public.media_assets
  for each row execute function public.set_updated_at();

create index if not exists media_assets_user_ready_created_idx
  on public.media_assets (user_id, created_at desc)
  where status = 'ready';

create index if not exists media_assets_user_status_expires_idx
  on public.media_assets (user_id, status, expires_at);

create index if not exists media_assets_user_sha256_ready_idx
  on public.media_assets (user_id, sha256)
  where sha256 is not null and status = 'ready';

create index if not exists media_assets_global_active_idx
  on public.media_assets (status, expires_at)
  where status in ('ready', 'pending');

-- Strict privilege separation: authenticated users can ONLY read their own metadata via RLS.
-- All mutations (reserve, finalize, fail, delete) must flow through controlled server RPCs
-- so users cannot forge ownership, upload status, sizes, or bypass storage quotas.
revoke all on public.media_assets from public, anon, authenticated;
grant select on public.media_assets to authenticated;

alter table public.media_assets enable row level security;

drop policy if exists "media_assets_select_own" on public.media_assets;
create policy "media_assets_select_own"
  on public.media_assets for select to authenticated
  using (
    (select auth.uid()) = user_id
    and status in ('ready', 'pending', 'failed')
    and (select private.is_active_verified_user())
  );

-- 2. Non-destructive backfill of any existing study_images rows so zero user files are lost
do $$
begin
  if to_regclass('public.study_images') is not null then
    insert into public.media_assets (
      id,
      user_id,
      object_key,
      storage_provider,
      asset_kind,
      original_filename,
      mime_type,
      size_bytes,
      width,
      height,
      sha256,
      alt_text,
      status,
      expires_at,
      created_at,
      updated_at
    )
    select
      si.id,
      si.user_id,
      si.storage_path,
      'supabase_legacy',
      'image',
      null,
      si.mime_type,
      si.byte_size::bigint,
      si.width,
      si.height,
      si.sha256,
      si.alt_text,
      'ready',
      null,
      si.created_at,
      si.created_at
    from public.study_images si
    on conflict (id) do nothing;
  end if;
end $$;

-- 3. Controlled Quota Reservation & Lifecycle RPCs

-- Reserve quota atomically before issuing a presigned R2 PUT URL
create or replace function public.reserve_media_asset_upload(
  p_id uuid,
  p_object_key text,
  p_asset_kind text,
  p_original_filename text,
  p_mime_type text,
  p_size_bytes bigint,
  p_width integer default null,
  p_height integer default null,
  p_sha256 text default null,
  p_alt_text text default null,
  p_user_quota_bytes bigint default 20971520,
  p_global_soft_limit_bytes bigint default 8589934592,
  p_reservation_minutes integer default 10
)
returns table (
  id uuid,
  object_key text,
  expires_at timestamptz,
  user_used_bytes bigint
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_expires timestamptz := v_now + make_interval(mins => greatest(coalesce(p_reservation_minutes, 10), 2));
  v_user_limit bigint := greatest(coalesce(p_user_quota_bytes, 20971520), 1048576);
  v_global_limit bigint := greatest(coalesce(p_global_soft_limit_bytes, 8589934592), 104857600);
  v_user_used bigint := 0;
  v_global_used bigint := 0;
begin
  if v_uid is null or not (select private.is_active_verified_user()) then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_object_key is null or p_object_key not like ('users/' || v_uid::text || '/%') then
    raise exception 'Invalid object key scope.' using errcode = '42501';
  end if;

  if p_size_bytes is null or p_size_bytes <= 0 or p_size_bytes > 2097152 then
    raise exception 'File size outside allowed bounds.' using errcode = '22023';
  end if;

  -- Serialize concurrent upload reservations for this user
  perform pg_advisory_xact_lock(hashtext('media_user:' || v_uid::text));

  -- Reclaim expired pending reservations for this user so abandoned uploads never lock quota
  update public.media_assets ma
  set status = 'failed', updated_at = v_now
  where ma.user_id = v_uid
    and ma.status = 'pending'
    and ma.expires_at is not null
    and ma.expires_at <= v_now;

  -- Compute active user storage (ready + unexpired pending reservations)
  select coalesce(sum(ma.size_bytes), 0)::bigint
    into v_user_used
  from public.media_assets ma
  where ma.user_id = v_uid
    and (
      ma.status = 'ready'
      or (ma.status = 'pending' and (ma.expires_at is null or ma.expires_at > v_now))
    );

  if v_user_used + p_size_bytes > v_user_limit then
    raise exception 'Storage quota exceeded (% bytes used of % bytes allowed).', v_user_used, v_user_limit
      using errcode = 'P0001';
  end if;

  -- Check application-wide soft limit across all active assets
  select coalesce(sum(ma.size_bytes), 0)::bigint
    into v_global_used
  from public.media_assets ma
  where ma.status = 'ready'
     or (ma.status = 'pending' and (ma.expires_at is null or ma.expires_at > v_now));

  if v_global_used + p_size_bytes > v_global_limit then
    raise exception 'Application storage capacity limit reached.'
      using errcode = 'P0002';
  end if;

  insert into public.media_assets (
    id,
    user_id,
    object_key,
    storage_provider,
    asset_kind,
    original_filename,
    mime_type,
    size_bytes,
    width,
    height,
    sha256,
    alt_text,
    status,
    expires_at,
    created_at,
    updated_at
  )
  values (
    p_id,
    v_uid,
    p_object_key,
    'r2',
    coalesce(p_asset_kind, 'image'),
    left(nullif(trim(coalesce(p_original_filename, '')), ''), 255),
    p_mime_type,
    p_size_bytes,
    p_width,
    p_height,
    p_sha256,
    left(nullif(trim(coalesce(p_alt_text, '')), ''), 300),
    'pending',
    v_expires,
    v_now,
    v_now
  );

  return query
  select p_id, p_object_key, v_expires, (v_user_used + p_size_bytes)::bigint;
end;
$$;

-- Finalize a pending upload using server-verified actual size & MIME from R2 HEAD/range check
create or replace function public.finalize_media_asset_upload(
  p_id uuid,
  p_actual_size_bytes bigint,
  p_actual_mime_type text,
  p_user_quota_bytes bigint default 20971520,
  p_global_soft_limit_bytes bigint default 8589934592
)
returns table (
  id uuid,
  object_key text,
  mime_type text,
  size_bytes bigint,
  width integer,
  height integer,
  alt_text text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_now timestamptz := timezone('utc', now());
  v_user_limit bigint := greatest(coalesce(p_user_quota_bytes, 20971520), 1048576);
  v_global_limit bigint := greatest(coalesce(p_global_soft_limit_bytes, 8589934592), 104857600);
  v_user_other_used bigint := 0;
  v_global_other_used bigint := 0;
  v_row public.media_assets%rowtype;
begin
  if v_uid is null or not (select private.is_active_verified_user()) then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if p_actual_size_bytes is null or p_actual_size_bytes <= 0 or p_actual_size_bytes > 2097152 then
    raise exception 'Verified file size exceeds allowed limit.' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('media_user:' || v_uid::text));

  select * into v_row
  from public.media_assets ma
  where ma.id = p_id
    and ma.user_id = v_uid
  for update;

  if not found then
    raise exception 'Asset reservation not found.' using errcode = 'P0003';
  end if;

  if v_row.status = 'ready' then
    -- Idempotent finalization
    return query
    select v_row.id, v_row.object_key, v_row.mime_type, v_row.size_bytes, v_row.width, v_row.height, v_row.alt_text, v_row.created_at;
    return;
  end if;

  if v_row.status <> 'pending' then
    raise exception 'Asset reservation is no longer pending.' using errcode = 'P0004';
  end if;

  -- Re-check actual verified size against per-user quota
  select coalesce(sum(ma.size_bytes), 0)::bigint
    into v_user_other_used
  from public.media_assets ma
  where ma.user_id = v_uid
    and ma.id <> p_id
    and (
      ma.status = 'ready'
      or (ma.status = 'pending' and (ma.expires_at is null or ma.expires_at > v_now))
    );

  if v_user_other_used + p_actual_size_bytes > v_user_limit then
    raise exception 'Storage quota exceeded (% bytes used of % bytes allowed).', v_user_other_used, v_user_limit
      using errcode = 'P0001';
  end if;

  -- Re-check against global soft limit
  select coalesce(sum(ma.size_bytes), 0)::bigint
    into v_global_other_used
  from public.media_assets ma
  where ma.id <> p_id
    and (
      ma.status = 'ready'
      or (ma.status = 'pending' and (ma.expires_at is null or ma.expires_at > v_now))
    );

  if v_global_other_used + p_actual_size_bytes > v_global_limit then
    raise exception 'Application storage capacity limit reached.'
      using errcode = 'P0002';
  end if;

  update public.media_assets ma
  set
    status = 'ready',
    size_bytes = p_actual_size_bytes,
    mime_type = p_actual_mime_type,
    expires_at = null,
    updated_at = v_now
  where ma.id = p_id
    and ma.user_id = v_uid
  returning * into v_row;

  return query
  select v_row.id, v_row.object_key, v_row.mime_type, v_row.size_bytes, v_row.width, v_row.height, v_row.alt_text, v_row.created_at;
end;
$$;

-- Release a pending reservation on aborted/failed upload
create or replace function public.fail_media_asset_upload(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_updated integer := 0;
begin
  if v_uid is null or not (select private.is_active_verified_user()) then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  update public.media_assets ma
  set status = 'failed', updated_at = timezone('utc', now())
  where ma.id = p_id
    and ma.user_id = v_uid
    and ma.status = 'pending';

  get diagnostics v_updated = row_count;
  return v_updated > 0;
end;
$$;

-- Delete an asset metadata record ONLY after storage object deletion & reference verification
create or replace function public.delete_media_asset_record(p_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_deleted integer := 0;
begin
  if v_uid is null or not (select private.is_active_verified_user()) then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  delete from public.media_assets ma
  where ma.id = p_id
    and ma.user_id = v_uid;

  get diagnostics v_deleted = row_count;

  -- Keep legacy study_images table synchronized if it still exists
  if to_regclass('public.study_images') is not null then
    delete from public.study_images si
    where si.id = p_id
      and si.user_id = v_uid;
  end if;

  return v_deleted > 0;
end;
$$;

-- Read-only helpers (SECURITY INVOKER — enforced by RLS)
create or replace function public.get_my_media_storage_usage()
returns table (
  used_bytes bigint,
  pending_bytes bigint,
  asset_count integer
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select (select auth.uid()) as uid, timezone('utc', now()) as now_ts
  )
  select
    coalesce(sum(ma.size_bytes) filter (where ma.status = 'ready'), 0)::bigint as used_bytes,
    coalesce(sum(ma.size_bytes) filter (where ma.status = 'pending' and (ma.expires_at is null or ma.expires_at > me.now_ts)), 0)::bigint as pending_bytes,
    count(*) filter (where ma.status = 'ready')::int as asset_count
  from public.media_assets ma, me
  where ma.user_id = me.uid;
$$;

create or replace function public.count_my_asset_references(p_asset_id uuid)
returns integer
language sql
stable
security invoker
set search_path = ''
as $$
  with needle as (
    select p_asset_id::text as id_str, (select auth.uid()) as uid
  )
  select (
    (
      select count(*)::int
      from public.reviewers r, needle n
      where r.user_id = n.uid
        and r.content_json is not null
        and r.content_json::text like '%' || n.id_str || '%'
    )
    +
    (
      select count(*)::int
      from public.questions q, needle n
      where q.user_id = n.uid
        and (
          (q.question_json is not null and q.question_json::text like '%' || n.id_str || '%')
          or (q.explanation_json is not null and q.explanation_json::text like '%' || n.id_str || '%')
          or q.answer::text like '%' || n.id_str || '%'
        )
    )
  )::int;
$$;

create or replace function public.get_my_unreferenced_assets(p_grace_minutes integer default 10)
returns table (
  id uuid,
  object_key text,
  storage_provider text,
  size_bytes bigint,
  status text,
  created_at timestamptz
)
language sql
stable
security invoker
set search_path = ''
as $$
  with me as (
    select
      (select auth.uid()) as uid,
      timezone('utc', now()) as now_ts,
      timezone('utc', now()) - make_interval(mins => greatest(coalesce(p_grace_minutes, 10), 0)) as cutoff
  )
  select ma.id, ma.object_key, ma.storage_provider, ma.size_bytes, ma.status, ma.created_at
  from public.media_assets ma, me
  where ma.user_id = me.uid
    and (
      ma.status = 'failed'
      or (ma.status = 'pending' and ma.expires_at is not null and ma.expires_at <= me.now_ts)
      or (
        ma.status = 'ready'
        and ma.created_at <= me.cutoff
        and not exists (
          select 1
          from public.reviewers r
          where r.user_id = me.uid
            and r.content_json is not null
            and r.content_json::text like '%' || ma.id::text || '%'
        )
        and not exists (
          select 1
          from public.questions q
          where q.user_id = me.uid
            and (
              (q.question_json is not null and q.question_json::text like '%' || ma.id::text || '%')
              or (q.explanation_json is not null and q.explanation_json::text like '%' || ma.id::text || '%')
              or q.answer::text like '%' || ma.id::text || '%'
            )
        )
      )
    )
  order by ma.created_at asc
  limit 100;
$$;

-- Hardened permissions on all new RPCs
revoke all on function public.reserve_media_asset_upload(uuid, text, text, text, text, bigint, integer, integer, text, text, bigint, bigint, integer) from public, anon;
revoke all on function public.finalize_media_asset_upload(uuid, bigint, text, bigint, bigint) from public, anon;
revoke all on function public.fail_media_asset_upload(uuid) from public, anon;
revoke all on function public.delete_media_asset_record(uuid) from public, anon;
revoke all on function public.get_my_media_storage_usage() from public, anon;
revoke all on function public.count_my_asset_references(uuid) from public, anon;
revoke all on function public.get_my_unreferenced_assets(integer) from public, anon;

grant execute on function public.reserve_media_asset_upload(uuid, text, text, text, text, bigint, integer, integer, text, text, bigint, bigint, integer) to authenticated;
grant execute on function public.finalize_media_asset_upload(uuid, bigint, text, bigint, bigint) to authenticated;
grant execute on function public.fail_media_asset_upload(uuid) to authenticated;
grant execute on function public.delete_media_asset_record(uuid) to authenticated;
grant execute on function public.get_my_media_storage_usage() to authenticated;
grant execute on function public.count_my_asset_references(uuid) to authenticated;
grant execute on function public.get_my_unreferenced_assets(integer) to authenticated;
