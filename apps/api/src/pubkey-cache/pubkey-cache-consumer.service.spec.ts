import { ResolverType } from '@pubkey-cache/resolver'
import { CachedResult } from '@pubkey-link/api-cache-data-access'
import {
  extractOwnedItemsFromSnapshot,
  matchUsersToOwnedItems,
  PubkeyCacheOwnedItem,
} from './pubkey-cache-consumer.service'

describe('pubkey cache consumer helpers', () => {
  it('extracts owners from collection asset snapshots', () => {
    const snapshot = {
      cachedAt: new Date('2026-03-01T00:00:00.000Z'),
      cluster: 'SolanaMainnet',
      id: 'helius-collection-assets:collection-1',
      items: [
        { id: 'asset-1', ownership: { owner: 'WalletA' } },
        { id: 'asset-2', ownership: { owner: 'WalletB' } },
      ],
      total: 2,
      type: ResolverType['helius-collection-assets'],
    } as unknown as CachedResult

    expect(extractOwnedItemsFromSnapshot(snapshot)).toEqual([
      { account: 'asset-1', amount: '1', owner: 'walleta' },
      { account: 'asset-2', amount: '1', owner: 'walletb' },
    ])
  })

  it('filters zero balances for token account snapshots by default', () => {
    const snapshot = {
      cachedAt: new Date('2026-03-01T00:00:00.000Z'),
      cluster: 'SolanaMainnet',
      id: 'helius-token-accounts:mint-1',
      items: [
        { address: 'token-account-1', amount: '12', owner: 'WalletA' },
        { address: 'token-account-2', amount: '0', owner: 'WalletB' },
      ],
      total: 2,
      type: ResolverType['helius-token-accounts'],
    } as unknown as CachedResult

    expect(extractOwnedItemsFromSnapshot(snapshot)).toEqual([
      { account: 'token-account-1', amount: '12', owner: 'walleta' },
    ])

    expect(extractOwnedItemsFromSnapshot(snapshot, { includeZeroBalance: true })).toEqual([
      { account: 'token-account-1', amount: '12', owner: 'walleta' },
      { account: 'token-account-2', amount: '0', owner: 'walletb' },
    ])
  })

  it('matches users against wallet ownership rows', () => {
    const ownedItems: PubkeyCacheOwnedItem[] = [
      { account: 'asset-1', amount: '1', owner: 'walleta' },
      { account: 'asset-2', amount: '1', owner: 'walletb' },
      { account: 'asset-3', amount: '1', owner: 'walleta' },
    ]

    const result = matchUsersToOwnedItems(
      [
        { userId: 'user-1', walletPubkeys: ['WalletA'] },
        { userId: 'user-2', walletPubkeys: ['walletb', 'walletc'] },
        { userId: 'user-3', walletPubkeys: ['walletz'] },
      ],
      ownedItems,
    )

    expect(result).toEqual([
      {
        matchedWallets: ['walleta'],
        ownedItemAccounts: ['asset-1', 'asset-3'],
        ownedItemCount: 2,
        userId: 'user-1',
      },
      {
        matchedWallets: ['walletb'],
        ownedItemAccounts: ['asset-2'],
        ownedItemCount: 1,
        userId: 'user-2',
      },
    ])
  })
})
