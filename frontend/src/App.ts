import { Messenger } from './components/Messenger';
import { LocalStorageService } from './services/LocalStorageService';

export class App {
  private root: HTMLElement;

  constructor() {
    this.root = document.getElementById('app') as HTMLElement;
  }

  async mount(): Promise<void> {
    // Load CSS
    await this.loadStyles();

    // Initialize LocalStorageService
    const storage = new LocalStorageService();

    // Initialize Messenger
    new Messenger(this.root, storage);
  }

  private async loadStyles(): Promise<void> {
    return new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = '/src/components/Messenger/Messenger.css';
      link.onload = () => resolve();
      link.onerror = reject;
      document.head.appendChild(link);
    });
  }
}
