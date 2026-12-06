import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { TODAY, buildAdminApp, signedInAgent } from '../../test/adminHelpers';

/** Test text only. These are not real notices. */
const notice = (over: Record<string, unknown> = {}) => ({
  status: 'published', type: 'weather', title: { en: 'Test rain warning', ur: 'آزمائشی بارش' }, body: { en: 'Test body text.', ur: 'آزمائشی متن۔' },
  districtIds: ['vehari'], provinces: [], crops: [], urgent: true, sourceName: 'Test source', startsOn: TODAY, endsOn: '2026-10-13', ...over,
});

describe('Kisan Board: admin', () => {
  it('needs a sign-in for every notice endpoint', async () => {
    const { app } = await buildAdminApp();
    for (const [method, path] of [['get', '/api/v1/admin/notices'], ['post', '/api/v1/admin/notices'], ['put', `/api/v1/admin/notices/${'a'.repeat(24)}`], ['delete', `/api/v1/admin/notices/${'a'.repeat(24)}`]] as const) {
      expect((await request(app)[method](path).send(notice())).status, `${method} ${path}`).toBe(401);
    }
  });
  it('creates, lists, edits and deletes a notice, recording who did it', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const created = await agent.post('/api/v1/admin/notices').send(notice({ status: 'draft', sourceUrl: '' }));
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ status: 'draft', publishedAt: null, createdBy: 'owner@example.com', urgent: true });
    expect(created.body.data.sourceUrl).toBeUndefined();
    const id = created.body.data.id;
    const published = await agent.put(`/api/v1/admin/notices/${id}`).send(notice({ title: { en: 'Edited', ur: 'ترمیم' } }));
    expect(published.body.data).toMatchObject({ status: 'published', title: { en: 'Edited' } });
    expect(published.body.data.publishedAt).toBeTruthy();
    expect((await agent.get('/api/v1/admin/notices')).body.meta.total).toBe(1);
    expect((await agent.get('/api/v1/admin/notices?status=draft')).body.meta.total).toBe(0);
    expect((await agent.delete(`/api/v1/admin/notices/${id}`)).status).toBe(200);
    expect((await agent.delete(`/api/v1/admin/notices/${id}`)).status).toBe(404);
    expect((await agent.put(`/api/v1/admin/notices/${id}`).send(notice())).status).toBe(404);
  });
  it('keeps the first publish time when a notice is edited or unpublished and published again', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const first = (await agent.post('/api/v1/admin/notices').send(notice())).body.data;
    await agent.put(`/api/v1/admin/notices/${first.id}`).send(notice({ status: 'draft' }));
    const again = (await agent.put(`/api/v1/admin/notices/${first.id}`).send(notice())).body.data;
    expect(again.publishedAt).toBe(first.publishedAt);
  });
  it('explains every problem with a notice', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const res = await agent.post('/api/v1/admin/notices').send(
      notice({ type: 'rumour', title: { en: '', ur: 'x' }, districtIds: ['atlantis'], provinces: ['mars'], sourceName: ' ', sourceUrl: 'ftp://x', startsOn: '2026-10-12', endsOn: '2026-10-11', link: 'casino' }),
    );
    expect(res.status).toBe(400);
    const paths = res.body.error.details.map((d: { path: string }) => d.path);
    expect(paths).toEqual(expect.arrayContaining(['type', 'title.en', 'districtIds.0', 'provinces.0', 'sourceName', 'sourceUrl', 'link']));
  });
  it('checks dates and needs an official link for government schemes', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const backwards = await agent.post('/api/v1/admin/notices').send(notice({ startsOn: '2026-10-12', endsOn: '2026-10-11' }));
    expect(backwards.body.error.details).toEqual([{ path: 'endsOn', message: 'The last day must be on or after the first day' }]);
    const tooLong = await agent.post('/api/v1/admin/notices').send(notice({ endsOn: '2027-12-31' }));
    expect(tooLong.body.error.details[0].path).toBe('endsOn');
    const scheme = await agent.post('/api/v1/admin/notices').send(notice({ type: 'scheme' }));
    expect(scheme.body.error.details).toEqual([{ path: 'sourceUrl', message: 'Government scheme notices need a link to the official page' }]);
    expect((await agent.post('/api/v1/admin/notices').send(notice({ type: 'scheme', sourceUrl: 'https://example.gov.pk/scheme' }))).status).toBe(201);
  });
  it('refuses notice changes from another website', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    expect((await agent.post('/api/v1/admin/notices').set('Origin', 'https://evil.example').send(notice())).status).toBe(403);
  });
});

describe('Kisan Board: what farmers get', () => {
  it('serves only published notices that have not ended, without admin details', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.post('/api/v1/admin/notices').send(notice({ title: { en: 'Live', ur: 'لائیو' } }));
    await agent.post('/api/v1/admin/notices').send(notice({ status: 'draft', title: { en: 'Draft', ur: 'مسودہ' } }));
    await agent.post('/api/v1/admin/notices').send(notice({ title: { en: 'Ended', ur: 'ختم' }, startsOn: '2026-10-01', endsOn: '2026-10-10' }));
    await agent.post('/api/v1/admin/notices').send(notice({ title: { en: 'Tomorrow', ur: 'کل' }, startsOn: '2026-10-12', endsOn: '2026-10-14' }));
    const res = await request(app).get('/api/v1/notices');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('public, max-age=300');
    expect(res.body.data.map((n: { title: { en: string } }) => n.title.en).sort()).toEqual(['Live', 'Tomorrow']); // the phone hides "Tomorrow" until it starts
    const live = res.body.data.find((n: { title: { en: string } }) => n.title.en === 'Live');
    expect(live).toMatchObject({ type: 'weather', districtIds: ['vehari'], urgent: true, sourceName: 'Test source' });
    for (const hidden of ['status', 'createdBy', 'updatedBy', 'createdAt']) expect(live[hidden], hidden).toBeUndefined();
    expect(live.publishedAt).toBeTruthy();
  });
  it('works without the admin dashboard and is readable from the farmer app', async () => {
    const { app } = await buildAdminApp({ withAdmin: false });
    const res = await request(app).get('/api/v1/notices').set('Origin', 'https://farmer.example');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
    expect(res.headers['access-control-allow-origin']).toBe('https://farmer.example');
  });
});
