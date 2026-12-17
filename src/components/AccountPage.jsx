import { Bell, Palette, UserRound } from "lucide-react";
import { navigate, useRoute } from "../lib/router";
import { useStore } from "../store/store";
import AppearanceSection from "./account/AppearanceSection";
import NotificationsSection from "./account/NotificationsSection";
import ProfileSection from "./account/ProfileSection";
import { PageHeader, Strong } from "./kit";
import { cx } from "./ui";

const SECTIONS = [
  { key: "profile", label: "Profile", icon: UserRound, Body: ProfileSection },
  { key: "notifications", label: "Notifications", icon: Bell, Body: NotificationsSection },
  { key: "appearance", label: "Appearance", icon: Palette, Body: AppearanceSection },
];

/** Your settings, one section at a time (#/account?section=…): the section list on the left, its cards on the right. */
export default function AccountPage() {
  const { me } = useStore();
  const { params } = useRoute();
  const current = SECTIONS.find((s) => s.key === params.section) ?? SECTIONS[0];

  return (
    <div className="@container space-y-gutter">
      <PageHeader
        quiet
        title="My account"
        sub={
          <>
            <Strong>{me.name}</Strong>
            <span aria-hidden="true">·</span>
            <span>{me.isAdmin ? "Admin" : "Team member"}</span>
          </>
        }
      />
      <div className="grid items-start gap-gutter @3xl:grid-cols-[220px_minmax(0,1fr)]">
        <nav aria-label="Settings" className="flex flex-wrap gap-1 @3xl:sticky @3xl:top-[calc(var(--header-h)+1.5rem)] @3xl:flex-col">
          {SECTIONS.map(({ key, label, icon: Icon }) => {
            const on = key === current.key;
            return (
              <button
                key={key}
                type="button"
                aria-current={on ? "page" : undefined}
                onClick={() => navigate("account", null, key === "profile" ? null : { section: key })}
                className={cx(
                  "relative flex h-9 shrink-0 items-center gap-2.5 rounded-lg px-3 text-sm transition-colors",
                  on
                    ? "glass-control font-medium text-stone-900 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-indigo-500 dark:before:bg-indigo-400"
                    : "text-stone-600 hover:bg-stone-900/[0.04] hover:text-stone-900 dark:hover:bg-white/5",
                )}
              >
                <Icon className={cx("size-4", on ? "text-stone-900" : "text-stone-500")} />
                {label}
              </button>
            );
          })}
        </nav>
        {/* Kept mounted, so switching sections never loses an unsaved edit */}
        <div className="@container/settings min-w-0">
          {SECTIONS.map(({ key, label, Body }) => (
            <section key={key} hidden={key !== current.key} aria-label={label} className="space-y-gutter">
              <h1 className="sr-only">{label}</h1>
              <Body />
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
