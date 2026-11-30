import { useMemo } from "react";
import { Archive, ArchiveRestore, Building, Folder, Trash } from "lucide-react";
import { formatHours } from "../../lib/time";
import { descendants, pathLabel, rollupSeconds } from "../../store/model";
import { useStore } from "../../store/store";
import { useDialogs } from "../dialogs";
import { Button, Card, EmptyState } from "../ui";
import { AdminPage } from "./AdminPage";
import { useDeleteItem } from "../work/useDeleteItem";

/** Archived clients and projects (admin): restore them, or delete them for good. */
export default function ArchivePage() {
  const { allIndex: index, teamEntries, actions } = useStore();
  const { toast } = useDialogs();
  const seconds = useMemo(() => rollupSeconds(index, teamEntries), [index, teamEntries]);
  // Only the top archived item: a project inside an archived client goes with its client.
  const archived = [...index.byId.values()]
    .filter((i) => i.archived && !(i.parentId && index.get(i.parentId)?.archived))
    .sort((a, b) => a.name.localeCompare(b.name));

  const restore = (item) => {
    actions.archiveItem(item.id, false);
    toast(`${item.name} restored`);
  };
  // Warns with the clockings and screenshots that go too.
  const askDelete = useDeleteItem();
  const destroy = (item) => askDelete(item, { confirmLabel: "Delete permanently" });

  return (
    <AdminPage title="Archive">
      <Card className="overflow-hidden">
        {!archived.length ? (
          <EmptyState icon={Archive} title="Nothing archived" />
        ) : (
          <ul className="divide-y divide-stone-200/60">
            {archived.map((item) => {
              const Icon = item.type === "client" ? Building : Folder;
              const inside = descendants(index, item.id).length - 1;
              return (
                <li key={item.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5 transition-colors hover:bg-stone-50">
                  <Icon className="size-4 shrink-0 text-stone-500" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-stone-900">{item.name}</p>
                    <p className="truncate text-xs text-stone-500">
                      {item.type === "client" ? "Client" : `Project in ${pathLabel(index, item.id)}`} · {inside} item{inside === 1 ? "" : "s"} ·{" "}
                      <span className="font-mono tabular-nums">{formatHours(seconds.get(item.id) ?? 0)}</span> logged
                    </p>
                  </div>
                  <span className="flex gap-1">
                    <Button size="sm" variant="secondary" icon={ArchiveRestore} onClick={() => restore(item)}>
                      Restore
                    </Button>
                    <Button size="sm" variant="dangerGhost" iconOnly icon={Trash} aria-label={`Delete ${item.name} permanently`} title="Delete permanently" onClick={() => destroy(item)} />
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </AdminPage>
  );
}
