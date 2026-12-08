/**
 * Keys this app saves in the browser (localStorage). They used to carry the
 * template's "friscontech-" prefix; LEGACY maps each old key to its new name so
 * a saved theme, sidebar choice or invoice bank account survives the rename.
 */
export const STORAGE_KEYS = {
  theme: "giggles-theme",
  sidebarCollapsed: "giggles-sidebar-collapsed",
  invoiceAccount: "giggles-invoice-account",
  /** Set while a password-reset link is open and no new password is saved yet. */
  passwordRecovery: "giggles-password-recovery",
  /** The signed-out client for invite pages. It never saves a session. */
  publicAuth: "giggles-public",
} as const;

export const LEGACY_STORAGE_KEYS: Record<string, string> = {
  "friscontech-theme": STORAGE_KEYS.theme,
  "friscontech-sidebar-collapsed": STORAGE_KEYS.sidebarCollapsed,
  "friscontech-invoice-account": STORAGE_KEYS.invoiceAccount,
  "friscontech-public": STORAGE_KEYS.publicAuth,
};

type KeyValueStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Move each old key's value to its new key. A value already under the new key
 * wins. Safe to run any number of times; does nothing once the old keys are gone.
 */
export function migrateLegacyStorage(store: KeyValueStore): void {
  for (const [oldKey, newKey] of Object.entries(LEGACY_STORAGE_KEYS)) {
    try {
      const old = store.getItem(oldKey);
      if (old === null) continue;
      if (store.getItem(newKey) === null) store.setItem(newKey, old);
      store.removeItem(oldKey);
    } catch {
      // Storage unavailable (private mode): nothing to keep.
    }
  }
}

/** The same migration as inline JavaScript, for the <head> boot script that runs before the app. */
export const MIGRATE_STORAGE_SNIPPET = `var m=${JSON.stringify(LEGACY_STORAGE_KEYS)};for(var o in m){try{var x=localStorage.getItem(o);if(x!==null){if(localStorage.getItem(m[o])===null)localStorage.setItem(m[o],x);localStorage.removeItem(o);}}catch(e){}}`;
