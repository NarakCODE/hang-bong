# HangBong (`hang-bong`)

Next.js App Router + Turborepo monorepo powered by Tailwind CSS v4 and NarakUI (`@narakui`) components in `@workspace/ui`.

## Development

```bash
pnpm dev
```

## Adding components

Add components from the `@narakui` registry into `packages/ui`:

```bash
pnpm dlx shadcn@latest add @narakui/<component> --cwd packages/ui
```

## Using components

Import shared UI components from `@workspace/ui/components/ui/*`:

```tsx
import { Button } from "@workspace/ui/components/ui/button"
```
