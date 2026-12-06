import type { Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { NOW, buildAdminApp, signedInAgent } from '../../test/adminHelpers';
import { fakeJpeg } from '../../test/jpeg';

const photo = (opts?: Parameters<typeof fakeJpeg>[0]) => fakeJpeg(opts).toString('base64');
/** Test text only. These are not real ads. */
const ad = (over: Record<string, unknown> = {}) => ({
  category: 'machinery', kind: 'rent', title: 'Test tractor for rent', description: 'Test description.', price: 5000, priceUnit: 'day',
  negotiable: true, districtId: 'vehari', place: 'Test village', whatsapp: true, ...over,
});
const M = '/api/v1/market';

async function signUp(app: Express, phone = '0300 1234567', name = 'Test Farmer') {
  const res = await request(app).post(`${M}/auth/signup`).send({ phone, password: 'test-password-1', name, districtId: 'vehari' });
  if (res.status !== 201) throw new Error(`sign-up failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { token: res.body.data.token as string, id: res.body.data.account.id as string, auth: { Authorization: `Bearer ${res.body.data.token}` } };
}
async function postAd(app: Express, auth: Record<string, string>, over: Record<string, unknown> = {}, photos = [photo()]) {
  return request(app).post(`${M}/my/ads`).set(auth).send({ ad: ad(over), photos });
}
async function liveAd(app: Express, auth: Record<string, string>, over: Record<string, unknown> = {}) {
  const id = (await postAd(app, auth, over)).body.data.id as string;
  const admin = await signedInAgent(app);
  expect((await admin.post(`/api/v1/admin/market/ads/${id}/approve`)).status).toBe(200);
  return { id, admin };
}

describe('marketplace: accounts', () => {
  it('signs up with a phone number in any usual form and signs in', async () => {
    const { app } = await buildAdminApp();
    const res = await request(app).post(`${M}/auth/signup`).send({ phone: '0300-1234567', password: 'test-password-1', name: '  Test Farmer ', districtId: 'vehari' });
    expect(res.status).toBe(201);
    expect(res.body.data.account).toMatchObject({ phone: '+923001234567', name: 'Test Farmer', districtId: 'vehari' });
    expect(res.body.data.account.passwordHash).toBeUndefined();
    const again = await request(app).post(`${M}/auth/signup`).send({ phone: '+92 300 1234567', password: 'other-password', name: 'X Y', districtId: 'multan' });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('PHONE_TAKEN');
    const signin = await request(app).post(`${M}/auth/signin`).send({ phone: '923001234567', password: 'test-password-1' });
    expect(signin.status).toBe(200);
    const me = await request(app).get(`${M}/me`).set('Authorization', `Bearer ${signin.body.data.token}`);
    expect(me.body.data.name).toBe('Test Farmer');
  });
  it('gives the same answer for an unknown number and a wrong password', async () => {
    const { app } = await buildAdminApp();
    await signUp(app);
    const wrong = await request(app).post(`${M}/auth/signin`).send({ phone: '03001234567', password: 'nope-nope-nope' });
    const unknown = await request(app).post(`${M}/auth/signin`).send({ phone: '03119999999', password: 'nope-nope-nope' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error).toEqual(unknown.body.error);
  });
  it('refuses bad sign-up details with field messages', async () => {
    const { app } = await buildAdminApp();
    const res = await request(app).post(`${M}/auth/signup`).send({ phone: '042 1234567', password: 'short', name: '', districtId: 'atlantis' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['districtId', 'name', 'password', 'phone']);
  });
  it('needs a valid token for account and seller endpoints, and never accepts an admin cookie instead', async () => {
    const { app } = await buildAdminApp();
    for (const [method, path] of [['get', '/me'], ['get', '/my/ads'], ['post', '/my/ads'], ['delete', '/me']] as const) {
      expect((await request(app)[method](`${M}${path}`)).status, path).toBe(401);
      expect((await request(app)[method](`${M}${path}`).set('Authorization', 'Bearer not-a-token')).status, path).toBe(401);
    }
    const admin = await signedInAgent(app);
    expect((await admin.get(`${M}/me`)).status).toBe(401);
  });
  it('updates the profile and deletes the account with its ads and photos', async () => {
    const { app, market } = await buildAdminApp();
    const { auth } = await signUp(app);
    expect((await request(app).put(`${M}/me`).set(auth).send({ name: 'New Name', districtId: 'multan' })).body.data).toMatchObject({ name: 'New Name', districtId: 'multan' });
    const { id } = await liveAd(app, auth);
    const photoId = (await request(app).get(`${M}/ads/${id}`)).body.data.photoIds[0];
    expect((await request(app).delete(`${M}/me`).set(auth).send({ password: 'wrong-password' })).status).toBe(401);
    expect((await request(app).delete(`${M}/me`).set(auth).send({ password: 'test-password-1' })).status).toBe(200);
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(0);
    expect(await market.photo(photoId)).toBeNull();
    expect((await request(app).get(`${M}/me`).set(auth)).status).toBe(401);
  });
});

describe('marketplace: posting and approval', () => {
  it('keeps a new ad hidden until the admin approves it, then shows it without the phone number', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const created = await postAd(app, auth);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ status: 'pending', postedAt: null, title: 'Test tractor for rent', place: 'Test village' });
    const id = created.body.data.id;
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(0);
    expect((await request(app).get(`${M}/ads/${id}`)).status).toBe(404);
    expect((await request(app).get(`${M}/ads/${id}/contact`)).status).toBe(404);

    const admin = await signedInAgent(app);
    const queue = (await admin.get('/api/v1/admin/market/ads?view=pending')).body.data;
    expect(queue).toHaveLength(1);
    expect(queue[0]).toMatchObject({ sellerName: 'Test Farmer', sellerPhone: '+923001234567' });
    await admin.post(`/api/v1/admin/market/ads/${id}/approve`);

    const list = await request(app).get(`${M}/ads`);
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({ id, sellerName: 'Test Farmer', postedAt: NOW.toISOString() });
    expect(JSON.stringify(list.body)).not.toContain('923001234567');
    expect(list.headers['cache-control']).toContain('max-age=60');
    const contact = await request(app).get(`${M}/ads/${id}/contact`);
    expect(contact.body.data).toEqual({ phone: '+923001234567', whatsapp: true });
    expect(contact.headers['cache-control']).toBe('no-store');
  });
  it('strips photo metadata, serves photos for caching, and refuses files that are not JPEG photos', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const { id } = await liveAd(app, auth);
    const photoId = (await request(app).get(`${M}/ads/${id}`)).body.data.photoIds[0];
    const img = await request(app).get(`${M}/photos/${photoId}`).buffer(true);
    expect(img.status).toBe(200);
    expect(img.headers['content-type']).toBe('image/jpeg');
    expect(img.headers['cache-control']).toContain('immutable');
    expect(img.headers['cross-origin-resource-policy']).toBe('cross-origin');
    expect(Buffer.from(img.body).toString('latin1')).not.toContain('GPS');
    expect((await request(app).get(`${M}/photos/${'0'.repeat(32)}`)).status).toBe(404);

    const png = await postAd(app, auth, {}, [Buffer.from('\x89PNG\r\n\x1a\nxxxxxxxx', 'latin1').toString('base64')]);
    expect(png.status).toBe(400);
    expect(png.body.error.details[0].path).toBe('photos.0');
    const huge = await postAd(app, auth, {}, [photo({ width: 5000, height: 4000 })]);
    expect(huge.body.error.details[0].message).toMatch(/too large/);
    expect((await postAd(app, auth, {}, [])).status).toBe(400);
    expect((await postAd(app, auth, {}, [photo(), photo(), photo(), photo()])).status).toBe(400);
  });
  it('checks the ad: price unit must fit sale or rent, the district must be known', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const res = await postAd(app, auth, { kind: 'sale', priceUnit: 'day', districtId: 'nowhere', price: 0 });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['ad.districtId', 'ad.price']);
    const unit = await postAd(app, auth, { kind: 'sale', priceUnit: 'day' });
    expect(unit.body.error.details[0].path).toBe('ad.priceUnit');
    expect((await postAd(app, auth, { category: 'pesticides' })).status).toBe(400);
  });
  it('limits how many ads a farmer can have open at once', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    for (let i = 0; i < 10; i++) expect((await postAd(app, auth)).status).toBe(201);
    const extra = await postAd(app, auth);
    expect(extra.status).toBe(409);
    expect(extra.body.error.code).toBe('TOO_MANY_ADS');
  });
  it('sends an edited ad back for approval, keeps chosen photos and deletes the others', async () => {
    const { app, market } = await buildAdminApp();
    const { auth } = await signUp(app);
    const created = (await postAd(app, auth, {}, [photo(), photo()])).body.data;
    const admin = await signedInAgent(app);
    await admin.post(`/api/v1/admin/market/ads/${created.id}/approve`);
    const [keep, drop] = created.photoIds;
    const edited = await request(app).put(`${M}/my/ads/${created.id}`).set(auth).send({ ad: ad({ title: 'Edited title', place: '' }), keepPhotoIds: [keep], newPhotos: [photo()] });
    expect(edited.status).toBe(200);
    expect(edited.body.data).toMatchObject({ status: 'pending', title: 'Edited title' });
    expect(edited.body.data.place).toBeUndefined();
    expect(edited.body.data.photoIds).toHaveLength(2);
    expect(edited.body.data.photoIds[0]).toBe(keep);
    expect(await market.photo(drop)).toBeNull();
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(0);
    const foreign = await request(app).put(`${M}/my/ads/${created.id}`).set(auth).send({ ad: ad(), keepPhotoIds: ['f'.repeat(32)] });
    expect(foreign.status).toBe(400);
  });
  it('lets only the seller change their ad', async () => {
    const { app } = await buildAdminApp();
    const a = await signUp(app);
    const b = await signUp(app, '03111234567', 'Other Farmer');
    const id = (await postAd(app, a.auth)).body.data.id;
    expect((await request(app).put(`${M}/my/ads/${id}`).set(b.auth).send({ ad: ad(), newPhotos: [photo()] })).status).toBe(404);
    expect((await request(app).delete(`${M}/my/ads/${id}`).set(b.auth)).status).toBe(404);
    expect((await request(app).post(`${M}/my/ads/${id}/close`).set(b.auth)).status).toBe(404);
    expect((await request(app).get(`${M}/my/ads`).set(b.auth)).body.data).toHaveLength(0);
  });
  it('rejects with a reason the seller can read', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const id = (await postAd(app, auth)).body.data.id;
    const admin = await signedInAgent(app);
    expect((await admin.post(`/api/v1/admin/market/ads/${id}/reject`).send({ reason: '' })).status).toBe(400);
    await admin.post(`/api/v1/admin/market/ads/${id}/reject`).send({ reason: 'Please add a clear photo of the item.' });
    const mine = (await request(app).get(`${M}/my/ads`).set(auth)).body.data[0];
    expect(mine).toMatchObject({ status: 'rejected', rejectReason: 'Please add a clear photo of the item.' });
    expect((await request(app).post(`${M}/my/ads/${id}/renew`).set(auth)).status).toBe(409);
  });
});

describe('marketplace: expiry, closing and renewing', () => {
  it('hides an ad after 30 days, and the seller can renew or close it', async () => {
    const { app, clock } = await buildAdminApp();
    const { auth } = await signUp(app);
    const { id } = await liveAd(app, auth);
    clock.now = new Date(NOW.getTime() + 31 * 86_400_000);
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(0);
    expect((await request(app).get(`${M}/my/ads`).set(auth)).body.data[0].status).toBe('expired');
    const renewed = await request(app).post(`${M}/my/ads/${id}/renew`).set(auth);
    expect(renewed.body.data.status).toBe('live');
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(1);
    expect((await request(app).post(`${M}/my/ads/${id}/close`).set(auth)).body.data.status).toBe('closed');
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(0);
    expect((await request(app).post(`${M}/my/ads/${id}/renew`).set(auth)).body.data.status).toBe('live');
  });
});

describe('marketplace: reports and blocking', () => {
  it('hides an ad after three reports from different farmers until the admin keeps it', async () => {
    const { app } = await buildAdminApp();
    const seller = await signUp(app);
    const { id, admin } = await liveAd(app, seller.auth);
    expect((await request(app).post(`${M}/ads/${id}/report`).send({ reason: 'scam' })).status).toBe(401);
    expect((await request(app).post(`${M}/ads/${id}/report`).set(seller.auth).send({ reason: 'scam' })).status).toBe(409);
    const r1 = await signUp(app, '03110000001', 'Reporter One');
    await request(app).post(`${M}/ads/${id}/report`).set(r1.auth).send({ reason: 'scam', note: 'Asked for money first' });
    await request(app).post(`${M}/ads/${id}/report`).set(r1.auth).send({ reason: 'scam' }); // the same farmer again: not counted
    const r2 = await signUp(app, '03110000002', 'Reporter Two');
    await request(app).post(`${M}/ads/${id}/report`).set(r2.auth).send({ reason: 'wrong_info' });
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(1);
    const r3 = await signUp(app, '03110000003', 'Reporter Three');
    expect((await request(app).post(`${M}/ads/${id}/report`).set(r3.auth).send({ reason: 'not_allowed' })).status).toBe(200);
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(0);
    expect((await request(app).get(`${M}/my/ads`).set(seller.auth)).body.data[0]).toMatchObject({ status: 'live', hiddenForReview: true });
    const reported = (await admin.get('/api/v1/admin/market/ads?view=reported')).body.data;
    expect(reported[0].reports).toHaveLength(3);
    expect(reported[0].reports[0]).toMatchObject({ reason: 'scam', note: 'Asked for money first' });
    expect(JSON.stringify(reported)).not.toContain(r1.id); // the dashboard does not say who reported
    await admin.post(`/api/v1/admin/market/ads/${id}/approve`);
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(1);
    expect((await admin.get('/api/v1/admin/market/ads?view=reported')).body.data).toHaveLength(0);
  });
  it('blocking a farmer signs them out, hides their ads and stops sign-in; a reset password ends old sign-ins', async () => {
    const { app } = await buildAdminApp();
    const seller = await signUp(app);
    const { admin } = await liveAd(app, seller.auth);
    const farmers = (await admin.get('/api/v1/admin/market/farmers')).body.data;
    expect(farmers[0]).toMatchObject({ phone: '+923001234567', openAds: 1, blocked: false });
    await admin.post(`/api/v1/admin/market/farmers/${seller.id}/block`).send({ blocked: true });
    expect((await request(app).get(`${M}/me`).set(seller.auth)).status).toBe(401);
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(0);
    const signin = await request(app).post(`${M}/auth/signin`).send({ phone: '03001234567', password: 'test-password-1' });
    expect(signin.status).toBe(403);
    await admin.post(`/api/v1/admin/market/farmers/${seller.id}/block`).send({ blocked: false });
    expect((await request(app).get(`${M}/ads`)).body.data).toHaveLength(1);

    const fresh = (await request(app).post(`${M}/auth/signin`).send({ phone: '03001234567', password: 'test-password-1' })).body.data.token;
    const reset = await admin.post(`/api/v1/admin/market/farmers/${seller.id}/reset-password`);
    expect(reset.body.data.password).toMatch(/^[a-z2-9]{10}$/);
    expect((await request(app).get(`${M}/me`).set('Authorization', `Bearer ${fresh}`)).status).toBe(401);
    expect((await request(app).post(`${M}/auth/signin`).send({ phone: '03001234567', password: reset.body.data.password })).status).toBe(200);
  });
  it('admin marketplace endpoints need an admin sign-in, not a farmer token', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    expect((await request(app).get('/api/v1/admin/market/ads').set(auth)).status).toBe(401);
    expect((await request(app).get('/api/v1/admin/market/farmers').set(auth)).status).toBe(401);
  });
});

describe('marketplace: browser access', () => {
  it('lets the farmer app send ads from its own site, but nothing else gains write access', async () => {
    const { app } = await buildAdminApp();
    const pre = await request(app).options(`${M}/my/ads`).set('Origin', 'https://farmer.example').set('Access-Control-Request-Method', 'POST').set('Access-Control-Request-Headers', 'authorization,content-type');
    expect(pre.headers['access-control-allow-origin']).toBe('https://farmer.example');
    expect(pre.headers['access-control-allow-methods']).toContain('POST');
    expect(pre.headers['access-control-allow-headers']).toContain('Authorization');
    const evil = await request(app).options(`${M}/my/ads`).set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(evil.headers['access-control-allow-origin']).toBeUndefined();
    const adminPre = await request(app).options('/api/v1/admin/notices').set('Origin', 'https://farmer.example').set('Access-Control-Request-Method', 'POST');
    expect(adminPre.headers['access-control-allow-methods']).not.toContain('POST');
  });
  it('is off when the server has no JWT_SECRET', async () => {
    const { app } = await buildAdminApp({ env: { JWT_SECRET: '' }, withAdmin: false });
    expect((await request(app).get(`${M}/ads`)).status).toBe(404);
  });
});
