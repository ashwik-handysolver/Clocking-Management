import { cx } from "../ui";

/**
 * The Clockwork mark as it sits inside the app: the same shape as public/clockwork-icon.svg,
 * but a flat tile in the app's indigo with no glow, so it doesn't outshine the page.
 * The full-colour file stays for the favicon and the sign-in panel.
 */
export default function BrandMark({ className }) {
  return (
    <svg viewBox="0 0 360 360" aria-hidden="true" className={cx("shrink-0 text-indigo-600 dark:text-indigo-500", className)}>
      <rect width="360" height="360" rx="84" fill="currentColor" />
      <path d="M180 62 A118 118 0 0 0 62 180 A118 118 0 0 0 190.2 297.6" fill="none" stroke="#fff" strokeWidth="32" />
      <circle cx="180" cy="62" r="16" fill="#fff" />
      <path d="M180 298 A118 118 0 0 0 298 180" fill="none" stroke="#fdba74" strokeWidth="32" />
      <circle cx="298" cy="180" r="16" fill="#fdba74" />
      <line x1="180" y1="180" x2="256" y2="104" stroke="#fff" strokeWidth="24" strokeLinecap="round" />
      <circle cx="180" cy="180" r="25" fill="#fff" />
    </svg>
  );
}
