/** Crate's Google web client ID (public, not a secret). On its own so the site's root layout can read it without the rest of sync. */
export const GOOGLE_CLIENT_ID = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "1037182807660-s975pj9oeak9l2h4cisq6em45o1lsdcl.apps.googleusercontent.com";
export const driveSyncSetUp = GOOGLE_CLIENT_ID.length > 0;
