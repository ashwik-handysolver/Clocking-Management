/*
 * A repeating timer that keeps its pace while the tab is in the background.
 *
 * Chrome and Edge slow ordinary timers in a hidden tab (to about one a minute after five minutes, and a
 * tab that gets frozen or put to sleep runs none at all). A clocked-in tab proves it is still alive with
 * timer-driven check-ins, and the server stops any timer that goes quiet for a few minutes, so people who
 * work in other tabs were being clocked out. A timer inside a web worker isn't slowed that way; it posts a
 * message to the page each time it fires. Where workers aren't available this is a plain setInterval.
 *
 * Returns a function that stops the timer.
 */
export function backgroundInterval(fn, ms) {
  let worker = null;
  let url = null;
  let plain = null;
  let stopped = false;

  const usePlain = () => {
    if (!stopped && plain === null) plain = setInterval(fn, ms);
  };
  const dropWorker = () => {
    worker?.terminate();
    worker = null;
    if (url) URL.revokeObjectURL(url);
    url = null;
  };

  try {
    url = URL.createObjectURL(new Blob([`setInterval(function () { postMessage(0); }, ${Math.max(1, Math.round(ms))});`], { type: "text/javascript" }));
    worker = new Worker(url);
    worker.onmessage = () => !stopped && fn();
    worker.onerror = () => {
      // Blocked or failed to start: carry on with an ordinary timer.
      dropWorker();
      usePlain();
    };
  } catch {
    dropWorker();
    usePlain();
  }

  return () => {
    stopped = true;
    dropWorker();
    if (plain !== null) clearInterval(plain);
    plain = null;
  };
}
