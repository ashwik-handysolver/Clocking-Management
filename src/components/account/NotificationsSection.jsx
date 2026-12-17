import { useState } from "react";
import { sameScreenAlertsOn, setSameScreenAlerts } from "../../lib/sameScreen";
import { desktopNotificationsOn, desktopPermission, sendTestNotification, setDesktopNotifications } from "../Notifications";
import { Button } from "../ui";
import { Row, SettingsCard, Switch } from "./parts";

/** Both are remembered in this browser, and apply as soon as they're switched. */
export default function NotificationsSection() {
  const [push, setPush] = useState(() => {
    const perm = desktopPermission();
    return perm === "unsupported" ? perm : perm === "denied" ? "blocked" : desktopNotificationsOn() ? "on" : "off";
  });
  const [sameScreen, setSameScreen] = useState(sameScreenAlertsOn);

  return (
    <SettingsCard title="Notifications">
      <Row label="Push notifications">
        <div className="flex flex-wrap items-center gap-x-4">
          <Switch label="Push notifications" on={push === "on"} disabled={push === "unsupported"} onChange={async (on) => setPush(await setDesktopNotifications(on))} />
          {push === "on" && (
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => sendTestNotification()}>
              Send test
            </Button>
          )}
          {push === "blocked" && <span className="pt-2 text-xs text-stone-500">Blocked in this browser</span>}
          {push === "unsupported" && <span className="pt-2 text-xs text-stone-500">Not supported</span>}
        </div>
      </Row>
      <Row label="Same-screen alert">
        <Switch
          label="Same-screen alert"
          on={sameScreen}
          onChange={(on) => {
            setSameScreenAlerts(on);
            setSameScreen(on);
            // Its desktop pop-up needs the browser's permission.
            if (on && desktopPermission() === "default") Notification.requestPermission();
          }}
        />
      </Row>
    </SettingsCard>
  );
}
