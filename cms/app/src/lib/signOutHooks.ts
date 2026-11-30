const hooks = new Set<() => void>();

/** Registers cleanup that runs when the user signs out (or a different user signs in). */
export const onSignedOut = (fn: () => void) => { hooks.add(fn); };
export const runSignOutHooks = () => hooks.forEach((fn) => fn());
