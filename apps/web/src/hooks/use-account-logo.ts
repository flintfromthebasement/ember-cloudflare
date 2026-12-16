import { useLayoutEffect } from "react";

/**
 * Marks the page's body `account-has-logo` while the workspace has a logo, for custom CSS to go by, as
 * Campfire's `body_classes` does. Relational Capital Group: the pages' icons stay index.html's, the deployment's own app
 * icon, rather than turning into the logo.
 */
export function useAccountLogo(logo: string | null): void {
  useLayoutEffect(() => {
    if (!logo) return;
    document.body.classList.add("account-has-logo");
    return () => document.body.classList.remove("account-has-logo");
  }, [logo]);
}
