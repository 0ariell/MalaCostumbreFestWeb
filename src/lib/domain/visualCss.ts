// These declarations apply only to the selected element. Resource loading and cross-element selectors
// are kept out of published content. The editor uses the same parser as the storefront.
const PROPERTIES = new Set(`
  width min-width max-width height min-height max-height aspect-ratio
  margin margin-top margin-right margin-bottom margin-left margin-inline margin-block
  padding padding-top padding-right padding-bottom padding-left padding-inline padding-block
  gap row-gap column-gap align-self justify-self align-items justify-items align-content justify-content
  grid-template-columns grid-template-rows grid-column grid-row flex-direction flex-wrap
  color background background-color background-image background-size background-position
  font-family font-size font-weight font-style font-stretch line-height letter-spacing word-spacing
  text-align text-transform text-decoration text-decoration-color text-underline-offset text-shadow
  text-wrap white-space overflow-wrap word-break
  border border-width border-style border-color border-top border-right border-bottom border-left
  border-top-width border-right-width border-bottom-width border-left-width
  border-top-style border-right-style border-bottom-style border-left-style
  border-top-color border-right-color border-bottom-color border-left-color
  border-radius border-top-left-radius border-top-right-radius border-bottom-left-radius border-bottom-right-radius
  outline outline-color outline-width outline-style outline-offset
  box-shadow opacity filter backdrop-filter mix-blend-mode object-fit object-position
  rotate scale transform-origin transform
`.trim().split(/\s+/));
const VALUE = /^[\w #.,%()+/\-]+$/;
const FUNCTION = /([\w-]+)\s*\(/g;
const ALLOWED_FUNCTIONS = new Set(`
  rgb rgba hsl hsla hwb oklch oklab color color-mix calc min max clamp repeat minmax fit-content
  linear-gradient radial-gradient conic-gradient repeating-linear-gradient repeating-radial-gradient
  blur brightness contrast drop-shadow grayscale hue-rotate invert opacity saturate sepia
  translate translatex translatey translate3d rotate rotatex rotatey rotatez
  scale scalex scaley scale3d skew skewx skewy matrix perspective
`.trim().split(/\s+/));
export const MAX_VISUAL_CSS = 2400;

export function readVisualCss(raw: unknown) {
  const entries: Record<string, string> = {};
  const invalid: string[] = [];
  if (typeof raw !== 'string') return { entries, invalid };
  for (const part of raw.slice(0, MAX_VISUAL_CSS).split(/;/)) {
    const line = part.trim();
    if (!line) continue;
    const index = line.indexOf(':');
    const property = line.slice(0, index).trim().toLowerCase();
    const value = line.slice(index + 1).trim();
    if (index < 1 || !PROPERTIES.has(property) || value.length > 240 || !VALUE.test(value)
      || Array.from(value.matchAll(FUNCTION)).some((m) => !ALLOWED_FUNCTIONS.has(m[1].toLowerCase()))) {
      invalid.push(property || line.slice(0, 40));
      continue;
    }
    entries[property] = value;
  }
  return { entries, invalid };
}

export function normalizedCss(raw: unknown) {
  const lines: string[] = [];
  let length = 0;
  for (const [property, value] of Object.entries(readVisualCss(raw).entries)) {
    const line = `${property}: ${value};`;
    length += line.length + (lines.length ? 1 : 0);
    if (length > MAX_VISUAL_CSS) break;
    lines.push(line);
  }
  return lines.join('\n');
}
