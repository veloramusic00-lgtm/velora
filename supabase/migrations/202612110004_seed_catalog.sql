-- VELORA Phase 01 - Catalogue Seed Migration
-- Idempotently seeds genres, artists, albums, tracks, track_artists, track_editions, and editorial playlists.

-- 1. Genres
INSERT INTO public.genres (slug, name, description, accent_tint, artwork_url)
VALUES ('genre-rock', 'Alt Rock & Live', 'Arena dynamics, raw vocal performances and wide analog stage recordings.', '#ef3646', '/artwork/stage-trending-hero.jpg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, accent_tint = EXCLUDED.accent_tint, artwork_url = EXCLUDED.artwork_url;
INSERT INTO public.genres (slug, name, description, accent_tint, artwork_url)
VALUES ('genre-hindi-indie', 'Hindi Indie & Fusion', 'Contemporary Indian songwriters, nocturnal Urdu-Hindi ballads and acoustic warmth.', '#d33738', '/artwork/indian-classical-sitar.jpg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, accent_tint = EXCLUDED.accent_tint, artwork_url = EXCLUDED.artwork_url;
INSERT INTO public.genres (slug, name, description, accent_tint, artwork_url)
VALUES ('genre-classical', 'Classical & Raga', 'Uncompressed acoustic spaces, Hindustani sitar recitals and grand piano nocturnes.', '#c4474d', '/artwork/grand-piano.jpg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, accent_tint = EXCLUDED.accent_tint, artwork_url = EXCLUDED.artwork_url;
INSERT INTO public.genres (slug, name, description, accent_tint, artwork_url)
VALUES ('genre-electronic', 'Electronic & Modular', 'Warm walnut modular synthesis, sub-bass textures and late-night downtempo.', '#f45a70', '/artwork/ambient-synth.jpg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, accent_tint = EXCLUDED.accent_tint, artwork_url = EXCLUDED.artwork_url;
INSERT INTO public.genres (slug, name, description, accent_tint, artwork_url)
VALUES ('genre-jazz', 'Midnight Jazz', 'Late-night brass, upright bass and close-mic club sessions mastered for detail.', '#e1685f', '/artwork/jazz-sax-vinyl.jpg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, accent_tint = EXCLUDED.accent_tint, artwork_url = EXCLUDED.artwork_url;
INSERT INTO public.genres (slug, name, description, accent_tint, artwork_url)
VALUES ('genre-acoustic', 'Acoustic & Vocal', 'Intimate studio microphones, fingerstyle spruce guitar and unhurried storytelling.', '#ee6761', '/artwork/acoustic-guitar.jpg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, accent_tint = EXCLUDED.accent_tint, artwork_url = EXCLUDED.artwork_url;
INSERT INTO public.genres (slug, name, description, accent_tint, artwork_url)
VALUES ('genre-ambient', 'Ambient & Instrumental', 'Expansive spatial drones, resonant piano and long-form listening meditations.', '#9e838d', '/artwork/studio-vocal-warm.jpg')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, accent_tint = EXCLUDED.accent_tint, artwork_url = EXCLUDED.artwork_url;

-- 2. Artists
INSERT INTO public.artists (slug, name, origin, biography, image_url, country, monthly_listeners_label, metadata)
VALUES ('art-alexiao', 'Alexiao', 'International', 'Alternative vocalist and multi-instrumentalist known for velvet baritone delivery, stage-driven horn arrangements, and meticulously tracked analog vocal sessions.', '/artwork/vocal-crimson-blue.jpg', NULL, '1.8M demo listeners', '{"genres":["Alt Rock & Live","Acoustic & Vocal"],"relatedArtistSlugs":["art-budiarti","art-meera-sen","art-julian-hale"]}'::jsonb)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, origin = EXCLUDED.origin, biography = EXCLUDED.biography, image_url = EXCLUDED.image_url, monthly_listeners_label = EXCLUDED.monthly_listeners_label, metadata = EXCLUDED.metadata;
INSERT INTO public.artists (slug, name, origin, biography, image_url, country, monthly_listeners_label, metadata)
VALUES ('art-budiarti', 'Budiarti', 'International', 'Soul-jazz producer and vocalist blending warm Rhodes textures, horn swells, and tape-saturated rhythmic grooves.', '/artwork/soul-jazz-vocal.jpg', NULL, '940K demo listeners', '{"genres":["Midnight Jazz","Electronic & Modular"],"relatedArtistSlugs":["art-alexiao","art-kabir-mehta"]}'::jsonb)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, origin = EXCLUDED.origin, biography = EXCLUDED.biography, image_url = EXCLUDED.image_url, monthly_listeners_label = EXCLUDED.monthly_listeners_label, metadata = EXCLUDED.metadata;
INSERT INTO public.artists (slug, name, origin, biography, image_url, country, monthly_listeners_label, metadata)
VALUES ('art-meera-sen', 'Meera Sen', 'Indian', 'Independent Hindi-English singer-songwriter from Mumbai pairing Hindustani phrasing with sparse acoustic guitar and chamber strings.', '/artwork/indie-female-vocal.jpg', 'IN', '1.2M demo listeners', '{"genres":["Hindi Indie & Fusion","Acoustic & Vocal"],"relatedArtistSlugs":["art-aarav-kapoor","art-alexiao"]}'::jsonb)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, origin = EXCLUDED.origin, biography = EXCLUDED.biography, image_url = EXCLUDED.image_url, monthly_listeners_label = EXCLUDED.monthly_listeners_label, metadata = EXCLUDED.metadata;
INSERT INTO public.artists (slug, name, origin, biography, image_url, country, monthly_listeners_label, metadata)
VALUES ('art-aarav-kapoor', 'Aarav Kapoor', 'Indian', 'Delhi-born sitar player and composer bridging traditional evening ragas with ambient tape loops and intimate acoustic arrangements.', '/artwork/indian-classical-sitar.jpg', 'IN', '620K demo listeners', '{"genres":["Classical & Raga","Hindi Indie & Fusion"],"relatedArtistSlugs":["art-meera-sen","art-kabir-mehta"]}'::jsonb)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, origin = EXCLUDED.origin, biography = EXCLUDED.biography, image_url = EXCLUDED.image_url, monthly_listeners_label = EXCLUDED.monthly_listeners_label, metadata = EXCLUDED.metadata;
INSERT INTO public.artists (slug, name, origin, biography, image_url, country, monthly_listeners_label, metadata)
VALUES ('art-julian-hale', 'Julian Hale', 'International', 'Studio vocalist and acoustic arranger focused on close-mic warmth, sparse chord voicings, and unhurried audiophile mastering.', '/artwork/studio-vocal-warm.jpg', NULL, '780K demo listeners', '{"genres":["Acoustic & Vocal","Ambient & Instrumental"],"relatedArtistSlugs":["art-alexiao","art-meera-sen"]}'::jsonb)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, origin = EXCLUDED.origin, biography = EXCLUDED.biography, image_url = EXCLUDED.image_url, monthly_listeners_label = EXCLUDED.monthly_listeners_label, metadata = EXCLUDED.metadata;
INSERT INTO public.artists (slug, name, origin, biography, image_url, country, monthly_listeners_label, metadata)
VALUES ('art-kabir-mehta', 'Kabir Mehta', 'Indian', 'Electronic sound designer and classical pianist crafting analog modular studies and resonant concert hall recordings.', '/artwork/ambient-synth.jpg', 'IN', '510K demo listeners', '{"genres":["Electronic & Modular","Classical & Raga","Ambient & Instrumental"],"relatedArtistSlugs":["art-aarav-kapoor","art-budiarti"]}'::jsonb)
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, origin = EXCLUDED.origin, biography = EXCLUDED.biography, image_url = EXCLUDED.image_url, monthly_listeners_label = EXCLUDED.monthly_listeners_label, metadata = EXCLUDED.metadata;

-- 3. Albums
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-fock-fest-2025', 'Fock fest 2025', 'Live stage recordings captured with wide stereo ambient microphones for peak dynamic range.', '/artwork/stage-trending-hero.jpg', '2025-01-01'::date, 'Live', 'English', ARRAY['genre-rock']::TEXT[], ARRAY['alb-midnight-confessions', 'alb-starlit-reverie']::TEXT[], true, true, '{"artistDisplayName":"Alexiao & Live Collective"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-alexiao'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-alexiao' WHERE a.slug = 'alb-fock-fest-2025'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-midnight-confessions', 'Midnight Confessions', 'Nocturnal vocals and dramatic dynamic swells tracked to analog tape.', '/artwork/vocal-crimson-blue.jpg', '2025-01-01'::date, 'Album', 'English', ARRAY['genre-rock', 'genre-acoustic']::TEXT[], ARRAY['alb-fock-fest-2025', 'alb-cedar-sessions']::TEXT[], true, false, '{"artistDisplayName":"Alexiao"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-alexiao'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-alexiao' WHERE a.slug = 'alb-midnight-confessions'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-starlit-reverie', 'Starlit Reverie', 'Warm soul-jazz phrasing and midnight brass textures.', '/artwork/soul-jazz-vocal.jpg', '2025-01-01'::date, 'Album', 'English', ARRAY['genre-jazz']::TEXT[], ARRAY['alb-late-quartet', 'alb-midnight-confessions']::TEXT[], true, false, '{"artistDisplayName":"Budiarti"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-budiarti'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-budiarti' WHERE a.slug = 'alb-starlit-reverie'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-raat-ke-musafir', 'Raat Ke Musafir', 'Intimate Hindi indie ballads layered with delicate chamber harmonies.', '/artwork/indie-female-vocal.jpg', '2025-01-01'::date, 'Album', 'Hindi', ARRAY['genre-hindi-indie']::TEXT[], ARRAY['alb-saanjh-sessions', 'alb-quiet-harbour']::TEXT[], false, true, '{"artistDisplayName":"Meera Sen"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-meera-sen'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-meera-sen' WHERE a.slug = 'alb-raat-ke-musafir'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-raga-darbar', 'Darbar Evenings', 'Unedited Hindustani classical sitar recitals mastered for micro-detail.', '/artwork/indian-classical-sitar.jpg', '2025-01-01'::date, 'Album', 'Instrumental', ARRAY['genre-classical', 'genre-hindi-indie']::TEXT[], ARRAY['alb-saanjh-sessions', 'alb-velvet-nocturnes']::TEXT[], false, true, '{"artistDisplayName":"Aarav Kapoor"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-aarav-kapoor'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-aarav-kapoor' WHERE a.slug = 'alb-raga-darbar'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-analog-voltage', 'Analog Voltage', 'Modular analog oscillators and glowing vacuum-tube saturation studies.', '/artwork/ambient-synth.jpg', '2026-01-01'::date, 'Album', 'Instrumental', ARRAY['genre-electronic', 'genre-ambient']::TEXT[], ARRAY['alb-velvet-nocturnes']::TEXT[], true, true, '{"artistDisplayName":"Kabir Mehta"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-kabir-mehta'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-kabir-mehta' WHERE a.slug = 'alb-analog-voltage'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-velvet-nocturnes', 'Velvet Nocturnes', 'Solo concert grand piano recorded with spaced ribbon microphones.', '/artwork/grand-piano.jpg', '2025-01-01'::date, 'Album', 'Instrumental', ARRAY['genre-classical', 'genre-ambient']::TEXT[], ARRAY['alb-raga-darbar', 'alb-analog-voltage']::TEXT[], false, false, '{"artistDisplayName":"Kabir Mehta"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-kabir-mehta'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-kabir-mehta' WHERE a.slug = 'alb-velvet-nocturnes'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-late-quartet', 'Late Night Quartet', 'Four smoky jazz club cuts recorded direct to stereo tape.', '/artwork/jazz-sax-vinyl.jpg', '2024-01-01'::date, 'EP', 'English', ARRAY['genre-jazz']::TEXT[], ARRAY['alb-starlit-reverie']::TEXT[], false, false, '{"artistDisplayName":"Budiarti"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-budiarti'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-budiarti' WHERE a.slug = 'alb-late-quartet'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-cedar-sessions', 'Cedar Room Sessions', 'Close-mic acoustic performances preserving natural breathing room.', '/artwork/studio-vocal-warm.jpg', '2025-01-01'::date, 'EP', 'English', ARRAY['genre-acoustic']::TEXT[], ARRAY['alb-quiet-harbour', 'alb-midnight-confessions']::TEXT[], false, true, '{"artistDisplayName":"Julian Hale"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-julian-hale'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-julian-hale' WHERE a.slug = 'alb-cedar-sessions'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-quiet-harbour', 'Quiet Harbour', 'Fingerstyle spruce guitar and fragile nocturnal vocal reflections.', '/artwork/acoustic-guitar.jpg', '2024-01-01'::date, 'Single', 'English', ARRAY['genre-acoustic']::TEXT[], ARRAY['alb-cedar-sessions', 'alb-raat-ke-musafir']::TEXT[], false, false, '{"artistDisplayName":"Meera Sen"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-meera-sen'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-meera-sen' WHERE a.slug = 'alb-quiet-harbour'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;
INSERT INTO public.albums (artist_id, slug, title, description, artwork_url, release_date, album_type, language, genre_slugs, related_album_slugs, is_trending, is_new_release, metadata)
SELECT art.id, 'alb-saanjh-sessions', 'Saanjh Acoustic Sessions', 'Dusk-hour collaborations weaving sitar resonance with Hindi lyricism.', '/artwork/indian-classical-sitar.jpg', '2025-01-01'::date, 'EP', 'Hindi', ARRAY['genre-hindi-indie', 'genre-ambient']::TEXT[], ARRAY['alb-raat-ke-musafir', 'alb-raga-darbar']::TEXT[], false, false, '{"artistDisplayName":"Aarav Kapoor & Meera Sen"}'::jsonb
FROM public.artists art WHERE art.slug = 'art-aarav-kapoor'
ON CONFLICT (slug) DO UPDATE SET artist_id = EXCLUDED.artist_id, title = EXCLUDED.title, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, release_date = EXCLUDED.release_date, album_type = EXCLUDED.album_type, language = EXCLUDED.language, genre_slugs = EXCLUDED.genre_slugs, related_album_slugs = EXCLUDED.related_album_slugs, is_trending = EXCLUDED.is_trending, is_new_release = EXCLUDED.is_new_release, metadata = EXCLUDED.metadata;
INSERT INTO public.album_artists (album_id, artist_id, role, position)
SELECT a.id, art.id, 'primary', 0 FROM public.albums a JOIN public.artists art ON art.slug = 'art-aarav-kapoor' WHERE a.slug = 'alb-saanjh-sessions'
ON CONFLICT (album_id, artist_id, role) DO NOTHING;

-- 4. Tracks, Track Artists & Track Editions
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-midnight-confessions', alb.id, 'Midnight Confessions', 'Alexiao', 240, 1, 1, 'English', false, '/artwork/vocal-crimson-blue.jpg', ARRAY['genre-rock', 'genre-acoustic']::TEXT[], '[0.91,0.44,0.56,0.66,0.57,0.81,0.74,0.41,0.48,0.83,0.9,0.31,0.39,0.83,0.64,0.76,0.58,0.43,0.64,0.88,0.81,0.16,0.58,0.96,0.64,0.64,0.39,0.61,0.73,0.84,0.66,0.16,0.74,0.98,0.56,0.46,0.56,0.73,0.74,0.72,0.47,0.28,0.84,0.97]'::jsonb, '[146.83,220,261.63,329.63]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"96 kHz","bitrate":"2780 kbps","fileSize":"49.8 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 96 kHz Demonstration Profile","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true,"notes":"Demonstration audiophile metadata; browser audio plays synthesized harmonic tone."}'::jsonb, '["When the night grows quiet, my heart searches softly","For the melodies you once left behind","Even as seasons change around us","I hold onto the tune reminding me of you","","Heartbeats whisper secrets gently","Across the endless midnight sky","We dance together where time feels frozen","In soft silence until the amber morning"]'::jsonb, false, true, true, false
FROM public.albums alb WHERE alb.slug = 'alb-midnight-confessions'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-alexiao' WHERE t.slug = 'trk-midnight-confessions'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 96 kHz Demonstration Profile', 'FLAC', 24, 96000, 2780, true, true
FROM public.tracks t WHERE t.slug = 'trk-midnight-confessions' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-neon-horizon', alb.id, 'Neon Horizon', 'Alexiao', 214, 2, 1, 'English', false, '/artwork/vocal-crimson-blue.jpg', ARRAY['genre-rock']::TEXT[], '[0.35,0.47,0.78,0.81,0.58,0.44,0.7,0.49,0.82,0.79,0.24,0.64,0.85,0.75,0.41,0.53,0.84,0.52,0.72,0.61,0.42,0.76,0.84,0.61,0.26,0.7,0.92,0.46,0.56,0.65,0.57,0.79,0.75,0.43,0.46,0.82,0.91,0.33,0.37,0.83,0.66,0.75,0.59,0.43]'::jsonb, '[164.81,246.94,329.63]'::jsonb, '{"codec":"FLAC","bitDepth":"16-bit","sampleRate":"44.1 kHz","bitrate":"912 kbps","fileSize":"23.4 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"16-bit / 44.1 kHz Demonstration Profile","badges":["FLAC","Lossless"],"isDemonstration":true}'::jsonb, '["Streetlamps bleed into the glass","Echoes hum beneath the overpass","Turn the dial until the static clears","Every frequency brings you near"]'::jsonb, false, false, true, false
FROM public.albums alb WHERE alb.slug = 'alb-midnight-confessions'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-alexiao' WHERE t.slug = 'trk-neon-horizon'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '16-bit / 44.1 kHz Demonstration Profile', 'FLAC', 16, 44100, 912, true, true
FROM public.tracks t WHERE t.slug = 'trk-neon-horizon' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-fock-anthem', alb.id, 'Afterglow Stage (Live)', 'Alexiao', 268, 1, 1, 'English', false, '/artwork/stage-trending-hero.jpg', ARRAY['genre-rock']::TEXT[], '[0.64,0.85,0.78,0.16,0.63,0.98,0.66,0.53,0.45,0.7,0.7,0.78,0.6,0.23,0.76,0.98,0.54,0.34,0.64,0.8,0.67,0.63,0.51,0.4,0.83,0.94,0.37,0.45,0.78,0.82,0.57,0.45,0.7,0.5,0.81,0.81,0.24,0.62,0.85,0.76,0.41,0.51,0.84,0.53]'::jsonb, '[130.81,196,246.94]'::jsonb, '{"codec":"WAV","bitDepth":"24-bit","sampleRate":"48 kHz","bitrate":"2304 kbps","fileSize":"44.1 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"Uncompressed PCM Demo Profile","badges":["WAV","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, true, false, true
FROM public.albums alb WHERE alb.slug = 'alb-fock-fest-2025'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-alexiao' WHERE t.slug = 'trk-fock-anthem'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, 'Uncompressed PCM Demo Profile', 'WAV', 24, 48000, 2304, true, true
FROM public.tracks t WHERE t.slug = 'trk-fock-anthem' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-starlit-reverie', alb.id, 'Starlit Reverie', 'Budiarti', 226, 1, 1, 'English', false, '/artwork/soul-jazz-vocal.jpg', ARRAY['genre-jazz']::TEXT[], '[0.62,0.55,0.54,0.74,0.8,0.57,0.3,0.74,0.95,0.46,0.45,0.74,0.66,0.74,0.68,0.38,0.49,0.83,0.91,0.3,0.42,0.9,0.71,0.67,0.51,0.54,0.62,0.84,0.79,0.16,0.61,0.98,0.68,0.52,0.44,0.71,0.68,0.77,0.62,0.24,0.74,0.98,0.57,0.34]'::jsonb, '[174.61,220,261.63,329.63]'::jsonb, '{"codec":"ALAC","bitDepth":"24-bit","sampleRate":"96 kHz","bitrate":"2640 kbps","fileSize":"42.6 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 96 kHz Apple Lossless Demo","badges":["ALAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '["Velvet brass across the avenue","Every note returns me to the blue","Stay awhile before the embers fade","In the quiet starlit serenade"]'::jsonb, false, true, true, false
FROM public.albums alb WHERE alb.slug = 'alb-starlit-reverie'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-budiarti' WHERE t.slug = 'trk-starlit-reverie'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 96 kHz Apple Lossless Demo', 'ALAC', 24, 96000, 2640, true, true
FROM public.tracks t WHERE t.slug = 'trk-starlit-reverie' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-velvet-brass', alb.id, 'Velvet Brass & Smoke', 'Budiarti feat. Alexiao', 252, 1, 1, 'English', false, '/artwork/jazz-sax-vinyl.jpg', ARRAY['genre-jazz']::TEXT[], '[0.69,0.85,0.59,0.53,0.61,0.49,0.8,0.9,0.33,0.48,0.81,0.84,0.46,0.38,0.79,0.57,0.75,0.74,0.36,0.64,0.85,0.75,0.28,0.57,0.91,0.57,0.62,0.54,0.54,0.72,0.8,0.59,0.28,0.73,0.95,0.48,0.45,0.73,0.67,0.73,0.69,0.4,0.46,0.82]'::jsonb, '[155.56,196,233.08,293.66]'::jsonb, '{"codec":"AAC","bitDepth":"Unknown","sampleRate":"48 kHz","bitrate":"256 kbps","fileSize":"4.8 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"AAC-LC Lossy Stream Demo","badges":["AAC"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, true, false
FROM public.albums alb WHERE alb.slug = 'alb-late-quartet'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-budiarti' WHERE t.slug = 'trk-velvet-brass'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, 'AAC-LC Lossy Stream Demo', 'AAC', NULL, 48000, 256, false, true
FROM public.tracks t WHERE t.slug = 'trk-velvet-brass' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-blue-bourbon', alb.id, 'Turntable at Two AM', 'Budiarti', 198, 2, 1, 'Instrumental', false, '/artwork/jazz-sax-vinyl.jpg', ARRAY['genre-jazz']::TEXT[], '[0.88,0.27,0.47,0.95,0.74,0.57,0.41,0.65,0.62,0.8,0.74,0.17,0.64,0.98,0.68,0.4,0.51,0.79,0.64,0.7,0.55,0.36,0.75,0.98,0.54,0.27,0.68,0.86,0.58,0.54,0.61,0.5,0.78,0.9,0.35,0.46,0.8,0.85,0.46,0.36,0.78,0.58,0.74,0.75]'::jsonb, '[196,246.94,293.66,369.99]'::jsonb, '{"codec":"FLAC","bitDepth":"16-bit","sampleRate":"44.1 kHz","bitrate":"864 kbps","fileSize":"21.1 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"16-bit / 44.1 kHz Demo","badges":["FLAC","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, false
FROM public.albums alb WHERE alb.slug = 'alb-late-quartet'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-budiarti' WHERE t.slug = 'trk-blue-bourbon'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '16-bit / 44.1 kHz Demo', 'FLAC', 16, 44100, 864, true, true
FROM public.tracks t WHERE t.slug = 'trk-blue-bourbon' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-raat-ki-galiyan', alb.id, 'Raat Ki Galiyan', 'Meera Sen', 245, 1, 1, 'Hindi', false, '/artwork/indie-female-vocal.jpg', ARRAY['genre-hindi-indie', 'genre-acoustic']::TEXT[], '[0.48,0.64,0.82,0.71,0.2,0.62,0.95,0.58,0.51,0.62,0.64,0.69,0.75,0.54,0.36,0.75,0.96,0.47,0.32,0.81,0.74,0.67,0.6,0.46,0.52,0.81,0.89,0.29,0.44,0.94,0.76,0.56,0.42,0.65,0.63,0.79,0.75,0.17,0.62,0.98,0.69,0.4,0.49,0.79]'::jsonb, '[196,246.94,293.66]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"48 kHz","bitrate":"1680 kbps","fileSize":"30.9 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 48 kHz Demonstration Profile","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '["Raat ki galiyon mein dhoondhe nazar","Khoye hue suron ka woh safar","Thandi hawaon mein goonje sadaa","Dil ke kareeb ek naya silsila"]'::jsonb, false, true, true, true
FROM public.albums alb WHERE alb.slug = 'alb-raat-ke-musafir'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-meera-sen' WHERE t.slug = 'trk-raat-ki-galiyan'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 48 kHz Demonstration Profile', 'FLAC', 24, 48000, 1680, true, true
FROM public.tracks t WHERE t.slug = 'trk-raat-ki-galiyan' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-khamosh-sitare', alb.id, 'Khamosh Sitare', 'Meera Sen', 209, 2, 1, 'Hindi', false, '/artwork/indie-female-vocal.jpg', ARRAY['genre-hindi-indie']::TEXT[], '[0.67,0.61,0.51,0.47,0.74,0.97,0.5,0.31,0.72,0.89,0.58,0.43,0.7,0.59,0.74,0.84,0.3,0.49,0.81,0.85,0.42,0.41,0.86,0.64,0.66,0.67,0.48,0.62,0.82,0.73,0.23,0.6,0.95,0.6,0.51,0.61,0.64,0.68,0.75,0.56,0.37,0.73,0.97,0.49]'::jsonb, '[220,277.18,329.63]'::jsonb, '{"codec":"Opus","bitDepth":"Unknown","sampleRate":"48 kHz","bitrate":"192 kbps","fileSize":"3.1 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"Opus VBR Stream Demo","badges":["Opus"],"isDemonstration":true}'::jsonb, '["Khamosh sitare kehte hain kya","Dheemi si dhun mein chhupa hai jahaan"]'::jsonb, false, false, true, false
FROM public.albums alb WHERE alb.slug = 'alb-raat-ke-musafir'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-meera-sen' WHERE t.slug = 'trk-khamosh-sitare'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, 'Opus VBR Stream Demo', 'Opus', NULL, 48000, 192, false, true
FROM public.tracks t WHERE t.slug = 'trk-khamosh-sitare' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-quiet-harbour', alb.id, 'Quiet Harbour', 'Meera Sen', 186, 1, 1, 'English', false, '/artwork/acoustic-guitar.jpg', ARRAY['genre-acoustic']::TEXT[], '[0.29,0.87,0.79,0.59,0.51,0.57,0.62,0.78,0.85,0.25,0.48,0.98,0.77,0.45,0.36,0.74,0.7,0.73,0.69,0.3,0.63,0.98,0.68,0.27,0.55,0.86,0.69,0.6,0.5,0.47,0.72,0.97,0.52,0.28,0.71,0.9,0.6,0.43,0.69,0.6,0.72,0.85,0.33,0.46]'::jsonb, '[164.81,207.65,246.94]'::jsonb, '{"codec":"MP3","bitDepth":"Unknown","sampleRate":"44.1 kHz","bitrate":"320 kbps","fileSize":"4.5 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"MP3 CBR 320 kbps Demo","badges":["MP3"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, true
FROM public.albums alb WHERE alb.slug = 'alb-quiet-harbour'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-meera-sen' WHERE t.slug = 'trk-quiet-harbour'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, 'MP3 CBR 320 kbps Demo', 'MP3', NULL, 44100, 320, false, true
FROM public.tracks t WHERE t.slug = 'trk-quiet-harbour' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-raga-yaman', alb.id, 'Raga Yaman (Midnight Alaap)', 'Aarav Kapoor', 342, 1, 1, 'Instrumental', false, '/artwork/indian-classical-sitar.jpg', ARRAY['genre-classical', 'genre-hindi-indie']::TEXT[], '[0.8,0.83,0.39,0.46,0.91,0.67,0.56,0.57,0.59,0.61,0.78,0.68,0.3,0.63,0.98,0.6,0.39,0.69,0.73,0.63,0.67,0.49,0.49,0.74,0.96,0.46,0.27,0.86,0.8,0.58,0.51,0.56,0.63,0.77,0.86,0.28,0.46,0.97,0.79,0.45,0.34,0.74,0.71,0.72]'::jsonb, '[146.83,220,293.66]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"96 kHz","bitrate":"2910 kbps","fileSize":"74.6 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 96 kHz Master Demo","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, true, true
FROM public.albums alb WHERE alb.slug = 'alb-raga-darbar'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-aarav-kapoor' WHERE t.slug = 'trk-raga-yaman'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 96 kHz Master Demo', 'FLAC', 24, 96000, 2910, true, true
FROM public.tracks t WHERE t.slug = 'trk-raga-yaman' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-saanjh-savera', alb.id, 'Saanjh Savera', 'Aarav Kapoor & Meera Sen', 234, 1, 1, 'Hindi', false, '/artwork/indian-classical-sitar.jpg', ARRAY['genre-hindi-indie', 'genre-classical']::TEXT[], '[0.61,0.42,0.64,0.98,0.65,0.16,0.6,0.9,0.7,0.5,0.59,0.57,0.69,0.91,0.47,0.32,0.74,0.91,0.59,0.31,0.77,0.67,0.66,0.77,0.4,0.48,0.8,0.84,0.41,0.44,0.91,0.69,0.55,0.58,0.59,0.59,0.77,0.7,0.31,0.61,0.98,0.62,0.39,0.67]'::jsonb, '[174.61,261.63,349.23]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"48 kHz","bitrate":"1580 kbps","fileSize":"27.7 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 48 kHz Lossless Demo","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '["Saanjh dhale jab taar chhide","Meethe suron mein man yeh khile","Savera laaye nayi roshni","Har saans mein hai ek raagini"]'::jsonb, false, true, false, false
FROM public.albums alb WHERE alb.slug = 'alb-saanjh-sessions'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-aarav-kapoor' WHERE t.slug = 'trk-saanjh-savera'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 48 kHz Lossless Demo', 'FLAC', 24, 48000, 1580, true, true
FROM public.tracks t WHERE t.slug = 'trk-saanjh-savera' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-darbar-dawn', alb.id, 'Darbar at Dawn', 'Aarav Kapoor', 288, 2, 1, 'Instrumental', false, '/artwork/indian-classical-sitar.jpg', ARRAY['genre-classical']::TEXT[], '[0.8,0.59,0.58,0.47,0.6,0.73,0.92,0.42,0.31,0.9,0.83,0.5,0.4,0.66,0.72,0.73,0.8,0.23,0.49,0.98,0.78,0.34,0.4,0.81,0.76,0.64,0.62,0.42,0.62,0.98,0.66,0.16,0.59,0.9,0.72,0.49,0.58,0.58,0.68,0.92,0.49,0.3,0.72,0.92]'::jsonb, '[130.81,196,261.63]'::jsonb, '{"codec":"WAV","bitDepth":"16-bit","sampleRate":"44.1 kHz","bitrate":"1411 kbps","fileSize":"50.8 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"16-bit / 44.1 kHz PCM Demo","badges":["WAV","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, false
FROM public.albums alb WHERE alb.slug = 'alb-raga-darbar'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-aarav-kapoor' WHERE t.slug = 'trk-darbar-dawn'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '16-bit / 44.1 kHz PCM Demo', 'WAV', 16, 44100, 1411, true, true
FROM public.tracks t WHERE t.slug = 'trk-darbar-dawn' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-cedar-strings', alb.id, 'Cedar Strings in Candlelight', 'Julian Hale', 204, 1, 1, 'English', false, '/artwork/studio-vocal-warm.jpg', ARRAY['genre-acoustic']::TEXT[], '[0.56,0.29,0.84,0.72,0.58,0.68,0.51,0.55,0.77,0.8,0.37,0.48,0.95,0.7,0.44,0.54,0.68,0.62,0.71,0.63,0.43,0.63,0.98,0.61,0.26,0.74,0.8,0.61,0.58,0.46,0.61,0.71,0.93,0.45,0.29,0.89,0.84,0.52,0.4,0.65,0.73,0.72,0.81,0.25]'::jsonb, '[196,246.94,329.63]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"96 kHz","bitrate":"2690 kbps","fileSize":"41.2 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 96 kHz Demo","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '["Resonant spruce and quiet wood","Every harmonic understood","Fingers trace the silver wire","Warmth beside the studio fire"]'::jsonb, false, false, true, true
FROM public.albums alb WHERE alb.slug = 'alb-cedar-sessions'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-julian-hale' WHERE t.slug = 'trk-cedar-strings'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 96 kHz Demo', 'FLAC', 24, 96000, 2690, true, true
FROM public.tracks t WHERE t.slug = 'trk-cedar-strings' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-amber-letters', alb.id, 'Amber Letters', 'Julian Hale', 192, 2, 1, 'English', false, '/artwork/acoustic-guitar.jpg', ARRAY['genre-acoustic']::TEXT[], '[0.51,0.98,0.77,0.3,0.46,0.87,0.8,0.55,0.53,0.53,0.61,0.95,0.62,0.23,0.62,0.93,0.72,0.38,0.66,0.67,0.63,0.85,0.43,0.42,0.73,0.91,0.58,0.27,0.83,0.73,0.57,0.68,0.51,0.56,0.76,0.81,0.4,0.46,0.94,0.72,0.44,0.53,0.68,0.63]'::jsonb, '[220,261.63,329.63]'::jsonb, '{"codec":"AAC","bitDepth":"Unknown","sampleRate":"44.1 kHz","bitrate":"256 kbps","fileSize":"3.7 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"AAC 256 kbps Demo","badges":["AAC"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, false
FROM public.albums alb WHERE alb.slug = 'alb-cedar-sessions'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-julian-hale' WHERE t.slug = 'trk-amber-letters'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, 'AAC 256 kbps Demo', 'AAC', NULL, 44100, 256, false, true
FROM public.tracks t WHERE t.slug = 'trk-amber-letters' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-modular-pulse', alb.id, 'Modular Pulse 04', 'Kabir Mehta', 261, 1, 1, 'Instrumental', false, '/artwork/ambient-synth.jpg', ARRAY['genre-electronic', 'genre-ambient']::TEXT[], '[0.63,0.56,0.55,0.64,0.96,0.58,0.16,0.79,0.85,0.62,0.48,0.55,0.71,0.68,0.88,0.4,0.32,0.92,0.85,0.5,0.29,0.73,0.8,0.65,0.73,0.35,0.49,0.97,0.78,0.33,0.44,0.87,0.81,0.54,0.54,0.53,0.59,0.95,0.63,0.24,0.6,0.93,0.74,0.37]'::jsonb, '[110,164.81,220,329.63]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"96 kHz","bitrate":"2810 kbps","fileSize":"55.1 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 96 kHz Electronic Master Demo","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, true, false, true
FROM public.albums alb WHERE alb.slug = 'alb-analog-voltage'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-kabir-mehta' WHERE t.slug = 'trk-modular-pulse'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 96 kHz Electronic Master Demo', 'FLAC', 24, 96000, 2810, true, true
FROM public.tracks t WHERE t.slug = 'trk-modular-pulse' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-subharmonic-drift', alb.id, 'Subharmonic Drift', 'Kabir Mehta', 277, 2, 1, 'Instrumental', false, '/artwork/ambient-synth.jpg', ARRAY['genre-electronic', 'genre-ambient']::TEXT[], '[0.73,0.74,0.57,0.76,0.42,0.53,0.72,0.88,0.55,0.31,0.88,0.77,0.48,0.58,0.61,0.65,0.71,0.75,0.36,0.49,0.96,0.72,0.32,0.59,0.76,0.69,0.63,0.57,0.56,0.62,0.96,0.6,0.16,0.77,0.85,0.64,0.48,0.54,0.71,0.67,0.88,0.42,0.3,0.91]'::jsonb, '[98,146.83,196]'::jsonb, '{"codec":"Opus","bitDepth":"Unknown","sampleRate":"48 kHz","bitrate":"256 kbps","fileSize":"5.3 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"Opus Stream Demo","badges":["Opus"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, false
FROM public.albums alb WHERE alb.slug = 'alb-analog-voltage'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-kabir-mehta' WHERE t.slug = 'trk-subharmonic-drift'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, 'Opus Stream Demo', 'Opus', NULL, 48000, 256, false, true
FROM public.tracks t WHERE t.slug = 'trk-subharmonic-drift' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-crimson-oscillator', alb.id, 'Crimson Oscillator', 'Kabir Mehta', 230, 3, 1, 'Instrumental', false, '/artwork/ambient-synth.jpg', ARRAY['genre-electronic']::TEXT[], '[0.85,0.48,0.29,0.8,0.85,0.57,0.64,0.46,0.49,0.95,0.74,0.29,0.48,0.91,0.83,0.43,0.52,0.63,0.57,0.89,0.58,0.36,0.63,0.94,0.73,0.25,0.71,0.74,0.56,0.76,0.41,0.54,0.71,0.89,0.57,0.29,0.87,0.78,0.47,0.58,0.61,0.66,0.7,0.76]'::jsonb, '[130.81,196,293.66]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"48 kHz","bitrate":"1640 kbps","fileSize":"28.3 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 48 kHz Demo","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, false
FROM public.albums alb WHERE alb.slug = 'alb-analog-voltage'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-kabir-mehta' WHERE t.slug = 'trk-crimson-oscillator'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 48 kHz Demo', 'FLAC', 24, 48000, 1640, true, true
FROM public.tracks t WHERE t.slug = 'trk-crimson-oscillator' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-nocturne-crimson', alb.id, 'Velvet Nocturne in D Minor', 'Kabir Mehta', 294, 1, 1, 'Instrumental', false, '/artwork/grand-piano.jpg', ARRAY['genre-classical', 'genre-ambient']::TEXT[], '[0.49,0.51,0.96,0.7,0.22,0.65,0.83,0.72,0.53,0.49,0.67,0.61,0.92,0.55,0.16,0.81,0.88,0.65,0.36,0.63,0.8,0.62,0.81,0.36,0.35,0.92,0.86,0.5,0.27,0.8,0.87,0.56,0.65,0.46,0.49,0.94,0.75,0.31,0.46,0.91,0.85,0.43,0.51,0.63]'::jsonb, '[146.83,174.61,220,293.66]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"96 kHz","bitrate":"2450 kbps","fileSize":"54.0 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 96 kHz Hall Recording Demo","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, true, false
FROM public.albums alb WHERE alb.slug = 'alb-velvet-nocturnes'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-kabir-mehta' WHERE t.slug = 'trk-nocturne-crimson'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 96 kHz Hall Recording Demo', 'FLAC', 24, 96000, 2450, true, true
FROM public.tracks t WHERE t.slug = 'trk-nocturne-crimson' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-glass-cathedral', alb.id, 'Glass Cathedral', 'Kabir Mehta', 256, 2, 1, 'Instrumental', false, '/artwork/grand-piano.jpg', ARRAY['genre-ambient', 'genre-classical']::TEXT[], '[0.59,0.81,0.51,0.49,0.63,0.93,0.7,0.16,0.77,0.79,0.55,0.66,0.51,0.64,0.68,0.84,0.52,0.33,0.9,0.8,0.42,0.47,0.69,0.73,0.64,0.69,0.49,0.49,0.95,0.72,0.25,0.63,0.83,0.74,0.53,0.5,0.67,0.59,0.92,0.57,0.17,0.79,0.89,0.67]'::jsonb, '[196,246.94,293.66,392]'::jsonb, '{"codec":"ALAC","bitDepth":"16-bit","sampleRate":"44.1 kHz","bitrate":"890 kbps","fileSize":"17.1 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"16-bit / 44.1 kHz ALAC Demo","badges":["ALAC","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, false
FROM public.albums alb WHERE alb.slug = 'alb-velvet-nocturnes'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-kabir-mehta' WHERE t.slug = 'trk-glass-cathedral'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '16-bit / 44.1 kHz ALAC Demo', 'ALAC', 16, 44100, 890, true, true
FROM public.tracks t WHERE t.slug = 'trk-glass-cathedral' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);
INSERT INTO public.tracks (slug, album_id, title, artist_display_name, duration_seconds, track_number, disc_number, language, explicit, artwork_url, genre_slugs, waveform_peaks, synth_chord_hz, audio_metadata, lyrics, has_verified_sync, is_trending, is_popular, is_new_release)
SELECT 'trk-distant-monsoon', alb.id, 'Distant Monsoon', 'Aarav Kapoor & Kabir Mehta', 242, 2, 1, 'Instrumental', false, '/artwork/indian-classical-sitar.jpg', ARRAY['genre-ambient', 'genre-hindi-indie']::TEXT[], '[0.24,0.7,0.87,0.56,0.73,0.37,0.46,0.91,0.83,0.47,0.31,0.85,0.9,0.47,0.55,0.56,0.57,0.9,0.7,0.3,0.49,0.93,0.85,0.31,0.58,0.71,0.61,0.81,0.52,0.49,0.61,0.93,0.72,0.16,0.76,0.8,0.56,0.66,0.51,0.65,0.66,0.84,0.55,0.3]'::jsonb, '[164.81,246.94,329.63]'::jsonb, '{"codec":"FLAC","bitDepth":"24-bit","sampleRate":"48 kHz","bitrate":"1620 kbps","fileSize":"29.4 MB (Demo)","audioSource":"VELORA Demo Synth (Browser)","playbackFormat":"24-bit / 48 kHz Demo","badges":["FLAC","High Resolution","Lossless"],"isDemonstration":true}'::jsonb, '[]'::jsonb, false, false, false, true
FROM public.albums alb WHERE alb.slug = 'alb-saanjh-sessions'
ON CONFLICT (slug) DO UPDATE SET album_id = EXCLUDED.album_id, title = EXCLUDED.title, artist_display_name = EXCLUDED.artist_display_name, duration_seconds = EXCLUDED.duration_seconds, track_number = EXCLUDED.track_number, language = EXCLUDED.language, artwork_url = EXCLUDED.artwork_url, genre_slugs = EXCLUDED.genre_slugs, waveform_peaks = EXCLUDED.waveform_peaks, synth_chord_hz = EXCLUDED.synth_chord_hz, audio_metadata = EXCLUDED.audio_metadata, lyrics = EXCLUDED.lyrics, is_trending = EXCLUDED.is_trending, is_popular = EXCLUDED.is_popular, is_new_release = EXCLUDED.is_new_release;
INSERT INTO public.track_artists (track_id, artist_id, role, position)
SELECT t.id, art.id, 'primary', 0 FROM public.tracks t JOIN public.artists art ON art.slug = 'art-aarav-kapoor' WHERE t.slug = 'trk-distant-monsoon'
ON CONFLICT (track_id, artist_id, role) DO NOTHING;
INSERT INTO public.track_editions (track_id, edition_label, codec, bit_depth, sample_rate_hz, bitrate_kbps, is_lossless, is_demonstration)
SELECT t.id, '24-bit / 48 kHz Demo', 'FLAC', 24, 48000, 1620, true, true
FROM public.tracks t WHERE t.slug = 'trk-distant-monsoon' AND NOT EXISTS (SELECT 1 FROM public.track_editions te WHERE te.track_id = t.id);

-- 5. Editorial & System Curated Playlists (publicly curated; user playlists stay private by default)
INSERT INTO public.playlists (slug, user_id, name, description, artwork_url, category, visibility, is_system, is_trending, is_featured, tag_label, creator_name)
VALUES ('pl-fock-fest-2025', NULL, 'Fock fest 2025', 'Curated live festival highlights & nocturnal headline anthems.', '/artwork/stage-trending-hero.jpg', 'Curated', 'public', true, true, true, 'Top Trending', 'VELORA Editorial')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, category = EXCLUDED.category, visibility = 'public', is_system = true, is_trending = EXCLUDED.is_trending, is_featured = EXCLUDED.is_featured, tag_label = EXCLUDED.tag_label, creator_name = EXCLUDED.creator_name;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 0 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-fock-anthem' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 1 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-midnight-confessions' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 2 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-starlit-reverie' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 3 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-raat-ki-galiyan' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 4 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-modular-pulse' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 5 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-cedar-strings' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 6 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-saanjh-savera' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 7 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-velvet-brass' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 8 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-neon-horizon' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 9 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-nocturne-crimson' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 10 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-khamosh-sitare' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 11 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-crimson-oscillator' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 12 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-blue-bourbon' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 13 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-amber-letters' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 14 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-distant-monsoon' WHERE p.slug = 'pl-fock-fest-2025'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlists (slug, user_id, name, description, artwork_url, category, visibility, is_system, is_trending, is_featured, tag_label, creator_name)
VALUES ('pl-midnight-confessions', NULL, 'Midnight Confessions', 'Dark burgundy vocal drama, late-night rock & stage energy.', '/artwork/vocal-crimson-blue.jpg', 'Recommended', 'public', true, true, false, NULL, 'Alexiao')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, category = EXCLUDED.category, visibility = 'public', is_system = true, is_trending = EXCLUDED.is_trending, is_featured = EXCLUDED.is_featured, tag_label = EXCLUDED.tag_label, creator_name = EXCLUDED.creator_name;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 0 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-midnight-confessions' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 1 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-neon-horizon' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 2 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-fock-anthem' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 3 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-cedar-strings' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 4 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-velvet-brass' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 5 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-starlit-reverie' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 6 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-raat-ki-galiyan' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 7 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-nocturne-crimson' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 8 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-amber-letters' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 9 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-quiet-harbour' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 10 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-modular-pulse' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 11 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-glass-cathedral' WHERE p.slug = 'pl-midnight-confessions'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlists (slug, user_id, name, description, artwork_url, category, visibility, is_system, is_trending, is_featured, tag_label, creator_name)
VALUES ('pl-starlit-reverie', NULL, 'Starlit Reverie', 'Warm soul-jazz horns, Rhodes chords and late-night vinyl sessions.', '/artwork/soul-jazz-vocal.jpg', 'Recommended', 'public', true, true, false, NULL, 'Budiarti')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, category = EXCLUDED.category, visibility = 'public', is_system = true, is_trending = EXCLUDED.is_trending, is_featured = EXCLUDED.is_featured, tag_label = EXCLUDED.tag_label, creator_name = EXCLUDED.creator_name;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 0 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-starlit-reverie' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 1 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-velvet-brass' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 2 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-blue-bourbon' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 3 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-midnight-confessions' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 4 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-saanjh-savera' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 5 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-cedar-strings' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 6 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-nocturne-crimson' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 7 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-glass-cathedral' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 8 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-amber-letters' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 9 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-khamosh-sitare' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 10 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-quiet-harbour' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 11 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-raga-yaman' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 12 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-darbar-dawn' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 13 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-distant-monsoon' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 14 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-subharmonic-drift' WHERE p.slug = 'pl-starlit-reverie'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlists (slug, user_id, name, description, artwork_url, category, visibility, is_system, is_trending, is_featured, tag_label, creator_name)
VALUES ('pl-hindi-night-room', NULL, 'Raat Ke Sur', 'Essential Hindi indie vocals, sitar acoustics and twilight ballads.', '/artwork/indie-female-vocal.jpg', 'Curated', 'public', true, false, false, NULL, 'Meera Sen')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, category = EXCLUDED.category, visibility = 'public', is_system = true, is_trending = EXCLUDED.is_trending, is_featured = EXCLUDED.is_featured, tag_label = EXCLUDED.tag_label, creator_name = EXCLUDED.creator_name;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 0 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-raat-ki-galiyan' WHERE p.slug = 'pl-hindi-night-room'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 1 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-khamosh-sitare' WHERE p.slug = 'pl-hindi-night-room'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 2 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-saanjh-savera' WHERE p.slug = 'pl-hindi-night-room'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 3 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-raga-yaman' WHERE p.slug = 'pl-hindi-night-room'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 4 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-distant-monsoon' WHERE p.slug = 'pl-hindi-night-room'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlists (slug, user_id, name, description, artwork_url, category, visibility, is_system, is_trending, is_featured, tag_label, creator_name)
VALUES ('pl-audiophile-reference', NULL, 'Audiophile Reference Suite', 'High-dynamic-range demonstration profiles for EQ and output testing.', '/artwork/ambient-synth.jpg', 'System', 'public', true, false, false, NULL, 'VELORA Lab')
ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description, artwork_url = EXCLUDED.artwork_url, category = EXCLUDED.category, visibility = 'public', is_system = true, is_trending = EXCLUDED.is_trending, is_featured = EXCLUDED.is_featured, tag_label = EXCLUDED.tag_label, creator_name = EXCLUDED.creator_name;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 0 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-modular-pulse' WHERE p.slug = 'pl-audiophile-reference'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 1 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-raga-yaman' WHERE p.slug = 'pl-audiophile-reference'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 2 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-nocturne-crimson' WHERE p.slug = 'pl-audiophile-reference'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 3 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-cedar-strings' WHERE p.slug = 'pl-audiophile-reference'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
INSERT INTO public.playlist_tracks (playlist_id, track_id, position)
SELECT p.id, t.id, 4 FROM public.playlists p JOIN public.tracks t ON t.slug = 'trk-midnight-confessions' WHERE p.slug = 'pl-audiophile-reference'
ON CONFLICT (playlist_id, track_id) DO UPDATE SET position = EXCLUDED.position;
