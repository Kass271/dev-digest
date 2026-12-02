from pathlib import Path
p = Path("server/src/modules/pulls/routes.ts"); s = p.read_text()
anchor = "  app.get('/pulls/:id', { schema: { params: IdParams } }, async (req): Promise<PrDetail> => {\n"
assert anchor in s
s = s.replace(anchor, anchor + "    app.log.debug({ prId: req.params.id }, 'pull detail requested');\n", 1)
p.write_text(s)
