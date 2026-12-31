-- The whole game: tables, rules and permissions. Phones only call the functions granted below.

-- ---------- tables ----------
create table public.decks (
  id     text primary key,
  title  text not null,
  tier   text not null default 'free' check (tier in ('free','pass'))
);

create table public.prompts (
  id      text primary key,
  deck_id text not null references public.decks on delete cascade,
  text    text not null check (char_length(text) between 5 and 120),
  active  boolean not null default true
);

create table public.rooms (
  id             uuid primary key default gen_random_uuid(),
  code           text not null unique check (code ~ '^[BCDFGHJKLMNPQRSTVWXZ]{4}$'),
  host_user_id   uuid not null,
  status         text not null default 'lobby'
                 check (status in ('lobby','writing','voting','reveal','finished')),
  seq            int  not null default 0,
  game_no        int  not null default 0,
  round_no       int  not null default 0,
  total_rounds   int  not null default 4 check (total_rounds between 1 and 8),
  deck_id        text not null references public.decks,
  max_players    int  not null default 8 check (max_players between 4 and 12),
  phase_ends_at  timestamptz,
  created_at     timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);

create table public.players (
  id         uuid primary key default gen_random_uuid(),
  room_id    uuid not null references public.rooms on delete cascade,
  user_id    uuid not null,
  name       text not null check (char_length(name) between 1 and 16),
  score      int  not null default 0,
  removed    boolean not null default false,
  joined_at  timestamptz not null default clock_timestamp(),
  unique (room_id, user_id)
);
create unique index players_name_once on public.players (room_id, lower(name)) where not removed;

create table public.rounds (
  id        uuid primary key default gen_random_uuid(),
  room_id   uuid not null references public.rooms on delete cascade,
  game_no   int  not null,
  round_no  int  not null,
  prompt_id text not null references public.prompts,
  target_id uuid references public.players on delete cascade,  -- whose answer was swapped; null = no swap
  unique (room_id, game_no, round_no)
);

-- One row per player per round. forge_id is the friend they must imitate.
create table public.entries (
  id        uuid primary key default gen_random_uuid(),
  round_id  uuid not null references public.rounds on delete cascade,
  player_id uuid not null references public.players on delete cascade,
  forge_id  uuid not null references public.players on delete cascade,
  own_text   text check (char_length(own_text) between 1 and 100),
  forge_text text check (char_length(forge_text) between 1 and 100),
  hidden    boolean not null default false,
  unique (round_id, player_id),
  unique (round_id, forge_id),
  check (player_id <> forge_id)
);

create table public.votes (
  round_id  uuid not null references public.rounds on delete cascade,
  voter_id  uuid not null references public.players on delete cascade,
  choice_id uuid not null references public.players on delete cascade,
  primary key (round_id, voter_id),
  check (voter_id <> choice_id)
);

create table public.reports (
  id          uuid primary key default gen_random_uuid(),
  answer_text text not null,
  reason      text,
  reporter    uuid not null,
  created_at  timestamptz not null default now()
);

-- Kept after rooms are deleted. Random device ids only, no names or answers.
create table public.game_log (
  id              uuid primary key default gen_random_uuid(),
  room_id         uuid not null,
  game_no         int  not null,
  player_user_ids uuid[] not null,
  finished_at     timestamptz not null default now(),
  unique (room_id, game_no)
);

-- ---------- lock everything: clients only use the functions below ----------
alter table public.decks    enable row level security;
alter table public.prompts  enable row level security;
alter table public.rooms    enable row level security;
alter table public.players  enable row level security;
alter table public.rounds   enable row level security;
alter table public.entries  enable row level security;
alter table public.votes    enable row level security;
alter table public.reports  enable row level security;
alter table public.game_log enable row level security;

