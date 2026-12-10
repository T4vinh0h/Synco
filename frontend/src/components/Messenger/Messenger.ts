/**
 * Messenger - Desktop-adapted messenger with LocalStorage integration
 * Converted from vanilla JS to TypeScript
 */

import { ElasticDrawer } from './ElasticDrawer';
import { LocalStorageService } from '../../services/LocalStorageService';
import type {
  Chat,
  ChatMessage,
  Call,
  MessengerState,
} from './Messenger.types';

/* ==========================================================================
 * Utilities
 * ========================================================================*/

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

class SafeHTML {
  constructor(public value: string) {}
  toString(): string {
    return this.value;
  }
}

const escapeHTML = (text: string) =>
  String(text).replace(/[&<>"']/g, (ch) =>
    (
      {
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      } as Record<string, string>
    )[ch]
  );

const toHTML = (value: unknown): string => {
  if (value == null || value === false) return '';
  if (Array.isArray(value)) return value.map(toHTML).join('');
  if (value instanceof SafeHTML) return value.value;
  return escapeHTML(String(value));
};

const html = (strings: TemplateStringsArray, ...values: unknown[]) =>
  new SafeHTML(
    strings.reduce(
      (out, chunk, i) => out + chunk + (i < values.length ? toHTML(values[i]) : ''),
      ''
    )
  );

const toFragment = (markup: string | SafeHTML) =>
  document.createRange().createContextualFragment(String(markup));

/* ==========================================================================
 * Motion utilities
 * ========================================================================*/

const EASE_OUT = 'cubic-bezier(.2, .8, .2, 1)';
const DURATION = 250;
const HALF_OUT = 100;
const HALF_IN = DURATION - HALF_OUT;

const motion = {
  in(
    el: Element | null,
    { y = 6, scale = 1, duration = DURATION, delay = 0 } = {}
  ): Promise<void> {
    if (!el) return Promise.resolve();
    el.getAnimations().forEach((animation) => animation.cancel());
    if (reducedMotion.matches) return Promise.resolve();
    return el
      .animate(
        [
          { opacity: 0, transform: `translateY(${y}px) scale(${scale})` },
          { opacity: 1, transform: 'none' },
        ],
        { duration, delay, easing: EASE_OUT, fill: 'backwards' }
      )
      .finished.catch(() => {}) as Promise<void>;
  },
  out(
    el: Element | null,
    { y = 0, scale = 1, duration = DURATION } = {}
  ): Promise<void> {
    if (!el || reducedMotion.matches) return Promise.resolve();
    return el
      .animate(
        [
          { opacity: 1, transform: 'none' },
          { opacity: 0, transform: `translateY(${y}px) scale(${scale})` },
        ],
        { duration, easing: 'ease-in', fill: 'forwards' }
      )
      .finished.catch(() => {}) as Promise<void>;
  },
  pop(el: Element | null): void {
    if (!el || reducedMotion.matches) return;
    el.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.18)' }, { transform: 'scale(1)' }],
      { duration: DURATION, easing: EASE_OUT }
    );
  },
  flip(container: Element, update: () => void): void {
    const before = new Map(
      [...container.children].map((node) => [
        (node as HTMLElement).dataset.key,
        node.getBoundingClientRect().top,
      ])
    );
    update();
    if (reducedMotion.matches) return;
    for (const node of container.children) {
      const previousTop = before.get((node as HTMLElement).dataset.key);
      if (previousTop === undefined) {
        motion.in(node, { y: 4 });
        continue;
      }
      const dy = previousTop - node.getBoundingClientRect().top;
      if (Math.abs(dy) > 0.5) {
        node.animate(
          [{ transform: `translateY(${dy}px)` }, { transform: 'none' }],
          { duration: DURATION, easing: EASE_OUT }
        );
      }
    }
  },
};

/* ==========================================================================
 * Date formatting
 * ========================================================================*/

const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});
const weekdayFormat = new Intl.DateTimeFormat(undefined, { weekday: 'long' });
const shortWeekdayFormat = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
});
const dateFormat = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
const daysBetween = (a: Date, b: Date) =>
  Math.round((startOfDay(b) - startOfDay(a)) / 86_400_000);

