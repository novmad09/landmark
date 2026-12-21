-- 캐릭터(열두 띠)를 사진·가이드 옆에 보이게 하고, 문의에 답하고 기록을 남긴다. 여러 번 실행해도 안전하다.
alter table profiles add column if not exists avatar text;
alter table profiles drop constraint if exists profiles_avatar_ok;
alter table profiles add constraint profiles_avatar_ok check (avatar is null or avatar in ('🐭','🐮','🐯','🐰','🐲','🐍','🐴','🐑','🐵','🐔','🐶','🐷'));
alter table photos add column if not exists avatar text;
alter table guides add column if not exists avatar text;
grant select (avatar) on profiles to anon, authenticated;
grant update (avatar) on profiles to authenticated;
-- 사진·가이드를 올릴 때 서버에 있는 내 이름과 캐릭터를 붙인다 (운영자가 올리는 가이드는 관리 화면에서 정한 이름 그대로)
create or replace function stamp_owner_name() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if is_admin() then return new; end if;
  if tg_op = 'UPDATE' and new.nickname is not distinct from old.nickname then return new; end if;
  new.nickname := coalesce((select nickname from profiles where id = new.user_id and nickname <> '여행자'), new.nickname);
  new.avatar := (select avatar from profiles where id = new.user_id);
  return new;
end $$;
-- 캐릭터를 바꾸면 이미 올린 사진·가이드에도 반영한다
create or replace function profiles_avatar_spread() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.avatar is distinct from old.avatar then
    update photos set avatar = new.avatar where user_id = new.id;
    update guides set avatar = new.avatar where user_id = new.id and id not like 'op-%';
  end if;
  return new;
end $$;
drop trigger if exists profiles_avatar_spread on profiles;
create trigger profiles_avatar_spread after update of avatar on profiles for each row execute function profiles_avatar_spread();

-- 문의: 지우지 않고 상태·답변·메모를 남긴다
alter table feedback add column if not exists status text not null default 'new';
alter table feedback drop constraint if exists feedback_status_ok;
alter table feedback add constraint feedback_status_ok check (status in ('new','read','done'));
alter table feedback add column if not exists reply text;
alter table feedback drop constraint if exists feedback_reply_len;
alter table feedback add constraint feedback_reply_len check (reply is null or char_length(reply) <= 1000);
alter table feedback add column if not exists replied_at timestamptz;
alter table feedback add column if not exists note text;
alter table feedback drop constraint if exists feedback_note_len;
alter table feedback add constraint feedback_note_len check (note is null or char_length(note) <= 500);
-- 보낸 사람이 자기 문의와 답변을 본다 (보낸 기기 번호 또는 로그인 계정으로 찾는다)
create or replace function my_feedback(p_device text) returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'body', f.body, 'created_at', f.created_at, 'reply', f.reply, 'replied_at', f.replied_at) order by f.created_at desc), '[]'::jsonb)
  from (select * from feedback where (char_length(coalesce(p_device, '')) >= 12 and device = p_device) or (auth.uid() is not null and user_id = auth.uid()) order by created_at desc limit 30) f $$;
grant execute on function my_feedback(text) to anon, authenticated;

-- 명소 제안에 현장 사진을 함께 받는다 (작게 줄인 사진을 글자로 담는다. 관리 화면에서만 본다)
alter table suggestions add column if not exists photo text;
alter table suggestions drop constraint if exists suggestions_photo_len;
alter table suggestions add constraint suggestions_photo_len check (photo is null or (char_length(photo) <= 400000 and photo like 'data:image/%'));

-- 명소 제안의 종류 (앱의 분류 키 또는 shop)
alter table suggestions add column if not exists kind text;
alter table suggestions drop constraint if exists suggestions_kind_len;
alter table suggestions add constraint suggestions_kind_len check (kind is null or char_length(kind) <= 20);
