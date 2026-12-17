import { useState } from "react";
import { Camera, ImageOff } from "lucide-react";
import { cx } from "../ui";

/** The look of every screenshot tile: goes on the button around a <Thumb>. */
export const SHOT_TILE =
  "relative block w-full overflow-hidden rounded-lg border border-[var(--line)] bg-stone-100 text-left shadow-sm transition-all hover:border-indigo-500/50 hover:shadow-md focus-visible:border-indigo-500/50 dark:[&_img]:opacity-90 dark:[&_img]:transition-opacity dark:hover:[&_img]:opacity-100";

export default function Thumb({ url, className }) {
  const [failed, setFailed] = useState(false);
  return (
    <span className={cx("relative block aspect-[16/10] bg-stone-200/60", className)}>
      {url && !failed ? (
        <img src={url} alt="" loading="lazy" onError={() => setFailed(true)} className="absolute inset-0 size-full object-cover" />
      ) : (
        <span className="absolute inset-0 grid place-items-center text-stone-400">{failed ? <ImageOff className="size-5" /> : <Camera className="size-5 animate-pulse" />}</span>
      )}
    </span>
  );
}
