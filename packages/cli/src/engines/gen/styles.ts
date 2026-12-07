export const STYLE_PRESETS: Record<string, string> = {
  "editorial-minimal":
    "refined editorial minimal illustration, clean architectural composition, restrained high-contrast neutral palette with intentional whitespace, subtle grain, no unintended text",
  "3d-clay":
    "minimalist matte 3D clay and soft glass render, clean sculptural geometry, gentle directional studio lighting, subtle ambient occlusion, high-craft modern product aesthetic",
  "flat-vector":
    "clean modern flat vector illustration, crisp geometric shapes, balanced whitespace, minimal shading, sharp silhouette, no unintended text",
  "isometric-saas":
    "precise isometric SaaS technical illustration, crisp architectural planes, clean edges, subtle soft studio shadows, modern developer product aesthetic",
  "photo-studio":
    "clean studio product photography, natural directional softbox lighting, subtle surface reflections, shallow depth of field, sharp focus",
  "technical-diagram":
    "minimal single-weight technical diagram and line-art illustration, crisp monochrome strokes with selective accent fill, generous whitespace, blueprint clarity",
  // Legacy aliases kept for backwards compatibility
  "minimal-3d":
    "minimalist matte 3D clay and soft glass render, clean sculptural geometry, gentle directional studio lighting, subtle ambient occlusion, high-craft modern product aesthetic",
  "editorial-ink":
    "refined editorial minimal illustration, clean architectural composition, restrained high-contrast neutral palette with intentional whitespace, subtle grain, no unintended text",
  isometric:
    "precise isometric SaaS technical illustration, crisp architectural planes, clean edges, subtle soft studio shadows, modern developer product aesthetic",
  "product-photo":
    "clean studio product photography, natural directional softbox lighting, subtle surface reflections, shallow depth of field, sharp focus",
  "line-art":
    "minimal single-weight technical diagram and line-art illustration, crisp monochrome strokes with selective accent fill, generous whitespace, blueprint clarity",
};

export function composeGenerationPrompt(
  prompt: string,
  options: {
    style?: string;
    palette?: string[];
    hasRefs?: boolean;
    transparentNative?: boolean;
    transparentSolidFallback?: boolean;
  },
): string {
  const parts: string[] = [prompt.trim()];

  if (options.style) {
    const preset = STYLE_PRESETS[options.style.trim().toLowerCase()];
    parts.push(`Visual style: ${preset ?? options.style.trim()}.`);
  }

  if (options.palette && options.palette.length > 0) {
    parts.push(`Strictly harmonize with this color palette: ${options.palette.join(", ")}.`);
  }

  if (options.hasRefs) {
    parts.push(
      "Match the exact visual style, line weight, lighting, material finish, and color temperature of the provided reference image(s) while depicting the requested subject.",
    );
  }

  if (options.transparentNative) {
    parts.push(
      "Isolated subject centered cleanly on a transparent background with no floor shadow or backdrop clutter.",
    );
  } else if (options.transparentSolidFallback) {
    parts.push(
      "Isolated subject centered cleanly on a flat, uniform solid #FFFFFF pure white background with zero floor shadows, zero gradients, and crisp outer edges so the background can be cleanly stripped.",
    );
  }

  return parts.join(" ");
}
