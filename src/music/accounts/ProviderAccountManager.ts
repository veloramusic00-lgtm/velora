import { readStorage, writeStorage } from '../../utils/format';

export interface ProviderAccountRecord {
  accountId: string;
  providerId: string;
  label: string;
  status: 'connected' | 'expired' | 'revoked';
  connectedAtIso: string;
  expiresAtIso: string | null;
  regionCode: string | null;
  entitlement: 'unknown' | 'free' | 'subscription';
}

const STORAGE_KEY = 'velora_nexus_provider_accounts_v1';

export class ProviderAccountManager {
  private accounts: ProviderAccountRecord[] = [];

  constructor() {
    this.accounts = readStorage<ProviderAccountRecord[]>(STORAGE_KEY, []);
  }

  public list(providerId?: string): ProviderAccountRecord[] {
    return this.accounts.filter((account) =>
      providerId ? account.providerId === providerId : true
    );
  }

  public getActiveAccountIds(providerId: string): string[] {
    return this.accounts
      .filter(
        (account) =>
          account.providerId === providerId &&
          account.status === 'connected' &&
          (account.expiresAtIso === null || Date.parse(account.expiresAtIso) > Date.now())
      )
      .map((account) => account.accountId);
  }

  public recordAuthorization(params: {
    providerId: string;
    accountId: string;
    label: string;
    expiresAtIso?: string | null;
    regionCode?: string | null;
    entitlement?: ProviderAccountRecord['entitlement'];
  }): ProviderAccountRecord {
    const account: ProviderAccountRecord = {
      accountId: params.accountId,
      providerId: params.providerId,
      label: params.label,
      status: 'connected',
      connectedAtIso: new Date().toISOString(),
      expiresAtIso: params.expiresAtIso ?? null,
      regionCode: params.regionCode ?? null,
      entitlement: params.entitlement ?? 'unknown',
    };
    this.accounts = [
      account,
      ...this.accounts.filter(
        (existing) =>
          existing.providerId !== params.providerId ||
          existing.accountId !== params.accountId
      ),
    ];
    this.persist();
    return account;
  }

  public disconnect(providerId: string, accountId: string): void {
    this.accounts = this.accounts.filter(
      (account) => !(account.providerId === providerId && account.accountId === accountId)
    );
    this.persist();
  }

  public markExpired(providerId: string, accountId: string): void {
    this.accounts = this.accounts.map((account) =>
      account.providerId === providerId && account.accountId === accountId
        ? { ...account, status: 'expired' }
        : account
    );
    this.persist();
  }

  private persist(): void {
    writeStorage(STORAGE_KEY, this.accounts);
  }
}

export const providerAccountManager = new ProviderAccountManager();
