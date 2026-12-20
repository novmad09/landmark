-- 앱 설정(관리 화면에서 고치는 값): 버전 안내와 공지. 누구나 읽고, 관리자만 고친다. 여러 번 실행해도 안전하다.
create table if not exists app_config (
  key text primary key check (key ~ '^[a-z_]{1,32}$'),
  value jsonb not null,
  updated_at timestamptz not null default now()
);
alter table app_config enable row level security;
drop policy if exists "config read" on app_config;
create policy "config read" on app_config for select using (true);
drop policy if exists "config admin" on app_config;
create policy "config admin" on app_config for all using (is_admin()) with check (is_admin());
grant select on app_config to anon, authenticated;
insert into app_config(key, value) values
  ('version', '{"min":"0.96","latest":"0.97","note":""}'::jsonb),
  ('notice', '{"id":"","title":"","body":"","on":false}'::jsonb)
on conflict (key) do nothing;
