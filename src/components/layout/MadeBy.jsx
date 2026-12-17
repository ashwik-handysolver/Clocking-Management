import { cx } from "../ui";

/**
 * "Made with love by Handysolver © <year>": a quiet credit line. `textClass` lets the words fade (the heart stays).
 * `compact`: a touch smaller and tighter, so it fits on one line in the sidebar.
 */
export default function MadeBy({ className, textClass, compact }) {
  return (
    <p
      className={cx(
        "flex items-center whitespace-nowrap text-stone-500 dark:text-zinc-400",
        compact ? "gap-1.5 text-[10.5px] tracking-tight" : "gap-2 text-[11px]",
        className,
      )}
    >
      {/* The emoji's ink sits ~1px above the middle of the lowercase letters; nudge it down to line up. */}
      <span aria-hidden="true" className="w-4 shrink-0 translate-y-px text-center text-xs leading-none">🧡</span>
      <span className={textClass}>Made with love by Handysolver © {new Date().getFullYear()}</span>
    </p>
  );
}
