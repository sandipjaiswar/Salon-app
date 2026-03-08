/** Generates a unique id string with an optional prefix (e.g. 'c_', 'm_'). */
export function uid(prefix = ''): string {
  return `${prefix}${Math.random().toString(16).slice(2)}_${Date.now().toString(16)}`;
}
