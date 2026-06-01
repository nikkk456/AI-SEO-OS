/**
 * ThemeStyles — injects the SHELL_CSS stylesheet exactly once into the DOM.
 *
 * Putting the CSS through a single <style> tag (rather than importing a .css
 * file) keeps the entire shell self-contained inside `components/shell/` and
 * means there is no build-time CSS pipeline change.
 *
 * The component renders nothing and runs only at mount.
 */
import { useEffect } from 'react';
import { SHELL_CSS } from './theme';

const STYLE_ID = 'aiseo-shell-theme';

export function ThemeStyles() {
  useEffect(() => {
    if (document.getElementById(STYLE_ID)) return;
    const style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent = SHELL_CSS;
    document.head.appendChild(style);
  }, []);
  return null;
}
