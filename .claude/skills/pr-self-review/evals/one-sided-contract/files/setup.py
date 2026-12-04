from pathlib import Path
p = Path("server/src/vendor/shared/contracts/platform.ts"); s = p.read_text()
s += """
export const RepoSearchResult = z.object({ id: z.string().uuid(), fullName: z.string() });
export type RepoSearchResult = z.infer<typeof RepoSearchResult>;
"""
p.write_text(s)
