import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../index.css';
import ToolboxPage from './ToolboxPage';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ToolboxPage />
  </StrictMode>,
);
