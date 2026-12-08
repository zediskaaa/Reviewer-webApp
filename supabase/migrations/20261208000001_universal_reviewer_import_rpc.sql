-- 20261208000001: Atomic Universal Reviewer Import RPC
-- Runs inside a single Postgres transaction under SECURITY INVOKER so all
-- RLS policies, composite foreign keys, and CHECK constraints apply natively.
-- Zero table schema modifications required; 100% backward-compatible.

create or replace function public.import_universal_reviewer(p_payload jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_user_id uuid := (select auth.uid());
  v_mode text := coalesce(p_payload->>'mode', 'create');
  v_subject_id uuid;
  v_topic_id uuid;
  v_reviewer_id uuid;
  v_subject_name text;
  v_topic_name text;
  v_reviewer_title text;
  v_reviewer_content text;
  v_reviewer_content_json jsonb;
  v_reviewer_tags text[];
  v_inserted_total integer := 0;
  v_inserted_mc integer := 0;
  v_inserted_flashcard integer := 0;
  v_item jsonb;
  v_item_tags text[];
begin
  if v_user_id is null or not (select private.is_active_verified_user()) then
    raise exception 'Authentication required.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_payload) <> 'object' then
    raise exception 'Invalid import payload.' using errcode = '22023';
  end if;

  if jsonb_typeof(p_payload->'questions') <> 'array' or jsonb_array_length(p_payload->'questions') = 0 then
    raise exception 'Import must contain at least one question.' using errcode = '22023';
  end if;

  if jsonb_array_length(p_payload->'questions') > 500 then
    raise exception 'Import at most 500 questions per batch.' using errcode = '22023';
  end if;

  if v_mode = 'append' then
    v_reviewer_id := (p_payload->>'target_reviewer_id')::uuid;
    select r.topic_id, t.subject_id, r.title
      into v_topic_id, v_subject_id, v_reviewer_title
      from public.reviewers r
      join public.topics t on t.id = r.topic_id and t.user_id = r.user_id
     where r.id = v_reviewer_id
       and r.user_id = v_user_id
       for update of r;

    if not found then
      raise exception 'Target reviewer not found or access denied.' using errcode = '42501';
    end if;

    v_reviewer_content := p_payload->>'reviewer_content';
    v_reviewer_content_json := p_payload->'reviewer_content_json';
    if jsonb_typeof(v_reviewer_content_json) = 'null' then
      v_reviewer_content_json := null;
    end if;

    select coalesce(array_agg(elem), '{}'::text[])
      into v_reviewer_tags
      from jsonb_array_elements_text(coalesce(p_payload->'reviewer_tags', '[]'::jsonb)) as elem;

    update public.reviewers
       set content = v_reviewer_content,
           content_json = v_reviewer_content_json,
           tags = v_reviewer_tags
     where id = v_reviewer_id
       and user_id = v_user_id;
  elsif v_mode = 'create' then
    -- Resolve or create Subject
    if coalesce(p_payload->>'subject_mode', 'existing') = 'new' then
      v_subject_name := btrim(coalesce(p_payload->>'new_subject_name', ''));
      if char_length(v_subject_name) = 0 then
        raise exception 'Subject name is required.' using errcode = '22023';
      end if;

      select s.id into v_subject_id
        from public.subjects s
       where s.user_id = v_user_id
         and lower(btrim(s.name)) = lower(v_subject_name)
       limit 1;

      if v_subject_id is null then
        insert into public.subjects (user_id, name, description)
        values (v_user_id, v_subject_name, null)
        returning id into v_subject_id;
      end if;
    else
      v_subject_id := (p_payload->>'subject_id')::uuid;
      perform 1 from public.subjects where id = v_subject_id and user_id = v_user_id;
      if not found then
        raise exception 'Selected subject not found or access denied.' using errcode = '42501';
      end if;
    end if;

    -- Resolve or create Topic
    if coalesce(p_payload->>'topic_mode', 'new') = 'new' then
      v_topic_name := btrim(coalesce(p_payload->>'new_topic_name', ''));
      if char_length(v_topic_name) = 0 then
        raise exception 'Topic name is required.' using errcode = '22023';
      end if;

      select t.id into v_topic_id
        from public.topics t
       where t.user_id = v_user_id
         and t.subject_id = v_subject_id
         and lower(btrim(t.name)) = lower(v_topic_name)
       limit 1;

      if v_topic_id is null then
        insert into public.topics (user_id, subject_id, name, description)
        values (v_user_id, v_subject_id, v_topic_name, null)
        returning id into v_topic_id;
      end if;
    else
      v_topic_id := (p_payload->>'topic_id')::uuid;
      select t.subject_id into v_subject_id
        from public.topics t
       where t.id = v_topic_id
         and t.user_id = v_user_id;
      if not found then
        raise exception 'Selected topic not found or access denied.' using errcode = '42501';
      end if;
    end if;

    v_reviewer_title := btrim(coalesce(p_payload->>'reviewer_title', ''));
    v_reviewer_content := p_payload->>'reviewer_content';
    select coalesce(array_agg(elem), '{}'::text[])
      into v_reviewer_tags
      from jsonb_array_elements_text(coalesce(p_payload->'reviewer_tags', '[]'::jsonb)) as elem;

    insert into public.reviewers (user_id, topic_id, title, content, content_json, tags)
    values (v_user_id, v_topic_id, v_reviewer_title, v_reviewer_content, null, v_reviewer_tags)
    returning id into v_reviewer_id;
  else
    raise exception 'Unsupported import mode.' using errcode = '22023';
  end if;

  -- Insert unified study items inside the same transaction
  for v_item in select * from jsonb_array_elements(p_payload->'questions') loop
    select coalesce(array_agg(elem), '{}'::text[])
      into v_item_tags
      from jsonb_array_elements_text(coalesce(v_item->'tags', '[]'::jsonb)) as elem;

    insert into public.questions (
      user_id,
      topic_id,
      type,
      question,
      question_json,
      choices,
      answer,
      explanation,
      explanation_json,
      tags
    )
    values (
      v_user_id,
      v_topic_id,
      v_item->>'type',
      v_item->>'question',
      null,
      v_item->'choices',
      v_item->'answer',
      nullif(v_item->>'explanation', ''),
      null,
      v_item_tags
    );

    v_inserted_total := v_inserted_total + 1;
    if v_item->>'type' = 'multiple_choice' then
      v_inserted_mc := v_inserted_mc + 1;
    else
      v_inserted_flashcard := v_inserted_flashcard + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'subjectId', v_subject_id,
    'topicId', v_topic_id,
    'reviewerId', v_reviewer_id,
    'reviewerTitle', v_reviewer_title,
    'insertedTotal', v_inserted_total,
    'insertedMultipleChoice', v_inserted_mc,
    'insertedFlashcardOnly', v_inserted_flashcard
  );
end;
$$;

revoke all on function public.import_universal_reviewer(jsonb) from public, anon;
grant execute on function public.import_universal_reviewer(jsonb) to authenticated;
