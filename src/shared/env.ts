/**
 * True in builds made with `npm run build:dev` (Vite mode "development").
 * Used for test-only conveniences, such as a 1-minute focus session; release
 * builds (`npm run build`) never contain them.
 */
export const IS_DEV_BUILD = import.meta.env.MODE === 'development';
