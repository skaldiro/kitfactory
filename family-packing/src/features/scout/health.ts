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

/** Lowercase words and phrases. Matched on word boundaries, plural "s" allowed. */
export const HEALTH_BLOCKLIST: readonly string[] = [
  // conditions and the words around them
  'allergy', 'allergic', 'allergies', 'anaphylaxis', 'asthma', 'asthmatic', 'eczema', 'diabetes', 'diabetic',
  'epilepsy', 'epileptic', 'seizure', 'adhd', 'autism', 'autistic', 'diagnosis', 'diagnosed', 'condition',
  'disorder', 'syndrome', 'disease', 'illness', 'infection', 'migraine', 'celiac', 'coeliac', 'intolerance',
  'intolerant', 'anxiety', 'depression', 'pregnant', 'pregnancy', 'disability', 'disabled', 'reflux',
  'constipation', 'incontinence', 'bedwetting', 'heart condition', 'peanut allergy', 'nut allergy',
  // medicines and medical gear
  'medicine', 'medication', 'meds', 'prescription', 'dose', 'dosage', 'epipen', 'epi-pen', 'epinephrine',
  'adrenaline', 'inhaler', 'albuterol', 'salbutamol', 'ventolin', 'insulin', 'glucagon', 'antihistamine',
  'benadryl', 'zyrtec', 'claritin', 'cetirizine', 'loratadine', 'diphenhydramine', 'ibuprofen', 'advil',
  'motrin', 'acetaminophen', 'paracetamol', 'tylenol', 'calpol', 'aspirin', 'antibiotic', 'amoxicillin',
  'melatonin', 'ritalin', 'adderall', 'methylphenidate', 'steroid', 'hydrocortisone', 'prednisone',
  'nebulizer', 'nebuliser', 'glucose monitor', 'cgm', 'insulin pump',
];

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERN = new RegExp(`(^|[^a-z])(${HEALTH_BLOCKLIST.map(escape).join('|')})s?(?=$|[^a-z])`, 'i');

/** The first blocklisted word in `text`, or null. */
export function healthWordIn(text: string): string | null {
  const match = PATTERN.exec(text.toLowerCase());
  return match ? match[2] : null;
}
