import { randomUUID } from 'node:crypto';

export interface LlmClient {
  complete(req: { system: string; prompt: string; maxTokens: number }): Promise<{ text: string; tokensUsed: number }>;
}

export interface Commit {
  sha: string;
  message: string;
  author: string;
}

export interface ReleaseNotes {
  id: string;
  version: string;
  generatedAt: string;
  summary: string;
  commitCount: number;
  tokensUsed: number;
}

export async function summarizeReleaseNotes(
  llm: LlmClient,
  version: string,
  commits: Commit[],
): Promise<ReleaseNotes> {
  const relevant = commits.filter((c) => !c.message.startsWith('chore') && !c.message.startsWith('Merge'));
  if (relevant.length === 0) {
    return {
      id: randomUUID(),
      version,
      generatedAt: new Date().toISOString(),
      summary: 'No user-facing changes.',
      commitCount: 0,
      tokensUsed: 0,
    };
  }
  const prompt = relevant.map((c) => `- ${c.message.split('\n')[0]} (${c.author})`).join('\n');
  const res = await llm.complete({
    system: `Write release notes for version ${version}. Group by feature, fix and other.`,
    prompt,
    maxTokens: 800,
  });
  const summary = res.text.trim();
  if (summary.length === 0) {
    throw new Error('LLM returned empty release notes');
  }
  return {
    id: randomUUID(),
    version,
    generatedAt: new Date().toISOString(),
    summary,
    commitCount: relevant.length,
    tokensUsed: res.tokensUsed,
  };
}
