-- VELORA Phase 01 - PostgreSQL RLS, RPC & Cross-Account Security Verification Suite
-- Runs inside a self-contained BEGIN ... ROLLBACK transaction so test records leave zero database residue.

BEGIN;

-- Create two isolated auth users inside this transaction (triggers handle_new_user automatically)
INSERT INTO auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
VALUES
  (
    '11111111-1111-4111-8111-111111111111',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'sec_a@velora.local',
    '$2a$10$abcdefghijklmnopqrstuv',
    timezone('utc', now()),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Security User A"}'::jsonb,
    timezone('utc', now()),
    timezone('utc', now())
  ),
  (
    '22222222-2222-4222-8222-222222222222',
    '00000000-0000-0000-0000-000000000000',
    'authenticated',
    'authenticated',
    'sec_b@velora.local',
    '$2a$10$abcdefghijklmnopqrstuv',
    timezone('utc', now()),
    '{"provider":"email","providers":["email"]}'::jsonb,
    '{"full_name":"Security User B"}'::jsonb,
    timezone('utc', now()),
    timezone('utc', now())
  );

-- Switch to Account A
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

DO $$
DECLARE
  v_pl_id UUID := 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  v_t1 UUID;
  v_t2 UUID;
  v_t3 UUID;
  v_share UUID;
  v_count INTEGER;
  v_shared JSONB;
  v_uid UUID;
BEGIN
  -- Verify auto profile + protected identity trigger
  UPDATE public.profiles SET id = '22222222-2222-4222-8222-222222222222', display_name = 'User A Verified'
  WHERE id = '11111111-1111-4111-8111-111111111111';

  SELECT id INTO v_uid FROM public.profiles WHERE display_name = 'User A Verified';
  IF v_uid <> '11111111-1111-4111-8111-111111111111' THEN
    RAISE EXCEPTION 'Protected identity column id was altered!';
  END IF;

  -- Create private playlist for A & add 3 tracks + test atomic reorder
  SELECT id INTO v_t1 FROM public.tracks WHERE slug = 'trk-midnight-confessions';
  SELECT id INTO v_t2 FROM public.tracks WHERE slug = 'trk-starlit-reverie';
  SELECT id INTO v_t3 FROM public.tracks WHERE slug = 'trk-raat-ki-galiyan';

  INSERT INTO public.playlists (id, user_id, name, description, visibility, is_system)
  VALUES (v_pl_id, '11111111-1111-4111-8111-111111111111', 'User A Private', 'Secret set', 'private', false);

  PERFORM public.add_track_to_playlist(v_pl_id, v_t1);
  PERFORM public.add_track_to_playlist(v_pl_id, v_t2);
  PERFORM public.add_track_to_playlist(v_pl_id, v_t3);
  PERFORM public.reorder_playlist_tracks(v_pl_id, ARRAY[v_t3, v_t1, v_t2]);

  SELECT COUNT(*) INTO v_count FROM public.playlist_tracks WHERE playlist_id = v_pl_id AND track_id = v_t3 AND position = 0;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Atomic reorder failed!';
  END IF;

  -- Like, history, settings & private storage for A
  INSERT INTO public.liked_tracks (user_id, track_id) VALUES ('11111111-1111-4111-8111-111111111111', v_t1);
  INSERT INTO public.listening_history (user_id, track_id, progress_seconds, completed)
  VALUES ('11111111-1111-4111-8111-111111111111', v_t1, 180, true);
  UPDATE public.user_settings SET theme = 'ember-glass' WHERE user_id = '11111111-1111-4111-8111-111111111111';

  INSERT INTO storage.objects (bucket_id, name, owner, metadata)
  VALUES ('user-assets', '11111111-1111-4111-8111-111111111111/test.png', '11111111-1111-4111-8111-111111111111', '{"mimetype":"image/png"}'::jsonb);

  -- Switch to Account B and run cross-tenant attack assertions
  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

  SELECT COUNT(*) INTO v_count FROM public.playlists WHERE id = v_pl_id;
  IF v_count <> 0 THEN RAISE EXCEPTION 'BREACH: B read A private playlist!'; END IF;

  UPDATE public.playlists SET name = 'Pwned' WHERE id = v_pl_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'BREACH: B modified A playlist!'; END IF;

  DELETE FROM public.playlists WHERE id = v_pl_id;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'BREACH: B deleted A playlist!'; END IF;

  BEGIN
    INSERT INTO public.playlist_tracks (playlist_id, track_id, position) VALUES (v_pl_id, v_t1, 9);
    RAISE EXCEPTION 'BREACH: B indirectly inserted into A playlist_tracks!';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  BEGIN
    PERFORM public.add_track_to_playlist(v_pl_id, v_t1);
    RAISE EXCEPTION 'BREACH: B called add_track_to_playlist on A playlist!';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT COUNT(*) INTO v_count FROM public.liked_tracks WHERE user_id = '11111111-1111-4111-8111-111111111111';
  IF v_count <> 0 THEN RAISE EXCEPTION 'BREACH: B read A liked_tracks!'; END IF;

  SELECT COUNT(*) INTO v_count FROM public.listening_history WHERE user_id = '11111111-1111-4111-8111-111111111111';
  IF v_count <> 0 THEN RAISE EXCEPTION 'BREACH: B read A listening_history!'; END IF;

  UPDATE public.user_settings SET theme = 'velora-crimson' WHERE user_id = '11111111-1111-4111-8111-111111111111';
  GET DIAGNOSTICS v_count = ROW_COUNT;
  IF v_count <> 0 THEN RAISE EXCEPTION 'BREACH: B modified A user_settings!'; END IF;

  BEGIN
    INSERT INTO storage.objects (bucket_id, name, owner, metadata)
    VALUES ('user-assets', '11111111-1111-4111-8111-111111111111/hijack.png', '22222222-2222-4222-8222-222222222222', '{"mimetype":"image/png"}'::jsonb);
    RAISE EXCEPTION 'BREACH: B uploaded into A private storage folder!';
  EXCEPTION WHEN insufficient_privilege THEN NULL;
  END;

  SELECT public.get_shared_playlist(v_pl_id, NULL, NULL) INTO v_shared;
  IF v_shared IS NOT NULL THEN RAISE EXCEPTION 'BREACH: Private playlist returned by get_shared_playlist!'; END IF;

  -- Switch back to A -> share unlisted -> verify B needs token -> revoke
  PERFORM set_config('request.jwt.claims', '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
  SELECT share_token INTO v_share FROM public.update_playlist_sharing(v_pl_id, 'unlisted', true);
  IF v_share IS NULL THEN RAISE EXCEPTION 'Expected share_token to be generated!'; END IF;

  PERFORM set_config('request.jwt.claims', '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated"}', true);
  IF public.get_shared_playlist(v_pl_id, NULL, NULL) IS NOT NULL THEN
    RAISE EXCEPTION 'BREACH: Unlisted playlist accessible without share_token!';
  END IF;
  SELECT public.get_shared_playlist(v_pl_id, NULL, v_share) INTO v_shared;
  IF v_shared IS NULL OR (v_shared ->> 'name') <> 'User A Private' THEN
    RAISE EXCEPTION 'Expected valid share token lookup to succeed!';
  END IF;
  IF v_shared ? 'user_id' THEN
    RAISE EXCEPTION 'BREACH: get_shared_playlist leaked user_id!';
  END IF;
END $$;

ROLLBACK;
