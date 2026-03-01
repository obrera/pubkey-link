import { Injectable } from '@nestjs/common'
import { NetworkCluster } from '@prisma/client'
import { ResolverType } from '@pubkey-cache/resolver'
import { ApiCacheService, CachedResult } from '@pubkey-link/api-cache-data-access'
import { DAS } from 'helius-sdk'

export interface PubkeyCacheUserWallet {
  userId: string
  walletPubkeys: string[]
}

export interface PubkeyCacheOwnedItem {
  account: string
  amount: string
  owner: string
}

export interface PubkeyCacheUserOwnership {
  matchedWallets: string[]
  ownedItemAccounts: string[]
  ownedItemCount: number
  userId: string
}

export interface ConsumePubkeyCacheParams {
  cluster: NetworkCluster
  includeZeroBalance?: boolean
  resolverId: string
  users: PubkeyCacheUserWallet[]
}

export interface ConsumePubkeyCacheResult {
  cachedAt: Date
  matchedUsers: PubkeyCacheUserOwnership[]
  resolverId: string
  snapshotType: ResolverType
  totalItems: number
  totalOwnershipRows: number
  unmatchedUserIds: string[]
}

@Injectable()
export class PubkeyCacheConsumerService {
  constructor(private readonly cache: ApiCacheService) {}

  async consume(params: ConsumePubkeyCacheParams): Promise<ConsumePubkeyCacheResult> {
    const snapshot = await this.cache.assetsSnapshot({
      cluster: params.cluster,
      id: params.resolverId,
    })

    const ownershipRows = extractOwnedItemsFromSnapshot(snapshot, {
      includeZeroBalance: params.includeZeroBalance ?? false,
    })

    const matchedUsers = matchUsersToOwnedItems(params.users, ownershipRows)
    const matchedUserIds = new Set(matchedUsers.map((item) => item.userId))

    return {
      cachedAt: snapshot.cachedAt,
      matchedUsers,
      resolverId: params.resolverId,
      snapshotType: snapshot.type,
      totalItems: snapshot.total,
      totalOwnershipRows: ownershipRows.length,
      unmatchedUserIds: params.users.map((user) => user.userId).filter((userId) => !matchedUserIds.has(userId)),
    }
  }
}

export function extractOwnedItemsFromSnapshot(
  snapshot: CachedResult,
  options: { includeZeroBalance?: boolean } = {},
): PubkeyCacheOwnedItem[] {
  const includeZeroBalance = options.includeZeroBalance ?? false

  if (snapshot.type === ResolverType['helius-collection-assets']) {
    return (snapshot.items as DAS.GetAssetResponse[])
      .map((asset) => ({
        account: asset.id,
        amount: '1',
        owner: normalizePubkey(asset.ownership?.owner),
      }))
      .filter((item) => item.owner.length > 0)
  }

  if (snapshot.type === ResolverType['helius-token-accounts']) {
    return (snapshot.items as DAS.TokenAccounts[])
      .map((item) => ({
        account: item.address?.toString() ?? '',
        amount: item.amount?.toString() ?? '0',
        owner: normalizePubkey(item.owner),
      }))
      .filter((item) => item.owner.length > 0)
      .filter((item) => includeZeroBalance || hasPositiveBalance(item.amount))
  }

  throw new Error(`Unsupported cache snapshot type: ${snapshot.type}`)
}

export function matchUsersToOwnedItems(
  users: PubkeyCacheUserWallet[],
  ownedItems: PubkeyCacheOwnedItem[],
): PubkeyCacheUserOwnership[] {
  const ownersToItems = new Map<string, PubkeyCacheOwnedItem[]>()

  for (const item of ownedItems) {
    const existing = ownersToItems.get(item.owner)

    if (existing) {
      existing.push(item)
    } else {
      ownersToItems.set(item.owner, [item])
    }
  }

  const output: PubkeyCacheUserOwnership[] = []

  for (const user of users) {
    const matchedWallets = new Set<string>()
    const ownedItemAccounts = new Set<string>()

    for (const wallet of user.walletPubkeys) {
      const normalizedWallet = normalizePubkey(wallet)
      if (!normalizedWallet.length) {
        continue
      }

      const items = ownersToItems.get(normalizedWallet) ?? []
      if (!items.length) {
        continue
      }

      matchedWallets.add(normalizedWallet)
      for (const item of items) {
        ownedItemAccounts.add(item.account)
      }
    }

    if (!ownedItemAccounts.size) {
      continue
    }

    output.push({
      matchedWallets: [...matchedWallets].sort(),
      ownedItemAccounts: [...ownedItemAccounts].sort(),
      ownedItemCount: ownedItemAccounts.size,
      userId: user.userId,
    })
  }

  return output
}

function hasPositiveBalance(value: string): boolean {
  try {
    return BigInt(value) > 0n
  } catch {
    return false
  }
}

function normalizePubkey(value?: string | null): string {
  return (value ?? '').trim().toLowerCase()
}
