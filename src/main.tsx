import { StrictMode } from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import { App } from './App';
import './styles/app.css';

const container = document.getElementById('root');

if (container) {
  const tree = (
    <StrictMode>
      <App />
    </StrictMode>
  );

  if (container.hasChildNodes() && container.innerHTML.trim() !== '<!--app-html-->') {
    hydrateRoot(container, tree);
  } else {
    createRoot(container).render(tree);
  }
}
