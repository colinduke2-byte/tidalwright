// Tidewright: the words the shared shop helper (shop-ui.js), the fish market and the bag show. Kept in one file so the wording can be
// read, approved or changed in one place. Data only.
export const SHOP_TEXT = {
  // shop-ui.js: a price you cannot pay yet, and the second press on a big purchase
  needMore: (n) => `You need ${n} more`,
  confirmBuy: (price) => `Confirm: ${price} coins`,
  confirmHint: 'Press again to confirm.',
  sellOneTitle: 'Sells the least fresh one first.',
};
