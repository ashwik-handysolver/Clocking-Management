import { useEffect, useRef } from "react";

/**
 * Arrow keys between the columns. Rows carry data-row, columns data-col="0|1|2".
 * Up/Down move within a column, Right opens the row and steps into the next column, Left steps back.
 * Keys pressed in inputs, buttons inside rows and menus are left alone.
 *
 * @param {string | null} routeId  what's open now (focus waits for the next column to load)
 * @param {(column: number) => void} onBack  Left pressed, but the column before isn't on screen
 */
export function useColumnKeys(routeId, onBack) {
  const root = useRef(null);
  const waiting = useRef(null); // the column to focus once its content is there

  const focusColumn = (n) => {
    const col = root.current?.querySelector(`[data-col="${n}"]`);
    if (!col || col.offsetParent === null) return false;
    const row = col.querySelector('[data-row][aria-current="true"]') ?? col.querySelector("[data-row]");
    row?.focus();
    return Boolean(row);
  };

  useEffect(() => {
    if (waiting.current == null) return;
    const n = waiting.current;
    waiting.current = null;
    focusColumn(n);
  }, [routeId]);

  const onKeyDown = (e) => {
    const row = e.target;
    if (!row.hasAttribute?.("data-row") || e.altKey || e.ctrlKey || e.metaKey) return;
    const col = row.closest("[data-col]");
    const n = Number(col.dataset.col);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      const rows = [...col.querySelectorAll("[data-row]")];
      rows[rows.indexOf(row) + (e.key === "ArrowDown" ? 1 : -1)]?.focus();
    } else if (e.key === "ArrowRight" && n < 2) {
      if (row.getAttribute("aria-current") === "true") {
        if (!focusColumn(n + 1)) return;
      } else {
        waiting.current = n + 1;
        row.click();
      }
    } else if (e.key === "ArrowLeft" && n > 0) {
      if (!focusColumn(n - 1)) {
        waiting.current = n - 1;
        onBack(n);
      }
    } else return;
    e.preventDefault();
  };

  return { ref: root, onKeyDown };
}
