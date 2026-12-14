import { describe, it, expect } from "vitest";
import { githubFileUrl } from "./github-urls";

describe("githubFileUrl", () => {
  it("encodes each path segment of a GitHub file link and keeps the separators", () => {
    expect(githubFileUrl("acme/app", "main", "docs/my file#1.md")).toBe(
      "https://github.com/acme/app/blob/main/docs/my%20file%231.md",
    );
    expect(githubFileUrl("acme/app", "release/1.0", "a?.ts")).toBe(
      "https://github.com/acme/app/blob/release%2F1.0/a%3F.ts",
    );
  });
});
