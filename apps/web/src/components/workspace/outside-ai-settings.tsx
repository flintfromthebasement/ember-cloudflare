import { useState } from "react";
import { MAX_PREVIEW_SITES, previewSiteOf, X_POSTS_SITE } from "@ember/protocol/outside";
import { Switch } from "@/components/ui/switch";
import { useMounted } from "@/hooks/use-mounted";
import { changeOutsideAi, isSignedOut } from "@/lib/api";
import { DOMAIN_LIST_BUTTON, DomainList, sameDomains } from "./domain-list";
import { outsideAddress } from "./your-outside-ai";

// The Outside AI card on the AI assistant tab, for administrators: a switch that lets the people in the
// workspace connect AI apps, such as Claude and ChatGPT, to Ember, each as themselves. It's apart from
// Ember AI, whose agents answer in the rooms: an app that connects reads Ember from outside it, as the
// person who connected it, in the rooms they let it into. Off until an administrator turns it on, and
// turning it off asks first, as it disconnects every app. While it's on, the card lists the sites whose
// links Ember previews in what the apps send, none until an administrator lists one.

const NOTE = "text-[0.8em] text-muted-foreground max-md:text-[12px]";

/** What the card says of letting AI apps connect, and of what turning it off does. */
export const OUTSIDE_AI_SETTING_EXPLAINED =
  "Let people connect AI apps, such as Claude and ChatGPT, to Ember as themselves. Each person allows an app on a page here first, and it can then see the open rooms they're in, read their messages and search them, and send messages as them if they let it, and their direct messages and private rooms only if they let it into those too. People who signed in with just a name can't. Turning this off disconnects every app.";

/** What turning it off asks first. */
export const CONFIRM_STOP_OUTSIDE_AI = "Are you sure you want to stop AI apps connecting to Ember? Every app people have connected will be disconnected.";

/** What the card says while it's on: the address people give an AI app, which their profile shows them too. */
export const outsideAiAddress = (address: string) => `People give an AI app this address, which their profile shows them: ${address}`;

/** What the card says of previewing the links AI apps send, and of what listing a site trusts it with. */
export const PREVIEW_SITES_EXPLAINED =
  "Ember previews a link an AI app sends only when it's to a site you list here. Previewing opens the link, and an app misled by something it read could put private messages in one, so list only sites you trust.";

const TOO_MANY_SITES = `Ember previews links to at most ${MAX_PREVIEW_SITES} sites.`;

/** X's own sites, whose posts Ember reads from another, and what the card says while one is listed without that. */
const X_SITES = ["x.com", "twitter.com"];
const LIST_X_POSTS = `To preview posts on X, list ${X_POSTS_SITE} too, which is where Ember reads them.`;

interface Props {
  /** Whether AI apps may connect. */
  on: boolean;
  /** Shows whether they may, once the switch has changed it. */
  onChanged: (on: boolean) => void;
  /** The sites whose links Ember previews in what they send, as kept. */
  previewSites: string[];
  /** Saves `sites` in place of those, then calls `settled` with whether it did. */
  savePreviewSites: (sites: string[], settled: (saved: boolean) => void) => void;
  /** Says why changing it failed, as the workspace's alerts do. */
  onFailed: (error: unknown) => void;
}

/** The Outside AI card: whether AI apps may connect, with the switch that changes it. */
export function OutsideAiSettings({ on, onChanged, previewSites, savePreviewSites, onFailed }: Props) {
  /** What the switch is being changed to, until Ember answers. */
  const [turning, setTurning] = useState<boolean | null>(null);
  const mounted = useMounted();

  const turn = (to: boolean) => {
    if (turning !== null || (!to && !confirm(CONFIRM_STOP_OUTSIDE_AI))) return;
    setTurning(to);
    changeOutsideAi(to).then(
      (settings) => {
        onChanged(settings.on);
        if (mounted.current) setTurning(null);
      },
      (error: unknown) => {
        if (!mounted.current && !isSignedOut(error)) return;
        setTurning(null);
        onFailed(error);
      },
    );
  };

  return (
    <section aria-labelledby="outside-ai-heading" className="flex flex-col gap-3 rounded-[10px] border bg-surface px-[2ch] py-4 text-start max-md:px-3">
      <div className="flex flex-wrap items-center gap-x-[1ch] gap-y-3">
        <div className="min-w-[16em] flex-1">
          <h2 id="outside-ai-heading" className="text-base font-semibold">
            Outside AI
          </h2>
          <p id="outside-ai-description" className={NOTE}>
            {OUTSIDE_AI_SETTING_EXPLAINED}
          </p>
        </div>
        <Switch checked={turning ?? on} disabled={turning !== null} onCheckedChange={turn} aria-label="Let AI apps connect to Ember" aria-describedby="outside-ai-description" />
      </div>
      {on && <p className={`${NOTE} wrap-anywhere`}>{outsideAiAddress(outsideAddress())}</p>}
      {on && <SitesPreviewed sites={previewSites} save={savePreviewSites} />}
    </section>
  );
}

/** The sites whose links Ember previews in what AI apps send, to add to and remove from, then save. */
function SitesPreviewed({ sites, save }: { sites: string[]; save: Props["savePreviewSites"] }) {
  // The sites as changed, or null while they're as kept.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const listed = draft ?? sites;

  const saveDraft = () => {
    if (draft === null) return;
    setSaving(true);
    save(draft, (saved) => {
      setSaving(false);
      if (saved) setDraft(null);
    });
  };

  return (
    <div role="group" aria-labelledby="preview-sites-heading" aria-describedby="preview-sites-description" className="flex flex-col gap-3 border-t pt-3">
      <div>
        <h3 id="preview-sites-heading" className="font-semibold">
          Link previews
        </h3>
        <p id="preview-sites-description" className={NOTE}>
          {PREVIEW_SITES_EXPLAINED}
        </p>
      </div>
      <DomainList
        id="preview_site"
        label="Add a site"
        listLabel="Sites to preview"
        listed={listed}
        onListed={(changed) => setDraft(sameDomains(changed, sites) ? null : changed)}
        domainOf={previewSiteOf}
        most={MAX_PREVIEW_SITES}
        tooMany={TOO_MANY_SITES}
        none="No sites yet, so every link an AI app sends shows without a preview."
        disabled={saving}
      />
      {X_SITES.some((site) => listed.includes(site)) && !listed.includes(X_POSTS_SITE) && <p className={NOTE}>{LIST_X_POSTS}</p>}
      {draft !== null && (
        <div>
          <button type="button" onClick={saveDraft} disabled={saving} className={DOMAIN_LIST_BUTTON}>
            Save sites
          </button>
        </div>
      )}
    </div>
  );
}
