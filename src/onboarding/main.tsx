import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../shared/page.css';
import { Onboarding } from './Onboarding';

const container = document.getElementById('root');
if (container === null) throw new Error('#root element missing');
createRoot(container).render(
  <StrictMode>
    <Onboarding />
  </StrictMode>,
);
