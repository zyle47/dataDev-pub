interface ImportMetaEnv {
  /** "local" keeps everything in the browser; anything else talks to the backend. */
  readonly VITE_STORAGE?: string
  /** Where the backend is, when it is not under /api on the same address. */
  readonly VITE_API_URL?: string
  /** Shows a way back to the site the app is part of. */
  readonly VITE_HOME_URL?: string
}
