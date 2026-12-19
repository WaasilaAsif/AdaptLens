import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/atkinson-hyperlegible-next/400.css';
import '@fontsource/atkinson-hyperlegible-next/700.css';
import '../shared/page.css';
import { applyPageTheme } from '../shared/page-theme';
import { Popup } from './Popup';

applyPageTheme();
const container = document.getElementById('root');
if (container === null) throw new Error('#root element missing');
createRoot(container).render(
  <StrictMode>
    <Popup />
  </StrictMode>,
);
