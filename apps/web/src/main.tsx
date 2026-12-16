import { render } from '@solidjs/web';
import { App } from './App.jsx';
import { applyTheme, initialTheme } from './theme/colorScheme.js';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root element');
// Before the first render, so the stored mode and theme never flash another one.
applyTheme(initialTheme());
render(() => <App />, root);

