/**
 * Decision-tree chatbot intents.
 * Example flows:
 * - Services: "What services do you offer?" → Haircut, Hair coloring, Facial, Manicure
 * - Pricing:   "How much is a haircut?"     → Haircut pricing – Men: $20, Women: $30
 * - Booking:   "Book haircut tomorrow"      → Available slots: 10 AM, 12 PM, 4 PM
 */
export type BotIntent =
  | 'services'
  | 'pricing_haircut'
  | 'availability_tomorrow'
  | 'booking_haircut_tomorrow'
  | 'booking_haircut_generic'
  | 'slot_selection'
  | 'unknown';

/** Trims and lowercases the input for intent matching. */
export function normalize(text: string): string {
  return text.trim().toLowerCase();
}

/** Services we actually offer (for escalation: ask about others → unknown) */
const OFFERED_SERVICES = /\b(haircut|hair coloring|coloring|facial|manicure)\b/;

/** Detects the bot intent from the customer message and optional last bot message (for slot selection context). */
export function detectIntent(text: string, lastBotText?: string): BotIntent {
  const t = normalize(text);

  // If bot previously asked to pick a slot, treat next customer message as slot selection.
  const askedForSlot = lastBotText && (normalize(lastBotText).includes('what time') || normalize(lastBotText).includes('which time') || normalize(lastBotText).includes('time would'));
  if (askedForSlot && /(10|10am|10 am|12|12pm|12 pm|4|4pm|4 pm)/.test(t)) {
    return 'slot_selection';
  }

  // Unknown query handling: "Do you offer keratin treatment?" → escalate (specific service we don't offer)
  if ((/offer .+(treatment|therapy)/.test(t) || /do you offer .+/.test(t)) && !OFFERED_SERVICES.test(t) && !/what.*services.*offer|services.*(do you )?offer/.test(t)) return 'unknown';

  // "What services do you offer?"
  if (/\b(services|offer|provide)\b/.test(t) || /what.*(services|offer)/.test(t) || /what.*do.*you.*offer/.test(t)) return 'services';
  // "How much does a haircut cost?" / "How much is a haircut?"
  if (/(how much|price|cost).*(haircut|is|does)/.test(t) || /(haircut).*(how much|price|cost)/.test(t) || /how much.*haircut/.test(t)) return 'pricing_haircut';
  // "Do you have availability tomorrow?"
  if (/(have )?availability|available|slots/.test(t) && /tomorrow/.test(t)) return 'availability_tomorrow';
  if (/(available|availability|slots).*(tomorrow)?/.test(t) || /tomorrow.*(available|availability|slots)/.test(t)) return 'availability_tomorrow';

  // "Book haircut tomorrow"
  const bookingWords = /\b(book|appointment|schedule)\b/.test(t);
  const haircutWord = /\bhaircut\b/.test(t);
  const tomorrowWord = /\btomorrow\b/.test(t);
  if (bookingWords && haircutWord && tomorrowWord) return 'booking_haircut_tomorrow';
  if (bookingWords && haircutWord) return 'booking_haircut_generic';

  return 'unknown';
}