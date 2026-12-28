import { CloudSun, House, ScanLine, ShoppingBasket, Store, UsersRound } from 'lucide-react';

export const NAV_ITEMS = [
  { to: '/', key: 'home', Icon: House, end: true },
  { to: '/scan', key: 'scan', Icon: ScanLine, end: false },
  { to: '/weather', key: 'weather', Icon: CloudSun, end: false },
  { to: '/mandi', key: 'mandi', Icon: Store, end: false },
  { to: '/market', key: 'market', Icon: ShoppingBasket, end: false },
] as const;

/** Shown in the laptop sidebar after NAV_ITEMS. On phones they are reached from the Home screen. */
export const MORE_NAV_ITEMS = [{ to: '/community', key: 'community', Icon: UsersRound, end: false }] as const;
