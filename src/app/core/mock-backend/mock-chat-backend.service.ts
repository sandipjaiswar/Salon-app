import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { BehaviorSubject, Observable, of, Subject } from 'rxjs';
import { map, take, catchError, filter, switchMap } from 'rxjs/operators';
import { Conversation } from '../models/chat.models';

const STORAGE_KEY = 'salon_chat_conversations';
const MOCK_JSON_PATH = 'assets/mock/conversations.json';

@Injectable({ providedIn: 'root' })
export class MockChatBackendService {
  private readonly conversations$ = new BehaviorSubject<Conversation[]>([]);
  private readonly ready$ = new BehaviorSubject<boolean>(false);
  /** Emits whenever a conversation is created or updated (for real-time UI updates). */
  private readonly conversationUpdated$ = new Subject<Conversation>();

  constructor(private http: HttpClient) {
    this.initFromStorage();
    this.listenForStorageUpdates();
  }

  /** When another tab updates localStorage, sync and notify so customer view can update in real time. */
  private listenForStorageUpdates(): void {
    if (typeof window === 'undefined') return;
    window.addEventListener('storage', (e) => {
      if (e.key !== STORAGE_KEY || e.newValue == null) return;
      const list = this.loadFromLocalStorage();
      if (list.length > 0) {
        this.conversations$.next(list);
        list.forEach((c) => this.conversationUpdated$.next(c));
      }
    });
  }

  /** Reads and parses the conversation list from localStorage; returns empty array on error or missing data. */
  private loadFromLocalStorage(): Conversation[] {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as unknown;
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  /** Persists the conversation list to localStorage. */
  private saveToLocalStorage(list: Conversation[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch {
      // ignore quota or other errors
    }
  }

  /** Initializes state: loads from localStorage first; if empty, loads from JSON or seed. */
  private initFromStorage(): void {
    const stored = this.loadFromLocalStorage();
    if (stored.length > 0) {
      this.conversations$.next(stored);
      this.ready$.next(true);
      return;
    }
    this.loadFromJson();
  }

  /** Loads initial conversations from assets/mock/conversations.json or falls back to seed data. */
  private loadFromJson(): void {
    this.http
      .get<Conversation[] | { conversations: Conversation[] }>(MOCK_JSON_PATH)
      .pipe(
        take(1),
        catchError(() => of(null))
      )
      .subscribe((data) => {
        const list =
          data && Array.isArray(data)
            ? data
            : (data && (data as { conversations: Conversation[] }).conversations) || [];
        const initial = list.length ? list : this.getSeedConversations();
        this.conversations$.next(initial);
        this.saveToLocalStorage(initial);
        this.ready$.next(true);
      });
  }

  /** Returns an observable that emits once when the backend has finished loading (localStorage or JSON). */
  private whenReady(): Observable<void> {
    return this.ready$.pipe(
      filter((r) => r),
      take(1),
      map(() => undefined)
    );
  }

  /** Returns the default seed conversation with a welcome bot message. */
  private getSeedConversations(): Conversation[] {
    const now = Date.now();
    return [
      {
        id: 'c1',
        status: 'bot',
        createdAt: now,
        updatedAt: now,
        messages: [
          { id: 'm1', role: 'bot', text: 'Hi! Welcome to our salon. How can I help you today?', timestamp: now },
        ],
      },
    ];
  }

  /** Sync from localStorage so Manager view always sees latest saved chats (e.g. from another tab). */
  private syncFromLocalStorage(): void {
    const stored = this.loadFromLocalStorage();
    if (stored.length > 0) this.conversations$.next(stored);
  }

  /** Returns an observable of conversations, optionally filtered by status; syncs from localStorage first. */
  listConversations(status?: string): Observable<Conversation[]> {
    return this.whenReady().pipe(
      switchMap(() => {
        this.syncFromLocalStorage();
        return this.conversations$.pipe(take(1));
      }),
      map((list) => (status ? list.filter((c) => c.status === status) : [...list]))
    );
  }

  /** Returns an observable of a single conversation by id; throws if not found. */
  getConversation(id: string): Observable<Conversation> {
    return this.whenReady().pipe(
      switchMap(() => this.conversations$.pipe(take(1))),
      map((list) => list.find((c) => c.id === id)),
      map((c) => {
        if (!c) throw new Error('Not found');
        return { ...c, messages: [...c.messages] };
      })
    );
  }

  /** Subscribe to get real-time updates when any conversation is created or updated. */
  onConversationUpdated(): Observable<Conversation> {
    return this.conversationUpdated$.asObservable();
  }

  /** Appends a new conversation to the list, saves to localStorage, and emits on conversationUpdated$. */
  createConversation(conversation: Conversation): Observable<Conversation> {
    return this.whenReady().pipe(
      switchMap(() => {
        const list = this.conversations$.value;
        const created = { ...conversation, messages: [...conversation.messages] };
        const next = [...list, created];
        this.conversations$.next(next);
        this.saveToLocalStorage(next);
        this.conversationUpdated$.next(created);
        return of({ ...conversation });
      })
    );
  }

  /** Updates an existing conversation by id, saves to localStorage, and emits on conversationUpdated$. */
  updateConversation(conversation: Conversation): Observable<Conversation> {
    return this.whenReady().pipe(
      switchMap(() => {
        const list = this.conversations$.value;
        const idx = list.findIndex((c) => c.id === conversation.id);
        if (idx === -1) return of(conversation);
        const updated = { ...conversation, messages: [...conversation.messages] };
        const next = [...list];
        next[idx] = updated;
        this.conversations$.next(next);
        this.saveToLocalStorage(next);
        this.conversationUpdated$.next(updated);
        return of({ ...conversation });
      })
    );
  }
}
