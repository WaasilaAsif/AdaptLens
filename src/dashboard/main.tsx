import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/page.css';
import { Dashboard } from './Dashboard';

const container = document.getElementById('root');
if (container === null) throw new Error('#root element missing');
createRoot(container).render(
  <StrictMode>
    <Dashboard />
  </StrictMode>,
);
