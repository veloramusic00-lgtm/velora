import {
  createSignedAudioUrl,
  isOwnedPrivateStoragePath,
} from '../../../repositories/audioAssets.repository';
import { getOptionalSupabaseClient } from '../../../lib/supabase';
import { createMusicError } from '../../errors/musicErrors';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

export class SupabaseAudioProvider implements AudioProvider {
  public readonly id = 'supabase-storage' as const;
  public readonly displayName = 'VELORA Personal Cloud Storage';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: true,
    authorizedDownloads: true,
    losslessAvailability: true,
    hiResAvailability: true,
    albumLookup: false,
    artistLookup: false,
    artwork: true,
    lyrics: false,
    accountAuthentication: true,
  } as const;

  public isConfigured(): boolean {
    return Boolean(getOptionalSupabaseClient());
  }

  public async search(): Promise<AudioSourceCandidate[]> {
    return [];
  }

  private async verifyOwnership(track: Track): Promise<string> {
    const client = getOptionalSupabaseClient();
    if (!client) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Supabase private audio storage is not configured.',
        { provider: this.id }
      );
    }

    const bucket = track.storageBucket ?? 'user-audio';
    if (bucket !== 'user-audio') {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Invalid private audio storage bucket.',
        { provider: this.id }
      );
    }

    const {
      data: { user },
      error: authError,
    } = await client.auth.getUser();
    if (authError || !user) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Sign in to access private cloud audio.',
        { provider: this.id, statusCode: 401 }
      );
    }

    if (track.storagePath && !isOwnedPrivateStoragePath(track.storagePath, user.id)) {
      throw createMusicError(
        'AUDIO_SOURCE_UNAUTHORIZED',
        'Access denied: private audio belongs to another user.',
        { provider: this.id, statusCode: 403 }
      );
    }

    if (track.audioAssetId) {
      const { data: asset, error: assetError } = await client
        .from('audio_assets')
        .select('owner_user_id, storage_path, availability_status')
        .eq('id', track.audioAssetId)
        .maybeSingle();
      if (assetError || !asset || asset.owner_user_id !== user.id) {
        throw createMusicError(
          'AUDIO_SOURCE_UNAUTHORIZED',
          'Access denied for this private audio asset.',
          { provider: this.id, statusCode: 403 }
        );
      }
      if (asset.availability_status !== 'available') {
        throw createMusicError(
          'AUDIO_SOURCE_UNAVAILABLE',
          'This private audio asset is currently unavailable.',
          { provider: this.id }
        );
      }
      if (asset.storage_path && !isOwnedPrivateStoragePath(asset.storage_path, user.id)) {
        throw createMusicError(
          'AUDIO_SOURCE_UNAUTHORIZED',
          'Access denied: private storage path mismatch.',
          { provider: this.id, statusCode: 403 }
        );
      }
    }

    return user.id;
  }

  public async resolveForTrack(track: Track): Promise<AudioSourceCandidate | null> {
    if (track.sourceKind !== 'supabase-storage' && !track.storagePath) {
      return null;
    }

    const ownerUserId = await this.verifyOwnership(track);

    const expiresAtMs =
      typeof track.signedUrlExpiresAt === 'number'
        ? track.signedUrlExpiresAt
        : track.signedUrlExpiresAt
          ? Date.parse(track.signedUrlExpiresAt)
          : null;

    const needsRefresh =
      !track.audioUrl || (expiresAtMs !== null && Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now());

    if (!needsRefresh && track.audioUrl && track.storagePath) {
      return {
        id: `sb:${track.id}`,
        trackId: track.id,
        providerId: this.id,
        providerLabel: this.displayName,
        sourceType: 'supabase-storage',
        streamUrl: track.audioUrl,
        requiresCors: true,
        expiresAtMs,
        storageBucket: track.storageBucket ?? 'user-audio',
        storagePath: track.storagePath,
        title: track.title,
        artistName: track.artistName,
        durationSec: track.durationSec,
        artworkUrl: track.artworkUrl,
        quality: track.audioProperties,
        license: {
          ownershipClass: 'user-owned',
          licenseName: 'User Owned Private Asset',
          downloadEligible: true,
        },
        available: true,
      };
    }

    if (track.storagePath && this.isConfigured()) {
      const signed = await createSignedAudioUrl(
        track.storagePath,
        track.storageBucket ?? 'user-audio',
        1800,
        ownerUserId
      );
      return {
        id: `sb:${track.id}`,
        trackId: track.id,
        providerId: this.id,
        providerLabel: this.displayName,
        sourceType: 'supabase-storage',
        streamUrl: signed.signedUrl,
        requiresCors: true,
        expiresAtMs: signed.expiresAtMs,
        storageBucket: track.storageBucket ?? 'user-audio',
        storagePath: track.storagePath,
        title: track.title,
        artistName: track.artistName,
        durationSec: track.durationSec,
        artworkUrl: track.artworkUrl,
        quality: track.audioProperties,
        license: {
          ownershipClass: 'user-owned',
          licenseName: 'User Owned Private Asset',
          downloadEligible: true,
        },
        available: true,
      };
    }

    return null;
  }

  public async refreshAuthorization(candidate: AudioSourceCandidate): Promise<AudioSourceCandidate> {
    if (!candidate.storagePath || !this.isConfigured()) {
      return { ...candidate, available: false, unavailableReason: 'Missing private storage path.' };
    }
    const client = getOptionalSupabaseClient();
    const authRes = await client?.auth.getUser();
    const user = authRes?.data?.user;
    if (!user || !isOwnedPrivateStoragePath(candidate.storagePath, user.id)) {
      return { ...candidate, available: false, unavailableReason: 'Private storage ownership verification failed.' };
    }
    const signed = await createSignedAudioUrl(
      candidate.storagePath,
      candidate.storageBucket ?? 'user-audio',
      1800,
      user.id
    );
    return {
      ...candidate,
      streamUrl: signed.signedUrl,
      expiresAtMs: signed.expiresAtMs,
      available: true,
      unavailableReason: undefined,
    };
  }
}

export const supabaseAudioProvider = new SupabaseAudioProvider();
