import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '../shared/page.css';
import { Dashboard } from './Dashboard';

const container = document.getElementById('root');
if (container === null) throw new Error('#root element missing');
createRoot(container).render(
  <StrictMode>
    <Dashboard />
  </StrictMode>,
);
