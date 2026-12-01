// Crypto donation wallets. Paste ONLY public receiving addresses here (never a seed phrase or private key).
// A wallet with an empty address is hidden everywhere; with none filled in, the "Donate crypto" buttons don't show.
// Each address is checked against its chain's format, so a wrong paste is hidden instead of shown.

export interface CryptoWallet {
  id: 'btc' | 'ln' | 'eth' | 'sol';
  name: string;
  /** short label on the tab */
  tab: string;
  /** what to send and on which network (shown as a warning under the QR code) */
  note: string;
  address: string;
  /** payment URI encoded in the QR code so wallet apps open pre-filled */
  uri: (address: string) => string;
  valid: RegExp;
}

export const CRYPTO_WALLETS: CryptoWallet[] = [
  {
    id: 'btc',
    name: 'Bitcoin',
    tab: 'BTC',
    note: 'Send only Bitcoin (BTC) on the Bitcoin network.',
    address: '',
    uri: (a) => `bitcoin:${a}`,
    valid: /^(bc1[02-9ac-hj-np-z]{11,71}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/,
  },
  {
    id: 'ln',
    name: 'Lightning',
    tab: '⚡ Lightning',
    note: 'Bitcoin over Lightning: fast, near-free tips. Use any Lightning wallet.',
    address: '',
    uri: (a) => `lightning:${a}`,
    valid: /^[a-z0-9._-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}$/i,
  },
  {
    id: 'eth',
    name: 'Ethereum & USDC (EVM)',
    tab: 'ETH / USDC',
    note: 'Send ETH or USDC on Ethereum, Base or Polygon. Other networks may be lost.',
    address: '',
    uri: (a) => `ethereum:${a}`,
    valid: /^0x[0-9a-fA-F]{40}$/,
  },
  {
    id: 'sol',
    name: 'Solana',
    tab: 'SOL',
    note: 'Send SOL (or USDC on Solana) on the Solana network only.',
    address: '',
    uri: (a) => `solana:${a}`,
    valid: /^[1-9A-HJ-NP-Za-km-z]{32,44}$/,
  },
];

/** Wallets with a correctly formatted address, in display order. */
export function activeWallets(): CryptoWallet[] {
  return CRYPTO_WALLETS.filter((w) => w.address.trim() && w.valid.test(w.address.trim()));
}
