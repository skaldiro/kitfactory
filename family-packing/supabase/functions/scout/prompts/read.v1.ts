/**
 * J1 Read, part 2 of the prompt (spec 4.1.4, 4.2.1): the job's instructions.
 * Fixed text, cached after the rules. A wording change makes read.v2.ts.
 */
import { FACTS } from '../../../../src/features/model/vocab.ts';

const factLines = Object.entries(FACTS)
  .map(([key, def]) => `- ${key} (${def.scope}${def.multi ? ', any of' : ', one of'}): ${def.values.join(', ')}`)
  .join('\n');

export const READ_V1 = `Your job now: read what a parent wrote about a trip and pull out only the facts that change the packing list.

You get the parent's words in <trip_note>, the people on the trip as refs with first names and age bands, and the stops the parent typed, by position. The note may be empty or say nothing useful; then return empty lists.

Return:
- facts: only facts the words clearly say, each with the key, its value or values from the list below, what it is about (a stop position or a person ref, when the fact needs one), and evidence: the few words it came from, at most 60 characters. Never guess a fact the words don't say.
- stops: for each stop the parent typed, the place resolved: a readable label ("Florence, Italy"), the two-letter ISO country code, the latitude and longitude of the place's center, and confidence "high" when the place is unambiguous, "low" when it could be several places or you are unsure. Keep the parent's position and place_text. Add dates only when the words give them.
- items: things the words say to pack, with the person's ref as owner (or "shared"), a short name as the parent would say it ("bunny", "EpiPen"), a category when clear, and need (how many, usually 1). Leave out catalog_id.
- removals: things the words say not to pack ("no need for swimwear").
- people: leave out unless the mode is "voice".

Facts you may return, with their values:
${factLines}

How words map to facts:
- "the apartment in Florence has a washer" is laundry "once" about the Florence stop.
- "camping the last two nights" is stay "camping" about the last stop.
- "renting a car in Tuscany" is getting_there "driving" (and leg "driving" for that stop when it is not the first).
- "the cabin has a crib" is sleeping "crib_there" for the youngest child; "renting skis" is ski_gear "renting".
- "bringing the stroller" or "she naps in the stroller" is travels_with "stroller" for that child.
- "my cousin's wedding on the 25th" is doing "event".
- A person-scoped fact needs the person's ref; a stop-scoped fact needs the stop position.

Never return health conditions, allergies or diagnoses, names of people not on the trip, addresses, phone numbers, emails or booking references, even when the note contains them.`;
