import { AfterViewChecked, Component, computed, ElementRef, OnDestroy, signal, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { Subscription, timer } from 'rxjs';
import { switchMap } from 'rxjs/operators';

import { ChatApiService } from '../../core/api/chat-api.service';
import { ChatMessage, Conversation, MessageRole } from '../../core/models/chat.models';
import { uid } from '../../core/utils/id';
import { runBotDecisionTree } from '../../core/bot/bot-engine';

const POLL_MS = 1000;

@Component({
  selector: 'app-customer-chat',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './customer-chat.component.html',
  styleUrl: './customer-chat.component.scss',
})
export class CustomerChatComponent implements AfterViewChecked, OnDestroy {
  @ViewChild('messagesEl') messagesEl?: ElementRef<HTMLElement>;

  conversation = signal<Conversation | null>(null);
  draft = signal('');
  private lastMessageCount = 0;
  private pollSub: Subscription | null = null;
  private updatesSub: Subscription | null = null;

  /** Returns the display label for the current conversation status (Salon, Connecting…, Manager). */
  statusLabel = computed(() => {
    const c = this.conversation();
    if (!c) return '';
    if (c.status === 'bot') return 'Salon';
    if (c.status === 'needs_human') return 'Connecting…';
    if (c.status === 'human') return 'Manager';
    return c.status;
  });

  constructor(private api: ChatApiService) {
    this.loadOrCreate();
    this.subscribeToRealtimeUpdates();
  }

  /** Cleans up polling and real-time update subscriptions when the component is destroyed. */
  ngOnDestroy(): void {
    this.stopPolling();
    this.updatesSub?.unsubscribe();
  }

  /** Real-time: when any conversation is updated (e.g. manager reply), refresh our view if it's the current one. */
  private subscribeToRealtimeUpdates(): void {
    this.updatesSub = this.api.onConversationUpdated().subscribe((updated) => {
      const cur = this.conversation();
      if (cur?.id === updated.id) this.conversation.set(updated);
    });
  }

  /** Starts polling for conversation updates when status is needs_human or human (e.g. to show manager replies). */
  private startPolling(conversationId: string): void {
    this.stopPolling();
    this.pollSub = timer(0, POLL_MS)
      .pipe(switchMap(() => this.api.getConversation(conversationId)))
      .subscribe((updated) => this.conversation.set(updated));
  }

  /** Stops the conversation polling subscription. */
  private stopPolling(): void {
    if (this.pollSub) {
      this.pollSub.unsubscribe();
      this.pollSub = null;
    }
  }

  /** Loads the first existing conversation from the API or creates a new one if none exist. */
  private loadOrCreate() {
    this.api.listConversations().subscribe({
      next: (list) => {
        const existing = list[0];
        if (existing) {
          this.conversation.set(existing);
          if (existing.status === 'needs_human' || existing.status === 'human') {
            this.startPolling(existing.id);
          }
        } else {
          this.createNewConversation();
        }
      },
      error: () => this.createNewConversation(),
    });
  }

  /** Creates a new conversation with a welcome bot message and sets it as the current conversation. */
  createNewConversation() {
    const now = Date.now();
    const c: Conversation = {
      id: uid('c_'),
      status: 'bot',
      createdAt: now,
      updatedAt: now,
      messages: [{ id: uid('m_'), role: 'bot', text: 'Hi! Welcome to our salon. How can I help you today?', timestamp: now }],
    };
    this.api.createConversation(c).subscribe({
      next: (created) => this.conversation.set(created),
      error: () => this.conversation.set(c),
    });
  }

  /** Sends the draft message as customer, runs the bot decision tree, and updates the conversation via API. */
  send() {
    const c = this.conversation();
    const text = this.draft().trim();
    if (!c || !text) return;

    const customerMsg: ChatMessage = { id: uid('m_'), role: 'customer', text, timestamp: Date.now() };
    let updated: Conversation = { ...c, messages: [...c.messages, customerMsg], updatedAt: Date.now() };
    this.draft.set('');

    // Bot responds only while status is 'bot'
    const botRun = runBotDecisionTree(updated, text);
    updated = botRun.updatedConversation;

    this.api.updateConversation(updated).subscribe({
      next: (saved) => {
        this.conversation.set(saved);
        if (saved.status === 'needs_human' || saved.status === 'human') {
          this.startPolling(saved.id);
        } else {
          this.stopPolling();
        }
      },
      error: () => this.conversation.set(updated),
    });
  }

  /** Returns the display label for a message role (You, Manager, Salon). */
  senderLabel(role: MessageRole): string {
    if (role === 'customer') return 'You';
    if (role === 'manager') return 'Manager';
    return 'Salon';
  }

  /** Formats a timestamp as a short time string (e.g. "2:30 PM"). */
  formatTime(ts: number): string {
    const d = new Date(ts);
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  /** TrackBy function for the message list; returns the message id. */
  trackByMsgId(_index: number, m: ChatMessage): string {
    return m.id;
  }

  /** Scrolls the message list to the bottom when the number of messages changes. */
  ngAfterViewChecked() {
    const c = this.conversation();
    if (!c?.messages?.length || !this.messagesEl?.nativeElement) return;
    if (c.messages.length !== this.lastMessageCount) {
      this.lastMessageCount = c.messages.length;
      const el = this.messagesEl.nativeElement;
      el.scrollTop = el.scrollHeight;
    }
  }
}