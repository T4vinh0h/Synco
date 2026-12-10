import { App } from './App';

const app = new App();
app.mount().catch((error) => {
  console.error('Failed to mount app:', error);
  document.getElementById('app')!.innerHTML = `
    <div style="padding: 2rem; text-align: center; color: #ef4444;">
      <h2>Error loading application</h2>
      <p>${error.message}</p>
    </div>
  `;
});
