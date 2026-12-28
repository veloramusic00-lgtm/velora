import { getOptionalSupabaseClient } from '../../lib/supabase/client';
import { navidromeProvider, subsonicProvider } from '../sources/providers/PersonalMusicProviders';

export interface ProviderAccountRecord {
  accountId: string;
  providerId: string;
  label: string;
  status: 'pending' | 'connected' | 'expired' | 'revoked' | 'error';
  expiresAtIso: string | null;
  regionCode: string | null;
  entitlement: 'unknown' | 'free' | 'subscription';
}

export class ProviderAccountManager {
  public async listAuthenticated(): Promise<ProviderAccountRecord[]> {
    const client = getOptionalSupabaseClient();
    if (!client) throw new Error('Provider account storage is unavailable until Supabase is configured.');

    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError) throw new Error('Unable to verify the current user session.');
    if (!user) {
      navidromeProvider.setActiveConnectionAvailable(false);
      subsonicProvider.setActiveConnectionAvailable(false);
      return [];
    }

    const { data, error } = await client
      .from('nexus_provider_accounts')
      .select('id, provider_key, account_label, status, expires_at, region_code, entitlement')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false });
    if (error) throw new Error('Unable to load provider account status.');

    const mapped = data.map((record) => ({
      accountId: record.id,
      providerId: record.provider_key,
      label: record.account_label,
      status: record.status as ProviderAccountRecord['status'],
      expiresAtIso: record.expires_at,
      regionCode: record.region_code,
      entitlement: record.entitlement as ProviderAccountRecord['entitlement'],
    }));
    navidromeProvider.setActiveConnectionAvailable(
      mapped.some((account) => account.providerId === 'navidrome' && account.status === 'connected')
    );
    subsonicProvider.setActiveConnectionAvailable(
      mapped.some((account) => account.providerId === 'subsonic' && account.status === 'connected')
    );
    return mapped;
  }

  public async getActiveAccounts(providerId: string): Promise<ProviderAccountRecord[]> {
    const accounts = await this.listAuthenticated();
    return accounts.filter(
      (account) =>
        account.providerId === providerId &&
        account.status === 'connected' &&
        (account.expiresAtIso === null || Date.parse(account.expiresAtIso) > Date.now())
    );
  }
}

export const providerAccountManager = new ProviderAccountManager();
