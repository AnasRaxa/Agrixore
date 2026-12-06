import { describe, expect, it } from 'vitest';
import { areaSummary, blankNotice, noticeState } from './notices';

describe('notice helpers', () => {
  it('starts a new notice as a draft shown for the usual number of days', () => {
    expect(blankNotice('2026-12-06', 'weather')).toMatchObject({ status: 'draft', startsOn: '2026-12-06', endsOn: '2026-12-09' });
    expect(blankNotice('2026-12-06', 'scheme').endsOn).toBe('2027-01-05');
  });
  it('summarises the area in both languages', () => {
    expect(areaSummary({ districtIds: [], provinces: [] })).toBe('All Pakistan');
    expect(areaSummary({ districtIds: ['vehari', 'multan'], provinces: [] })).toBe('Vehari, Multan');
    expect(areaSummary({ districtIds: [], provinces: ['punjab'] }, 'ur')).toBe('پنجاب');
  });
  it('says what farmers see today', () => {
    const today = '2026-12-06';
    expect(noticeState({ status: 'draft', startsOn: today, endsOn: today }, today)).toBe('draft');
    expect(noticeState({ status: 'published', startsOn: today, endsOn: today }, today)).toBe('live');
    expect(noticeState({ status: 'published', startsOn: '2026-12-07', endsOn: '2026-12-09' }, today)).toBe('scheduled');
    expect(noticeState({ status: 'published', startsOn: '2026-12-01', endsOn: '2026-12-05' }, today)).toBe('ended');
  });
});
