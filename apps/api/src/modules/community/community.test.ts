import type { Express } from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { COMMUNITY_LIMITS } from '@agrixore/shared';
import { NOW, buildAdminApp, signedInAgent } from '../../test/adminHelpers';
import { fakeJpeg } from '../../test/jpeg';
import { InMemoryMarketRepo } from '../market/inMemoryRepo';
import { InMemoryCommunityRepo } from './inMemoryRepo';
import { CommunityService } from './service';

const photo = (opts?: Parameters<typeof fakeJpeg>[0]) => fakeJpeg(opts).toString('base64');
/** Test text only. Not a real post. */
const post = (over: Record<string, unknown> = {}) => ({ text: 'Test post about my field.', topic: 'field', cropId: 'wheat', districtId: 'vehari', ...over });
const C = '/api/v1/community';
const M = '/api/v1/market';

async function signUp(app: Express, phone = '0300 1234567', name = 'Test Farmer') {
  const res = await request(app).post(`${M}/auth/signup`).send({ phone, password: 'test-password-1', name, districtId: 'vehari' });
  if (res.status !== 201) throw new Error(`sign-up failed: ${res.status} ${JSON.stringify(res.body)}`);
  return { id: res.body.data.account.id as string, auth: { Authorization: `Bearer ${res.body.data.token}` } };
}
async function share(app: Express, auth: Record<string, string>, over: Record<string, unknown> = {}, photos: string[] = []) {
  const res = await request(app).post(`${C}/posts`).set(auth).send({ post: post(over), photos });
  if (res.status !== 201) throw new Error(`post failed: ${res.status} ${JSON.stringify(res.body)}`);
  return res.body.data.id as string;
}

describe('community: posting and reading', () => {
  it('shows a new post in the feed at once, newest first, with the author name and no phone number', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const first = await share(app, auth, { text: 'First test post.' });
    const second = await share(app, auth, { text: 'Second test post.', topic: 'question', cropId: '' }, [photo()]);
    const feed = await request(app).get(`${C}/posts`);
    expect(feed.status).toBe(200);
    expect(feed.body.data.map((p: { id: string }) => p.id)).toEqual([second, first]);
    expect(feed.body.data[0]).toMatchObject({ authorName: 'Test Farmer', topic: 'question', likes: 0, comments: 0, districtId: 'vehari' });
    expect(feed.body.data[0].cropId).toBeUndefined();
    expect(feed.body.data[0].photoIds).toHaveLength(1);
    expect(JSON.stringify(feed.body)).not.toContain('923001234567');
  });

  it('needs a sign-in to post, like, comment or report, but not to read', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const id = await share(app, auth);
    expect((await request(app).post(`${C}/posts`).send({ post: post() })).status).toBe(401);
    expect((await request(app).put(`${C}/posts/${id}/like`).send({ liked: true })).status).toBe(401);
    expect((await request(app).post(`${C}/posts/${id}/comments`).send({ text: 'hi' })).status).toBe(401);
    expect((await request(app).post(`${C}/posts/${id}/report`).send({ reason: 'spam' })).status).toBe(401);
    expect((await request(app).get(`${C}/my/posts`)).status).toBe(401);
    expect((await request(app).get(`${C}/posts/${id}`)).status).toBe(200);
    const admin = await signedInAgent(app);
    expect((await admin.post(`${C}/posts`).send({ post: post() })).status).toBe(401);
  });

  it('refuses empty or bad posts with field messages', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const res = await request(app).post(`${C}/posts`).set(auth).send({ post: { text: ' ', topic: 'gossip', districtId: 'atlantis' } });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['post.districtId', 'post.text', 'post.topic']);
    const tooMany = await request(app).post(`${C}/posts`).set(auth).send({ post: post(), photos: [photo(), photo(), photo(), photo()] });
    expect(tooMany.status).toBe(400);
    const notJpeg = await request(app).post(`${C}/posts`).set(auth).send({ post: post(), photos: [Buffer.from('not a picture').toString('base64')] });
    expect(notJpeg.status).toBe(400);
  });

  it('removes EXIF and GPS from photos before storing them', async () => {
    const { app } = await buildAdminApp();
    const { auth } = await signUp(app);
    const id = await share(app, auth, {}, [photo({ exif: true })]);
    const photoId = (await request(app).get(`${C}/posts/${id}`)).body.data.photoIds[0];
    const img = await request(app).get(`${M}/photos/${photoId}`).buffer(true);
    expect(img.status).toBe(200);
    expect(img.body.toString('latin1')).not.toContain('GPS');
  });
});

