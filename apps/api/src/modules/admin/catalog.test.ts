import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { LAHORE, MULTAN, buildAdminApp, price, signedInAgent } from '../../test/adminHelpers';

const sugarcane = { name: { en: 'Sugarcane', ur: 'گنا' }, unit: 'PKR/40kg' };
const okaraMandi = { name: { en: 'Okara Grain Market', ur: 'اوکاڑہ غلہ منڈی' }, districtId: 'okara' };

describe('crops (admin)', () => {
  it('starts with the 7 default crops', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const res = await agent.get('/api/v1/admin/commodities');
    expect(res.status).toBe(200);
    expect(res.body.data.map((c: { id: string }) => c.id).sort()).toEqual(['cotton', 'maize', 'onion', 'potato', 'rice', 'tomato', 'wheat']);
    expect(res.body.data[0]).toMatchObject({ unit: 'PKR/40kg', active: true, priceCount: 0 });
  });
  it('adds a crop with an id made from its English name, once', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const res = await agent.post('/api/v1/admin/commodities').send(sugarcane);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ id: 'sugarcane', name: { en: 'Sugarcane', ur: 'گنا' }, unit: 'PKR/40kg', active: true, priceCount: 0 });
    const again = await agent.post('/api/v1/admin/commodities').send({ ...sugarcane, name: { en: '  SUGARCANE ', ur: 'گنا' } });
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('CONFLICT');
  });
  it('shows a new crop to farmers straight away', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.post('/api/v1/admin/commodities').send(sugarcane);
    const res = await request(app).get('/api/v1/mandi/commodities');
    expect(res.body.data.find((c: { id: string }) => c.id === 'sugarcane')).toEqual({ id: 'sugarcane', name: { en: 'Sugarcane', ur: 'گنا' }, unit: 'PKR/40kg' });
  });
  it('explains what is wrong with a crop', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const res = await agent.post('/api/v1/admin/commodities').send({ name: { en: '', ur: 'x'.repeat(61) }, unit: 'PKR/ton' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['name.en', 'name.ur', 'unit']);
    const urduOnly = await agent.post('/api/v1/admin/commodities').send({ ...sugarcane, name: { en: 'گنا', ur: 'گنا' } });
    expect(urduOnly.status).toBe(400);
    expect(urduOnly.body.error.details).toEqual([{ path: 'name.en', message: 'Use English letters or numbers in the English name' }]);
  });
  it('renames, changes the unit and hides a crop; hidden crops and their prices disappear for farmers', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.put('/api/v1/admin/prices').send({ prices: [price(), price({ commodityId: 'rice', min: 5800, modal: 6000, max: 6200 })] });
    const res = await agent.put('/api/v1/admin/commodities/rice').send({ name: { en: 'Rice (basmati)', ur: 'چاول باسمتی' }, unit: 'PKR/40kg', active: false });
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ id: 'rice', name: { en: 'Rice (basmati)' }, active: false, priceCount: 1 });
    expect((await request(app).get('/api/v1/mandi/commodities')).body.data.some((c: { id: string }) => c.id === 'rice')).toBe(false);
    expect((await request(app).get('/api/v1/mandi/prices/latest')).body.data.map((r: { commodityId: string }) => r.commodityId)).toEqual(['wheat']);
    expect((await request(app).get('/api/v1/mandi/prices')).body.meta.total).toBe(1);
    // Showing it again brings the price back.
    await agent.put('/api/v1/admin/commodities/rice').send({ name: { en: 'Rice', ur: 'چاول' }, unit: 'PKR/40kg', active: true });
    expect((await request(app).get('/api/v1/mandi/prices/latest')).body.data).toHaveLength(2);
    expect((await agent.put('/api/v1/admin/commodities/nope').send(sugarcane)).status).toBe(404);
    expect((await agent.put('/api/v1/admin/commodities/Bad%20Id').send(sugarcane)).status).toBe(400);
  });
  it('deletes a crop only while it has no prices', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.put('/api/v1/admin/prices').send({ prices: [price()] });
    const used = await agent.delete('/api/v1/admin/commodities/wheat');
    expect(used.status).toBe(409);
    expect(used.body.error.message).toMatch(/Hide it instead/);
    expect((await agent.delete('/api/v1/admin/commodities/onion')).status).toBe(200);
    expect((await agent.delete('/api/v1/admin/commodities/onion')).status).toBe(404);
  });
});

