import { createSignedAudioUrl } from '../../../repositories/audioAssets.repository';
import { getOptionalSupabaseClient } from '../../../lib/supabase';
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

  public async resolveForTrack(track: Track): Promise<AudioSourceCandidate | null> {
    if (track.sourceKind !== 'supabase-storage' && !track.storagePath) {
      return null;
    }

    const expiresAtMs =
      typeof track.signedUrlExpiresAt === 'number'
        ? track.signedUrlExpiresAt
        : track.signedUrlExpiresAt
          ? Date.parse(track.signedUrlExpiresAt)
          : null;

    const needsRefresh =
      !track.audioUrl || (expiresAtMs !== null && Number.isFinite(expiresAtMs) && expiresAtMs <= Date.now());

    if (!needsRefresh && track.audioUrl) {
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
        storagePath: track.storagePath ?? null,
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
        1800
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
    const signed = await createSignedAudioUrl(
      candidate.storagePath,
      candidate.storageBucket ?? 'user-audio',
      1800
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
