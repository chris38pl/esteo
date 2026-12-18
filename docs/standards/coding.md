// docs\standards\coding.md

# Coding Standards

- Use TypeScript everywhere
- Use Zod validation
- Never access Prisma directly from components
- Business logic should live in services
- Database access should happen through repositories
- Use feature-based architecture
- No inline types in components
- Prefer server components
- Use server actions for mutations
- Use repositories for database access
- Client components see only the translation messages their layout sends (`src/i18n/client-message-scopes.ts`): when one uses a new namespace or key, add it to a scope; `npm run i18n:check` names what is missing
- Load dialogs, sheets and popovers that first paint does not need with `next/dynamic`, mounted on first open (`useHasOpened`)
