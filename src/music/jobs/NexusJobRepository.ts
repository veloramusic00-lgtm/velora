import { getOptionalSupabaseClient } from '../../lib/supabase/client';
import type { Json } from '../../lib/supabase/database.types';

export type NexusJobType =
  | 'discovery'
  | 'acquisition'
  | 'upload'
  | 'conversion'
  | 'metadata_enrichment';

export type NexusJobState =
  | 'pending'
  | 'scheduled'
  | 'running'
  | 'paused'
  | 'completed'
  | 'failed'
  | 'cancelled'
  | 'interrupted'
  | 'dead_letter';

export interface NexusJobRecord {
  id: string;
  user_id: string | null;
  scope: 'user' | 'background';
  job_type: NexusJobType;
  state: NexusJobState;
  priority: number;
  payload: Json;
  checkpoint: Json;
  result: Json | null;
  attempts: number;
  max_attempts: number;
  available_at: string;
  progress_pct: number;
  last_error: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export class NexusJobRepository {
  public async listOwnJobs(limit = 100): Promise<NexusJobRecord[]> {
    const client = getOptionalSupabaseClient();
    if (!client) throw new Error('Nexus job storage is unavailable until Supabase is configured.');

    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw new Error('Unable to verify the current user session.');
    if (!user) throw new Error('Sign in to load persistent Nexus jobs.');

    const { data, error } = await client
      .from('nexus_jobs')
      .select('*')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(Math.min(200, Math.max(1, limit)));
    if (error) throw new Error('Unable to load persistent Nexus jobs.');
    return data as NexusJobRecord[];
  }

  public async enqueue(params: {
    type: NexusJobType;
    payload: Json;
    idempotencyKey: string;
    priority?: number;
    availableAt?: string;
    maxAttempts?: number;
  }): Promise<NexusJobRecord> {
    const client = getOptionalSupabaseClient();
    if (!client) throw new Error('Nexus job storage is unavailable until Supabase is configured.');

    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw new Error('Unable to verify the current user session.');
    if (!user) throw new Error('Sign in to enqueue persistent Nexus jobs.');

    const { data, error } = await client.rpc('nexus_enqueue_job', {
      p_job_type: params.type,
      p_payload: params.payload,
      p_idempotency_key: params.idempotencyKey,
      p_priority: params.priority ?? 50,
      p_available_at: params.availableAt,
      p_max_attempts: params.maxAttempts ?? 5,
    });
    if (error) throw new Error('Unable to enqueue the persistent Nexus job.');
    return data as NexusJobRecord;
  }

  public async cancel(jobId: string): Promise<boolean> {
    const client = getOptionalSupabaseClient();
    if (!client) throw new Error('Nexus job storage is unavailable until Supabase is configured.');

    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw new Error('Unable to verify the current user session.');
    if (!user) throw new Error('Sign in to cancel persistent Nexus jobs.');

    const { data, error } = await client.rpc('nexus_cancel_job', { p_job_id: jobId });
    if (error) throw new Error('Unable to cancel the persistent Nexus job.');
    return data;
  }
}

export const nexusJobRepository = new NexusJobRepository();
