-- OLLi: Datenbank einrichten
-- In Supabase: SQL Editor → New query → diesen ganzen Text einfügen → Run.
-- Kann gefahrlos mehrmals ausgeführt werden.

-- 1) Tagebuch-Daten: eine Zeile pro Person und Datenblock (Profil, Tage, Rezepte …)
create table if not exists public.olli_docs (
  user_id    uuid        not null references auth.users(id) on delete cascade,
  key        text        not null check (char_length(key) <= 40),
  data       jsonb       not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, key)
);
alter table public.olli_docs enable row level security;
-- Jede Person sieht und ändert ausschließlich ihre eigenen Zeilen.
drop policy if exists "olli_docs_select_own" on public.olli_docs;
drop policy if exists "olli_docs_insert_own" on public.olli_docs;
drop policy if exists "olli_docs_update_own" on public.olli_docs;
drop policy if exists "olli_docs_delete_own" on public.olli_docs;
create policy "olli_docs_select_own" on public.olli_docs for select to authenticated using (auth.uid() = user_id);
create policy "olli_docs_insert_own" on public.olli_docs for insert to authenticated with check (auth.uid() = user_id);
create policy "olli_docs_update_own" on public.olli_docs for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy "olli_docs_delete_own" on public.olli_docs for delete to authenticated using (auth.uid() = user_id);

-- 2) Admins (dürfen die "Nachricht an alle" schreiben)
create table if not exists public.olli_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.olli_admins enable row level security;
drop policy if exists "olli_admins_select_own" on public.olli_admins;
create policy "olli_admins_select_own" on public.olli_admins for select to authenticated using (auth.uid() = user_id);

-- 3) Nachricht an alle Nutzer (genau eine Zeile)
create table if not exists public.olli_news (
  id         int         primary key default 1 check (id = 1),
  text       text        not null default '' check (char_length(text) <= 600),
  updated_at timestamptz not null default now()
);
alter table public.olli_news enable row level security;
drop policy if exists "olli_news_read" on public.olli_news;
drop policy if exists "olli_news_admin_write" on public.olli_news;
create policy "olli_news_read" on public.olli_news for select to authenticated using (true);
create policy "olli_news_admin_write" on public.olli_news for all to authenticated
  using (exists (select 1 from public.olli_admins a where a.user_id = auth.uid()))
  with check (exists (select 1 from public.olli_admins a where a.user_id = auth.uid()));
insert into public.olli_news (id, text) values (1, '') on conflict (id) do nothing;

-- 4) KI-Tageslimit pro Person (schützt dich vor hohen Kosten)
create table if not exists public.olli_ai_usage (
  user_id uuid not null references auth.users(id) on delete cascade,
  day     date not null default current_date,
  count   int  not null default 0,
  primary key (user_id, day)
);
alter table public.olli_ai_usage enable row level security; -- bewusst keine Policies: nur die Funktion unten zählt

create or replace function public.olli_bump_ai_usage() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'not authenticated'; end if;
  insert into public.olli_ai_usage (user_id, day, count) values (auth.uid(), current_date, 1)
  on conflict (user_id, day) do update set count = public.olli_ai_usage.count + 1
  returning count into n;
  return n;
end $$;
revoke all on function public.olli_bump_ai_usage() from public, anon;
grant execute on function public.olli_bump_ai_usage() to authenticated;

-- 5) Dich selbst zur Admin machen (NACH deiner ersten Anmeldung in OLLi, E-Mail anpassen):
-- insert into public.olli_admins (user_id) select id from auth.users where email = 'deine@email.de' on conflict do nothing;
