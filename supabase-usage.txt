-- 사용 현황(익명 집계): 날짜·사건 이름·세부·횟수만 쌓는다. 누가 했는지는 남기지 않는다. 여러 번 실행해도 안전하다.
create table if not exists usage_events (
  day date not null,
  name text not null check (name ~ '^[a-z_]{1,32}$'),
  detail text not null default '' check (char_length(detail) <= 64),
  n int not null default 0,
  primary key (day, name, detail)
);
alter table usage_events enable row level security;
drop policy if exists "usage admin read" on usage_events;
create policy "usage admin read" on usage_events for select using (is_admin());
create or replace function log_events(p_events jsonb) returns void language plpgsql security definer set search_path = public as $$
declare e jsonb; d date := (now() at time zone 'Asia/Seoul')::date; i int := 0; nm text; dt text; c int; full_day boolean;
begin
  if p_events is null or jsonb_typeof(p_events) <> 'array' then return; end if;
  full_day := (select count(*) from usage_events where day = d) >= 4000; -- 하루에 쌓이는 줄 수 상한 (장난으로 부풀리는 것 방지)
  for e in select * from jsonb_array_elements(p_events) loop
    i := i + 1; exit when i > 60;
    nm := e->>'n'; dt := left(coalesce(e->>'d', ''), 64);
    c := case when (e->>'c') ~ '^[0-9]{1,3}$' then least(greatest((e->>'c')::int, 1), 200) else 1 end;
    continue when nm is null or nm !~ '^[a-z_]{1,32}$';
    if full_day then update usage_events set n = n + c where day = d and name = nm and detail = dt;
    else insert into usage_events(day, name, detail, n) values (d, nm, dt, c) on conflict (day, name, detail) do update set n = usage_events.n + excluded.n; end if;
  end loop;
end $$;
grant execute on function log_events(jsonb) to anon, authenticated;
-- 오래된 기록은 관리 화면을 열 때 정리한다 (13개월 보관)
create or replace function admin_usage(p_days int default 28) returns jsonb language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not admin'; end if;
  delete from usage_events where day < (now() at time zone 'Asia/Seoul')::date - 400;
  return coalesce((select jsonb_agg(jsonb_build_object('day', day, 'name', name, 'detail', detail, 'n', n) order by day desc, n desc) from usage_events where day >= (now() at time zone 'Asia/Seoul')::date - greatest(least(p_days, 400), 1)), '[]'::jsonb);
end $$;
