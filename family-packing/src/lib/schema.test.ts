import { arr, assertValid, int, nullable, obj, oneOf, opt, parse, refine, str, tagged } from './schema';

describe('schema builder', () => {
  const Pet = obj({
    name: str({ min: 1, max: 10 }),
    legs: int({ min: 0, max: 8 }),
    kind: oneOf(['cat', 'dog'] as const),
    tags: opt(arr(str(), { max: 2, unique: true })),
    owner: nullable(str()),
  });

  it('passes a good value and reports every issue with its path', () => {
    expect(parse(Pet, { name: 'Bo', legs: 4, kind: 'dog', owner: null }).ok).toBe(true);
    const r = parse(Pet, { name: '', legs: 4.5, kind: 'fish', tags: ['a', 'a', 'b'], extra: 1 });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.issues.map((i) => i.path).sort()).toEqual(
        ['$.extra', '$.kind', '$.legs', '$.name', '$.owner', '$.tags', '$.tags'].sort(),
      );
    }
  });

  it('writes a closed JSON Schema with required fields', () => {
    expect(Pet.json()).toMatchObject({
      type: 'object',
      required: ['name', 'legs', 'kind', 'owner'],
      additionalProperties: false,
      properties: { kind: { enum: ['cat', 'dog'] }, owner: { anyOf: [{ type: 'string' }, { type: 'null' }] } },
    });
  });

  it('refine runs only on a structurally valid value', () => {
    const Range = refine(obj({ lo: int(), hi: int() }), (r) => (r.lo > r.hi ? ['lo: above hi'] : []));
    expect(parse(Range, { lo: 1, hi: 2 }).ok).toBe(true);
    expect(parse(Range, { lo: 3, hi: 2 })).toEqual({ ok: false, issues: [{ path: '$', message: 'lo: above hi' }] });
    expect(parse(Range, { lo: 'x', hi: 2 }).ok).toBe(false);
  });

  it('tagged unions pick the member by its tag', () => {
    const Shape = tagged('kind', {
      dot: obj({ kind: oneOf(['dot'] as const) }),
      line: obj({ kind: oneOf(['line'] as const), length: int({ min: 1 }) }),
    });
    expect(parse(Shape, { kind: 'line', length: 3 }).ok).toBe(true);
    expect(parse(Shape, { kind: 'line' }).ok).toBe(false);
    expect(parse(Shape, { kind: 'arc' }).ok).toBe(false);
  });

  it('assertValid throws with the issues', () => {
    expect(() => assertValid(Pet, {}, 'pet')).toThrow(/pet is invalid: \$\.name: is required/);
  });
});