-- ---------- internal helpers (not callable by clients) ----------
create function public._ping(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_seq int;
begin
  select seq into v_seq from public.rooms where id = p_room;
  perform realtime.send(jsonb_build_object('seq', v_seq), 'state', 'room:' || p_room, true);
end $$;

create function public._me(p_room uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select id from public.players
  where room_id = p_room and user_id = (select auth.uid()) and not removed
$$;

create function public._round(p_room uuid) returns public.rounds
language sql stable security definer set search_path = '' as $$
  select r.* from public.rounds r
  join public.rooms m on m.id = r.room_id and m.game_no = r.game_no and m.round_no = r.round_no
  where m.id = p_room
$$;

-- True when everyone still in this round has done their part.
create function public._phase_done(p_room uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare v_status text; r public.rounds;
begin
  select status into v_status from public.rooms where id = p_room;
  r := public._round(p_room);
  if v_status = 'writing' then
    return not exists (
      select 1 from public.entries e join public.players p on p.id = e.player_id
      where e.round_id = r.id and not p.removed and (e.own_text is null or e.forge_text is null));
  elsif v_status = 'voting' then
    return not exists (
      select 1 from public.entries e join public.players p on p.id = e.player_id
      where e.round_id = r.id and not p.removed
        and not exists (select 1 from public.votes v where v.round_id = r.id and v.voter_id = e.player_id));
  end if;
  return false;
end $$;

-- New prompt, and a shuffled circle so each player imitates exactly one friend.
create function public._start_round(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.rooms; v_prompt text; v_round uuid;
begin
  select * into m from public.rooms where id = p_room;
  select p.id into v_prompt from public.prompts p
  where p.deck_id = m.deck_id and p.active
  order by exists (select 1 from public.rounds r where r.room_id = p_room and r.prompt_id = p.id), random()
  limit 1;
  insert into public.rounds (room_id, game_no, round_no, prompt_id)
  values (p_room, m.game_no, m.round_no, v_prompt) returning id into v_round;
  with circle as (
    select id, row_number() over (order by random()) as n, count(*) over () as c
    from public.players where room_id = p_room and not removed)
  insert into public.entries (round_id, player_id, forge_id)
  select v_round, a.id, b.id from circle a join circle b on b.n = a.n % a.c + 1;
  update public.rooms set status = 'writing', phase_ends_at = now() + interval '90 seconds' where id = p_room;
end $$;

-- Swap one real answer for the forgery of it. Prefers people not yet forged this game.
create function public._pick_target(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rounds; v_target uuid;
begin
  r := public._round(p_room);
  select t.player_id into v_target
  from public.entries t
  join public.entries f on f.round_id = t.round_id and f.forge_id = t.player_id
  join public.players pt on pt.id = t.player_id and not pt.removed
  join public.players pf on pf.id = f.player_id and not pf.removed
  where t.round_id = r.id and t.own_text is not null and f.own_text is not null and f.forge_text is not null
    and lower(f.forge_text) <> lower(t.own_text)
  order by (select count(*) from public.rounds x
            where x.room_id = p_room and x.game_no = r.game_no and x.target_id = t.player_id), random()
  limit 1;
  update public.rounds set target_id = v_target where id = r.id;
end $$;

create function public._score_round(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rounds; v_forger uuid; v_fooled int;
begin
  r := public._round(p_room);
  if r.target_id is null then return; end if;
  select player_id into v_forger from public.entries where round_id = r.id and forge_id = r.target_id;
  -- 100 for spotting the fake; 100 to the forged player for naming the forger.
  update public.players p set score = score + 100 from public.votes v
  where v.round_id = r.id and v.voter_id = p.id
    and ((p.id not in (r.target_id, v_forger) and v.choice_id = r.target_id)
      or (p.id = r.target_id and v.choice_id = v_forger));
  -- 50 each to the forger and the forged player for every voter they fooled.
  select count(*) into v_fooled from public.votes
  where round_id = r.id and voter_id not in (r.target_id, v_forger) and choice_id <> r.target_id;
  update public.players set score = score + 50 * v_fooled where id in (r.target_id, v_forger);
end $$;

-- ---------- functions clients can call ----------
create function public.create_room(p_name text, p_deck text default 'starter') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); v_code text; v_room uuid; v_tries int := 0;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  loop
    select string_agg(substr('BCDFGHJKLMNPQRSTVWXZ', 1 + floor(random() * 20)::int, 1), '')
      into v_code from generate_series(1, 4);
    begin
      insert into public.rooms (code, host_user_id, deck_id) values (v_code, v_user, p_deck) returning id into v_room;
      exit;
    exception when unique_violation then
      v_tries := v_tries + 1;
      if v_tries > 20 then raise exception 'no_free_code'; end if;
    end;
  end loop;
  insert into public.players (room_id, user_id, name) values (v_room, v_user, trim(p_name));
  return jsonb_build_object('room_id', v_room, 'code', v_code);
end $$;

-- Safe to call again after a refresh. Mid-game joiners watch until the next round starts.
create function public.join_room(p_code text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := auth.uid(); m public.rooms; v_old public.players;
begin
  if v_user is null then raise exception 'not_signed_in'; end if;
  select * into m from public.rooms where code = upper(trim(p_code)) for update;
  if m.id is null then raise exception 'room_not_found'; end if;
  select * into v_old from public.players where room_id = m.id and user_id = v_user;
  if v_old.removed then raise exception 'removed_by_host'; end if;
  if v_old.id is null then
    if (select count(*) from public.players where room_id = m.id and not removed) >= m.max_players then
      raise exception 'room_full';
    end if;
    begin
      insert into public.players (room_id, user_id, name) values (m.id, v_user, trim(p_name));
    exception when unique_violation then raise exception 'name_taken';
    end;
    update public.rooms set last_active_at = now() where id = m.id;
    perform public._ping(m.id);
  end if;
  return jsonb_build_object('room_id', m.id, 'code', m.code);
end $$;

-- Starts the first game, or a replay after 'finished'.
create function public.start_game(p_room uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.rooms;
begin
  select * into m from public.rooms where id = p_room for update;
  if m.host_user_id is distinct from auth.uid() then raise exception 'host_only'; end if;
  if m.status not in ('lobby','finished') then return; end if;
  if (select count(*) from public.players where room_id = p_room and not removed) < 4 then
    raise exception 'need_4_players';
  end if;
  update public.players set score = 0 where room_id = p_room;
  update public.rooms set game_no = game_no + 1, round_no = 1, seq = seq + 1, last_active_at = now() where id = p_room;
  perform public._start_round(p_room);
  perform public._ping(p_room);
end $$;

create function public.submit_entry(p_room uuid, p_own text, p_forge text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_status text; r public.rounds; v_me uuid := public._me(p_room);
begin
  if v_me is null then raise exception 'not_in_room'; end if;
  select status into v_status from public.rooms where id = p_room for share;
  r := public._round(p_room);
  if v_status <> 'writing' then raise exception 'not_now'; end if;
  update public.entries set own_text = trim(p_own), forge_text = trim(p_forge)
  where round_id = r.id and player_id = v_me;
  if not found then raise exception 'not_now'; end if;
  perform public._ping(p_room);
end $$;

-- Everyone taps one name. What the tap means depends on their secret role.
create function public.submit_vote(p_room uuid, p_choice uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_status text; r public.rounds; v_me uuid := public._me(p_room);
begin
  if v_me is null then raise exception 'not_in_room'; end if;
  select status into v_status from public.rooms where id = p_room for share;
  r := public._round(p_room);
  if v_status <> 'voting' or not exists (select 1 from public.entries where round_id = r.id and player_id = v_me) then
    raise exception 'not_now';
  end if;
  if p_choice = v_me or not exists (select 1 from public.entries where round_id = r.id and player_id = p_choice) then
    raise exception 'bad_choice';
  end if;
  insert into public.votes (round_id, voter_id, choice_id) values (r.id, v_me, p_choice)
  on conflict (round_id, voter_id) do update set choice_id = excluded.choice_id;
  perform public._ping(p_room);
end $$;

-- Any player's phone may call this when the timer runs out. It only acts when p_seq is current
-- AND the phase is over, so late, repeated and simultaneous calls are harmless.
-- p_skip is the host's "end voting" / "next" button.
create function public.advance_room(p_room uuid, p_seq int, p_skip boolean default false) returns boolean
language plpgsql security definer set search_path = '' as $$
declare m public.rooms;
begin
  if public._me(p_room) is null then raise exception 'not_in_room'; end if;
  select * into m from public.rooms where id = p_room for update;
  if m.seq <> p_seq or m.status in ('lobby','finished') then return false; end if;
  if not (now() >= m.phase_ends_at or public._phase_done(p_room)
          or (p_skip and m.status in ('voting','reveal') and m.host_user_id = auth.uid())) then
    return false;
  end if;

  if m.status = 'writing' then
    perform public._pick_target(p_room);
    if (public._round(p_room)).target_id is null then   -- too few answers to play this round
      update public.rooms set status = 'reveal', phase_ends_at = now() + interval '8 seconds' where id = p_room;
    else
      update public.rooms set status = 'voting', phase_ends_at = now() + interval '120 seconds' where id = p_room;
    end if;
  elsif m.status = 'voting' then
    perform public._score_round(p_room);
    update public.rooms set status = 'reveal', phase_ends_at = now() + interval '25 seconds' where id = p_room;
  elsif m.round_no < m.total_rounds
        and (select count(*) from public.players where room_id = p_room and not removed) >= 4 then
    update public.rooms set round_no = round_no + 1 where id = p_room;
    perform public._start_round(p_room);
  else
    update public.rooms set status = 'finished', phase_ends_at = null where id = p_room;
    insert into public.game_log (room_id, game_no, player_user_ids)
    select p_room, m.game_no, array_agg(user_id) from public.players where room_id = p_room and not removed
    on conflict do nothing;
  end if;

  update public.rooms set seq = seq + 1, last_active_at = now() where id = p_room;
  perform public._ping(p_room);
  return true;
end $$;

-- The only way clients read a game. Before reveal it tells each player their own role and nobody else's.
create function public.get_room_state(p_room uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare m public.rooms; me public.players; r public.rounds; e public.entries; v_forger uuid;
begin
  select * into me from public.players where id = public._me(p_room);
  if me.id is null then raise exception 'not_in_room'; end if;
  select * into m from public.rooms where id = p_room;
  r := public._round(p_room);
  select * into e from public.entries where round_id = r.id and player_id = me.id;
  select player_id into v_forger from public.entries where round_id = r.id and forge_id = r.target_id;
  return jsonb_build_object(
    'code', m.code, 'status', m.status, 'seq', m.seq, 'game', m.game_no,
    'round', m.round_no, 'total_rounds', m.total_rounds,
    'server_now', now(), 'phase_ends_at', m.phase_ends_at,
    'ready', public._phase_done(p_room),          -- true when everyone playing has finished this phase
    'prompt', (select text from public.prompts where id = r.prompt_id),
    'me', jsonb_build_object(
      'id', me.id, 'is_host', m.host_user_id = me.user_id, 'playing', e.id is not null,
      'forge_id', case when m.status = 'writing' then e.forge_id end,
      'submitted', e.own_text is not null and e.forge_text is not null,
      'role', case when m.status = 'voting' and me.id = r.target_id then 'forged'
                   when m.status = 'voting' and me.id = v_forger then 'forger' end,
      'vote', (select choice_id from public.votes where round_id = r.id and voter_id = me.id)),
    'players', (select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'score', p.score,
        'is_host', p.user_id = m.host_user_id,
        'playing', exists (select 1 from public.entries x where x.round_id = r.id and x.player_id = p.id),
        'done', case m.status
          when 'writing' then exists (select 1 from public.entries x where x.round_id = r.id and x.player_id = p.id
                                      and x.own_text is not null and x.forge_text is not null)
          when 'voting' then exists (select 1 from public.votes v where v.round_id = r.id and v.voter_id = p.id) end)
        order by p.joined_at)
      from public.players p where p.room_id = p_room and not p.removed),
    'board', case when m.status in ('voting','reveal') and r.target_id is not null then (
      select jsonb_agg(jsonb_build_object('player_id', x.player_id, 'hidden', x.hidden, 'text',
          case when x.hidden then null
               when x.player_id = r.target_id then (select f.forge_text from public.entries f
                                                    where f.round_id = r.id and f.player_id = v_forger)
               else x.own_text end) order by p.joined_at)
      from public.entries x join public.players p on p.id = x.player_id
      where x.round_id = r.id and not p.removed) end,
    'reveal', case when m.status = 'reveal' and r.target_id is not null then jsonb_build_object(
      'target_id', r.target_id, 'forger_id', v_forger,
      'real_text', (select own_text from public.entries where round_id = r.id and player_id = r.target_id),
      'votes', (select coalesce(jsonb_agg(jsonb_build_object('by', voter_id, 'for', choice_id)), '[]'::jsonb)
                from public.votes where round_id = r.id),
      'other_forgeries', (select coalesce(jsonb_agg(jsonb_build_object('by', x.player_id, 'as', x.forge_id, 'text', x.forge_text)), '[]'::jsonb)
                from public.entries x where x.round_id = r.id and x.forge_id <> r.target_id
                  and x.forge_text is not null and not x.hidden)) end);
end $$;

create function public.hide_answer(p_room uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.rooms where id = p_room and host_user_id = auth.uid()) then
    raise exception 'host_only';
  end if;
  update public.entries set hidden = true where round_id = (public._round(p_room)).id and player_id = p_player;
  perform public._ping(p_room);
end $$;

-- Stores the text exactly as it was shown on the board.
create function public.report_answer(p_room uuid, p_player uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.rounds := public._round(p_room);
begin
  if public._me(p_room) is null then raise exception 'not_in_room'; end if;
  insert into public.reports (answer_text, reason, reporter)
  select case when x.player_id = r.target_id
              then (select f.forge_text from public.entries f where f.round_id = r.id and f.forge_id = r.target_id)
              else x.own_text end, left(p_reason, 200), auth.uid()
  from public.entries x where x.round_id = r.id and x.player_id = p_player and x.own_text is not null;
end $$;

-- The host can remove anyone; anyone can remove themselves. The room never loses its host.
create function public.remove_player(p_room uuid, p_player uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare m public.rooms; v_next uuid;
begin
  select * into m from public.rooms where id = p_room for update;
  if m.host_user_id is distinct from auth.uid()
     and p_player is distinct from public._me(p_room) then raise exception 'host_only'; end if;
  update public.players set removed = true where id = p_player and room_id = p_room;
  -- Losing the forger or the forged player mid-vote cancels the round.
  if m.status = 'voting' and exists (
      select 1 from public.entries e where e.round_id = (public._round(p_room)).id and e.player_id = p_player
        and (public._round(p_room)).target_id in (e.player_id, e.forge_id)) then
    update public.rounds set target_id = null where id = (public._round(p_room)).id;
    update public.rooms set status = 'reveal', seq = seq + 1, phase_ends_at = now() + interval '8 seconds' where id = p_room;
  end if;
  if not exists (select 1 from public.players where room_id = p_room and user_id = m.host_user_id and not removed) then
    select user_id into v_next from public.players where room_id = p_room and not removed order by joined_at limit 1;
    if v_next is not null then update public.rooms set host_user_id = v_next where id = p_room; end if;
  end if;
  perform public._ping(p_room);
end $$;

-- ---------- permissions ----------
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function
  public.create_room(text, text), public.join_room(text, text), public.start_game(uuid),
  public.submit_entry(uuid, text, text), public.submit_vote(uuid, uuid),
  public.advance_room(uuid, int, boolean), public.get_room_state(uuid),
  public.hide_answer(uuid, uuid), public.report_answer(uuid, uuid, text), public.remove_player(uuid, uuid)
to authenticated;

create function public._can_hear(p_topic text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.players p
    where p.user_id = (select auth.uid()) and not p.removed and 'room:' || p.room_id = p_topic)
$$;
revoke execute on function public._can_hear(text) from public, anon;
grant execute on function public._can_hear(text) to authenticated;

create policy "players hear their own room" on realtime.messages for select to authenticated
using (extension = 'broadcast' and public._can_hear((select realtime.topic())));

-- ---------- the go/no-go number ----------
-- A group = games sharing 3+ of the same phones. "Came back" = another game 6 hours to 7 days later.
create view public.group_return_rate with (security_invoker = true) as
with pairs as (
  select a.id as first_id, b.id as later_id, b.finished_at - a.finished_at as gap
  from public.game_log a join public.game_log b on b.finished_at > a.finished_at
  where cardinality(array(select unnest(a.player_user_ids) intersect select unnest(b.player_user_ids))) >= 3
), firsts as (
  select g.id, g.finished_at,
    exists (select 1 from pairs p where p.first_id = g.id and p.gap between interval '6 hours' and interval '7 days') as came_back
  from public.game_log g where not exists (select 1 from pairs p where p.later_id = g.id)
)
select count(*) as groups_judged,
       count(*) filter (where came_back) as groups_came_back,
       round(100.0 * count(*) filter (where came_back) / nullif(count(*), 0), 1) as percent_came_back
from firsts where came_back or finished_at < now() - interval '7 days';

-- Run hourly with pg_cron.
create function public.clean_up() returns void
language sql security definer set search_path = '' as $$
  delete from public.rooms where last_active_at < now() - interval '24 hours';
  delete from public.reports where created_at < now() - interval '30 days';
$$;
revoke execute on function public.clean_up() from public, anon, authenticated;
