# Contributing

Use Node.js 22.22.2 or later. Install dependencies and check your changes with:

```bash
npm ci
npm run build -- --output ./dist
npm run typecheck
npm run lint
```

Use `npm run dev` to try the extension in Raycast. Open pull requests with extension changes against `main`. Put new or updated tests in a separate pull request against `dev`, where you can run `npm test`.

Use sample Discord links and screenshots. Keep personal chat IDs, invite links, and messages out of issues and pull requests.
