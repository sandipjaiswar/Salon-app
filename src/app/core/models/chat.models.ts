export type ConversationStatus = 'bot' | 'needs_human' | 'human' | 'closed';

export type MessageRole = 'customer' | 'bot' | 'manager';

export type ChatMessage = {
  id: string;
  role: MessageRole;
  text: string;
  timestamp: number;
};

export type Conversation = {
  id: string;
  status: ConversationStatus;
  createdAt: number;
  updatedAt: number;
  messages: ChatMessage[];
};
