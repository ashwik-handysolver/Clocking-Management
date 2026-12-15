import { useSyncExternalStore } from "react";
import { getStatus, subscribe } from "./offline";

/** { online, pending, syncing, rejected, synced } for the desktop app's offline queue. */
export const useOfflineStatus = () => useSyncExternalStore(subscribe, getStatus, getStatus);
