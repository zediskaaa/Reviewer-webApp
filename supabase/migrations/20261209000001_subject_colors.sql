-- 007: Optional Subject Accent Colors
-- Adds an optional hex color column to public.subjects with a strict 6-digit hex
-- check constraint so users can visually organize subjects across devices.

alter table public.subjects
  add column if not exists color text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'subjects_color_hex_chk'
      and conrelid = 'public.subjects'::regclass
  ) then
    alter table public.subjects
      add constraint subjects_color_hex_chk
      check (color is null or color ~ '^#[0-9A-Fa-f]{6}$');
  end if;
end $$;
