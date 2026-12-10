/**
 * LocalStorageService - Client-side persistence for chat data
 * Provides methods to store and retrieve chats, messages, and settings
 */

import type { Chat, ChatMessage, MessengerState } from '../components/Messenger/Messenger.types';

const STORAGE_KEYS = {
  CHATS: 'synco_chats',
  MESSAGES: 'synco_messages',
  SETTINGS: 'synco_settings',
  CALLS: 'synco_calls',
} as const;

export class LocalStorageService {
  private storage: Storage;

  constructor() {
    this.storage = window.localStorage;
  }

  /**
   * Generate a unique ID for new items
   */
  generateId(): string {
    return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  }

  /**
   * Save or update a chat
   */
  saveChat(chat: Chat): void {
    const chats = this.getAllChats();
    const index = chats.findIndex((c) => c.id === chat.id);
    if (index >= 0) {
      chats[index] = chat;
    } else {
      chats.push(chat);
    }
    this.setItem(STORAGE_KEYS.CHATS, chats);
  }

  /**
   * Retrieve a chat by ID
   */
  getChat(id: string): Chat | null {
    const chats = this.getAllChats();
    return chats.find((c) => c.id === id) || null;
  }

  /**
   * Get all chats
   */
  getAllChats(): Chat[] {
    return this.getItem<Chat[]>(STORAGE_KEYS.CHATS) || [];
  }

  /**
   * Delete a chat
   */
  deleteChat(id: string): void {
    const chats = this.getAllChats().filter((c) => c.id !== id);
    this.setItem(STORAGE_KEYS.CHATS, chats);
    this.deleteMessages(id);
  }

  /**
   * Save a message to a chat
   */
  saveMessage(chatId: string, message: ChatMessage): void {
    const allMessages = this.getAllMessages();
    const chatMessages = allMessages[chatId] || [];
    chatMessages.push(message);
    allMessages[chatId] = chatMessages;
    this.setItem(STORAGE_KEYS.MESSAGES, allMessages);

    // Update chat's last message timestamp
    const chat = this.getChat(chatId);
    if (chat) {
      chat.messages.push(message);
      this.saveChat(chat);
    }
  }

  /**
   * Get messages for a specific chat
   */
  getMessages(chatId: string): ChatMessage[] {
    const allMessages = this.getAllMessages();
    return allMessages[chatId] || [];
  }

  /**
   * Get all messages (indexed by chat ID)
   */
  private getAllMessages(): Record<string, ChatMessage[]> {
    return this.getItem<Record<string, ChatMessage[]>>(STORAGE_KEYS.MESSAGES) || {};
  }

  /**
   * Delete all messages for a chat
   */
  private deleteMessages(chatId: string): void {
    const allMessages = this.getAllMessages();
    delete allMessages[chatId];
    this.setItem(STORAGE_KEYS.MESSAGES, allMessages);
  }

  /**
   * Save settings
   */
  saveSettings(settings: MessengerState['settings']): void {
    this.setItem(STORAGE_KEYS.SETTINGS, settings);
  }

  /**
   * Get settings
   */
  getSettings(): MessengerState['settings'] | null {
    return this.getItem<MessengerState['settings']>(STORAGE_KEYS.SETTINGS);
  }

  /**
   * Save theme preference
   */
  saveTheme(theme: 'light' | 'dark'): void {
    this.storage.setItem('synco_theme', theme);
  }

  /**
   * Get theme preference
   */
  getTheme(): 'light' | 'dark' {
    return (this.storage.getItem('synco_theme') as 'light' | 'dark') || 'light';
  }

  /**
   * Save wallpaper preference
   */
  saveWallpaper(wallpaper: MessengerState['wallpaper']): void {
    this.storage.setItem('synco_wallpaper', wallpaper);
  }

  /**
   * Get wallpaper preference
   */
  getWallpaper(): MessengerState['wallpaper'] {
    return (this.storage.getItem('synco_wallpaper') as MessengerState['wallpaper']) || 'default';
  }

  /**
   * Generic helper to set an item in storage
   */
  private setItem<T>(key: string, value: T): void {
    try {
      this.storage.setItem(key, JSON.stringify(value));
    } catch (error) {
      console.error(`Failed to save ${key} to localStorage:`, error);
    }
  }

  /**
   * Generic helper to get an item from storage
   */
  private getItem<T>(key: string): T | null {
    try {
      const item = this.storage.getItem(key);
      return item ? JSON.parse(item) : null;
    } catch (error) {
      console.error(`Failed to read ${key} from localStorage:`, error);
      return null;
    }
  }

  /**
   * Clear all data (useful for testing)
   */
  clearAll(): void {
    Object.values(STORAGE_KEYS).forEach((key) => {
      this.storage.removeItem(key);
    });
    this.storage.removeItem('synco_theme');
    this.storage.removeItem('synco_wallpaper');
  }
}
