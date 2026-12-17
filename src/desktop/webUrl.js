/*
 * The address to put in links meant for other people (invites, client access).
 * On the web that is wherever the app is open. The desktop app runs from an address that only exists on
 * this computer (127.0.0.1), so it points to the web app instead.
 */
const DESKTOP_WEB_APP = "https://clocking-management.vercel.app/";

export const webAppUrl = () =>
  window.desktopApp?.isDesktop ? DESKTOP_WEB_APP : window.location.origin + window.location.pathname;
