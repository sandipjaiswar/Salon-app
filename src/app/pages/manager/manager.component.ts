import { Component, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';

import { ChatApiService } from '../../core/api/chat-api.service';
import { ChatMessage, Conversation } from '../../core/models/chat.models';
import { uid } from '../../core/utils/id';

type InboxFilter = 'all' | 'needs_human';

@Component({
  selector: 'app-manager',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule],
  templateUrl: './manager.component.html',
  styleUrl: './manager.component.scss',
})
export class ManagerComponent {
  conversations = signal<Conversation[]>([]);
  selected = signal<Conversation | null>(null);
  replyDraft = signal('');
  inboxFilter = signal<InboxFilter>('all');

  /** List of conversations filtered by the current inbox filter (all or needs_human). */
  filteredConversations = computed(() => {
    const list = this.conversations();
    const filter = this.inboxFilter();
    if (filter === 'needs_human') return list.filter((c) => c.status === 'needs_human');
    return list;
  });

  constructor(private api: ChatApiService) {
    this.refresh();
  }

  /** Fetches all conversations from the API and updates the list and selection. */
  refresh() {
    this.api.listConversations().subscribe({
      next: (list) => {
        this.conversations.set(list);
        const cur = this.selected();
        if (!cur || !list.some((c) => c.id === cur.id)) {
          this.selected.set(list[0] ?? null);
        }
      },
      error: () => this.conversations.set([]),
    });
  }

  /** Sets the inbox filter to show all conversations or only those needing human help. */
  setFilter(value: string) {
    this.inboxFilter.set(value === 'needs_human' ? 'needs_human' : 'all');
  }

  /** Opens a conversation: sets it as selected and fetches the full conversation from the API. */
  open(c: Conversation) {
    this.selected.set(c);
    this.api.getConversation(c.id).subscribe((full) => this.selected.set(full));
  }

  /** Sends a manager reply to the selected conversation and marks the conversation as human-handled. */
  sendReply() {
    const c = this.selected();
    const text = this.replyDraft().trim();
    if (!c || !text) return;

    const msg: ChatMessage = { id: uid('m_'), role: 'manager', text, timestamp: Date.now() };
    const updated: Conversation = {
      ...c,
      status: 'human',
      updatedAt: Date.now(),
      messages: [...c.messages, msg],
    };

    this.replyDraft.set('');
    this.api.updateConversation(updated).subscribe((saved) => {
      this.selected.set(saved);
      this.refresh();
    });
  }
}