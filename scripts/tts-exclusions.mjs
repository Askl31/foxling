export const TTS_EXCLUSIONS = [
  {
    slug: 'find-the-black-one-ghe',
    text: 'Find the black one!',
    reason: 'HTTP 403 guardrail_violation, code 1920, signalé par Mistral pour ce texte.',
    fallback: 'browser-speech',
  },
];

const excludedSlugs = new Set(TTS_EXCLUSIONS.map((exclusion) => exclusion.slug));

export function isTtsExcluded(slug) {
  return excludedSlugs.has(slug);
}