describe('community: likes and comments', () => {
  it('counts one like per farmer and tells each farmer whether they liked it', async () => {
    const { app } = await buildAdminApp();
    const a = await signUp(app);
    const b = await signUp(app, '0311 1234567', 'Second Farmer');
    const id = await share(app, a.auth);
    expect((await request(app).put(`${C}/posts/${id}/like`).set(b.auth).send({ liked: true })).body.data).toEqual({ likes: 1, likedByMe: true });
    expect((await request(app).put(`${C}/posts/${id}/like`).set(b.auth).send({ liked: true })).body.data).toEqual({ likes: 1, likedByMe: true });
    await request(app).put(`${C}/posts/${id}/like`).set(a.auth).send({ liked: true });
    expect((await request(app).get(`${C}/posts/${id}`).set(b.auth)).body.data).toMatchObject({ likes: 2, likedByMe: true });
    expect((await request(app).get(`${C}/posts/${id}`)).body.data.likedByMe).toBe(false);
    expect((await request(app).put(`${C}/posts/${id}/like`).set(b.auth).send({ liked: false })).body.data).toEqual({ likes: 1, likedByMe: false });
  });

  it('adds comments oldest first, counts them in the feed, and lets the writer or the post author delete one', async () => {
    const { app } = await buildAdminApp();
    const a = await signUp(app);
    const b = await signUp(app, '0311 1234567', 'Second Farmer');
    const c = await signUp(app, '0322 1234567', 'Third Farmer');
    const id = await share(app, a.auth);
    const c1 = (await request(app).post(`${C}/posts/${id}/comments`).set(b.auth).send({ text: ' First test comment ' })).body.data;
    expect(c1).toMatchObject({ authorName: 'Second Farmer', text: 'First test comment' });
    const c2 = (await request(app).post(`${C}/posts/${id}/comments`).set(c.auth).send({ text: 'Second test comment' })).body.data;
    expect((await request(app).get(`${C}/posts`)).body.data[0].comments).toBe(2);
    expect((await request(app).get(`${C}/posts/${id}`)).body.data.commentList.map((x: { id: string }) => x.id)).toEqual([c1.id, c2.id]);
    // Someone else may not delete it; the writer and the post's author may.
    expect((await request(app).delete(`${C}/posts/${id}/comments/${c1.id}`).set(c.auth)).status).toBe(409);
    expect((await request(app).delete(`${C}/posts/${id}/comments/${c1.id}`).set(b.auth)).status).toBe(200);
    expect((await request(app).delete(`${C}/posts/${id}/comments/${c2.id}`).set(a.auth)).status).toBe(200);
    expect((await request(app).get(`${C}/posts/${id}`)).body.data.commentList).toEqual([]);
    expect((await request(app).post(`${C}/posts/${id}/comments`).set(b.auth).send({ text: 'x'.repeat(COMMUNITY_LIMITS.comment + 1) })).status).toBe(400);
  });
});

