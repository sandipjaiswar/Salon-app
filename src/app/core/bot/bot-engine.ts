import { ChatMessage, Conversation } from '../models/chat.models';
import { uid } from '../utils/id';
import { detectIntent } from './bot-rules';

export type BotResult = {
  updatedConversation: Conversation;
};

/** Returns the text of the most recent bot message in the conversation, if any. */
function lastBotMessageText(conversation: Conversation): string | undefined {
  const lastBot = [...conversation.messages].reverse().find((m) => m.role === 'bot');
  return lastBot?.text;
}

/** Creates a new bot message object with a unique id and current timestamp. */
function botMessage(text: string): ChatMessage {
  return { id: uid('m_'), role: 'bot', text, timestamp: Date.now() };
}

/** Runs the rule-based decision tree: detects intent from customer text and returns the conversation with bot reply and optional escalation. */
export function runBotDecisionTree(conversation: Conversation, customerText: string): BotResult {
  // If already escalated, do nothing.
  if (conversation.status !== 'bot') return { updatedConversation: conversation };

  const lastBotText = lastBotMessageText(conversation);
  const intent = detectIntent(customerText, lastBotText);

  let next = { ...conversation };

  const pushBot = (text: string) => {
    next = { ...next, messages: [...next.messages, botMessage(text)], updatedAt: Date.now() };
  };

  switch (intent) {
    case 'services':
      pushBot('Haircut, Hair coloring, Facial, Manicure');
      return { updatedConversation: next };

    case 'pricing_haircut':
      pushBot('Haircut pricing – Men: $20, Women: $30');
      return { updatedConversation: next };

    case 'availability_tomorrow':
      pushBot('Tomorrow slots: 10 AM, 12 PM, 4 PM.');
      return { updatedConversation: next };

    case 'booking_haircut_tomorrow':
      pushBot('Available slots: 10 AM, 12 PM, 4 PM. Which time would you like?');
      return { updatedConversation: next };

    case 'booking_haircut_generic':
      pushBot('Great—when would you like to book your haircut? For example, tomorrow at 10 AM, 12 PM, or 4 PM.');
      return { updatedConversation: next };

    case 'slot_selection':
      pushBot('Booked! See you tomorrow at your selected time. Anything else I can help with?');
      return { updatedConversation: next };

    case 'unknown':
    default:
      pushBot('Let me connect you with the salon manager.');
      next = { ...next, status: 'needs_human', updatedAt: Date.now() };
      return { updatedConversation: next };
  }
}