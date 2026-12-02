import re
from pathlib import Path
r = Path("server/src/modules/repos/repository.ts"); s = r.read_text()
s = s.replace("import { and, eq } from 'drizzle-orm';", "import { and, eq, ilike } from 'drizzle-orm';", 1)
i = s.rstrip().rfind("}")
s = s[:i] + """
  /** Search repos by name (repo picker). */
  async searchByName(q: string): Promise<RepoRow[]> {
    return this.db.select().from(t.repos).where(ilike(t.repos.name, `%${q}%`)).limit(20);
  }
}
"""
r.write_text(s)
v = Path("server/src/modules/repos/service.ts"); s = v.read_text()
i = s.rstrip().rfind("}")
s = s[:i] + """
  async search(_workspaceId: string, q: string) {
    const rows = await this.repo.searchByName(q);
    return rows.map((row) => ({ id: row.id, fullName: row.fullName }));
  }
}
"""
v.write_text(s)
o = Path("server/src/modules/repos/routes.ts"); s = o.read_text()
s = s.replace("import { RepoInput } from '@devdigest/shared';", "import { z } from 'zod';\nimport { RepoInput } from '@devdigest/shared';", 1)
anchor = "  app.post('/repos/:id/refresh'"
s = s.replace(anchor, """  app.get('/repos/search', { schema: { querystring: z.object({ q: z.string().min(1) }) } }, async (req) => {
    const { workspaceId } = await getContext(app.container, req);
    return service.search(workspaceId, req.query.q);
  });

""" + anchor, 1)
o.write_text(s)
