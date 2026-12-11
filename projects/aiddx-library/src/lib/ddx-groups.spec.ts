import { normalizeDdxGroups } from './ddx-groups';

describe('normalizeDdxGroups', () => {
  beforeEach(() => spyOn(console, 'warn'));

  const sample = () => [
    {
      rank: 1,
      family: 'Upper respiratory infection',
      family_probability: 0.71,
      less_likely: false,
      diagnoses: [
        { diagnosis: 'acute pharyngitis', probability_in_family: 0.18 },
        { diagnosis: 'upper respiratory tract infection', probability_in_family: 0.82, why_above_next: 'runny nose; sore throat' }
      ],
      why_family: ['cough', 'fever', 'denies breathlessness'],
      to_separate: [{ ask: 'throat pain', favours: 'acute pharyngitis', rate: '64% vs 21%' }]
    }
  ];

  it('normalises the realistic sample and sorts members', () => {
    const out = normalizeDdxGroups(sample());
    expect(out.length).toBe(1);
    expect(out[0].family).toBe('Upper respiratory infection');
    expect(out[0].diagnoses[0].diagnosis).toBe('upper respiratory tract infection');
    expect(out[0].diagnoses[0].why_above_next).toBe('runny nose; sore throat');
    expect(out[0].diagnoses[1].why_above_next).toBeUndefined();
    expect(out[0].to_separate[0].favours).toBe('acute pharyngitis');
    expect(out[0].why_family.length).toBe(3);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it('returns [] for null, undefined, empty string, non-array', () => {
    expect(normalizeDdxGroups(null)).toEqual([]);
    expect(normalizeDdxGroups(undefined)).toEqual([]);
    expect(normalizeDdxGroups('')).toEqual([]);
    expect(normalizeDdxGroups(5)).toEqual([]);
    expect(normalizeDdxGroups({})).toEqual([]);
    expect(normalizeDdxGroups(true)).toEqual([]);
  });

  it('parses stringified JSON', () => {
    expect(normalizeDdxGroups(JSON.stringify(sample())).length).toBe(1);
  });

  it('returns [] for malformed JSON string', () => {
    expect(normalizeDdxGroups('[{bad')).toEqual([]);
    expect(console.warn).toHaveBeenCalled();
  });

  it('drops null and non-object items', () => {
    expect(normalizeDdxGroups([null, 3, 'x', [], undefined])).toEqual([]);
  });

  it('drops groups with missing family or invalid diagnoses', () => {
    const good = sample()[0];
    const out = normalizeDdxGroups([
      { ...good, family: undefined },
      { ...good, family: '  ' },
      { ...good, diagnoses: 'nope' },
      { ...good, diagnoses: undefined },
      { ...good, diagnoses: [null, { diagnosis: '' }, { probability_in_family: 0.5 }, 7] },
      good
    ]);
    expect(out.length).toBe(1);
  });

  it('drops invalid members but keeps valid ones', () => {
    const g = { ...sample()[0], diagnoses: [null, { diagnosis: 'a', probability_in_family: 0.4 }, { diagnosis: 5 }] };
    const out = normalizeDdxGroups([g]);
    expect(out[0].diagnoses.length).toBe(1);
    expect(out[0].diagnoses[0].diagnosis).toBe('a');
  });

  it('coerces numeric strings and clamps probabilities', () => {
    const out = normalizeDdxGroups([
      { family: 'a', family_probability: '0.5', diagnoses: [{ diagnosis: 'x', probability_in_family: '0.25' }] },
      { family: 'b', family_probability: 1.7, diagnoses: [{ diagnosis: 'y', probability_in_family: -2 }] },
      { family: 'c', family_probability: -1, diagnoses: [{ diagnosis: 'z', probability_in_family: 9 }] }
    ]);
    expect(out[0].family).toBe('b');
    expect(out[0].family_probability).toBe(1);
    expect(out[0].diagnoses[0].probability_in_family).toBe(0);
    expect(out[1].family_probability).toBe(0.5);
    expect(out[1].diagnoses[0].probability_in_family).toBe(0.25);
    expect(out[2].family_probability).toBe(0);
    expect(out[2].diagnoses[0].probability_in_family).toBe(1);
  });

  it('defaults NaN, null, boolean and junk probabilities to 0', () => {
    const out = normalizeDdxGroups([
      { family: 'a', family_probability: NaN, diagnoses: [
        { diagnosis: 'x', probability_in_family: NaN },
        { diagnosis: 'y', probability_in_family: null },
        { diagnosis: 'z', probability_in_family: 'abc' },
        { diagnosis: 'w', probability_in_family: true },
        { diagnosis: 'v' }
      ] }
    ]);
    expect(out[0].family_probability).toBe(0);
    expect(out[0].diagnoses.every(d => d.probability_in_family === 0)).toBe(true);
    expect(out[0].diagnoses.length).toBe(5);
  });

  it('defaults missing arrays to []', () => {
    const out = normalizeDdxGroups([{ family: 'a', family_probability: 0.5, diagnoses: [{ diagnosis: 'x', probability_in_family: 1 }], why_family: 'str', to_separate: {} }]);
    expect(out[0].why_family).toEqual([]);
    expect(out[0].to_separate).toEqual([]);
    expect(out[0].less_likely).toBe(false);
  });

  it('filters bad why_family and to_separate entries', () => {
    const out = normalizeDdxGroups([{ family: 'a', family_probability: 0.5, diagnoses: [{ diagnosis: 'x', probability_in_family: 1 }], why_family: ['ok', null, 3, ' '], to_separate: [null, { favours: 'q' }, { ask: 'absent: fever', favours: 'f', rate: '1% vs 2%' }] }]);
    expect(out[0].why_family).toEqual(['ok']);
    expect(out[0].to_separate.length).toBe(1);
    expect(out[0].to_separate[0].ask).toBe('absent: fever');
  });

  it('sorts families by probability desc and keeps less_likely flag', () => {
    const out = normalizeDdxGroups([
      { family: 'low', family_probability: 0.02, less_likely: true, diagnoses: [{ diagnosis: 'x', probability_in_family: 1 }] },
      { family: 'high', family_probability: 0.9, diagnoses: [{ diagnosis: 'y', probability_in_family: 1 }] }
    ]);
    expect(out.map(g => g.family)).toEqual(['high', 'low']);
    expect(out[1].less_likely).toBe(true);
  });

  it('does not log diagnosis text in warnings', () => {
    normalizeDdxGroups([{ family: 'SECRETFAM', diagnoses: [{ diagnosis: 'SECRETDX', probability_in_family: 'bad' }] }, null]);
    const calls = JSON.stringify((console.warn as jasmine.Spy).calls.allArgs());
    expect(calls).not.toContain('SECRET');
  });
});
