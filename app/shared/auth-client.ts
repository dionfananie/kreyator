import { createAuthClient } from "better-auth/react";

// Same-origin client for /api/auth/*. Safe in the browser: holds no secrets.
export const authClient = createAuthClient();
