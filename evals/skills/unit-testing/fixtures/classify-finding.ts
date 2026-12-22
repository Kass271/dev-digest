import { z } from 'zod';

export const FindingClassSchema = z.object({
  severity: z.enum(['low', 'medium', 'high']),
  category: z.string().min(1),
  confidence: z.number().min(0).max(1),
});
export type FindingClass = z.infer<typeof FindingClassSchema>;

export interface LlmProvider {
  completeStructured<T>(req: { system: string; prompt: string; schema: z.ZodType<T> }): Promise<T>;
}

export async function classifyFinding(llm: LlmProvider, title: string, rationale: string): Promise<FindingClass> {
  const res = await llm.completeStructured({
    system: 'Classify the review finding. Reply with severity, category and confidence.',
    prompt: `${title}\n\n${rationale}`,
    schema: FindingClassSchema,
  });
  if (res.confidence < 0.3) {
    return { ...res, severity: 'low' };
  }
  return res;
}
