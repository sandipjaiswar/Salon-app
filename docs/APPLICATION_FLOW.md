# Salon Chat — Application Flow

This document describes the end-to-end flow of the Salon Customer Chat Assistant: how the customer chat, rule-based bot, escalation, and manager handoff work together.

---

## 1. Overview

**Purpose:** A salon chat app where customers talk to a **rule-based bot** for services, pricing, and booking. When the bot cannot answer (unknown query), the conversation is **escalated** to a **manager**, who can view the thread and reply. The customer sees manager replies in real time.

**Tech:** Angular (standalone), no real server — data lives in **localStorage** and is loaded from optional mock JSON on first run.

---

## 2. Routes and Entry Points

| Path        | Component             | Purpose                          |
|------------|------------------------|----------------------------------|
| `/`        | Redirect → `/chat`    | Default entry                    |
| `/chat`    | `CustomerChatComponent`| Customer chat with bot           |
| `/manager` | `ManagerComponent`    | Manager inbox and thread reply   |
| `**`       | Redirect → `/chat`    | Fallback                         |

- **Customer:** Uses `/chat`. One active conversation (first from list or newly created).
- **Manager:** Uses `/manager`. Sees all conversations, can filter by “Needs help” and reply.

---

## 3. Data Model

**Location:** `src/app/core/models/chat.models.ts`

- **`ConversationStatus`:** `'bot'` \| `'needs_human'` \| `'human'` \| `'closed'`
  - `bot` — Bot is handling the conversation.
  - `needs_human` — Bot escalated; waiting for manager.
  - `human` — Manager has replied (handoff complete).
  - `closed` — (Reserved for future use.)

- **`MessageRole`:** `'customer'` \| `'bot'` \| `'manager'`

- **`ChatMessage`:** `{ id, role, text, timestamp }`

- **`Conversation`:** `{ id, status, createdAt, updatedAt, messages: ChatMessage[] }`

---

## 4. Data Layer and Persistence

### 4.1 Flow Overview

```
┌─────────────────────────────────────────────────────────────────┐
│  UI (Customer Chat / Manager)                                    │
│       │                                                          │
│       ▼                                                          │
│  ChatApiService (facade)                                         │
│       │                                                          │
│       ▼                                                          │
│  MockChatBackendService                                          │
│       │                                                          │
│       ├── BehaviorSubject<Conversation[]>  (in-memory list)      │
│       ├── Subject<Conversation>            (conversationUpdated$)│
│       └── localStorage key: salon_chat_conversations             │
└─────────────────────────────────────────────────────────────────┘
```

- **ChatApiService** — Single API used by both customer and manager. Delegates to `MockChatBackendService`.
- **MockChatBackendService** — Holds the list in a `BehaviorSubject`, persists to **localStorage** on every create/update, and emits on `conversationUpdated$` for real-time UI.

### 4.2 Initial Load

1. On app load, `MockChatBackendService` runs **initFromStorage()**.
2. **localStorage** is read (key: `salon_chat_conversations`).
3. If data exists → parse and set `conversations$`, set `ready$ = true`.
4. If empty → **loadFromJson()** fetches `assets/mock/conversations.json` (or uses built-in seed), saves to localStorage, then sets `ready$ = true`.

So: first run can seed from JSON; every run after uses localStorage until the user clears it.

### 4.3 Every Create/Update

- **createConversation** / **updateConversation** update the in-memory list, **saveToLocalStorage(list)**, and **conversationUpdated$.next(updated)**.
- Customer and manager UIs that subscribe to `onConversationUpdated()` see changes immediately in the same tab.

### 4.4 Cross-Tab Sync

- **listenForStorageUpdates()** listens for the browser `storage` event (other tab changing localStorage).
- When `salon_chat_conversations` changes, it reloads from localStorage into `conversations$` and emits each conversation on `conversationUpdated$`, so the customer view in another tab can update.

---

## 5. Customer Chat Flow (`/chat`)

### 5.1 Page Load

