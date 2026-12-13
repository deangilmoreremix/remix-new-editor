import { useEffect, useState } from 'react';
import { onTemplateFonts, templateFontsLoaded } from './templateFonts';

/** 0 until the template display fonts are registered, then 1. Put it in the dependencies of anything that draws or measures text, so it redraws once with the real faces. */
export function useTemplateFonts(): number {
  const [v, setV] = useState(templateFontsLoaded() ? 1 : 0);
  useEffect(() => onTemplateFonts(() => setV(1)), []);
  return v;
}
