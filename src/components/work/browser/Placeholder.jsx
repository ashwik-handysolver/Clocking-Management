/** Nothing picked yet: a small drawing of the three columns, the one to pick from lit up. */
export default function Placeholder({ title, column }) {
  return (
    <div className="grid flex-1 place-items-center p-6">
      <div className="flex flex-col items-center gap-4">
        <svg viewBox="0 0 168 96" className="w-40" fill="none" aria-hidden="true">
          <rect x="1" y="1" width="166" height="94" rx="10" className="fill-stone-50 stroke-stone-200" strokeWidth="1.5" />
          <path d="M48 1v94M106 1v94" className="stroke-stone-200" strokeWidth="1.5" />
          {[0, 1, 2].map((c) =>
            [0, 1, 2, 3].map((r) => (
              <rect
                key={`${c}${r}`}
                x={[10, 58, 116][c]}
                y={16 + r * 18}
                width={[28, 38, 40][c] - (r % 2) * 8}
                height="7"
                rx="3.5"
                className={c === column ? (r === 1 ? "fill-brand-500" : "fill-brand-200") : "fill-stone-200"}
              />
            )),
          )}
        </svg>
        <p className="text-sm font-medium text-stone-500">{title}</p>
      </div>
    </div>
  );
}
