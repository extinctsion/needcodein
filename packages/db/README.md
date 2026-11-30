# @needcode/db

Prisma schema, generated client and shared helpers for [needcode.in](https://github.com/extinctsion/needcodein) and its admin app.

- Install, release and versioning rules: [`docs/db-package.md`](https://github.com/extinctsion/needcodein/blob/main/docs/db-package.md)
- Model reference: [`docs/database.md`](https://github.com/extinctsion/needcodein/blob/main/docs/database.md)
- Changes: [`CHANGELOG.md`](CHANGELOG.md)

```ts
import { getDb, featureArticle } from "@needcode/db"; // server only
import { ArticleStatus } from "@needcode/db/enums"; // safe in client components
import { RESERVED_SLUGS, MAX_PROPOSED_TAGS } from "@needcode/db/rules"; // safe in client components
```

This package ships the client only. Migrations live in the needcodein repo and run only from its deploy pipeline.
