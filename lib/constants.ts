import { SEPOLIA_USDC_ASSET } from './assetRegistry'

export const DEMO_ERC20_ADDRESS = SEPOLIA_USDC_ASSET.address

// 仅供尚未迁移的签名/授权示例使用，不作为新转账页面的默认收款人。
export const DEMO_RECIPIENT_A = '0xcB29F8F0Aefc72E7Cf447328e0c4B7eDd94a2739' as const
export const DEMO_RECIPIENT_B = '0x7b2c939388f9D15b7B0c37CF5b18C17f3710b11b' as const

export const DEMO_TRANSFER_AMOUNT = BigInt(1)

// Reuses DEMO_RECIPIENT_B's address under a name that matches its role here:
// an ERC20 "spender" being granted an allowance, not a transfer recipient.
export const DEMO_SPENDER_ADDRESS = DEMO_RECIPIENT_B
