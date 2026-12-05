import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './auth/AuthRoot.js';
import './styles.css';
import './reports/reports.css';
import './brand.css';

const root = document.getElementById('root');
if (!root) throw new Error('Não foi possível iniciar a interface.');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
