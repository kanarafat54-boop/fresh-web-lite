-- Reactions on a comment notify the comment's author through the existing push outbox.
-- Additive. Uses push_enqueue, so push subscription, category switches, restrictions and Quiet Mode are all respected.
-- Negative reactions (dislike, disagree) never notify. A failure here must never block the reaction itself.
create or replace function public.push_on_short_comment_reaction() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare comment_author uuid; who text;
begin
  if new.reaction_type in ('dislike', 'disagree') then return new; end if;
  select author_id into comment_author from public.short_comments where id = new.comment_id;
  who := coalesce(public.push_actor_name(new.user_id), 'Someone');
  perform public.push_enqueue(comment_author, new.user_id, 'reactions', 'Fresh Shorts', who || ' reacted to your comment', '/', 'comment-react-' || new.comment_id);
  return new;
exception when others then return new;
end;
$$;
revoke all on function public.push_on_short_comment_reaction() from public, anon, authenticated;

drop trigger if exists push_on_short_comment_reaction on public.short_comment_reactions;
create trigger push_on_short_comment_reaction
after insert on public.short_comment_reactions
for each row execute function public.push_on_short_comment_reaction();
