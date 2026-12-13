import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { loadSidebarTheme } from '../core/storage';
import '../index.css';
import TodoPage from './TodoPage';

const reminderMode = new URLSearchParams(window.location.search).get('reminder') === '1';
if (reminderMode) document.title = 'MarkDock — 待办提醒';

const colorScheme = window.matchMedia('(prefers-color-scheme: dark)');
void loadSidebarTheme().then((theme) => {
  const applyTheme = () => {
    document.documentElement.classList.toggle('dark', theme === 'dark' || (theme === 'system' && colorScheme.matches));
  };
  applyTheme();
  if (theme === 'system') colorScheme.addEventListener('change', applyTheme);
});

createRoot(document.getElementById('root')!).render(
  <StrictMode><TodoPage reminderMode={reminderMode} /></StrictMode>,
);
