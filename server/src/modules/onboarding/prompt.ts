import { ONBOARDING_SECTION_IDS } from '@devdigest/shared';
import { wrapUntrusted, type PromptSectionInfo } from '@devdigest/reviewer-core';
import { renderPrompt } from '../../platform/prompts.js';
import { PROMPT_SECTIONS } from './constants.js';
import type { BoundedInputs } from './helpers.js';

/**
 * The narrative prompt. Instructions come from `prompts/onboarding.system.md`;
 * every repository-derived text goes into an untrusted block of the user message.
 */

export interface OnboardingPromptSection {
  name: string;
  source: PromptSectionInfo['source'];
  /** As it appears in the prompt. For sizing only — never log it. */
  text: string;
  wrapped: boolean;
}

export interface OnboardingPrompt {
  system: string;
  user: string;
  sections: OnboardingPromptSection[];
}

/** `owner/name` as GitHub allows it; anything else is left out of the prompt. */
const REPO_FULL_NAME = /^[\w.-]{1,100}\/[\w.-]{1,100}$/;

export async function buildOnboardingMessages(
  bounded: BoundedInputs,
  repoFullName: string,
): Promise<OnboardingPrompt> {
  const system = await renderPrompt('onboarding.system.md', {
    sections: ONBOARDING_SECTION_IDS.map((id) => `- ${id}`).join('\n'),
    language: 'English',
  });
  const sections: OnboardingPromptSection[] = [
    { name: PROMPT_SECTIONS.system, source: 'builtin', text: system, wrapped: false },
  ];
  const blocks: string[] = [];
  if (REPO_FULL_NAME.test(repoFullName)) blocks.push(`Repository: ${repoFullName}`);

  const add = (
    name: string,
    source: OnboardingPromptSection['source'],
    heading: string,
    label: string,
    content: string | null,
  ) => {
    if (!content) return;
    const text = `## ${heading}\n${wrapUntrusted(label, content)}`;
    blocks.push(text);
    sections.push({ name, source, text, wrapped: true });
  };

  add(PROMPT_SECTIONS.readme, 'repo_doc', 'README', 'readme', bounded.readme);
  for (const m of bounded.manifests) {
    const name = PROMPT_SECTIONS.manifest(m.name);
    add(name, 'repo_doc', `Manifest ${m.name}`, name, m.text);
  }
  add(PROMPT_SECTIONS.repoMap, 'repo_intel', 'Repository map', 'repo-map', bounded.repoMap);
  add(PROMPT_SECTIONS.rankedPaths, 'repo_intel', 'Highest-ranked files', 'ranked-paths', bounded.rankedPaths);
  add(PROMPT_SECTIONS.readingPath, 'repo_intel', 'Reading path', 'reading-path', bounded.readingPath);
  add(PROMPT_SECTIONS.criticalFiles, 'repo_intel', 'Critical files', 'critical-files', bounded.criticalFiles);

  return { system, user: blocks.join('\n\n'), sections };
}
