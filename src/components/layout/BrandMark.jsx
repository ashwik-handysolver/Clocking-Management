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