1. **CustomerChatComponent** constructor calls **loadOrCreate()** and **subscribeToRealtimeUpdates()**.
2. **loadOrCreate():**
   - Calls `api.listConversations()` (backend waits for **whenReady()**, then syncs from localStorage and returns the list).
   - If list has at least one conversation → use **first** as current; set `conversation.set(existing)`.
   - If status is `needs_human` or `human` → **startPolling(conversationId)** (poll every 1s so manager replies appear).
   - If list is empty or API errors → **createNewConversation()**.
3. **createNewConversation()** builds a new `Conversation` with one welcome bot message, calls `api.createConversation(c)`, then sets that as the current conversation.

So the customer always has exactly one “active” conversation (first in list or newly created).

### 5.2 Sending a Message (Customer → Bot)

1. User types in the composer and hits Send (or Enter). **send()** runs.
2. **send():**
   - Builds a **customer** message, appends it to the conversation, clears draft.
   - If `conversation.status === 'bot'`, runs **runBotDecisionTree(updated, text)** (see §6).
   - Gets back an **updated** conversation (with new bot message and possibly new status).
   - Calls **api.updateConversation(updated)**.
   - On success: sets `conversation.set(saved)`. If status is `needs_human` or `human`, **startPolling()**; otherwise **stopPolling()**.
   - On error: keeps the local `updated` in state so the user at least sees their message and bot reply.

So: one customer message → one bot “turn” (or escalation), then persistence and optional polling.

### 5.3 Seeing Manager Replies (Real Time)

- **subscribeToRealtimeUpdates()** subscribes to `api.onConversationUpdated()`. When the emitted conversation id matches the current one, `conversation.set(updated)`.
- When status is `needs_human` or `human`, **startPolling()** also runs: every 1s it fetches the conversation and sets it, so manager replies show even if the update event was missed or came from another tab.
- Header shows status: “Salon” (bot), “Connecting…” (needs_human), “Manager” (human).

---

## 6. Bot Decision Tree and Intents

**Files:** `src/app/core/bot/bot-rules.ts`, `src/app/core/bot/bot-engine.ts`

### 6.1 When the Bot Runs

- Only when **conversation.status === 'bot'**. If status is already `needs_human` or `human`, **runBotDecisionTree** returns the conversation unchanged (no new bot message).

### 6.2 Intent Detection

- **normalize(text):** trim + lowercase.
- **detectIntent(text, lastBotText):** returns one of:  
  `services` \| `pricing_haircut` \| `availability_tomorrow` \| `booking_haircut_tomorrow` \| `booking_haircut_generic` \| `slot_selection` \| `unknown`.

Rules (simplified):

- If the **last bot message** asked “which time” / “what time” / “time would” and the user says something like “10”, “12”, “4” (with optional “am”/“pm”) → **slot_selection**.
- If user asks about a service we **don’t** offer (e.g. “Do you offer keratin treatment?”) → **unknown** (escalate).
- “What services do you offer?” / “services” / “offer” → **services**.
- “How much is a haircut?” / “haircut price” etc. → **pricing_haircut**.
- “Availability tomorrow” / “slots tomorrow” → **availability_tomorrow**.
- “Book haircut tomorrow” → **booking_haircut_tomorrow**.
- “Book haircut” (no day) → **booking_haircut_generic**.
- Anything else → **unknown**.

### 6.3 Bot Replies and Escalation

| Intent                    | Bot reply / action |
|---------------------------|--------------------|
| `services`                | “Haircut, Hair coloring, Facial, Manicure” |
| `pricing_haircut`         | “Haircut pricing – Men: $20, Women: $30” |
| `availability_tomorrow`   | “Tomorrow slots: 10 AM, 12 PM, 4 PM.” |
| `booking_haircut_tomorrow`| “Available slots: 10 AM, 12 PM, 4 PM. Which time would you like?” |
| `booking_haircut_generic` | “Great—when would you like to book…” (suggests tomorrow times) |
| `slot_selection`          | “Booked! See you tomorrow at your selected time. Anything else?” |
| `unknown`                 | “Let me connect you with the salon manager.” + **status set to `needs_human`** |

