import { cx } from "../ui";

/*
 * The Clockwork brand, from the files in public/: the icon alone, or the full logo (icon + name).
 * Each comes in a light-mode and a dark-mode file; the one for the current theme is shown.
 * `onDark`: always use the dark-mode file (for a dark or coloured background).
 */

function Themed({ light, dark, alt, onDark, className }) {
  if (onDark) return <img src={dark} alt={alt} className={className} />;
  return (
    <>
      <img src={light} alt={alt} className={cx(className, "dark:hidden")} />
      <img src={dark} alt={alt} className={cx(className, "hidden dark:block")} />
    </>
  );
}

/** The icon alone (square). */
export function BrandIcon({ className, onDark }) {
  return <Themed light="/clockwork-icon-light.svg" dark="/clockwork-icon-dark.svg" alt="" onDark={onDark} className={cx("shrink-0", className)} />;
}

/** Icon and name together (set the height; the width follows). */
export function BrandLogo({ className, onDark }) {
  return <Themed light="/clockwork-logo-light.svg" dark="/clockwork-logo-dark.svg" alt="Clockwork" onDark={onDark} className={cx("w-auto max-w-none shrink-0", className)} />;
}

/*
 * The wordmark alone, cropped from the logo file (not redrawn), so it can be sized apart from the icon.
 * The crop is the letters' own box in the file (x 204–911.6, y 38.68–122.52); set the height, the width follows.
 */
const WORD_BOX = "204 38.68 707.6 83.84";

export function BrandWordmark({ className, onDark }) {
  const image = (href, extra) => <image href={href} width="912" height="160" className={extra} />;
  return (
    <svg viewBox={WORD_BOX} role="img" aria-label="Clockwork" className={cx("w-auto shrink-0", className)}>
      {onDark ? (
        image("/clockwork-logo-dark.svg")
      ) : (
        <>
          {image("/clockwork-logo-light.svg", "dark:hidden")}
          {image("/clockwork-logo-dark.svg", "hidden dark:inline")}
        </>
      )}
    </svg>
  );
}
