-- Apply after schema.sql to an existing v1 installation.
create or replace function public.merge_surat_progress(
  incoming_completed integer,
  incoming_discovered text[]
)
returns table(completed integer, discovered text[])
language sql
security invoker
set search_path = ''
as $$
  insert into public.surat_progress as owned (user_id, completed, discovered)
  select auth.uid(),
    greatest(0, least(coalesce(incoming_completed,0), 1000000)),
    array(
      select distinct id
      from unnest((coalesce(incoming_discovered,'{}'::text[]))[1:256]) as items(id)
      where length(id) between 1 and 120
      order by id
    )
  on conflict (user_id) do update
    set completed = greatest(owned.completed, excluded.completed),
        discovered = array(
          select distinct id
          from unnest(owned.discovered || excluded.discovered) as items(id)
          where length(id) between 1 and 120
          order by id
          limit 256
        )
  returning owned.completed, owned.discovered;
$$;

revoke execute on function public.merge_surat_progress(integer,text[]) from public, anon;
grant execute on function public.merge_surat_progress(integer,text[]) to authenticated;