describe('mandis (admin)', () => {
  it('adds a mandi with an id made from its district and English name, once', async () => {
    const { app } = await buildAdminApp({ markets: false });
    const agent = await signedInAgent(app);
    expect((await agent.get('/api/v1/admin/markets')).body.data).toEqual([]);
    const res = await agent.post('/api/v1/admin/markets').send(okaraMandi);
    expect(res.status).toBe(201);
    expect(res.body.data).toEqual({ id: 'okara-grain-market', name: okaraMandi.name, districtId: 'okara', active: true, priceCount: 0 });
    expect((await agent.post('/api/v1/admin/markets').send(okaraMandi)).status).toBe(409);
    // The same name in another district is a different mandi.
    expect((await agent.post('/api/v1/admin/markets').send({ ...okaraMandi, name: { en: 'Grain Market', ur: 'غلہ منڈی' }, districtId: 'sahiwal' })).body.data.id).toBe('sahiwal-grain-market');
  });
  it('lists mandis by district and shows farmers the visible ones', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.post('/api/v1/admin/markets').send(okaraMandi);
    expect((await agent.get('/api/v1/admin/markets')).body.data.map((m: { id: string }) => m.id)).toEqual([LAHORE, MULTAN, 'okara-grain-market']);
    expect((await request(app).get('/api/v1/mandi/markets?district=okara')).body.data).toEqual([{ id: 'okara-grain-market', name: okaraMandi.name, districtId: 'okara' }]);
  });
  it('checks the district and names', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    const res = await agent.post('/api/v1/admin/markets').send({ name: { en: 'X', ur: '' }, districtId: 'atlantis' });
    expect(res.status).toBe(400);
    expect(res.body.error.details.map((d: { path: string }) => d.path).sort()).toEqual(['districtId', 'name.ur']);
  });
  it('hides a mandi and its prices from farmers, and refuses new prices for it', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.put('/api/v1/admin/prices').send({ prices: [price(), price({ marketId: MULTAN })] });
    const hidden = await agent.put(`/api/v1/admin/markets/${MULTAN}`).send({ name: { en: 'Ghalla Mandi', ur: 'غلہ منڈی' }, districtId: 'multan', active: false });
    expect(hidden.body.data).toMatchObject({ active: false, priceCount: 1 });
    expect((await request(app).get('/api/v1/mandi/prices/latest')).body.data.map((r: { marketId: string }) => r.marketId)).toEqual([LAHORE]);
    expect((await request(app).get('/api/v1/mandi/markets')).body.data.map((m: { id: string }) => m.id)).toEqual([LAHORE]);
    const refused = await agent.put('/api/v1/admin/prices').send({ prices: [price({ marketId: MULTAN, marketDate: '2026-10-10' })] });
    expect(refused.body.error.details).toEqual([{ path: 'prices.0.marketId', message: 'This mandi is hidden. Show it again before adding prices.' }]);
  });
  it('keeps the district of a mandi with prices, but allows renaming it', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.put('/api/v1/admin/prices').send({ prices: [price()] });
    const moved = await agent.put(`/api/v1/admin/markets/${LAHORE}`).send({ name: { en: 'Lahore Grain Market', ur: 'لاہور غلہ منڈی' }, districtId: 'okara', active: true });
    expect(moved.status).toBe(409);
    const renamed = await agent.put(`/api/v1/admin/markets/${LAHORE}`).send({ name: { en: 'Badami Bagh Mandi', ur: 'بادامی باغ منڈی' }, districtId: 'lahore', active: true });
    expect(renamed.body.data).toMatchObject({ id: LAHORE, name: { en: 'Badami Bagh Mandi' } });
    expect((await agent.put('/api/v1/admin/markets/nope').send(okaraMandi)).status).toBe(404);
  });
  it('deletes a mandi only while it has no prices', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    await agent.put('/api/v1/admin/prices').send({ prices: [price()] });
    expect((await agent.delete(`/api/v1/admin/markets/${LAHORE}`)).status).toBe(409);
    expect((await agent.delete(`/api/v1/admin/markets/${MULTAN}`)).status).toBe(200);
    expect((await agent.delete(`/api/v1/admin/markets/${MULTAN}`)).status).toBe(404);
  });
  it('refuses catalog changes from another website', async () => {
    const { app } = await buildAdminApp();
    const agent = await signedInAgent(app);
    expect((await agent.post('/api/v1/admin/markets').set('Origin', 'https://evil.example').send(okaraMandi)).status).toBe(403);
    expect((await agent.delete('/api/v1/admin/commodities/onion').set('Origin', 'https://evil.example')).status).toBe(403);
  });
});