So the only transition to “human” path is **unknown** intent → status `needs_human`; the manager then replies and sets status to `human`.

---

## 7. Manager Flow (`/manager`)

### 7.1 Inbox and Filter

1. **ManagerComponent** constructor calls **refresh()**.
2. **refresh()** calls `api.listConversations()`. Backend **syncs from localStorage** then returns the full list. Manager sets `conversations.set(list)` and selects the first conversation if none or current not in list.
3. **inboxFilter** can be `all` or `needs_human`. **filteredConversations** is a computed signal: either all conversations or only `status === 'needs_human'`.
4. UI shows a list of conversations (id + last message preview + “Needs help” badge when `needs_human`).

### 7.2 Opening a Conversation

- User clicks a conversation → **open(c)**. Sets **selected.set(c)** and then **api.getConversation(c.id)** to load the latest (e.g. full message list) and **selected.set(full)**.

### 7.3 Replying (Handoff)

- User types in the thread composer and sends. **sendReply()** runs.
- Builds a **manager** message, appends to the conversation, sets **status to `human`**, **updatedAt = now**.
- Calls **api.updateConversation(updated)**. Backend saves to localStorage and emits on **conversationUpdated$**.
- On success: **selected.set(saved)** and **refresh()** so the list (and badges) stay in sync.

So: manager reply = one new message + status `human`. The customer view updates via **onConversationUpdated** and/or polling (§5.3).

---

## 8. Real-Time Updates Summary

| Mechanism              | When / where used |
|------------------------|-------------------|
| **conversationUpdated$** | Same tab: every create/update in backend emits; customer (and any subscriber) can set local state. |
| **Polling (1s)**       | Customer chat when status is `needs_human` or `human`, so manager replies appear even with no push. |
| **storage event**      | Other tab: when another tab writes localStorage, backend reloads list and re-emits conversations so customer view can update. |

---

## 9. Key File Reference

| Path | Role |
|------|------|
| `app.routes.ts` | Routes: `/chat`, `/manager`, redirects. |
| `core/models/chat.models.ts` | Types: Conversation, ChatMessage, status, role. |
| `core/utils/id.ts` | `uid(prefix)` for conversation and message ids. |
| `core/api/chat-api.service.ts` | Public API used by customer and manager. |
| `core/mock-backend/mock-chat-backend.service.ts` | In-memory list, localStorage, whenReady, sync, conversationUpdated$. |
| `core/bot/bot-rules.ts` | normalize(), detectIntent(), intent types. |
| `core/bot/bot-engine.ts` | runBotDecisionTree() — intent → bot reply and optional escalation. |
| `pages/customer-chat/customer-chat.component.ts` | loadOrCreate, send, real-time subscription, polling. |
| `pages/manager/manager.component.ts` | refresh, open, sendReply, filter. |
| `assets/mock/conversations.json` | Optional seed data; key `salon_chat_conversations` in localStorage overrides after first write. |

---

## 10. End-to-End Sequence (Example)

1. Customer opens `/chat` → loadOrCreate → list empty → createNewConversation → sees welcome bot message.
2. Customer: “What services do you offer?” → send() → runBotDecisionTree → intent **services** → bot reply “Haircut, Hair coloring…” → updateConversation → saved to localStorage.
3. Customer: “Do you do keratin treatment?” → intent **unknown** → bot “Let me connect you with the salon manager.” → status **needs_human** → updateConversation → customer sees “Connecting…”, polling starts.
4. Manager opens `/manager` → refresh() → list includes that conversation; filter “Needs help” shows it. Manager opens it, sees full thread, types reply → sendReply() → status **human**, message appended → updateConversation → conversationUpdated$.next(updated).
5. Customer view (same or other tab): gets update via subscription or polling or storage event → sees manager message and header “Manager”.

This is the full application flow from customer message through bot, escalation, and manager handoff to real-time visibility.
