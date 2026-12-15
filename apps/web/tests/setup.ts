import { flush } from 'solid-js';

/**
 * A browser runs each user event as its own task, and Solid 2 applies writes in the microtasks
 * after it. jsdom tests dispatch events back to back without yielding, so the outermost dispatch
 * applies those writes before the test reads the DOM, as the browser would by then.
 */
let depth = 0;
const flushAfter = <A extends unknown[], R>(run: (this: EventTarget, ...args: A) => R) =>
  function (this: EventTarget, ...args: A): R {
    depth++;
    try {
      return run.apply(this, args);
    } finally {
      depth--;
      if (depth === 0) flush();
    }
  };

EventTarget.prototype.dispatchEvent = flushAfter(EventTarget.prototype.dispatchEvent);
HTMLElement.prototype.click = flushAfter(HTMLElement.prototype.click);
// Vitest copies jsdom's window methods onto the global object, past the prototype above.
window.dispatchEvent = flushAfter(window.dispatchEvent.bind(window));
