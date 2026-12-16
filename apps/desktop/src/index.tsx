import { render } from '@solidjs/web';
import { App } from './App.jsx';
import { applyTheme, initialTheme } from '@ankylock/web/workspace';
import { drawsWindowCorners, TRANSPARENT_WINDOW_ATTRIBUTE } from './windowFrame.js';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
if (drawsWindowCorners()) {
  document.documentElement.setAttribute(TRANSPARENT_WINDOW_ATTRIBUTE, '');
  document.body.style.background = 'transparent';
}
// Before the first render, so the stored mode and theme never flash another one.
applyTheme(initialTheme());
render(() => <App />, root);
