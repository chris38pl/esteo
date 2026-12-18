<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes - APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Test account (localhost and preview)

To check signed-in screens, sign in with the shared test account instead of asking the user to log in or test by hand.

- Credentials: `TEST_USER_EMAIL` / `TEST_USER_PASSWORD` in `.env.test.local` at the root of the main checkout. The file is git-ignored, so a worktree does not have it: the first line of `git worktree list` is the main checkout's path. Never print the password or commit it.
- Works on `localhost` and on preview (`preview.esteo.app`, built from the `staging` branch). Both use the Clerk development instance, and the preview database (Neon `staging` branch) has this user as owner of its own workspace "Elektro Junior" (Free plan). It does not work on production: `esteo.app` uses the live Clerk instance.
- The account has no 2FA and no new-device check.
- To test sign-up, create a new account with an email that contains `+clerk_test` (for example `agent+clerk_test@example.com`). The Clerk development instance accepts the verification code `424242`.
- On preview, keep test changes inside this account's workspace and leave other users' workspaces alone.
