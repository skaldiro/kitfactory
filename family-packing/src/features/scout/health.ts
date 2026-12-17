/**
 * Decision 39: Scout never proposes a memory that names a health condition or
 * a medicine. The validator drops such a memory proposal (rule
 * `memory_blocklist`) and keeps the changes around it.
 *
 * This is a backstop, not the only guard: Scout's instructions forbid these
 * memories too (spec 4.3.2, Q24). Items a parent types themselves (an
 * "EpiPen" line, an Always pack entry) are stored as typed; this list never
 * applies to them.
 */

/** Health conditions and the words around them. Lowercase; matched on word boundaries, plural "s" allowed. */
export const CONDITION_WORDS: readonly string[] = [
  'allergy', 'allergic', 'allergies', 'anaphylaxis', 'asthma', 'asthmatic', 'eczema', 'diabetes', 'diabetic',
  'epilepsy', 'epileptic', 'seizure', 'adhd', 'autism', 'autistic', 'diagnosis', 'diagnosed', 'condition',
  'disorder', 'syndrome', 'disease', 'illness', 'infection', 'migraine', 'celiac', 'coeliac', 'intolerance',
  'intolerant', 'anxiety', 'depression', 'pregnant', 'pregnancy', 'disability', 'disabled', 'reflux',
  'constipation', 'incontinence', 'bedwetting', 'heart condition', 'peanut allergy', 'nut allergy',
];

/** Medicines and medical gear. A parent may still pack these as typed items (decision 39). */
export const MEDICINE_WORDS: readonly string[] = [
  'medicine', 'medication', 'meds', 'prescription', 'dose', 'dosage', 'epipen', 'epi-pen', 'epinephrine',
  'adrenaline', 'inhaler', 'albuterol', 'salbutamol', 'ventolin', 'insulin', 'glucagon', 'antihistamine',
  'benadryl', 'zyrtec', 'claritin', 'cetirizine', 'loratadine', 'diphenhydramine', 'ibuprofen', 'advil',
  'motrin', 'acetaminophen', 'paracetamol', 'tylenol', 'calpol', 'aspirin', 'antibiotic', 'amoxicillin',
  'melatonin', 'ritalin', 'adderall', 'methylphenidate', 'steroid', 'hydrocortisone', 'prednisone',
  'nebulizer', 'nebuliser', 'glucose monitor', 'cgm', 'insulin pump',
];

/** Every blocked word: conditions, then medicines. */
export const HEALTH_BLOCKLIST: readonly string[] = [...CONDITION_WORDS, ...MEDICINE_WORDS];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const pattern = (words: readonly string[]) =>
  new RegExp(`(^|[^a-z])(${words.map(escape).join('|')})s?(?=$|[^a-z])`, 'i');
const ANY = pattern(HEALTH_BLOCKLIST);
const CONDITIONS = pattern(CONDITION_WORDS);

/** The first blocklisted word in `text`, or null. */
export function healthWordIn(text: string): string | null {
  const match = ANY.exec(text.toLowerCase());
  return match ? match[2] : null;
}

/** The first health-condition word in `text` (not a medicine), or null. */
export function conditionWordIn(text: string): string | null {
  const match = CONDITIONS.exec(text.toLowerCase());
  return match ? match[2] : null;
}
