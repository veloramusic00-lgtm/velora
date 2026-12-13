import { audioEngine } from '../../../audio/core/AudioEngine';
import type { Track } from '../../../types/velora';
import type { AudioProvider, AudioSourceCandidate } from '../types/source.types';

export class LocalAudioProvider implements AudioProvider {
  public readonly id = 'local-device' as const;
  public readonly displayName = 'Local Device Storage';
  public readonly capabilities = {
    metadataSearch: true,
    catalogueSearch: true,
    previewPlayback: true,
    fullPlayback: true,
    authorizedDownloads: false,
    losslessAvailability: true,
    hiResAvailability: true,
    albumLookup: false,
    artistLookup: false,
    artwork: true,
    lyrics: false,
    accountAuthentication: false,
  } as const;

  public isConfigured(): boolean {
    return true;
  }

  public async search(query: string): Promise<AudioSourceCandidate[]> {
    // Local file search is handled against reactive localTracks in MusicSearchEngine
    void query;
    return [];
  }

  public async resolveForTrack(track: Track): Promise<AudioSourceCandidate | null> {
    if (track.sourceKind !== 'local-file' && !track.localFile && !track.localObjectUrl) {
      return null;
    }

    const res = await audioEngine.getSourceManager().resolveTrackSource(track);
    if (!res.resolved.url) return null;

    return {
      id: `local:${track.id}`,
      trackId: track.id,
      providerId: this.id,
      providerLabel: 'Local Device File (Session)',
      sourceType: 'local-file',
      streamUrl: res.resolved.url,
      requiresCors: false,
      mimeType: res.resolved.mimeType,
      title: track.title,
      artistName: track.artistName,
      durationSec: track.durationSec,
      artworkUrl: track.artworkUrl,
      quality: res.resolved.verifiedProperties ?? track.audioProperties,
      license: {
        ownershipClass: 'user-owned',
        licenseName: 'User Owned Local File',
        downloadEligible: false, // Already resides on user device
      },
      available: true,
    };
  }

  public release(trackId: string): void {
    audioEngine.getSourceManager().unregisterTrack(trackId);
  }
}

export const localAudioProvider = new LocalAudioProvider();
