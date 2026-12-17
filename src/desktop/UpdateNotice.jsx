import { useEffect, useRef, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { cx } from "../components/ui";

/** Desktop app only: says when a newer version is available; downloads and installs it only when the user chooses to.
 * If the admin requires the latest version, an outdated app is blocked, but never while a timer runs (it would cut off
 * the work) or while offline (there would be no way to update).
 */
export default function UpdateNotice({ box, clocking, online }) {
  const updates = window.desktopApp?.updates;
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!updates) return;
    const off = updates.onStatus(setStatus);
    updates.status().then((s) => s && setStatus(s));
    return off;
  }, [updates]);

  const outdated = Boolean(status && status.state !== "idle" && status.required);
  const blocked = outdated && online && !clocking;
  // A modal dialog sits above everything and makes the rest of the app unusable.
  const dialog = useRef(null);
  useEffect(() => {
    if (blocked && dialog.current && !dialog.current.open) dialog.current.showModal();
  }, [blocked]);

  if (!status || status.state === "idle") return null;
  const button = "shrink-0 rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50";

  const bar = (
    <div role="status" className={cx(box, "items-center bg-amber-50 text-amber-900 ring-amber-200")}>
      {status.state === "downloading" ? <Download className="size-4 shrink-0 animate-pulse" /> : <RefreshCw className="size-4 shrink-0" />}
      <p className="flex-1">
        {status.state === "available" && (
          <>
            <span className="font-bold">A new version ({status.version}) is available.</span> {status.failed ? "The download failed. Check your connection and try again." : "Download it when you're ready."}
          </>
        )}
        {status.state === "downloading" && <span className="font-semibold">Downloading update {status.version}… {status.percent}%</span>}
        {status.state === "ready" && (
          <>
            <span className="font-bold">Update {status.version} is ready.</span> {clocking ? "Stop your timer, then restart to update." : "Restart to start using it."}
          </>
        )}
        {status.state === "manual" && (
          <>
            <span className="font-bold">Version {status.version} is available.</span> Download it and replace the app in Applications.
          </>
        )}
      </p>
      {status.state === "available" && (
        <button type="button" className={button} onClick={() => updates.download()}>
          {status.failed ? "Try again" : "Download"}
        </button>
      )}
      {status.state === "ready" && (
        <button type="button" className={button} disabled={clocking} onClick={() => updates.install()}>
          Restart to update
        </button>
      )}
      {status.state === "manual" && (
        <button type="button" className={button} onClick={() => updates.openDownload()}>
          Download
        </button>
      )}
    </div>
  );
  if (!blocked) {
    return (
      <>
        {bar}
        {outdated && clocking && <p className="mt-1 rounded-xl bg-amber-50 px-4 py-1.5 text-xs font-semibold text-amber-700 ring-1 ring-amber-200 backdrop-blur-xl">This update is required. You can finish your work; the app will ask you to update when you stop the timer.</p>}
      </>
    );
  }
  return (
    <dialog
      ref={dialog}
      aria-label="Update required"
      className="m-auto w-[min(30rem,92vw)] rounded-2xl bg-amber-50 p-6 text-amber-900 ring-1 ring-amber-200 backdrop:bg-black/80"
      onCancel={(e) => e.preventDefault()}
      onClose={() => dialog.current?.showModal()}
      onKeyDown={(e) => { if (e.key === "Escape") e.preventDefault(); e.stopPropagation(); }}
    >
      <h2 className="text-lg font-bold">Update required</h2>
      <p className="mt-1 text-sm">Your administrator requires the latest version of Clockwork. Update to keep using the app.</p>
      {bar}
      {status.state !== "manual" && (
        <button type="button" className="mt-3 text-xs font-semibold underline" onClick={() => updates.openDownload()}>
          Update not working? Get it from the download page
        </button>
      )}
    </dialog>
  );
}
