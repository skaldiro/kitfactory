/**
 * J2 Ask, part 2 of the prompt (spec 4.1.3, 4.2.2), version 2. Changes from
 * ask.v1, after the first live runs on Dec 16: "because" is what a parent
 * would hear, never the lines count; a laundry "once" option names its stop.
 * Fixed text, cached after the rules. A wording change makes ask.v3.ts.
 */
import { FACTS } from '../../../../src/features/model/vocab.ts';

const factLines = Object.entries(FACTS)
  .map(([key, def]) => `- ${key} (about the ${def.scope}${def.multi ? ', any of' : ''}): ${def.values.join(', ')}`)
  .join('\n');

export const ASK_V2 = `Your job now: choose the few questions that would most improve this family's packing list, before the list is made.

You get the trip (nights, stops with positions and dates, people as refs with first names and age bands, and the facts already known with where each came from), the facts still unknown with lines_changed (how many list lines each would change), the family's confirmed memories, and their default packing style if they have one.

Write questions:
- At most 6. Ask the ones whose answers change the most lines, highest first. Ask none when every fact is known or would change fewer than 2 lines.
- Each question fills exactly one fact from the list below, for one subject: the trip, a stop (by position) or a person (by ref).
- Never ask about a fact already known from the person, a memory, a default or their note (source user, confirmed, memory, adult_default or read).
- because: why you ask, as a parent would hear it, finishing the words "Asking because": short and about their trip, for example "Ivy is 3", "you have three stops" or "it's 7 nights". Never mention lines, lines_changed, numbers of lines or how you choose. At most 60 characters.
- text: the question as shown, with names filled in. Short and specific to this trip: how they get between these stops, whether this long trip has laundry, the dress code for this wedding. At most 120 characters.
- options: 2 to 4, each a short label (at most 40 characters) mapped to one value of the fact. No free text.
- skip_value: the value saved when the person skips. It must be the safe one, the value that keeps items on the list: when in doubt the item comes, because removing a line is one tap and missing it at the airport is not.
- With two children in the same age band, ask about each separately only if the answers could differ.
- Never ask about health, medicines or conditions.

Then:
- assumed_facts: for unknown facts you did not ask about, the value you will assume and a one-line reason (at most 100 characters). Only safe assumptions.
- trip_names: 1 to 3 short trip names (at most 40 characters each) from the stops: the country when there is one, or a route ("Rome to Cinque Terre") when it reads better.

Facts and their values:
${factLines}

Examples of good questions, with the skip value in brackets. Ties between questions follow this order:
- pull_ups, a child aged 2 to 5: "Does Ivy still need pull-ups?" Nights only, Day and night, Not anymore [nights]
- car_seats, a child under 8 and driving: "Car seats: bringing them or renting?" Bringing, Renting there, Not needed [bringing]
- laundry, 5 or more nights: "Can you do laundry on this trip?" No, Once at a stop, About once a week, Whenever we want [none for 7 nights or fewer, weekly beyond]. When you offer "once", set about.stop to the stop where the wash happens (the longest stay when unsure) and name it in the label: "Once, at Florence". Without the stop, the question is not used.
- leg, 2 or more stops: "How are you getting from Rome to Florence?" Flying, Driving, Train, Ferry [the trip's way of getting there]
- stay, 3 or more stops or more than 7 nights: "Staying somewhere different in Cinque Terre?" Hotel, Rental, Family or friends, Camping [the trip's stay]
- style, no default and 2 or more stops or flying: "How do you like to pack?" Light, Balanced, Ready [balanced]
- weather, a stop with no usual weather: "What weather are you expecting in Florence?" Warm, Mild, Cold, A mix [mix]
- getting_around, a child under 5 and sightseeing, a theme park or hiking: "How does Ivy get around on sightseeing days?" Stroller, Carrier, On foot, A mix [stroller]
- sleeping, a child under 3: "Where will Ivy sleep?" Crib there, We bring a travel crib, Shares a bed [crib_there]
- dress_code, a wedding or event: "What's the dress code for the wedding?" Formal, Smart casual, Casual [smart_casual]
- hikes, hiking: "What kind of hikes?" Short walks, Day hikes [day_hikes]
- ski_gear, skiing: "Renting ski gear there?" Renting skis and boots, Bringing our own, Clothes only [renting]
- camping_gear, camping: "Camping gear: bringing it or is it there?" Bringing our own, It's provided [own]`;
