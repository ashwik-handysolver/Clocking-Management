import { useMemo, useState } from "react";
import { useNow } from "../../../hooks/useNow";
import { navigate, openItem } from "../../../lib/router";
import { ancestry, liveItemIds, rollupSeconds } from "../../../store/model";
import { isAdmin } from "../../../store/permissions";
import { useStore } from "../../../store/store";
import { recentClient } from "../../quickadd/places";
import { cx } from "../../ui";
import ClientPane from "./ClientPane";
import ClientsColumn from "./ClientsColumn";
import { NO_FILTERS } from "./filters";
import Placeholder from "./Placeholder";
import TaskPane from "./TaskPane";
import TasksColumn from "./TasksColumn";
import { useColumnKeys } from "./useColumnKeys";

/**
 * Clients & Projects: clients, then the client's projects and tasks, then the task's subtasks.
 * The address picks what's open (#/work/<id>), so any client, project, task or subtask can be linked to.
 *
 * Laid out by its own width: three columns when there's room; on medium widths the two that matter
 * (clients + tasks, or tasks + subtasks once a task is open); on phones one at a time, with Back.
 *
 * Time is the team's for the admin, your own for everyone else.
 *
 * @param {{ item: { id: string, type: string } | null }} props  the item in the address
 */
export default function WorkBrowser({ item }) {
  const { index, entries, teamEntries, me } = useStore();
  const timed = isAdmin(me) ? teamEntries : entries;
  const now = useNow(timed.some((e) => e.end == null), 30_000);
  const seconds = useMemo(() => rollupSeconds(index, timed, now), [index, timed, now]);
  const live = useMemo(() => liveItemIds(index, timed), [index, timed]);
  const [filters, setFilters] = useState(NO_FILTERS);

  const chain = item ? ancestry(index, item.id) : [];
  const at = (type) => chain.find((x) => x.type === type) ?? null;
  // Nothing opened yet: show the client last worked on, beside the list (phones start on the list itself).
  const client = at("client") ?? (item ? null : recentClient(index, entries, timed));
  const project = at("project");
  const task = at("task");
  const depth = task ? 2 : item ? 1 : 0;

  const keys = useColumnKeys(item?.id ?? null, (column) => (column === 2 && client ? openItem(client.id) : navigate("work")));

  return (
    <div
      {...keys}
      className="@container/browser h-[calc(100dvh-116px)] min-h-[420px] card-edge overflow-hidden rounded-2xl bg-surface"
    >
      <div className="flex h-full min-h-0">
        <div
          data-col="0"
          className={cx("w-full min-w-0 flex-col border-stone-200/60 @3xl/browser:w-[280px] @3xl/browser:shrink-0 @3xl/browser:border-r @5xl/browser:flex", depth === 0 ? "flex" : "hidden", depth === 1 && "@3xl/browser:flex")}
        >
          <ClientsColumn selectedId={client?.id ?? null} seconds={seconds} live={live} />
        </div>

        <div
          data-col="1"
          className={cx(
            "min-w-0 flex-col border-stone-200/60 @3xl/browser:flex",
            depth === 1 ? "flex w-full" : "hidden",
            // Beside the clients it takes the free width; beside the subtasks it keeps its own.
            depth === 2 && "@3xl/browser:w-[340px] @3xl/browser:shrink-0 @3xl/browser:border-r",
            depth === 1 && "@3xl/browser:flex-1 @5xl/browser:w-[340px] @5xl/browser:flex-none @5xl/browser:border-r",
            depth === 0 && "@3xl/browser:flex-1 @5xl/browser:w-[340px] @5xl/browser:flex-none @5xl/browser:border-r",
          )}
        >
          {client ? (
            <TasksColumn key={client.id} client={client} projectId={project?.id ?? null} taskId={task?.id ?? null} seconds={seconds} live={live} filters={filters} onFilters={setFilters} />
          ) : (
            <Placeholder title="No clients yet" column={0} />
          )}
        </div>

        <div data-col="2" className={cx("min-w-0 flex-1 flex-col", depth === 2 ? "flex" : "hidden @5xl/browser:flex")}>
          {task ? (
            <TaskPane key={task.id} task={task} focusId={item.type === "subtask" ? item.id : null} seconds={seconds} timed={timed} now={now} />
          ) : client ? (
            <ClientPane key={client.id} client={client} seconds={seconds} timed={timed} now={now} />
          ) : (
            <Placeholder title="No client selected" column={0} />
          )}
        </div>
      </div>
    </div>
  );
}