describe('community: own posts, reports and moderation', () => {
  it('lists and deletes only the farmer’s own posts, with their photos', async () => {
    const { app, market } = await buildAdminApp();
    const a = await signUp(app);
    const b = await signUp(app, '0311 1234567', 'Second Farmer');
    const id = await share(app, a.auth, {}, [photo()]);
    await share(app, b.auth);
    const photoId = (await request(app).get(`${C}/posts/${id}`)).body.data.photoIds[0];
    expect((await request(app).get(`${C}/my/posts`).set(a.auth)).body.data.map((p: { id: string }) => p.id)).toEqual([id]);
    expect((await request(app).delete(`${C}/posts/${id}`).set(b.auth)).status).toBe(404);
    expect((await request(app).delete(`${C}/posts/${id}`).set(a.auth)).status).toBe(200);
    expect((await request(app).get(`${C}/posts/${id}`)).status).toBe(404);
    expect(await market.photo(photoId)).toBeNull();
  });

  it('hides a post after three reports from different farmers, and the admin can show it again', async () => {
    const { app } = await buildAdminApp();
    const a = await signUp(app);
    const id = await share(app, a.auth);
    expect((await request(app).post(`${C}/posts/${id}/report`).set(a.auth).send({ reason: 'spam' })).status).toBe(409);
    const reporters = [await signUp(app, '0311 1234567', 'R One'), await signUp(app, '0322 1234567', 'R Two'), await signUp(app, '0333 1234567', 'R Three')];
    await request(app).post(`${C}/posts/${id}/report`).set(reporters[0]?.auth ?? {}).send({ reason: 'spam' });
    await request(app).post(`${C}/posts/${id}/report`).set(reporters[0]?.auth ?? {}).send({ reason: 'spam' }); // counted once
    await request(app).post(`${C}/posts/${id}/report`).set(reporters[1]?.auth ?? {}).send({ reason: 'offensive' });
    expect((await request(app).get(`${C}/posts`)).body.data).toHaveLength(1);
    await request(app).post(`${C}/posts/${id}/report`).set(reporters[2]?.auth ?? {}).send({ reason: 'wrong_info' });
    expect((await request(app).get(`${C}/posts`)).body.data).toHaveLength(0);
    expect((await request(app).get(`${C}/posts/${id}`)).status).toBe(404);

    const admin = await signedInAgent(app);
    const reported = (await admin.get('/api/v1/admin/community/posts?view=reported')).body.data;
    expect(reported).toHaveLength(1);
    expect(reported[0]).toMatchObject({ id, hidden: true, authorPhone: '+923001234567' });
    expect(reported[0].reports.map((r: { reason: string }) => r.reason)).toEqual(['spam', 'offensive', 'wrong_info']);
    expect((await admin.get('/api/v1/admin/community/posts?view=hidden')).body.data).toHaveLength(1);
    expect((await admin.post(`/api/v1/admin/community/posts/${id}/hide`).send({ hidden: false })).status).toBe(200);
    expect((await request(app).get(`${C}/posts`)).body.data).toHaveLength(1);
    expect((await admin.get('/api/v1/admin/community/posts?view=reported')).body.data).toHaveLength(0);
    expect((await admin.delete(`/api/v1/admin/community/posts/${id}`)).status).toBe(200);
    expect((await admin.get('/api/v1/admin/community/posts?view=all')).body.data).toHaveLength(0);
    expect((await request(app).get('/api/v1/admin/community/posts')).status).toBe(401);
  });

  it('hides posts of blocked farmers and removes everything a farmer wrote when they delete their account', async () => {
    const { app } = await buildAdminApp();
    const a = await signUp(app);
    const b = await signUp(app, '0311 1234567', 'Second Farmer');
    const aPost = await share(app, a.auth);
    const bPost = await share(app, b.auth);
    await request(app).post(`${C}/posts/${bPost}/comments`).set(a.auth).send({ text: 'Test comment from A' });
    const admin = await signedInAgent(app);
    await admin.post(`/api/v1/admin/market/farmers/${a.id}/block`).send({ blocked: true });
    expect((await request(app).get(`${C}/posts`)).body.data.map((p: { id: string }) => p.id)).toEqual([bPost]);
    expect((await request(app).get(`${C}/posts/${bPost}`)).body.data.commentList).toEqual([]);
    await admin.post(`/api/v1/admin/market/farmers/${a.id}/block`).send({ blocked: false });
    const signin = await request(app).post(`${M}/auth/signin`).send({ phone: '03001234567', password: 'test-password-1' });
    const auth = { Authorization: `Bearer ${signin.body.data.token}` };
    expect((await request(app).delete(`${M}/me`).set(auth).send({ password: 'test-password-1' })).status).toBe(200);
    expect((await request(app).get(`${C}/posts/${aPost}`)).status).toBe(404);
    expect((await request(app).get(`${C}/posts/${bPost}`)).body.data.commentList).toEqual([]);
    expect((await request(app).get(`${C}/posts`)).body.data.map((p: { id: string }) => p.id)).toEqual([bPost]);
  });

  it('accepts writes from the farmer app origin only through CORS', async () => {
    const { app } = await buildAdminApp();
    const pre = await request(app).options(`${C}/posts`).set('Origin', 'https://farmer.example').set('Access-Control-Request-Method', 'POST');
    expect(pre.headers['access-control-allow-origin']).toBe('https://farmer.example');
    expect(pre.headers['access-control-allow-methods']).toContain('POST');
    const other = await request(app).options(`${C}/posts`).set('Origin', 'https://evil.example').set('Access-Control-Request-Method', 'POST');
    expect(other.headers['access-control-allow-origin']).toBeUndefined();
  });
});

describe('community service: daily limit', () => {
  it(`allows ${COMMUNITY_LIMITS.postsPerDay} posts in 24 hours`, async () => {
    const clock = { now: NOW };
    const farmers = new InMemoryMarketRepo();
    const f = await farmers.createFarmer({ phone: '+923001234567', name: 'Test Farmer', districtId: 'vehari', passwordHash: 'x', blocked: false, sessionVersion: 0, createdAt: NOW, lastLoginAt: null });
    if (!f) throw new Error('no farmer');
    const service = new CommunityService(new InMemoryCommunityRepo(), farmers, { now: () => clock.now });
    const input = { text: 'Test post', topic: 'tip' as const, districtId: 'vehari' };
    for (let i = 0; i < COMMUNITY_LIMITS.postsPerDay; i++) await service.create(f, input, []);
    await expect(service.create(f, input, [])).rejects.toMatchObject({ status: 429 });
    clock.now = new Date(NOW.getTime() + 86_400_001);
    await expect(service.create(f, input, [])).resolves.toMatchObject({ text: 'Test post' });
  });
});
