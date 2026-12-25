import { Component, type ReactNode } from "react";
import { TitleBar } from "@/components/title-bar";
import { Button } from "@/components/ui/button";
import { reloadPage } from "@/lib/page";

/** The page shown once the app can't be, with a button that loads it afresh. */
function BrokenPage() {
  return (
    <>
      <TitleBar />
      <main className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-surface p-6 text-center">
        <p role="alert" className="text-muted-foreground">
          Something went wrong.
        </p>
        <Button type="button" variant="outline" className="touch:h-11" onClick={reloadPage}>
          Reload
        </Button>
      </main>
    </>
  );
}

/** Shows `BrokenPage` once anything in the app throws as it renders, which React otherwise answers by taking the app off the page, leaving it blank. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { broken: boolean }> {
  state = { broken: false };

  static getDerivedStateFromError() {
    return { broken: true };
  }

  render() {
    return this.state.broken ? <BrokenPage /> : this.props.children;
  }
}
