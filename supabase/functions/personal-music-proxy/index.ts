import 'jsr:@supabase/functions-js/edge-runtime.d.ts';
import { createClient } from 'jsr:@supabase/supabase-js@2';
import {
  createPersonalMusicProxyHandler,
  type PersonalConnectionRecord,
  type PersonalConnectionWithSecret,
  type PersonalMusicStore,
} from './handler.ts';
import type { PersonalProviderId } from './security.ts';

function createSupabasePersonalMusicStore(
  supabaseUrl: string,
  anonKey: string,
  serviceRoleKey: string
): PersonalMusicStore {
  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  return {
    async authenticateBearer(bearerToken: string) {
      const userClient = createClient(supabaseUrl, anonKey, {
        global: { headers: { Authorization: `Bearer ${bearerToken}` } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const {
        data: { user },
        error,
      } = await userClient.auth.getUser(bearerToken);
      if (error || !user) return null;
      return { id: user.id };
    },

    async listConnections(userId: string): Promise<PersonalConnectionRecord[]> {
      const { data, error } = await admin
        .from('nexus_provider_accounts')
        .select('id, user_id, provider_key, account_label, status, updated_at')
        .eq('user_id', userId)
        .in('provider_key', ['navidrome', 'subsonic'])
        .order('updated_at', { ascending: false });
      if (error) throw new Error('Unable to load personal music server connections.');
      return (data ?? []).map((row) => ({
        id: row.id,
        userId: row.user_id,
        providerKey: row.provider_key as PersonalProviderId,
        accountLabel: row.account_label,
        status: row.status as PersonalConnectionRecord['status'],
        updatedAt: row.updated_at,
      }));
    },

    async getConnectionById(connectionId: string): Promise<PersonalConnectionWithSecret | null> {
      const { data: account, error } = await admin
        .from('nexus_provider_accounts')
        .select('id, user_id, provider_key, account_label, status, updated_at')
        .eq('id', connectionId)
        .maybeSingle();
      if (error || !account) return null;

      const { data: creds, error: credError } = await admin
        .from('nexus_provider_credentials')
        .select('access_token_ciphertext, encryption_key_version')
        .eq('account_id', account.id)
        .eq('user_id', account.user_id)
        .eq('provider_key', account.provider_key)
        .maybeSingle();
      if (credError || !creds) return null;

      return {
        id: account.id,
        userId: account.user_id,
        providerKey: account.provider_key as PersonalProviderId,
        accountLabel: account.account_label,
        status: account.status as PersonalConnectionRecord['status'],
        updatedAt: account.updated_at,
        accessTokenCiphertext: creds.access_token_ciphertext,
        encryptionKeyVersion: creds.encryption_key_version,
      };
    },

    async getActiveConnectionForUser(
      userId: string,
      provider: PersonalProviderId
    ): Promise<PersonalConnectionWithSecret | null> {
      const { data: account, error } = await admin
        .from('nexus_provider_accounts')
        .select('id, user_id, provider_key, account_label, status, updated_at')
        .eq('user_id', userId)
        .eq('provider_key', provider)
        .eq('status', 'connected')
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error || !account) return null;

      const { data: creds, error: credError } = await admin
        .from('nexus_provider_credentials')
        .select('access_token_ciphertext, encryption_key_version')
        .eq('account_id', account.id)
        .eq('user_id', userId)
        .eq('provider_key', provider)
        .maybeSingle();
      if (credError || !creds) return null;

      return {
        id: account.id,
        userId: account.user_id,
        providerKey: account.provider_key as PersonalProviderId,
        accountLabel: account.account_label,
        status: account.status as PersonalConnectionRecord['status'],
        updatedAt: account.updated_at,
        accessTokenCiphertext: creds.access_token_ciphertext,
        encryptionKeyVersion: creds.encryption_key_version,
      };
    },

    async upsertConnection(input): Promise<PersonalConnectionRecord> {
      const nowIso = new Date().toISOString();
      const { data: account, error: accountError } = await admin
        .from('nexus_provider_accounts')
        .upsert(
          {
            user_id: input.userId,
            provider_key: input.provider,
            account_label: input.label,
            status: 'connected',
            entitlement: 'free',
            updated_at: nowIso,
          },
          { onConflict: 'user_id,provider_key,account_label' }
        )
        .select('id, user_id, provider_key, account_label, status, updated_at')
        .single();
      if (accountError || !account) {
        throw new Error('Unable to save personal server connection metadata.');
      }

      const { error: credError } = await admin
        .from('nexus_provider_credentials')
        .upsert(
          {
            user_id: input.userId,
            provider_key: input.provider,
            account_id: account.id,
            access_token_ciphertext: input.ciphertext,
            encryption_key_version: input.keyVersion,
            updated_at: nowIso,
          },
          { onConflict: 'user_id,provider_key,account_id' }
        );
      if (credError) {
        throw new Error('Unable to save encrypted personal server credentials.');
      }

      return {
        id: account.id,
        userId: account.user_id,
        providerKey: account.provider_key as PersonalProviderId,
        accountLabel: account.account_label,
        status: account.status as PersonalConnectionRecord['status'],
        updatedAt: account.updated_at,
      };
    },

    async deleteConnection(connectionId: string): Promise<void> {
      const { error } = await admin
        .from('nexus_provider_accounts')
        .delete()
        .eq('id', connectionId);
      if (error) {
        throw new Error('Unable to delete personal server connection.');
      }
    },

    async getTrackOrAssetOwnership(params): Promise<{ found: boolean; ownerUserId: string | null }> {
      const { data: asset } = await admin
        .from('audio_assets')
        .select('owner_user_id')
        .eq('storage_provider', params.provider)
        .in('source_key', [params.trackId, `${params.provider}:${params.trackId}`])
        .limit(1)
        .maybeSingle();
      if (asset) {
        return { found: true, ownerUserId: asset.owner_user_id ?? null };
      }

      const { data: track } = await admin
        .from('tracks')
        .select('owner_user_id')
        .eq('slug', `${params.provider}-${params.trackId}`)
        .limit(1)
        .maybeSingle();
      if (track) {
        return { found: true, ownerUserId: track.owner_user_id ?? null };
      }

      return { found: false, ownerUserId: null };
    },

    async getPrivateAudioAsset(assetId: string) {
      const { data, error } = await admin
        .from('audio_assets')
        .select('id, owner_user_id, storage_bucket, storage_path, availability_status')
        .eq('id', assetId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        id: data.id,
        ownerUserId: data.owner_user_id ?? null,
        storageBucket: data.storage_bucket ?? null,
        storagePath: data.storage_path ?? null,
        availabilityStatus: data.availability_status,
      };
    },

    async createSignedPrivateAudioUrl(bucket: string, storagePath: string, expiresInSec: number) {
      const bounded = Math.max(30, Math.min(1800, Math.floor(expiresInSec)));
      const { data, error } = await admin.storage
        .from(bucket)
        .createSignedUrl(storagePath, bounded);
      if (error || !data?.signedUrl) {
        throw new Error('Unable to generate signed private audio URL.');
      }
      return {
        signedUrl: data.signedUrl,
        expiresAtMs: Date.now() + bounded * 1000,
      };
    },
  };
}

Deno.serve(async (req: Request) => {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return new Response(JSON.stringify({ error: 'Server configuration is incomplete.' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const handler = createPersonalMusicProxyHandler({
    store: createSupabasePersonalMusicStore(supabaseUrl, anonKey, serviceRoleKey),
    getEnv: (name) => Deno.env.get(name),
  });
  return handler(req);
});
