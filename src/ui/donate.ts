// "Donate crypto" button + modal: one tab per wallet with a QR code (drawn locally by uqr), the address and a copy button.
import { renderSVG } from 'uqr';
import { activeWallets, type CryptoWallet } from '../data/donate';
import { h, openModal, segmented, toast } from './menu-common';
import './donate.css';

const COIN_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" class="icon"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 7.5v9M12.5 7.5v1.5M12.5 15v1.5M9 9h4.2a2 2 0 0 1 0 4H9m0 0h4.6a2 2 0 0 1 0 4H9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>';

export const hasCrypto = (): boolean => activeWallets().length > 0;

function walletPanel(w: CryptoWallet): HTMLElement {
  const address = w.address.trim();
  const qr = h('div', { class: 'dn-qr', role: 'img', 'aria-label': `QR code for the ${w.name} address` });
  // uqr builds the SVG from our own constant address: no user input reaches innerHTML
  qr.innerHTML = renderSVG(w.uri(address), { border: 2, ecc: 'M', pixelSize: 6, whiteColor: '#ffffff', blackColor: '#0e1222' });
  const copy = h('button', { type: 'button', class: 'btn btn-primary btn-sm dn-copy' }, 'Copy address');
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(address);
      toast(`${w.name} address copied`, 'good');
    } catch {
      toast('Copy failed: select the address and copy it by hand.', 'bad');
    }
  });
  return h(
    'div',
    { class: 'dn-panel' },
    qr,
    h('p', { class: 'dn-label label' }, w.name),
    h('code', { class: 'dn-addr', tabindex: '0' }, address),
    copy,
    h('p', { class: 'dn-note' }, w.note),
  );
}

export function openCryptoDonate(): void {
  const wallets = activeWallets();
  if (!wallets.length) return;
  const slot = h('div', { class: 'dn-slot' }, walletPanel(wallets[0]));
  const body = h(
    'div',
    { class: 'dn-body' },
    h('p', { class: 'dn-lead' }, 'Pokémon Apex Arena is free. Crypto tips help pay for the servers and never unlock anything in the game.'),
    wallets.length > 1
      ? segmented<string>(
          'Coin',
          wallets.map((w) => ({ value: w.id, label: w.tab })),
          wallets[0].id,
          (id) => slot.replaceChildren(walletPanel(wallets.find((w) => w.id === id) ?? wallets[0])),
          'seg-wide dn-tabs',
        )
      : null,
    slot,
    h('p', { class: 'dn-fine muted small' }, 'Blockchain transactions are public and can’t be refunded. Double-check the network before you send.'),
  );
  openModal('Donate crypto', body, { cls: 'dn-modal' });
}

/** The "Donate crypto" button, or null when no wallet is set up. */
export function cryptoButton(cls = 'btn btn-sm'): HTMLElement | null {
  if (!hasCrypto()) return null;
  const b = h('button', { type: 'button', class: `${cls} dn-btn`, title: 'Donate with Bitcoin, Ethereum, USDC or Solana' }, 'Donate crypto');
  b.insertAdjacentHTML('afterbegin', COIN_SVG);
  b.addEventListener('click', () => openCryptoDonate());
  return b;
}
