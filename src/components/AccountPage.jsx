import { Bell, Palette, UserRound } from "lucide-react";
import { navigate, useRoute } from "../lib/router";
import AppearanceSection from "./account/AppearanceSection";
import NotificationsSection from "./account/NotificationsSection";
import ProfileSection from "./account/ProfileSection";
import { Card, cx } from "./ui";

const SECTIONS = [
  { key: "profile", label: "Profile", icon: UserRound, Body: ProfileSection },
  { key: "notifications", label: "Notifications", icon: Bell, Body: NotificationsSection },
  { key: "appearance", label: "Appearance", icon: Palette, Body: AppearanceSection },
];

/** Your settings, one section at a time (#/account?section=…). */
export default function AccountPage() {
  const { params } = useRoute();
  const current = SECTIONS.find((s) => s.key === params.section) ?? SECTIONS[0];

  return (
    <div className="@container mx-auto max-w-4xl">
      <Card className="grid overflow-hidden @2xl:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label="Settings" className="flex gap-1 overflow-x-auto border-b border-[var(--line)] p-3 @2xl:flex-col @2xl:border-r @2xl:border-b-0">
          {SECTIONS.map(({ key, label, icon: Icon }) => {
            const on = key === current.key;
            return (
              <button
                key={key}
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => navigate("account", null, key === "profile" ? null : { section: key })}
                className={cx(
                  "flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors",
                  on ? "bg-stone-100 font-medium text-stone-900" : "text-stone-600 hover:bg-stone-50 hover:text-stone-900",
                )}
              >
                <Icon className={cx("size-4", on ? "text-stone-900" : "text-stone-500")} />
                {label}
              </button>
            );
          })}
        </nav>
        {/* Kept mounted, so switching sections never loses an unsaved edit */}
        <div className="@container/settings min-h-96 min-w-0">
          {SECTIONS.map(({ key, label, Body }) => (
            <section key={key} hidden={key !== current.key} aria-label={label}>
              <h1 className="sr-only">{label}</h1>
              <Body />
            </section>
          ))}
        </div>
      </Card>
    </div>
  );
}
