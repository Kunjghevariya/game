create table if not exists public.surat_progress (
  user_id uuid primary key references auth.users(id) on delete cascade,
  completed integer not null default 0 check (completed >= 0),
  discovered text[] not null default '{}'
);

alter table public.surat_progress enable row level security;
grant select, insert, update on public.surat_progress to authenticated;
revoke all on public.surat_progress from anon;

drop policy if exists "Read own Surat progress" on public.surat_progress;
drop policy if exists "Insert own Surat progress" on public.surat_progress;
drop policy if exists "Update own Surat progress" on public.surat_progress;

create policy "Read own Surat progress" on public.surat_progress
  for select to authenticated using ((select auth.uid()) = user_id);
create policy "Insert own Surat progress" on public.surat_progress
  for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "Update own Surat progress" on public.surat_progress
  for update to authenticated using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
