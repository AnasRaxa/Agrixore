import { useLiveQuery } from 'dexie-react-hooks';
import type { FarmerAccountDto, SessionDto, SignInInput, SignUpInput } from '@agrixore/shared';
import { accountRepo } from '../../db/market';
import { marketCall, sellerCall } from './api';

/** The marketplace account signed in on this phone. `ready` is false while it is being read. */
export function useAccount() {
  const r = useLiveQuery(async () => ({ rec: await accountRepo.get() }), []);
  return { ready: r !== undefined, account: r?.rec?.account ?? null };
}

export async function signIn(input: SignInInput): Promise<FarmerAccountDto> {
  const s = await marketCall<SessionDto>('POST', '/auth/signin', { body: input });
  await accountRepo.save(s.token, s.account);
  return s.account;
}

export async function signUp(input: SignUpInput): Promise<FarmerAccountDto> {
  const s = await marketCall<SessionDto>('POST', '/auth/signup', { body: input });
  await accountRepo.save(s.token, s.account);
  return s.account;
}

/** Signing out only forgets the sign-in on this phone. */
export const signOut = () => accountRepo.clear();

export async function updateProfile(input: { name: string; districtId: string }): Promise<void> {
  await accountRepo.updateAccount(await sellerCall<FarmerAccountDto>('PUT', '/me', input));
}

export async function deleteAccount(password: string): Promise<void> {
  await sellerCall('DELETE', '/me', { password });
  await accountRepo.clear();
}
