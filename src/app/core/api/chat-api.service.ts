import { Injectable } from '@angular/core';
import { Conversation } from '../models/chat.models';
import { Observable } from 'rxjs';
import { MockChatBackendService } from '../mock-backend/mock-chat-backend.service';

@Injectable({ providedIn: 'root' })
export class ChatApiService {
  constructor(private mockBackend: MockChatBackendService) {}

  /** Returns an observable of all conversations, optionally filtered by status. */
  listConversations(status?: string): Observable<Conversation[]> {
    return this.mockBackend.listConversations(status);
  }

  /** Returns an observable of a single conversation by id. */
  getConversation(id: string): Observable<Conversation> {
    return this.mockBackend.getConversation(id);
  }

  /** Creates a new conversation and returns an observable of the created conversation. */
  createConversation(conversation: Conversation): Observable<Conversation> {
    return this.mockBackend.createConversation(conversation);
  }

  /** Updates an existing conversation and returns an observable of the updated conversation. */
  updateConversation(conversation: Conversation): Observable<Conversation> {
    return this.mockBackend.updateConversation(conversation);
  }

  /** Real-time: emits whenever any conversation is created or updated. */
  onConversationUpdated(): Observable<Conversation> {
    return this.mockBackend.onConversationUpdated();
  }
}