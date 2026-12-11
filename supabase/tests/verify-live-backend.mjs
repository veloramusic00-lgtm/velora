import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createClient } from '@supabase/supabase-js';

function loadEnvLocal() {
  const envPath = path.resolve(process.cwd(), '.env.local');
  const raw = fs.readFileSync(envPath, 'utf8');
  const env = {};
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    env[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
  }
  return env;
}

const env = loadEnvLocal();
const SUPABASE_URL = env.VITE_SUPABASE_URL;
const SUPABASE_KEY = env.VITE_SUPABASE_ANON_KEY;

assert.ok(SUPABASE_URL && SUPABASE_KEY, 'VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY must be set in .env.local');

function makeClient() {
  return createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

const ts = Date.now();
const emailA = `velora.qa.a.${ts}@mailinator.com`;
const emailB = `velora.qa.b.${ts}@mailinator.com`;
const pw = 'VeloraTest#2026!';

const anon = makeClient();
const clientA = makeClient();
const clientB = makeClient();

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS: ${name}`);
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
    throw err;
  }
}

async function main() {
  // 1. Public catalog verification
  await check('Catalogue tables readable via anon & write-protected', async () => {
    const { data: genres, error: gErr } = await anon.from('genres').select('slug');
    assert.ifError(gErr);
    assert.equal(genres.length, 7);

    const { data: tracks, error: tErr } = await anon.from('tracks').select('id, slug');
    assert.ifError(tErr);
    assert.equal(tracks.length, 20);

    const { data: anonProfiles } = await anon.from('profiles').select('id');
    assert.equal(anonProfiles?.length ?? 0, 0);

    const { error: insertErr } = await anon.from('playlists').insert({
      name: 'Unauthorized Anon Playlist',
      is_system: false,
      visibility: 'public',
    });
    assert.ok(insertErr, 'Anonymous playlist insert must be rejected by RLS');
  });

  // 2. Auth signup (A & B) + duplicate handling
  let sessionA = null;
  let sessionB = null;
  let userA = null;
  let userB = null;

  await check('Email registration initializes accounts A & B', async () => {
    const resA = await clientA.auth.signUp({
      email: emailA,
      password: pw,
      options: { data: { full_name: 'QA Listener Alpha' } },
    });
    assert.ifError(resA.error);
    assert.ok(resA.data.user, 'Account A user should be returned');
    userA = resA.data.user;
    sessionA = resA.data.session;

    const resB = await clientB.auth.signUp({
      email: emailB,
      password: pw,
      options: { data: { full_name: 'QA Listener Beta' } },
    });
    assert.ifError(resB.error);
    assert.ok(resB.data.user, 'Account B user should be returned');
    userB = resB.data.user;
    sessionB = resB.data.session;
  });

  await check('Wrong password login fails cleanly', async () => {
    const tmp = makeClient();
    const { data, error } = await tmp.auth.signInWithPassword({
      email: emailA,
      password: 'WrongPassword123!',
    });
    assert.ok(error, 'Wrong password must return auth error');
    assert.equal(data.session, null);
  });

  if (!sessionA || !sessionB) {
    console.log('NOTE: Email confirmation is enabled on Supabase Auth — signUp returned unconfirmed users without active JWT sessions.');
    console.log('Live authenticated CRUD & RLS tests require either autoconfirm enabled on the project or pre-confirmed credentials.');
    return;
  }

  // 3. Account A login, duplicate signup check, profile & settings auto-creation
  await check('Duplicate email registration is rejected or obfuscated safely', async () => {
    const dup = await makeClient().auth.signUp({ email: emailA, password: pw });
    const blocked = Boolean(dup.error) || (dup.data.user?.identities?.length ?? 1) === 0;
    assert.equal(blocked, true, 'Duplicate email signup should be blocked');
  });

  await check('Auto-created profile & settings + protected identity trigger', async () => {
    const { data: profile, error: pErr } = await clientA
      .from('profiles')
      .select('*')
      .eq('id', userA.id)
      .single();
    assert.ifError(pErr);
    assert.equal(profile.display_name, 'QA Listener Alpha');

    const { data: settings, error: sErr } = await clientA
      .from('user_settings')
      .select('*')
      .eq('user_id', userA.id)
      .single();
    assert.ifError(sErr);
    assert.equal(settings.theme, 'velora-crimson');

    // Attempt profile update including protected column spoof
    const { data: updated, error: uErr } = await clientA
      .from('profiles')
      .update({ id: userB.id, display_name: 'QA Alpha Updated', bio: 'Audiophile QA' })
      .eq('id', userA.id)
      .select('*')
      .single();
    assert.ifError(uErr);
    assert.equal(updated.id, userA.id, 'Protected profile id must remain auth.uid()');
    assert.equal(updated.display_name, 'QA Alpha Updated');
  });

  // 4. Playlists CRUD, Track Reordering RPC, and Sharing Model
  let playlistA = null;
  let trackIds = [];
  await check('Playlist creation, track additions, atomic reorder, and visibility sharing', async () => {
    const { data: catalogTracks } = await clientA.from('tracks').select('id').limit(3);
    trackIds = catalogTracks.map((t) => t.id);
    assert.equal(trackIds.length, 3);

    const { data: created, error: cErr } = await clientA
      .from('playlists')
      .insert({
        user_id: userA.id,
        name: 'Account A Private Playlist',
        description: 'Confidential test mix',
        visibility: 'private',
        is_system: false,
      })
      .select('*')
      .single();
    assert.ifError(cErr);
    playlistA = created;
    assert.equal(playlistA.visibility, 'private');

    for (const tid of trackIds) {
      const { error: addErr } = await clientA.rpc('add_track_to_playlist', {
        p_playlist_id: playlistA.id,
        p_track_id: tid,
      });
      assert.ifError(addErr);
    }

    // Reorder reversed
    const reversed = [...trackIds].reverse();
    const { error: reErr } = await clientA.rpc('reorder_playlist_tracks', {
      p_playlist_id: playlistA.id,
      p_track_ids: reversed,
    });
    assert.ifError(reErr);

    const { data: orderedRows } = await clientA
      .from('playlist_tracks')
      .select('track_id, position')
      .eq('playlist_id', playlistA.id)
      .order('position', { ascending: true });
    assert.deepEqual(orderedRows.map((r) => r.track_id), reversed);

    // Private playlist blocked via anon RPC
    const { data: privateShared } = await anon.rpc('get_shared_playlist', {
      p_playlist_id: playlistA.id,
    });
    assert.equal(privateShared, null, 'Private playlist must NOT be exposed via get_shared_playlist');

    // Switch to unlisted -> token required
    const { data: shareRows, error: shErr } = await clientA.rpc('update_playlist_sharing', {
      p_playlist_id: playlistA.id,
      p_visibility: 'unlisted',
      p_regenerate_token: true,
    });
    assert.ifError(shErr);
    const shareToken = shareRows[0].share_token;
    assert.ok(shareToken);

    const { data: withoutToken } = await anon.rpc('get_shared_playlist', {
      p_playlist_id: playlistA.id,
    });
    assert.equal(withoutToken, null, 'Unlisted playlist without token must return null');

    const { data: withToken } = await anon.rpc('get_shared_playlist', {
      p_playlist_id: playlistA.id,
      p_share_token: shareToken,
    });
    assert.equal(withToken.name, 'Account A Private Playlist');
    assert.equal('user_id' in withToken, false, 'Shared payload must never leak user_id');

    // Revoke back to private
    const { error: revErr } = await clientA.rpc('update_playlist_sharing', {
      p_playlist_id: playlistA.id,
      p_visibility: 'private',
    });
    assert.ifError(revErr);

    const { data: afterRevoke } = await anon.rpc('get_shared_playlist', {
      p_playlist_id: playlistA.id,
      p_share_token: shareToken,
    });
    assert.equal(afterRevoke, null, 'Revoked share token must stop working immediately');
  });

  // 5. Likes, History & Settings persistence for Account A
  await check('Likes, listening history, settings & private storage upload for Account A', async () => {
    const { error: likeErr } = await clientA
      .from('liked_tracks')
      .insert({ user_id: userA.id, track_id: trackIds[0] });
    assert.ifError(likeErr);

    const { error: histErr } = await clientA
      .from('listening_history')
      .insert({ user_id: userA.id, track_id: trackIds[0], progress_seconds: 120, completed: true });
    assert.ifError(histErr);

    const { error: setErr } = await clientA
      .from('user_settings')
      .update({ theme: 'ember-glass' })
      .eq('user_id', userA.id);
    assert.ifError(setErr);

    // 1x1 PNG valid upload to private user-assets namespace
    const tinyPng = new Uint8Array([
      137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6,
      0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 96, 0, 2, 0, 0, 5, 0,
      1, 122, 94, 171, 63, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130,
    ]);
    const { error: upErr } = await clientA.storage
      .from('user-assets')
      .upload(`${userA.id}/qa-pixel.png`, tinyPng, { contentType: 'image/png', upsert: true });
    assert.ifError(upErr);
  });

  // 6. Cross-Tenant Security Penetration Tests (Account B vs Account A)
  await check('SECURITY: Account B blocked from reading/modifying/deleting Account A private resources', async () => {
    // 1. Read A's private playlist
    const { data: bReadPl } = await clientB.from('playlists').select('*').eq('id', playlistA.id);
    assert.equal(bReadPl?.length ?? 0, 0, 'Account B must NOT read Account A private playlist');

    // 2. Modify A's playlist
    const { data: bModPl } = await clientB
      .from('playlists')
      .update({ name: 'Hacked Name' })
      .eq('id', playlistA.id)
      .select('id');
    assert.equal(bModPl?.length ?? 0, 0, 'Account B must NOT modify Account A playlist');

    // 3. Delete A's playlist
    const { data: bDelPl } = await clientB
      .from('playlists')
      .delete()
      .eq('id', playlistA.id)
      .select('id');
    assert.equal(bDelPl?.length ?? 0, 0, 'Account B must NOT delete Account A playlist');

    // 4. Indirect insert into A's playlist_tracks
    const { error: bIndirectPt } = await clientB.from('playlist_tracks').insert({
      playlist_id: playlistA.id,
      track_id: trackIds[0],
      position: 99,
    });
    assert.ok(bIndirectPt, 'Account B indirect insert into Account A playlist_tracks must fail');

    const { error: bRpcErr } = await clientB.rpc('add_track_to_playlist', {
      p_playlist_id: playlistA.id,
      p_track_id: trackIds[0],
    });
    assert.ok(bRpcErr, 'Account B RPC call on Account A playlist must fail');

    // 5. Read A's liked_tracks
    const { data: bLikes } = await clientB.from('liked_tracks').select('*').eq('user_id', userA.id);
    assert.equal(bLikes?.length ?? 0, 0, 'Account B must NOT access Account A likes');

    // 6. Read A's listening_history
    const { data: bHist } = await clientB
      .from('listening_history')
      .select('*')
      .eq('user_id', userA.id);
    assert.equal(bHist?.length ?? 0, 0, 'Account B must NOT read Account A history');

    // 7. Modify A's settings
    const { data: bSet } = await clientB
      .from('user_settings')
      .update({ theme: 'velora-crimson' })
      .eq('user_id', userA.id)
      .select('user_id');
    assert.equal(bSet?.length ?? 0, 0, 'Account B must NOT modify Account A settings');

    // 8. Upload into A's private storage namespace
    const { error: bStorErr } = await clientB.storage
      .from('user-assets')
      .upload(`${userA.id}/intrusion.png`, new Uint8Array([1, 2, 3]), { contentType: 'image/png' });
    assert.ok(bStorErr, 'Account B upload to Account A private storage folder must fail');
  });

  // 7. Server-side delete-account Edge Function verification & cleanup
  await check('Edge Function delete-account cleanly deletes test accounts A & B', async () => {
    const delA = await clientA.functions.invoke('delete-account', { method: 'POST' });
    assert.ifError(delA.error);
    assert.equal(delA.data?.success, true);

    const delB = await clientB.functions.invoke('delete-account', { method: 'POST' });
    assert.ifError(delB.error);
    assert.equal(delB.data?.success, true);

    // Verify Account A login fails after deletion
    const postDeleteLogin = await makeClient().auth.signInWithPassword({ email: emailA, password: pw });
    assert.ok(postDeleteLogin.error, 'Deleted account must no longer authenticate');
  });

  console.log(`\nALL ${passed} LIVE SUPABASE INTEGRATION & SECURITY CHECKS PASSED.`);
}

main().catch(() => {
  process.exit(1);
});
