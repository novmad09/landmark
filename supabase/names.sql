-- 이름 겹침 방지: 이름을 정할 때 서버에 물어보고, 서버도 겹치는 이름·운영자로 보이는 이름을 받지 않는다. 여러 번 실행해도 안전하다.
create or replace function _name_key(t text) returns text language sql immutable as $$ select lower(regexp_replace(coalesce(t, ''), '[[:space:]._·-]', '', 'g')) $$;
create or replace function name_free(p_name text) returns text language plpgsql stable security definer set search_path = public as $$
declare k text := _name_key(p_name);
begin
  if k = '' then return 'reserved'; end if;
  if k ~ '(랜드마크|운영자|운영진|관리자|공식|admin|official|landmark)' and not is_admin() then return 'reserved'; end if;
  if exists (select 1 from profiles where _name_key(nickname) = k and id is distinct from auth.uid()) then return 'taken'; end if;
  return 'ok';
end $$;
grant execute on function name_free(text) to anon, authenticated;
create or replace function profiles_name_guard() returns trigger language plpgsql security definer set search_path = public as $$
declare r text;
begin
  if _name_key(new.nickname) is distinct from _name_key(old.nickname) then r := name_free(new.nickname); if r <> 'ok' then raise exception 'name_%', r; end if; end if;
  return new;
end $$;
drop trigger if exists profiles_name_guard on profiles;
create trigger profiles_name_guard before update of nickname on profiles for each row execute function profiles_name_guard();
-- 사진·가이드에 붙는 이름은 앱이 보낸 값이 아니라 서버에 있는 내 이름을 쓴다 (운영자가 올리는 가이드는 관리 화면에서 정한 이름 그대로)
create or replace function stamp_owner_name() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_admin() then return new; end if;
  if tg_op = 'UPDATE' and new.nickname is not distinct from old.nickname then return new; end if; -- 추천 수만 바뀔 때는 그대로
  new.nickname := coalesce((select nickname from profiles where id = new.user_id and nickname <> '여행자'), new.nickname); return new; -- 아직 이름을 안 정한 사람은 앱이 보낸 이름
end $$;
drop trigger if exists photos_owner_name on photos; create trigger photos_owner_name before insert on photos for each row execute function stamp_owner_name();
drop trigger if exists guides_owner_name on guides; create trigger guides_owner_name before insert or update on guides for each row execute function stamp_owner_name();
