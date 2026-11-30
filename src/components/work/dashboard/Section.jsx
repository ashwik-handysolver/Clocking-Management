import { Card, IconChip, cx } from "../../ui";

/** A dashboard card: title on the left, its controls on the right. */
export default function Section({ icon, title, action, className, children }) {
  return (
    <Card className={cx("p-5", className)}>
      <div className="mb-4 flex min-h-8 flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2.5 text-sm font-semibold tracking-tight text-heading">
          <IconChip icon={icon} size="sm" />
          {title}
        </h2>
        {action}
      </div>
      {children}
    </Card>
  );
}
