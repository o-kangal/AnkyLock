/**
 * Solid 2 drops an attribute set to `false`, but ARIA states such as `aria-pressed` mean something
 * different when absent, so they are written as the strings `"true"` and `"false"`.
 */
export const ariaBool = (value: boolean): 'true' | 'false' => (value ? 'true' : 'false');
