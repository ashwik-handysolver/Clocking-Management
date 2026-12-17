import { useEffect, useState } from "react";
import { Download, RefreshCw } from "lucide-react";
import { cx } from "../components/ui";

/** Desktop app only: says when a newer version is available; downloads and installs it only when the user chooses to. */
export default function UpdateNotice({ box, clocking }) {
  const updates = window.desktopApp?.updates;
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!updates) return;
    const off = updates.onStatus(setStatus);
    updates.status().then((s) => s && setStatus(s));
    return off;
  }, [updates]);

  if (!status || status.state === "idle") return null;
  const button = "shrink-0 rounded-lg bg-amber-500 px-3 py-1 text-xs font-bold text-white hover:bg-amber-600 disabled:cursor-not-allowed disabled:opacity-50";

  return (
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
}
