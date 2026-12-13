export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.1"
  }
  public: {
    Tables: {
      nexus_discovery_items: {
        Row: {
          artist_name: string
          artwork_url: string | null
          discovered_at: string
          genre: string | null
          metadata: Json
          provider_key: string
          provider_track_id: string
          release_date: string | null
          source_url: string | null
          title: string
        }
        Insert: {
          artist_name: string
          artwork_url?: string | null
          discovered_at?: string
          genre?: string | null
          metadata?: Json
          provider_key: string
          provider_track_id: string
          release_date?: string | null
          source_url?: string | null
          title: string
        }
        Update: {
          artist_name?: string
          artwork_url?: string | null
          discovered_at?: string
          genre?: string | null
          metadata?: Json
          provider_key?: string
          provider_track_id?: string
          release_date?: string | null
          source_url?: string | null
          title?: string
        }
        Relationships: []
      }
      nexus_jobs: {
        Row: {
          attempts: number
          available_at: string
          checkpoint: Json
          completed_at: string | null
          created_at: string
          id: string
          idempotency_key: string | null
          job_type: string
          last_error: string | null
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          payload: Json
          priority: number
          progress_pct: number
          result: Json | null
          scope: string
          state: string
          updated_at: string
          user_id: string | null
        }
        Insert: {
          attempts?: number
          available_at?: string
          checkpoint?: Json
          completed_at?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string | null
          job_type: string
          last_error?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          payload?: Json
          priority?: number
          progress_pct?: number
          result?: Json | null
          scope: string
          state?: string
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          attempts?: number
          available_at?: string
          checkpoint?: Json
          completed_at?: string | null
          created_at?: string
          id?: string
          idempotency_key?: string | null
          job_type?: string
          last_error?: string | null
          lease_expires_at?: string | null
          lease_owner?: string | null
          max_attempts?: number
          payload?: Json
          priority?: number
          progress_pct?: number
          result?: Json | null
          scope?: string
          state?: string
          updated_at?: string
          user_id?: string | null
        }
        Relationships: []
      }
      nexus_provider_accounts: {
        Row: {
          account_label: string
          created_at: string
          entitlement: string
          expires_at: string | null
          id: string
          provider_key: string
          region_code: string | null
          status: string
          updated_at: string
          user_id: string
        }
        Insert: {
          account_label: string
          created_at?: string
          entitlement?: string
          expires_at?: string | null
          id?: string
          provider_key: string
          region_code?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          account_label?: string
          created_at?: string
          entitlement?: string
          expires_at?: string | null
          id?: string
          provider_key?: string
          region_code?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      acquisition_items: {
        Row: {
          album_title: string | null
          artist_name: string
          artwork_url: string | null
          attribution: string | null
          available_versions: NonNullable<Json>
          created_at: string
          download_permitted: boolean
          edition_tag: string | null
          external_item_id: string
          id: string
          isrc: string | null
          license_name: string
          license_url: string | null
          metadata_confidence: number | null
          musicbrainz_recording_id: string | null
          offline_permitted: boolean
          ownership_class: string
          preview_only: boolean
          source_id: string | null
          streaming_permitted: boolean
          title: string
          track_id: string | null
          updated_at: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          album_title?: string | null
          artist_name: string
          artwork_url?: string | null
          attribution?: string | null
          available_versions?: NonNullable<Json>
          created_at?: string
          download_permitted?: boolean
          edition_tag?: string | null
          external_item_id: string
          id?: string
          isrc?: string | null
          license_name?: string
          license_url?: string | null
          metadata_confidence?: number | null
          musicbrainz_recording_id?: string | null
          offline_permitted?: boolean
          ownership_class?: string
          preview_only?: boolean
          source_id?: string | null
          streaming_permitted?: boolean
          title: string
          track_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Update: {
          album_title?: string | null
          artist_name?: string
          artwork_url?: string | null
          attribution?: string | null
          available_versions?: NonNullable<Json>
          created_at?: string
          download_permitted?: boolean
          edition_tag?: string | null
          external_item_id?: string
          id?: string
          isrc?: string | null
          license_name?: string
          license_url?: string | null
          metadata_confidence?: number | null
          musicbrainz_recording_id?: string | null
          offline_permitted?: boolean
          ownership_class?: string
          preview_only?: boolean
          source_id?: string | null
          streaming_permitted?: boolean
          title?: string
          track_id?: string | null
          updated_at?: string
          user_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "acquisition_items_source_id_fkey"
            columns: ["source_id"]
            isOneToOne: false
            referencedRelation: "acquisition_sources"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "acquisition_items_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      acquisition_sources: {
        Row: {
          created_at: string
          default_ownership_class: string
          display_name: string
          documentation_url: string | null
          id: string
          priority_tier: number
          provider_key: string
          requires_auth: boolean
          status: string
          supports_downloads: boolean
          supports_streaming: boolean
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          default_ownership_class?: string
          display_name: string
          documentation_url?: string | null
          id?: string
          priority_tier?: number
          provider_key: string
          requires_auth?: boolean
          status?: string
          supports_downloads?: boolean
          supports_streaming?: boolean
          updated_at?: string
        }
        Update: {
          created_at?: string
          default_ownership_class?: string
          display_name?: string
          documentation_url?: string | null
          id?: string
          priority_tier?: number
          provider_key?: string
          requires_auth?: boolean
          status?: string
          supports_downloads?: boolean
          supports_streaming?: boolean
          updated_at?: string
        }
        Relationships: []
      }
      album_artists: {
        Row: {
          album_id: string
          artist_id: string
          position: number
          role: string
        }
        ComputedFields: never
        Insert: {
          album_id: string
          artist_id: string
          position?: number
          role?: string
        }
        Update: {
          album_id?: string
          artist_id?: string
          position?: number
          role?: string
        }
        Relationships: [
          {
            foreignKeyName: "album_artists_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "albums"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "album_artists_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
        ]
      }
      albums: {
        Row: {
          album_type: string
          artist_id: string
          artwork_provenance: NonNullable<Json>
          artwork_url: string | null
          created_at: string
          description: string
          external_identifiers: NonNullable<Json>
          genre_slugs: string[]
          id: string
          is_new_release: boolean
          is_trending: boolean
          language: string
          metadata: NonNullable<Json>
          metadata_provenance: NonNullable<Json>
          musicbrainz_release_group_id: string | null
          musicbrainz_release_id: string | null
          related_album_slugs: string[]
          release_date: string | null
          slug: string
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          album_type?: string
          artist_id: string
          artwork_provenance?: NonNullable<Json>
          artwork_url?: string | null
          created_at?: string
          description?: string
          external_identifiers?: NonNullable<Json>
          genre_slugs?: string[]
          id?: string
          is_new_release?: boolean
          is_trending?: boolean
          language?: string
          metadata?: NonNullable<Json>
          metadata_provenance?: NonNullable<Json>
          musicbrainz_release_group_id?: string | null
          musicbrainz_release_id?: string | null
          related_album_slugs?: string[]
          release_date?: string | null
          slug: string
          title: string
          updated_at?: string
        }
        Update: {
          album_type?: string
          artist_id?: string
          artwork_provenance?: NonNullable<Json>
          artwork_url?: string | null
          created_at?: string
          description?: string
          external_identifiers?: NonNullable<Json>
          genre_slugs?: string[]
          id?: string
          is_new_release?: boolean
          is_trending?: boolean
          language?: string
          metadata?: NonNullable<Json>
          metadata_provenance?: NonNullable<Json>
          musicbrainz_release_group_id?: string | null
          musicbrainz_release_id?: string | null
          related_album_slugs?: string[]
          release_date?: string | null
          slug?: string
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "albums_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
        ]
      }
      artists: {
        Row: {
          biography: string
          country: string | null
          created_at: string
          external_identifiers: NonNullable<Json>
          id: string
          image_url: string | null
          metadata: NonNullable<Json>
          monthly_listeners_label: string
          musicbrainz_artist_id: string | null
          name: string
          origin: string
          slug: string
          sort_name: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          biography?: string
          country?: string | null
          created_at?: string
          external_identifiers?: NonNullable<Json>
          id?: string
          image_url?: string | null
          metadata?: NonNullable<Json>
          monthly_listeners_label?: string
          musicbrainz_artist_id?: string | null
          name: string
          origin?: string
          slug: string
          sort_name?: string | null
          updated_at?: string
        }
        Update: {
          biography?: string
          country?: string | null
          created_at?: string
          external_identifiers?: NonNullable<Json>
          id?: string
          image_url?: string | null
          metadata?: NonNullable<Json>
          monthly_listeners_label?: string
          musicbrainz_artist_id?: string | null
          name?: string
          origin?: string
          slug?: string
          sort_name?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      audio_assets: {
        Row: {
          attribution: string | null
          availability_status: string
          bit_depth: number | null
          bitrate_kbps: number | null
          channels: number | null
          codec: string
          container_format: string
          created_at: string
          download_eligible: boolean
          duration_seconds: number | null
          external_url: string | null
          file_sha256: string | null
          file_size_bytes: number | null
          id: string
          is_lossless: boolean
          license_name: string | null
          license_url: string | null
          owner_user_id: string | null
          ownership_class: string
          sample_rate_hz: number | null
          source_key: string
          storage_bucket: string | null
          storage_path: string | null
          storage_provider: string
          track_id: string | null
          updated_at: string
          verified_by_signature: boolean
        }
        ComputedFields: never
        Insert: {
          attribution?: string | null
          availability_status?: string
          bit_depth?: number | null
          bitrate_kbps?: number | null
          channels?: number | null
          codec?: string
          container_format?: string
          created_at?: string
          download_eligible?: boolean
          duration_seconds?: number | null
          external_url?: string | null
          file_sha256?: string | null
          file_size_bytes?: number | null
          id?: string
          is_lossless?: boolean
          license_name?: string | null
          license_url?: string | null
          owner_user_id?: string | null
          ownership_class?: string
          sample_rate_hz?: number | null
          source_key: string
          storage_bucket?: string | null
          storage_path?: string | null
          storage_provider: string
          track_id?: string | null
          updated_at?: string
          verified_by_signature?: boolean
        }
        Update: {
          attribution?: string | null
          availability_status?: string
          bit_depth?: number | null
          bitrate_kbps?: number | null
          channels?: number | null
          codec?: string
          container_format?: string
          created_at?: string
          download_eligible?: boolean
          duration_seconds?: number | null
          external_url?: string | null
          file_sha256?: string | null
          file_size_bytes?: number | null
          id?: string
          is_lossless?: boolean
          license_name?: string | null
          license_url?: string | null
          owner_user_id?: string | null
          ownership_class?: string
          sample_rate_hz?: number | null
          source_key?: string
          storage_bucket?: string | null
          storage_path?: string | null
          storage_provider?: string
          track_id?: string | null
          updated_at?: string
          verified_by_signature?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "audio_assets_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      download_assets: {
        Row: {
          audio_asset_id: string | null
          created_at: string
          download_task_id: string | null
          file_sha256: string
          file_size_bytes: number
          id: string
          storage_location: string
          user_id: string
          verified_at: string
        }
        ComputedFields: never
        Insert: {
          audio_asset_id?: string | null
          created_at?: string
          download_task_id?: string | null
          file_sha256: string
          file_size_bytes: number
          id?: string
          storage_location?: string
          user_id: string
          verified_at?: string
        }
        Update: {
          audio_asset_id?: string | null
          created_at?: string
          download_task_id?: string | null
          file_sha256?: string
          file_size_bytes?: number
          id?: string
          storage_location?: string
          user_id?: string
          verified_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "download_assets_audio_asset_id_fkey"
            columns: ["audio_asset_id"]
            isOneToOne: false
            referencedRelation: "audio_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "download_assets_download_task_id_fkey"
            columns: ["download_task_id"]
            isOneToOne: false
            referencedRelation: "download_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      download_history: {
        Row: {
          artist_name: string
          download_task_id: string | null
          error_detail: string | null
          file_size_bytes: number | null
          final_status: string
          format_label: string
          id: string
          provider_key: string
          recorded_at: string
          track_title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          artist_name: string
          download_task_id?: string | null
          error_detail?: string | null
          file_size_bytes?: number | null
          final_status: string
          format_label: string
          id?: string
          provider_key: string
          recorded_at?: string
          track_title: string
          user_id: string
        }
        Update: {
          artist_name?: string
          download_task_id?: string | null
          error_detail?: string | null
          file_size_bytes?: number | null
          final_status?: string
          format_label?: string
          id?: string
          provider_key?: string
          recorded_at?: string
          track_title?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "download_history_download_task_id_fkey"
            columns: ["download_task_id"]
            isOneToOne: false
            referencedRelation: "download_tasks"
            referencedColumns: ["id"]
          },
        ]
      }
      download_tasks: {
        Row: {
          acquisition_item_id: string | null
          artist_name: string
          bytes_received: number
          created_at: string
          error_code: string | null
          error_message: string | null
          id: string
          progress_pct: number
          provider_key: string
          retry_count: number
          selected_format: string
          source_key: string
          status: string
          title: string
          total_bytes: number | null
          track_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          acquisition_item_id?: string | null
          artist_name: string
          bytes_received?: number
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          progress_pct?: number
          provider_key: string
          retry_count?: number
          selected_format?: string
          source_key: string
          status?: string
          title: string
          total_bytes?: number | null
          track_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          acquisition_item_id?: string | null
          artist_name?: string
          bytes_received?: number
          created_at?: string
          error_code?: string | null
          error_message?: string | null
          id?: string
          progress_pct?: number
          provider_key?: string
          retry_count?: number
          selected_format?: string
          source_key?: string
          status?: string
          title?: string
          total_bytes?: number | null
          track_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "download_tasks_acquisition_item_id_fkey"
            columns: ["acquisition_item_id"]
            isOneToOne: false
            referencedRelation: "acquisition_items"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "download_tasks_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      genres: {
        Row: {
          accent_tint: string | null
          artwork_url: string | null
          created_at: string
          description: string
          id: string
          name: string
          slug: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          accent_tint?: string | null
          artwork_url?: string | null
          created_at?: string
          description?: string
          id?: string
          name: string
          slug: string
          updated_at?: string
        }
        Update: {
          accent_tint?: string | null
          artwork_url?: string | null
          created_at?: string
          description?: string
          id?: string
          name?: string
          slug?: string
          updated_at?: string
        }
        Relationships: []
      }
      liked_tracks: {
        Row: {
          created_at: string
          id: string
          track_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          track_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          track_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "liked_tracks_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "liked_tracks_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      listening_history: {
        Row: {
          completed: boolean
          device_id: string | null
          id: string
          played_at: string
          progress_seconds: number
          track_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          completed?: boolean
          device_id?: string | null
          id?: string
          played_at?: string
          progress_seconds?: number
          track_id: string
          user_id: string
        }
        Update: {
          completed?: boolean
          device_id?: string | null
          id?: string
          played_at?: string
          progress_seconds?: number
          track_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "listening_history_device_id_fkey"
            columns: ["device_id"]
            isOneToOne: false
            referencedRelation: "user_devices"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listening_history_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "listening_history_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      metadata_review_queue: {
        Row: {
          audio_asset_id: string | null
          candidate_payload: NonNullable<Json>
          confidence: number
          created_at: string
          id: string
          local_file_name: string
          review_status: string
          track_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audio_asset_id?: string | null
          candidate_payload?: NonNullable<Json>
          confidence?: number
          created_at?: string
          id?: string
          local_file_name: string
          review_status?: string
          track_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          audio_asset_id?: string | null
          candidate_payload?: NonNullable<Json>
          confidence?: number
          created_at?: string
          id?: string
          local_file_name?: string
          review_status?: string
          track_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "metadata_review_queue_audio_asset_id_fkey"
            columns: ["audio_asset_id"]
            isOneToOne: false
            referencedRelation: "audio_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "metadata_review_queue_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      playlist_tracks: {
        Row: {
          added_at: string
          id: string
          playlist_id: string
          position: number
          track_id: string
        }
        ComputedFields: never
        Insert: {
          added_at?: string
          id?: string
          playlist_id: string
          position: number
          track_id: string
        }
        Update: {
          added_at?: string
          id?: string
          playlist_id?: string
          position?: number
          track_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlist_tracks_playlist_id_fkey"
            columns: ["playlist_id"]
            isOneToOne: false
            referencedRelation: "playlists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "playlist_tracks_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      playlists: {
        Row: {
          artwork_url: string | null
          category: string
          created_at: string
          creator_name: string | null
          description: string
          id: string
          is_featured: boolean
          is_system: boolean
          is_trending: boolean
          name: string
          share_token: string | null
          slug: string | null
          source_local_id: string | null
          tag_label: string | null
          updated_at: string
          user_id: string | null
          visibility: string
        }
        ComputedFields: never
        Insert: {
          artwork_url?: string | null
          category?: string
          created_at?: string
          creator_name?: string | null
          description?: string
          id?: string
          is_featured?: boolean
          is_system?: boolean
          is_trending?: boolean
          name: string
          share_token?: string | null
          slug?: string | null
          source_local_id?: string | null
          tag_label?: string | null
          updated_at?: string
          user_id?: string | null
          visibility?: string
        }
        Update: {
          artwork_url?: string | null
          category?: string
          created_at?: string
          creator_name?: string | null
          description?: string
          id?: string
          is_featured?: boolean
          is_system?: boolean
          is_trending?: boolean
          name?: string
          share_token?: string | null
          slug?: string | null
          source_local_id?: string | null
          tag_label?: string | null
          updated_at?: string
          user_id?: string | null
          visibility?: string
        }
        Relationships: [
          {
            foreignKeyName: "playlists_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          avatar_url: string | null
          bio: string
          country_code: string | null
          created_at: string
          display_name: string
          favourite_genres: string[]
          id: string
          onboarding_completed: boolean
          updated_at: string
          username: string | null
        }
        ComputedFields: never
        Insert: {
          avatar_url?: string | null
          bio?: string
          country_code?: string | null
          created_at?: string
          display_name: string
          favourite_genres?: string[]
          id: string
          onboarding_completed?: boolean
          updated_at?: string
          username?: string | null
        }
        Update: {
          avatar_url?: string | null
          bio?: string
          country_code?: string | null
          created_at?: string
          display_name?: string
          favourite_genres?: string[]
          id?: string
          onboarding_completed?: boolean
          updated_at?: string
          username?: string | null
        }
        Relationships: []
      }
      quality_reports: {
        Row: {
          analyzed_at: string
          audio_asset_id: string | null
          bit_depth: number | null
          bitrate_kbps: number | null
          channels: number | null
          codec: string
          compression_type: string
          container: string
          diagnostic_notes: string | null
          id: string
          quality_tier: string
          sample_rate_hz: number | null
          suspicious_upsample: boolean
          track_id: string | null
          user_id: string | null
          verified_by_signature: boolean
        }
        ComputedFields: never
        Insert: {
          analyzed_at?: string
          audio_asset_id?: string | null
          bit_depth?: number | null
          bitrate_kbps?: number | null
          channels?: number | null
          codec: string
          compression_type: string
          container: string
          diagnostic_notes?: string | null
          id?: string
          quality_tier: string
          sample_rate_hz?: number | null
          suspicious_upsample?: boolean
          track_id?: string | null
          user_id?: string | null
          verified_by_signature?: boolean
        }
        Update: {
          analyzed_at?: string
          audio_asset_id?: string | null
          bit_depth?: number | null
          bitrate_kbps?: number | null
          channels?: number | null
          codec?: string
          compression_type?: string
          container?: string
          diagnostic_notes?: string | null
          id?: string
          quality_tier?: string
          sample_rate_hz?: number | null
          suspicious_upsample?: boolean
          track_id?: string | null
          user_id?: string | null
          verified_by_signature?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "quality_reports_audio_asset_id_fkey"
            columns: ["audio_asset_id"]
            isOneToOne: false
            referencedRelation: "audio_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quality_reports_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      release_tracks: {
        Row: {
          disc_number: number
          position: number
          release_id: string
          track_id: string
          track_number: number
        }
        ComputedFields: never
        Insert: {
          disc_number?: number
          position?: number
          release_id: string
          track_id: string
          track_number: number
        }
        Update: {
          disc_number?: number
          position?: number
          release_id?: string
          track_id?: string
          track_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "release_tracks_release_id_fkey"
            columns: ["release_id"]
            isOneToOne: false
            referencedRelation: "releases"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "release_tracks_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      releases: {
        Row: {
          album_id: string | null
          artist_display_name: string
          artwork_provenance: NonNullable<Json>
          artwork_url: string | null
          barcode: string | null
          country: string | null
          created_at: string
          edition_tag: string | null
          id: string
          label: string | null
          musicbrainz_release_group_id: string | null
          musicbrainz_release_id: string | null
          release_date: string | null
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          album_id?: string | null
          artist_display_name: string
          artwork_provenance?: NonNullable<Json>
          artwork_url?: string | null
          barcode?: string | null
          country?: string | null
          created_at?: string
          edition_tag?: string | null
          id?: string
          label?: string | null
          musicbrainz_release_group_id?: string | null
          musicbrainz_release_id?: string | null
          release_date?: string | null
          title: string
          updated_at?: string
        }
        Update: {
          album_id?: string | null
          artist_display_name?: string
          artwork_provenance?: NonNullable<Json>
          artwork_url?: string | null
          barcode?: string | null
          country?: string | null
          created_at?: string
          edition_tag?: string | null
          id?: string
          label?: string | null
          musicbrainz_release_group_id?: string | null
          musicbrainz_release_id?: string | null
          release_date?: string | null
          title?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "releases_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "albums"
            referencedColumns: ["id"]
          },
        ]
      }
      storage_usage: {
        Row: {
          asset_count: number
          offline_bytes: number
          supabase_bytes: number
          temp_download_bytes: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          asset_count?: number
          offline_bytes?: number
          supabase_bytes?: number
          temp_download_bytes?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          asset_count?: number
          offline_bytes?: number
          supabase_bytes?: number
          temp_download_bytes?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      track_artists: {
        Row: {
          artist_id: string
          position: number
          role: string
          track_id: string
        }
        ComputedFields: never
        Insert: {
          artist_id: string
          position?: number
          role?: string
          track_id: string
        }
        Update: {
          artist_id?: string
          position?: number
          role?: string
          track_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "track_artists_artist_id_fkey"
            columns: ["artist_id"]
            isOneToOne: false
            referencedRelation: "artists"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "track_artists_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      track_editions: {
        Row: {
          bit_depth: number | null
          bitrate_kbps: number | null
          codec: string
          created_at: string
          edition_label: string
          id: string
          is_demonstration: boolean
          is_lossless: boolean
          sample_rate_hz: number | null
          track_id: string
        }
        ComputedFields: never
        Insert: {
          bit_depth?: number | null
          bitrate_kbps?: number | null
          codec: string
          created_at?: string
          edition_label?: string
          id?: string
          is_demonstration?: boolean
          is_lossless?: boolean
          sample_rate_hz?: number | null
          track_id: string
        }
        Update: {
          bit_depth?: number | null
          bitrate_kbps?: number | null
          codec?: string
          created_at?: string
          edition_label?: string
          id?: string
          is_demonstration?: boolean
          is_lossless?: boolean
          sample_rate_hz?: number | null
          track_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "track_editions_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      tracks: {
        Row: {
          album_id: string | null
          artist_display_name: string
          artwork_url: string | null
          audio_metadata: NonNullable<Json>
          created_at: string
          disc_number: number
          duration_seconds: number
          edition_tag: string | null
          explicit: boolean
          external_identifiers: NonNullable<Json>
          genre_slugs: string[]
          has_verified_sync: boolean
          id: string
          is_new_release: boolean
          is_popular: boolean
          is_trending: boolean
          isrc: string | null
          language: string
          lyrics: NonNullable<Json>
          metadata_confidence: number | null
          metadata_provenance: NonNullable<Json>
          metadata_status: string
          musicbrainz_recording_id: string | null
          owner_user_id: string | null
          slug: string
          synth_chord_hz: NonNullable<Json>
          title: string
          track_number: number | null
          updated_at: string
          waveform_peaks: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          album_id?: string | null
          artist_display_name: string
          artwork_url?: string | null
          audio_metadata?: NonNullable<Json>
          created_at?: string
          disc_number?: number
          duration_seconds: number
          edition_tag?: string | null
          explicit?: boolean
          external_identifiers?: NonNullable<Json>
          genre_slugs?: string[]
          has_verified_sync?: boolean
          id?: string
          is_new_release?: boolean
          is_popular?: boolean
          is_trending?: boolean
          isrc?: string | null
          language?: string
          lyrics?: NonNullable<Json>
          metadata_confidence?: number | null
          metadata_provenance?: NonNullable<Json>
          metadata_status?: string
          musicbrainz_recording_id?: string | null
          owner_user_id?: string | null
          slug: string
          synth_chord_hz?: NonNullable<Json>
          title: string
          track_number?: number | null
          updated_at?: string
          waveform_peaks?: NonNullable<Json>
        }
        Update: {
          album_id?: string | null
          artist_display_name?: string
          artwork_url?: string | null
          audio_metadata?: NonNullable<Json>
          created_at?: string
          disc_number?: number
          duration_seconds?: number
          edition_tag?: string | null
          explicit?: boolean
          external_identifiers?: NonNullable<Json>
          genre_slugs?: string[]
          has_verified_sync?: boolean
          id?: string
          is_new_release?: boolean
          is_popular?: boolean
          is_trending?: boolean
          isrc?: string | null
          language?: string
          lyrics?: NonNullable<Json>
          metadata_confidence?: number | null
          metadata_provenance?: NonNullable<Json>
          metadata_status?: string
          musicbrainz_recording_id?: string | null
          owner_user_id?: string | null
          slug?: string
          synth_chord_hz?: NonNullable<Json>
          title?: string
          track_number?: number | null
          updated_at?: string
          waveform_peaks?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "tracks_album_id_fkey"
            columns: ["album_id"]
            isOneToOne: false
            referencedRelation: "albums"
            referencedColumns: ["id"]
          },
        ]
      }
      user_devices: {
        Row: {
          created_at: string
          device_fingerprint: string
          device_name: string
          id: string
          last_active_at: string
          platform: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          device_fingerprint: string
          device_name: string
          id?: string
          last_active_at?: string
          platform: string
          user_id: string
        }
        Update: {
          created_at?: string
          device_fingerprint?: string
          device_name?: string
          id?: string
          last_active_at?: string
          platform?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_devices_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      user_library_items: {
        Row: {
          album_override: string | null
          artist_override: string | null
          audio_asset_id: string | null
          date_added: string
          id: string
          last_played_at: string | null
          play_count: number
          title_override: string | null
          track_id: string | null
          updated_at: string
          user_id: string
          user_metadata_overrides: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          album_override?: string | null
          artist_override?: string | null
          audio_asset_id?: string | null
          date_added?: string
          id?: string
          last_played_at?: string | null
          play_count?: number
          title_override?: string | null
          track_id?: string | null
          updated_at?: string
          user_id: string
          user_metadata_overrides?: NonNullable<Json>
        }
        Update: {
          album_override?: string | null
          artist_override?: string | null
          audio_asset_id?: string | null
          date_added?: string
          id?: string
          last_played_at?: string | null
          play_count?: number
          title_override?: string | null
          track_id?: string | null
          updated_at?: string
          user_id?: string
          user_metadata_overrides?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "user_library_items_audio_asset_id_fkey"
            columns: ["audio_asset_id"]
            isOneToOne: false
            referencedRelation: "audio_assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "user_library_items_track_id_fkey"
            columns: ["track_id"]
            isOneToOne: false
            referencedRelation: "tracks"
            referencedColumns: ["id"]
          },
        ]
      }
      user_settings: {
        Row: {
          audio_preferences: NonNullable<Json>
          interface_preferences: NonNullable<Json>
          notification_preferences: NonNullable<Json>
          playback_preferences: NonNullable<Json>
          theme: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          audio_preferences?: NonNullable<Json>
          interface_preferences?: NonNullable<Json>
          notification_preferences?: NonNullable<Json>
          playback_preferences?: NonNullable<Json>
          theme?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          audio_preferences?: NonNullable<Json>
          interface_preferences?: NonNullable<Json>
          notification_preferences?: NonNullable<Json>
          playback_preferences?: NonNullable<Json>
          theme?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "user_settings_user_id_fkey"
            columns: ["user_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      nexus_cancel_job: {
        Args: { p_job_id: string }
        Returns: boolean
      }
      nexus_enqueue_job: {
        Args: {
          p_job_type: string
          p_payload: Json
          p_idempotency_key: string
          p_priority?: number
          p_available_at?: string
          p_max_attempts?: number
        }
        Returns: {
          attempts: number
          available_at: string
          checkpoint: Json
          completed_at: string | null
          created_at: string
          id: string
          idempotency_key: string | null
          job_type: string
          last_error: string | null
          lease_expires_at: string | null
          lease_owner: string | null
          max_attempts: number
          payload: Json
          priority: number
          progress_pct: number
          result: Json | null
          scope: string
          state: string
          updated_at: string
          user_id: string | null
        }
      }
      nexus_claim_jobs: {
        Args: {
          p_worker_id: string
          p_batch_size?: number
          p_lease_seconds?: number
          p_job_types?: string[]
          p_scope?: string
        }
        Returns: Database['public']['Tables']['nexus_jobs']['Row'][]
      }
      nexus_enqueue_background_job: {
        Args: {
          p_job_type: string
          p_payload: Json
          p_idempotency_key: string
          p_priority?: number
          p_available_at?: string
          p_max_attempts?: number
        }
        Returns: Database['public']['Tables']['nexus_jobs']['Row']
      }
      nexus_heartbeat_job: {
        Args: {
          p_job_id: string
          p_worker_id: string
          p_progress_pct: number
          p_checkpoint: Json
          p_lease_seconds?: number
        }
        Returns: boolean
      }
      nexus_finish_job: {
        Args: {
          p_job_id: string
          p_worker_id: string
          p_success: boolean
          p_result?: Json | null
          p_error?: string | null
        }
        Returns: Database['public']['Tables']['nexus_jobs']['Row']
      }
      add_track_to_playlist: {
        Args: { p_playlist_id: string; p_track_id: string }
        Returns: undefined
      }
      get_shared_playlist: {
        Args: {
          p_playlist_id?: string
          p_share_token?: string
          p_slug?: string
        }
        Returns: Json
      }
      remove_track_from_playlist: {
        Args: { p_playlist_id: string; p_track_id: string }
        Returns: undefined
      }
      reorder_playlist_tracks: {
        Args: { p_playlist_id: string; p_track_ids: string[] }
        Returns: undefined
      }
      update_playlist_sharing: {
        Args: {
          p_playlist_id: string
          p_regenerate_token?: boolean
          p_visibility: string
        }
        Returns: {
          id: string
          share_token: string
          visibility: string
        }[]
      }
      upsert_open_track_record: {
        Args: {
          p_artist_display_name: string
          p_artwork_url?: string
          p_audio_metadata?: Json
          p_audio_url?: string
          p_duration_seconds: number
          p_genre_slugs?: string[]
          p_isrc?: string
          p_language?: string
          p_provider?: string
          p_slug: string
          p_title: string
        }
        Returns: string
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