const formatDay = (date: Date): string => {
  const days = daysBetween(date, new Date());
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return weekdayFormat.format(date);
  return dateFormat.format(date);
};

const formatStamp = (date: Date): string => {
  const days = daysBetween(date, new Date());
  if (days === 0) return timeFormat.format(date);
  if (days === 1) return 'Yesterday';
  if (days < 7) return shortWeekdayFormat.format(date);
  return dateFormat.format(date);
};

// Avatar colors for new chats
const AVATAR_COLORS = [
  '#F4C7D0', '#BFE3D3', '#F5D9B5', '#D6CEF5', '#F2E4A9',
  '#C8DAF7', '#BEE6EA', '#F6D3C8', '#E0C4D8', '#C4E0D8',
];

/* ==========================================================================
 * Messenger Class
 * ========================================================================*/

export class Messenger {
  #root: HTMLElement;
  #el!: Record<string, HTMLElement>;
  #drawer!: ElasticDrawer;
  #chats!: Map<string, Chat>;
  #calls!: Call[];
  #storage: LocalStorageService;
  #state: MessengerState = {
    activeId: '',
    filter: 'all',
    query: '',
    tab: 'chats',
    missedCalls: 0,
    settings: { receipts: true, previews: true, online: true },
    wallpaper: 'default',
    theme: 'light',
  };
  #nextId = 1;
  #usingKeyboard = false;
  #themeTimer: number = 0;
  #call: {
    chat: Chat;
    video: boolean;
    startedAt: number;
    timer: number;
    connect: number;
  } | null = null;

  async #loadTemplate(): Promise<void> {
    try {
      const response = await fetch('/src/components/Messenger/Messenger.html');
      const html = await response.text();
      this.#root.innerHTML = html;
    } catch (error) {
      console.error('Failed to load messenger template:', error);
      // Fallback: inject minimal structure
      this.#root.innerHTML = `
        <div class="messenger-container">
          <div class="messenger-main" id="app">
            <div class="chat" data-el="chat">
              <div class="messages" data-el="messages"></div>
            </div>
          </div>
        </div>
      `;
    }
  }

  constructor(root: HTMLElement, storage: LocalStorageService) {
    this.#root = root;
    this.#storage = storage;

    // Load HTML template
    this.#loadTemplate().then(() => {
      this.#initialize();
    });
  }

  async #initialize(): Promise<void> {
    this.#el = Object.fromEntries(
      [...this.#root.querySelectorAll('[data-el]')].map((node) => [
        (node as HTMLElement).dataset.el,
        node,
      ])
    ) as Record<string, HTMLElement>;

    // Load chats from LocalStorage
    const savedChats = this.#storage.getAllChats();
    this.#chats = new Map(savedChats.map((chat) => [chat.id, chat]));
    this.#calls = [];

    this.#drawer = new ElasticDrawer({
      root: this.#root,
      path: this.#el.drawerPath as unknown as SVGPathElement,
      content: this.#el.drawer,
      handle: this.#el.drawerHandle,
      covered: this.#el.chat,
    });

    this.#bindEvents();
    this.#restorePreferences();
    this.#runDragHints();

    // Select first chat if available, otherwise show empty state
    const firstChatId = savedChats.length > 0 ? savedChats[0].id : '';
    if (firstChatId) {
      this.#state.activeId = firstChatId;
      this.#selectChat(firstChatId, { animate: false });
    } else {
      this.#renderEmptyState();
    }

    this.#renderCalls();
  }

  /* ----- Model ----- */

  #createChat(name: string, isGroup: boolean = false): Chat {
    const id = this.#storage.generateId();
    const initials = name
      .split(' ')
      .map((n) => n[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
    const colorIndex = Math.floor(Math.random() * AVATAR_COLORS.length);

    const chat: Chat = {
      id,
      name,
      initials,
      color: AVATAR_COLORS[colorIndex],
      group: isGroup,
      members: isGroup ? ['You'] : undefined,
      online: false,
      messages: [],
      replies: [],
      replyIndex: 0,
      unread: 0,
    };

    this.#storage.saveChat(chat);
    return chat;
  }

  get #active(): Chat {
    return this.#chats.get(this.#state.activeId)!;
  }

  #lastMessage(chat: Chat): ChatMessage {
    return chat.messages[chat.messages.length - 1];
  }

  #unreadTotal(): number {
    return [...this.#chats.values()].reduce(
      (sum, chat) => sum + (chat.muted ? 0 : chat.unread || 0),
      0
    );
  }

  /* ----- Events ----- */

  #bindEvents(): void {
    const { composer, input, search } = this.#el;

    this.#root.addEventListener('click', (event) => this.#onAction(event));

    composer.addEventListener('submit', (event) => {
      event.preventDefault();
      const text = (input as HTMLInputElement).value.trim();
      if (!text) return;
      (input as HTMLInputElement).value = '';
      (this.#el.send as HTMLButtonElement).disabled = true;
      this.#send(text);
    });

    input.addEventListener('input', () => {
      (this.#el.send as HTMLButtonElement).disabled = !(input as HTMLInputElement).value.trim();
    });

    (search as HTMLInputElement).addEventListener('input', () => {
      this.#state.query = (search as HTMLInputElement).value;
      this.#renderChatList();
    });

    document.addEventListener('keydown', (event) => {
      this.#usingKeyboard = true;
      if (event.key !== 'Escape') return;
      if (this.#call) this.#endCall();
      else this.#drawer.close();
    });

    document.addEventListener('pointerdown', () => {
      this.#usingKeyboard = false;
    });

    this.#drawer.addEventListener('open', () => {
      if (!this.#usingKeyboard) return;
      const element = this.#el.chatList.querySelector('.row.is-active') ?? this.#el.search;
      (element as HTMLElement)?.focus();
    });

    this.#drawer.addEventListener('close', () => {
      if (this.#usingKeyboard) (this.#el.input as HTMLElement).focus();
    });
  }

  #onAction(event: Event): void {
    const target = (event.target as HTMLElement).closest('[data-action]');
    if (!target) return;
    const { action } = (target as HTMLElement).dataset;
    const fromClientY =
      (event as MouseEvent).clientY ||
      target.getBoundingClientRect().top + (target as HTMLElement).offsetHeight / 2;

    switch (action) {
      case 'open-drawer':
        this.#drawer.open({ fromClientY });
        break;
      case 'select-chat':
        this.#selectChat((target as HTMLElement).dataset.chat!);
        this.#drawer.close({ fromClientY });
        break;
      case 'filter':
        this.#setFilter((target as HTMLElement).dataset.filter as MessengerState['filter']);
        break;
      case 'tab':
        this.#setTab((target as HTMLElement).dataset.tab as MessengerState['tab']);
        break;
      case 'setting':
        this.#toggleSetting(target as HTMLElement);
        break;
      case 'wallpaper':
        this.#setWallpaper(target as HTMLElement);
        break;
      case 'theme':
        this.#applyTheme(this.#state.theme === 'dark' ? 'light' : 'dark', {
          animate: true,
        });
        this.#savePreferences();
        break;
      case 'emoji':
        this.#insertEmoji();
        break;
      case 'call':
        this.#startCall(
          (target as HTMLElement).dataset.chat
            ? this.#chats.get((target as HTMLElement).dataset.chat!)
            : this.#active,
          (target as HTMLElement).dataset.video === 'true'
        );
        break;
      case 'call-toggle':
        const pressed = (target as HTMLElement).getAttribute('aria-pressed') === 'true';
        (target as HTMLElement).setAttribute('aria-pressed', String(!pressed));
        break;
      case 'end-call':
        this.#endCall();
        break;
      case 'create-chat':
        this.#createNewChat();
        break;
    }
  }

  /* ----- Drag hints ----- */

  #runDragHints(): void {
    const html = document.documentElement;
    const learned = { open: false, close: false };
    let lastActivity = performance.now();

    const sync = () => {
      html.dataset.drawer = this.#drawer.isOpen ? 'open' : 'closed';
    };
    sync();
    this.#drawer.addEventListener('open', () => {
      learned.open = true;
      sync();
    });
    this.#drawer.addEventListener('close', () => {
      learned.close = true;
      sync();
    });
    for (const type of ['pointerdown', 'keydown', 'input']) {
      document.addEventListener(type, () => {
        lastActivity = performance.now();
      }, { passive: true });
    }

    const maybeNudge = () => {
      const stillToLearn = this.#drawer.isOpen ? !learned.close : !learned.open;
      const isIdle = performance.now() - lastActivity > 3500;
      if (
        stillToLearn &&
        isIdle &&
        !this.#call &&
        document.visibilityState === 'visible'
      ) {
        this.#drawer.nudge();
      }
      if (!(learned.open && learned.close)) {
        setTimeout(maybeNudge, 4500);
      }
    };

    setTimeout(() => {
      if (!learned.open && !this.#drawer.isOpen) {
        this.#drawer.nudge();
      }
      setTimeout(maybeNudge, 4500);
    }, 1200);
  }

  /* ----- Chat selection ----- */

  async #selectChat(id: string, { animate = true }: { animate?: boolean } = {}): Promise<void> {
    const chat = this.#chats.get(id);
    if (!chat) return;
    const isSame = id === this.#state.activeId;
    this.#state.activeId = id;
    chat.unread = 0;
    this.#renderChatList();
    this.#renderBadges();

    if (isSame && animate) return;
    const { messages, chatHeader } = this.#el;
    if (animate) {
      await Promise.all([
        motion.out(messages, { duration: HALF_OUT }),
        motion.out(chatHeader, { duration: HALF_OUT }),
      ]);
    }
    this.#renderHeader();
    this.#renderConversation();
    if (animate) {
      motion.in(chatHeader, { y: 0, duration: HALF_IN });
      motion.in(messages, { y: 6, duration: HALF_IN });
    }
  }

  /* ----- Rendering: header ----- */

  #statusFor(chat: Chat): { text: string; tone: string } {
    if (chat.group) {
      return { text: `${chat.members?.length || 0} members`, tone: '' };
    }
    return chat.online
      ? { text: 'online', tone: 'online' }
      : { text: chat.lastSeen || 'offline', tone: '' };
  }

  #avatar(chat: Chat, size: number): SafeHTML {
    const presence =
      !chat.group && chat.online
        ? html`<span class="presence"></span>`
        : '';
    return html`<span class="avatar${chat.group ? ' is-group' : ''}" style="--av:${chat.color};--size:${size}px" aria-hidden="true">${chat.initials}${presence}</span>`;
  }

  #renderHeader(): void {
    const chat = this.#active;
    const status = this.#statusFor(chat);
    this.#el.chatHeader.innerHTML = String(html`
      ${this.#avatar(chat, 38)}
      <div class="chat-head-text">
        <p class="chat-name">${chat.name}</p>
        <p class="chat-status${status.tone ? ` is-${status.tone}` : ''}">${status.text}</p>
      </div>`);
  }

  /* ----- Rendering: conversation ----- */

  #ticks(message: ChatMessage): SafeHTML {
    if (message.author !== 'me') return html``;
    if (message.status === 'sent') {
      return html`<svg class="i"><use href="#i-check"/></svg>`;
    }
    const isRead = message.status === 'read' && this.#state.settings.receipts;
    return html`<svg class="i${isRead ? ' is-read' : ''}"><use href="#i-checks"/></svg>`;
  }

  #messageHTML(
    chat: Chat,
    message: ChatMessage,
    next: ChatMessage | undefined,
    previous: ChatMessage | undefined
  ): SafeHTML {
    const mine = message.author === 'me';
    const isTail =
      !next || next.author !== message.author || daysBetween(message.at, next.at) !== 0;
    const isHead =
      !previous ||
      previous.author !== message.author ||
      daysBetween(previous.at, message.at) !== 0;
    const author =
      chat.group && !mine && isHead
        ? html`<span class="author">${message.author}</span>`
        : '';
    return html`
      <div class="msg ${mine ? 'out' : 'in'}${isTail ? ' tail' : ''}" data-id="${message.id}" data-author="${message.author}">
        ${author}${message.text}
        <span class="msg-meta">${timeFormat.format(message.at)}<span class="ticks">${this.#ticks(message)}</span></span>
      </div>`;
  }

  #renderConversation(): void {
    const chat = this.#active;
    const parts = chat.messages.map((message, i) => {
      const previous = chat.messages[i - 1];
      const day =
        !previous || daysBetween(previous.at, message.at) !== 0
          ? html`<p class="day">${formatDay(message.at)}</p>`
          : '';
      const next = i < chat.messages.length - 1 ? chat.messages[i + 1] : undefined;
      return html`${day}${this.#messageHTML(chat, message, next, previous)}`;
    });
    this.#el.messages.innerHTML = String(html`${parts}`);
    this.#scrollToBottom(false);
  }

  #appendMessage(chat: Chat, message: ChatMessage): void {
    const { messages } = this.#el;
    const previous = chat.messages[chat.messages.length - 2];
    const lastBubble = [...messages.querySelectorAll('.msg:not(.typing)')].at(-1);

    if (lastBubble && previous && previous.author === message.author) {
      lastBubble.classList.remove('tail');
    }

    const fragment = toFragment(html`
      ${!previous || daysBetween(previous.at, message.at) !== 0 ? html`<p class="day">${formatDay(message.at)}</p>` : ''}
      ${this.#messageHTML(chat, message, undefined, previous)}`);
    const bubble = fragment.querySelector('.msg');
    messages.appendChild(fragment);

    if (bubble) {
      motion.in(bubble, { y: 8, scale: 0.98 });
    }
    this.#scrollToBottom(true);
  }

  #updateTicks(chat: Chat, message: ChatMessage): void {
    if (chat.id !== this.#state.activeId) return;
    const node = this.#el.messages.querySelector(`[data-id="${message.id}"] .ticks`);
    if (!node) return;
    node.innerHTML = String(this.#ticks(message));
    motion.in(node, { y: 0, scale: 0.7 });
  }

  #scrollToBottom(smooth: boolean): void {
    const { messages } = this.#el;
    messages.scrollTo({
      top: messages.scrollHeight,
      behavior: smooth && !reducedMotion.matches ? 'smooth' : 'auto',
    });
  }

  /* ----- Rendering: drawer ----- */

  #preview(chat: Chat): SafeHTML {
    if (!this.#state.settings.previews) {
      return html`<span class="row-sub">${chat.unread ? 'New messages' : 'Preview hidden'}</span>`;
    }
    const last = this.#lastMessage(chat);
    const prefix = last.author === 'me' ? 'You: ' : chat.group ? `${last.author}: ` : '';
    return html`<span class="row-sub">${prefix}${last.text}</span>`;
  }

  #visibleChats(): Chat[] {
    const query = this.#state.query.trim().toLowerCase();
    return [...this.#chats.values()]
      .filter((chat) => {
        if (this.#state.filter === 'unread' && !chat.unread) return false;
        if (this.#state.filter === 'groups' && !chat.group) return false;
        return !query || chat.name.toLowerCase().includes(query);
      })
      .sort(
        (a, b) =>
          Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) ||
          this.#lastMessage(b).at.getTime() - this.#lastMessage(a).at.getTime()
      );
  }

  #renderChatList(): void {
    const { chatList, chatEmpty } = this.#el;
    const chats = this.#visibleChats();

    motion.flip(chatList, () => {
      chatList.innerHTML = String(html`${chats.map((chat) => {
        const isActive = chat.id === this.#state.activeId;
        const last = this.#lastMessage(chat);
        return html`
          <li data-key="${chat.id}">
            <button class="row${isActive ? ' is-active' : ''}${chat.unread ? ' has-unread' : ''}" type="button"
              data-action="select-chat" data-chat="${chat.id}"${isActive ? html` aria-current="true"` : ''}>
              ${this.#avatar(chat, 44)}
              <span class="row-main">
                <span class="row-name">${chat.name}
                  ${chat.pinned ? html`<svg class="i" aria-label="Pinned"><use href="#i-pin"/></svg>` : ''}
                  ${chat.muted ? html`<svg class="i" aria-label="Muted"><use href="#i-mute"/></svg>` : ''}
                </span>
                ${this.#preview(chat)}
              </span>
              <span class="row-meta">
                <span class="row-time">${formatStamp(last.at)}</span>
                ${chat.unread ? html`<span class="badge${chat.muted ? ' is-muted' : ''}">${chat.unread}</span>` : ''}
              </span>
            </button>
          </li>`;
      })}`);
    });

    const query = this.#state.query.trim();
    chatEmpty.hidden = chats.length > 0;
    if (!chats.length) {
      chatEmpty.textContent = query
        ? `No chats match "${query}". Check the spelling or clear the search.`
        : this.#state.filter === 'unread'
          ? "You're all caught up."
          : 'No group chats yet.';
    }
  }

  #renderCalls(): void {
    const labels = { incoming: 'Incoming', outgoing: 'Outgoing', missed: 'Missed' };
    this.#el.callList.innerHTML = String(html`${this.#calls.map((call, i) => {
      const chat = this.#chats.get(call.chatId);
      if (!chat) return '';
      const detail = call.minutes
        ? `${call.minutes} min${call.video ? ', video' : ''}`
        : call.video
          ? 'Video, no answer'
          : 'No answer';
      return html`
        <li data-key="call-${i}">
          <div class="row">
            ${this.#avatar(chat, 44)}
            <span class="row-main">
              <span class="row-name">${chat.name}</span>
              <span class="row-sub${call.direction === 'missed' ? ' is-missed' : ''}">
                <svg class="i"><use href="#i-${call.direction === 'outgoing' ? 'call-out' : 'call-in'}"/></svg>${labels[call.direction]}, ${formatStamp(call.at)}
              </span>
              <span class="row-sub">${detail}</span>
            </span>
            <button class="row-call" type="button" data-action="call" data-chat="${chat.id}" data-video="${call.video}" aria-label="Call ${chat.name}">
              <svg class="i"><use href="#i-${call.video ? 'video' : 'phone'}"/></svg>
            </button>
          </div>
        </li>`;
    })}`);
  }

  #renderBadges(): void {
    const total = this.#unreadTotal();
    const { menuCount, chatsBadge, callsBadge, menuButton } = this.#el;
    const setCount = (node: HTMLElement, count: number) => {
      const grew = count > Number(node.textContent || 0);
      node.hidden = count === 0;
      node.textContent = String(count);
      if (grew && count) motion.pop(node);
    };
    setCount(menuCount, total);
    setCount(chatsBadge, total);
    setCount(callsBadge, this.#state.missedCalls);
    this.#root.classList.toggle('has-unread', total > 0);
    menuButton.setAttribute(
      'aria-label',
      total ? `Open chats, ${total} unread` : 'Open chats'
    );
  }

  /* ----- Drawer controls ----- */

  #setFilter(filter: MessengerState['filter']): void {
    this.#state.filter = filter;
    for (const button of this.#root.querySelectorAll('[data-action="filter"]')) {
      button.setAttribute(
        'aria-pressed',
        String((button as HTMLElement).dataset.filter === filter)
      );
    }
    this.#renderChatList();
  }

  async #setTab(tab: MessengerState['tab']): Promise<void> {
    if (tab === this.#state.tab) return;
    const current = this.#root.querySelector(`[data-panel="${this.#state.tab}"]`);
    const next = this.#root.querySelector(`[data-panel="${tab}"]`);
    this.#state.tab = tab;

    for (const button of this.#root.querySelectorAll('[data-action="tab"]')) {
      button.setAttribute(
        'aria-selected',
        String((button as HTMLElement).dataset.tab === tab)
      );
    }
    if (tab === 'calls' && this.#state.missedCalls) {
      this.#state.missedCalls = 0;
      this.#renderBadges();
    }

    const { drawerTitle } = this.#el;
    await Promise.all([
      motion.out(current, { duration: HALF_OUT }),
      motion.out(drawerTitle, { duration: HALF_OUT }),
    ]);
    (current as HTMLElement).hidden = true;
    current?.getAnimations().forEach((animation) => animation.cancel());
    drawerTitle.getAnimations().forEach((animation) => animation.cancel());
    (next as HTMLElement).hidden = false;
    drawerTitle.textContent = { chats: 'Chats', calls: 'Calls', settings: 'Settings' }[tab];
    motion.in(drawerTitle, { y: 3, duration: HALF_IN });
    motion.in(next, { y: 6, duration: HALF_IN });
  }

  #toggleSetting(button: HTMLElement): void {
    const key = button.dataset.setting as keyof MessengerState['settings'];
    const value = button.getAttribute('aria-checked') !== 'true';
    button.setAttribute('aria-checked', String(value));
    this.#state.settings[key] = value;

    if (key === 'online') {
      this.#syncPresence();
      motion.in(this.#el.myStatus, { y: 2 });
    }
    if (key === 'previews') this.#renderChatList();
    if (key === 'receipts') {
      for (const message of this.#active.messages) {
        this.#updateTicks(this.#active, message);
      }
    }
    this.#savePreferences();
  }

  #setWallpaper(button: HTMLElement): void {
    this.#applyWallpaper(button.dataset.wallpaper as MessengerState['wallpaper']);
    this.#savePreferences();
  }

  static #WALLPAPERS: MessengerState['wallpaper'][] = [
    'default',
    'blue',
    'sage',
    'lavender',
    'sand',
  ];

  #applyWallpaper(key: MessengerState['wallpaper']): void {
    if (!Messenger.#WALLPAPERS.includes(key)) return;
    for (const swatch of this.#root.querySelectorAll('[data-action="wallpaper"]')) {
      swatch.setAttribute(
        'aria-checked',
        String((swatch as HTMLElement).dataset.wallpaper === key)
      );
    }
    this.#root.dataset.wallpaper = key;
    this.#state.wallpaper = key;
  }

  #applyTheme(theme: MessengerState['theme'], { animate = false }: { animate?: boolean } = {}): void {
    const html = document.documentElement;
    const dark = theme === 'dark';
    if (animate && !reducedMotion.matches) {
      html.classList.add('theme-transition');
      clearTimeout(this.#themeTimer);
      this.#themeTimer = window.setTimeout(() => html.classList.remove('theme-transition'), DURATION + 50) as unknown as number;
    }
    html.dataset.theme = theme;
    this.#state.theme = theme;

    const { themeSwitch, themeButton } = this.#el;
    themeSwitch.setAttribute('aria-checked', String(dark));
    themeButton.setAttribute(
      'aria-label',
      dark ? 'Switch to light theme' : 'Switch to dark theme'
    );
    themeButton.querySelector('use')?.setAttribute('href', dark ? '#i-sun' : '#i-moon');
    if (animate) motion.in(themeButton.querySelector('svg'), { y: 0, scale: 0.6 });
  }

  /* ----- Preferences ----- */

  #savePreferences(): void {
    this.#storage.saveSettings(this.#state.settings);
    this.#storage.saveTheme(this.#state.theme);
    this.#storage.saveWallpaper(this.#state.wallpaper);
  }

  #restorePreferences(): void {
    const settings = this.#storage.getSettings();
    const theme = this.#storage.getTheme();
    const wallpaper = this.#storage.getWallpaper();

    this.#applyTheme(theme);
    this.#applyWallpaper(wallpaper);

    if (settings) {
      for (const [key, value] of Object.entries(settings)) {
        if (!(key in this.#state.settings)) continue;
        this.#state.settings[key as keyof MessengerState['settings']] = Boolean(value);
        this.#root
          .querySelector(`[data-setting="${key}"]`)
          ?.setAttribute('aria-checked', String(Boolean(value)));
      }
    }
    this.#syncPresence();
  }

  #syncPresence(): void {
    const online = this.#state.settings.online;
    this.#el.myPresence.classList.toggle('is-off', !online);
    this.#el.myStatus.textContent = online ? 'Online' : 'Appearing offline';
  }

  #insertEmoji(): void {
    const { input, send } = this.#el;
    const emojis = ['😊', '😂', '🙌', '👍', '❤️', '🔥', '🎉', '☕', '✨'];
    const emoji = emojis[Math.floor(Math.random() * emojis.length)];
    const start = (input as HTMLInputElement).selectionStart ?? (input as HTMLInputElement).value.length;
    const end = (input as HTMLInputElement).selectionEnd ?? start;
    (input as HTMLInputElement).setRangeText(emoji, start, end, 'end');
    input.focus();
    (send as HTMLButtonElement).disabled = false;
  }

  #renderEmptyState(): void {
    const { messages, chatHeader } = this.#el;
    messages.innerHTML = `
      <div class="empty-state">
        <div class="empty-icon">💬</div>
        <h3>No chats yet</h3>
        <p>Create your first chat to get started</p>
        <button class="btn-primary" data-action="create-chat">Create Chat</button>
      </div>
    `;
    chatHeader.innerHTML = '';
  }

  #createNewChat(): void {
    const chatName = prompt('Enter chat name:');
    if (!chatName || chatName.trim() === '') return;

    const isGroup = confirm('Is this a group chat?');
    const newChat = this.#createChat(chatName.trim(), isGroup);
    this.#chats.set(newChat.id, newChat);
    this.#state.activeId = newChat.id;
    this.#renderChatList();
    this.#selectChat(newChat.id, { animate: false });
    this.#drawer.close();
  }

  /* ----- Messaging ----- */

  #push(chat: Chat, author: string, text: string, status?: ChatMessage['status']): ChatMessage {
    const message: ChatMessage = {
      id: this.#nextId++,
      author,
      text,
      at: new Date(),
      status,
    };
    chat.messages.push(message);
    return message;
  }

  async #send(text: string): Promise<void> {
    const chat = this.#active;
    const message = this.#push(chat, 'me', text, 'sent');
    this.#appendMessage(chat, message);
    this.#renderChatList();

    // Save to LocalStorage
    this.#storage.saveMessage(chat.id, message);

    await wait(600);
    message.status = 'delivered';
    this.#updateTicks(chat, message);

    await wait(900);
    message.status = 'read';
    this.#updateTicks(chat, message);
  }

  /* ----- Calls ----- */

  #startCall(chat: Chat | undefined, video: boolean): void {
    if (!chat) return;
    const { call, callWho } = this.#el;
    callWho.innerHTML = String(html`
      ${this.#avatar(chat, 104)}
      <p class="call-name">${chat.name}</p>
      <p class="call-status" data-call-status>${video ? 'Starting video…' : 'Calling…'}</p>`);
    for (const button of call.querySelectorAll('[aria-pressed]')) {
      button.setAttribute('aria-pressed', 'false');
    }
    call.classList.remove('is-connected');
    (call as HTMLElement).hidden = false;
    motion.in(call, { y: 12, scale: 0.98 });
    (call.querySelector('[data-action="end-call"]') as HTMLElement)?.focus({ preventScroll: true });

    const status = callWho.querySelector('[data-call-status]');
    const session = {
      chat,
      video,
      startedAt: 0,
      timer: 0,
      connect: 0,
    };
    session.connect = window.setTimeout(() => {
      call.classList.add('is-connected');
      session.startedAt = Date.now();
      const tick = () => {
        const seconds = Math.floor((Date.now() - session.startedAt) / 1000);
        if (status) {
          status.textContent = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
        }
      };
      tick();
      session.timer = window.setInterval(tick, 1000) as unknown as number;
      motion.in(status, { y: 2 });
    }, 2200) as unknown as number;
    this.#call = session;
  }

  async #endCall(): Promise<void> {
    const session = this.#call;
    if (!session) return;
    this.#call = null;
    clearTimeout(session.connect);
    clearInterval(session.timer);

    const seconds = session.startedAt
      ? Math.round((Date.now() - session.startedAt) / 1000)
      : 0;
    this.#calls.unshift({
      chatId: session.chat.id,
      direction: 'outgoing',
      video: session.video,
      at: new Date(),
      minutes: seconds ? Math.max(1, Math.round(seconds / 60)) : undefined,
    });
    this.#renderCalls();

    const { call } = this.#el;
    await motion.out(call, { y: 12, scale: 0.98 });
    (call as HTMLElement).hidden = true;
    call.getAnimations().forEach((animation) => animation.cancel());
  }
}
