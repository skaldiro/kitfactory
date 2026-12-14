import { ageBandOn, ageInMonthsOn, ageLabel, nightsBetween, tripAgeDate, wholeMonthsBetween } from './age';
import { adultPerson, kidPerson, stop } from './fixtures';

describe("a kid's age on the trip date (decision 13)", () => {
  it('from the age entered plus the time since it was set', () => {
    const ivy = kidPerson({ age_years: 3, age_set_on: '2026-12-01' });
    expect(ageInMonthsOn(ivy, '2026-12-20')).toBe(36);
    expect(ageInMonthsOn(ivy, '2027-07-01')).toBe(43);
    // Ages forward a year, a year after it was set.
    expect(ageInMonthsOn(ivy, '2027-12-01')).toBe(48);
    expect(ageBandOn(ivy, '2028-12-01')).toBe('3to5');
    expect(ageBandOn(ivy, '2029-12-01')).toBe('6to12');
  });

  it('in months under 2', () => {
    const baby = kidPerson({ age_years: 0, age_months: 8, age_set_on: '2026-12-01' });
    expect(ageInMonthsOn(baby, '2027-03-15')).toBe(11);
    expect(ageBandOn(baby, '2027-03-15')).toBe('under1');
    expect(ageBandOn(baby, '2027-04-01')).toBe('1to2');
  });

  it('from birth month and year when a parent adds them', () => {
    const leo = kidPerson({ age_years: 5, age_set_on: '2026-01-10', birth_month: 7, birth_year: 2021 });
    expect(ageInMonthsOn(leo, '2027-06-30')).toBe(71);
    expect(ageBandOn(leo, '2027-06-30')).toBe('3to5');
    expect(ageInMonthsOn(leo, '2027-07-01')).toBe(72);
    expect(ageBandOn(leo, '2027-07-01')).toBe('6to12');
  });

  it('uses the entered age when only one of birth month and year is set', () => {
    const kid = kidPerson({ age_years: 4, age_set_on: '2026-12-01', birth_month: null, birth_year: 2022 });
    expect(ageInMonthsOn(kid, '2026-12-01')).toBe(48);
  });

  it('is computed on the first stop arrive date', () => {
    const stops = [
      stop({ position: 2, start_date: '2027-07-05', end_date: '2027-07-10' }),
      stop({ position: 1, start_date: '2027-07-01', end_date: '2027-07-05' }),
    ];
    expect(tripAgeDate(stops)).toBe('2027-07-01');
  });

  it('adults have no age', () => {
    expect(ageInMonthsOn(adultPerson(), '2027-07-01')).toBeNull();
    expect(ageBandOn(adultPerson(), '2027-07-01')).toBe('adult');
    expect(ageLabel(null)).toBe('Adult');
  });

  it('labels months under 2 and years after', () => {
    expect(ageLabel(8)).toBe('8 mos');
    expect(ageLabel(1)).toBe('1 mo');
    expect(ageLabel(18)).toBe('18 mos');
    expect(ageLabel(24)).toBe('2 yrs');
    expect(ageLabel(43)).toBe('3 yrs');
  });
});

describe('date helpers', () => {
  it('counts whole months', () => {
    expect(wholeMonthsBetween('2026-01-31', '2026-02-28')).toBe(0);
    expect(wholeMonthsBetween('2026-01-15', '2026-02-15')).toBe(1);
    expect(wholeMonthsBetween('2026-03-15', '2026-01-20')).toBe(-1);
  });

  it('counts nights across a month end and a leap day', () => {
    expect(nightsBetween('2027-07-01', '2027-07-10')).toBe(9);
    expect(nightsBetween('2028-02-27', '2028-03-01')).toBe(3);
  });
});
