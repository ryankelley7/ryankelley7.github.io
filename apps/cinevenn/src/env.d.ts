/** False only in a production build. vite.config.ts sets it. */
declare const __EMULATORS__: boolean;

interface ImportMetaEnv {
  /** In the mode "emulators": where the API answers. */
  readonly VITE_API_URL?: string;
  /** In the mode "emulators": where the Auth emulator answers. */
  readonly VITE_AUTH_EMULATOR_URL?: string;
}
