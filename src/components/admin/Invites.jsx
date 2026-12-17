import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Copy, Download, RefreshCw } from "lucide-react";
import { joinLink, orgJoinToken } from "../../store/db";
import { useDialogs } from "../dialogs";
import { CardHead } from "../kit";
import { Button, Card } from "../ui";

/**
 * Admin: the org's join link and the same link as a QR code. Anyone who opens it (and signs in)
 * joins as a team member. "New link" replaces it; the old link and QR stop working.
 */
export function JoinLinkCard({ orgName }) {
  const { toast, confirm } = useDialogs();
  const [link, setLink] = useState("");
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (fresh) => {
    setBusy(true);
    try {
      const url = joinLink(await orgJoinToken(fresh));
      setQr(await QRCode.toDataURL(url, { width: 480, margin: 1, color: { dark: "#141624", light: "#ffffff" } }));
      setLink(url);
      setError("");
      if (fresh) toast("New link ready");
    } catch (err) {
      setError(err.message ?? String(err));
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    load(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast("Link copied");
    } catch {
      toast("Couldn't copy", "error");
    }
  };

  const renew = () =>
    confirm({
      title: "Make a new link?",
      message: "The current link and QR stop working.",
      confirmLabel: "New link",
      onConfirm: () => load(true),
    });

  const file = `${(orgName || "clockwork").replace(/[^\w-]+/g, "-").toLowerCase()}-join-qr.png`;

  const download = () => {
    const a = document.createElement("a");
    a.href = qr;
    a.download = file;
    a.click();
  };

  return (
    <Card className="p-5">
      <CardHead title="Join link">
        <Button size="sm" variant="ghost" icon={RefreshCw} disabled={busy} onClick={renew}>
          New link
        </Button>
      </CardHead>
      {error ? (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      ) : (
        <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
          <div className="grid size-40 shrink-0 place-items-center rounded-xl bg-white p-2 ring-1 ring-stone-900/10">
            {qr ? <img src={qr} alt="Join QR code" className="size-full [image-rendering:pixelated]" /> : <span className="size-full animate-pulse rounded-lg bg-stone-100" />}
          </div>
          <div className="w-full min-w-0 flex-1 space-y-3">
            <p title={link} className="truncate rounded-lg bg-stone-900/[0.04] dark:bg-white/5 px-3 py-2 font-mono text-xs text-stone-600 select-all">
              {link || "…"}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="primary" icon={Copy} disabled={!link} onClick={copy}>
                Copy link
              </Button>
              <Button size="sm" icon={Download} disabled={!qr} onClick={download}>
                Download QR
              </Button>
            </div>
          </div>
        </div>
      )}
    </Card>
  );
}
