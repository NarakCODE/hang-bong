# HangBong (`hang-bong`)

Next.js App Router + Turborepo monorepo powered by Tailwind CSS v4 and [BoardUI](https://github.com/BoardUI/boardui) components in `@workspace/ui`.

## Development

```bash
pnpm dev
```

## Adding components

Add BoardUI components from inside `packages/ui`:

```bash
cd packages/ui && npx boardui@latest add <component> --yes
```

## Using components

Import shared UI components from `@workspace/ui/components/ui/*`:

```tsx
import { Button } from "@workspace/ui/components/ui/button"
```
