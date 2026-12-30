import { useState } from "react";
import { domainsInWords, EMAILS_PER_ADDRESS, EMAIL_LINKS_PER_NETWORK, emailDomainOf, FREE_EMAIL_DOMAINS, MAX_EMAIL_DOMAINS, NO_EMAIL_DOMAINS } from "@ember/protocol";
import { PageLink } from "@/components/page-link";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";
import { DOMAIN_LIST_BUTTON, DomainList, sameDomains } from "./domain-list";
import { ShareableLink } from "./invite-link";
import { EMAIL_SIGN_UP_LINK, emailSignUpUrl } from "./join-link";
import { workspaceSectionPath } from "./settings-navigation";
import { SetUpTurnstile } from "./turnstile-settings";

// The Email domain card in Membership's ways to join: an administrator lists the domains whose email
// addresses can join, and people with one ask for a link at /join/email, which Ember emails them. Laid
// out as the other ways to join are, with its domains while it's on. It can't be on without one, so
// turning it on before there are any opens the list, and saving them turns it on. Nor can it be turned on
// before Ember can send email, so until then its switch stays off and it links to Email in Admin.

const NOTE = "text-[0.8em] text-muted-foreground max-md:text-[12px]";
const TOO_MANY_DOMAINS = `Email domain lets in at most ${MAX_EMAIL_DOMAINS} domains.`;

interface Props {
  /** The domains it lets in, as kept, whether it's on or not. */
  domains: string[];
  /** Whether Ember can send email, which it takes to email people their links. */
  emails: boolean;
  /** Whether Ember has Turnstile's keys, whose check stands in for the limit on a network. */
  turnstile: boolean;
  /** Where its switch is: where it was moved to while that's saved, or else where the workspace has it. */
  checked: boolean;
  onCheckedChange: (on: boolean) => void;
  /** Saves `domains` in place of those it has, turning it on with them if `turnOn`, then calls `settled` with whether it did. */
  saveDomains: (domains: string[], turnOn: boolean, settled: (saved: boolean) => void) => void;
  /** Opens Set up Turnstile, whose check lifts the limit on a network. */
  onSetUpTurnstile: () => void;
  /** Why the switch can't be moved while another way to join overrides it, said in place of what it does, or null. */
  setAside: string | null;
}

/**
 * Email domain, for administrators: its switch, then while it's on, its domains, to add to and remove
 * from, then save, the link to its page, and how often Ember emails a link. Until Ember can send email
 * it says so and links to Email settings.
 */
export function EmailDomainSettings({ domains, emails, turnstile, checked, onCheckedChange, saveDomains, onSetUpTurnstile, setAside }: Props) {
  // Turned on before it had a domain, which saving the first turns it on with.
  const [adding, setAdding] = useState(false);
  if (!emails && adding) setAdding(false);
  // The domains as changed, or null while they're as kept.
  const [draft, setDraft] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const listed = draft ?? domains;
  const on = checked || (emails && adding);
  const free = listed.filter((domain) => FREE_EMAIL_DOMAINS.includes(domain));

  const turnOn = () => (domains.length === 0 ? setAdding(true) : onCheckedChange(true));
  const switchTo = (on: boolean) => {
    if (on) return emails ? turnOn() : undefined;
    setAdding(false);
    if (!adding) onCheckedChange(false);
  };

  const save = () => {
    const sent = listed;
    setSaving(true);
    saveDomains(sent, adding, (saved) => {
      setSaving(false);
      if (!saved) return;
      setAdding(false);
      // Unless they've been changed again since.
      setDraft((draft) => (draft === sent ? null : draft));
    });
  };

  return (
    <section aria-labelledby="email-domain-heading" className="flex flex-col gap-3 rounded-[10px] border bg-surface px-[2ch] py-4 text-start max-md:px-3">
      <div className="flex items-center gap-x-[1ch] gap-y-4">
        <div className="min-w-0 flex-1">
          <h3 id="email-domain-heading" className={cn("text-base font-semibold", setAside !== null && "text-muted-foreground")}>
            Email domain
          </h3>
          <p id="email-domain-description" className={cn(NOTE, checked && !emails && setAside === null && "text-negative")}>
            {setAside ??
              (emails
                ? "People with an email address at your domains join with a link Ember emails them."
                : checked
                  ? "It's on, but Ember can't send email, so nobody gets a link to join with until email is set up."
                  : "People with an email address at your domains join with a link Ember emails them. Set up email first to turn this on.")}
          </p>
        </div>
        <Switch
          checked={on}
          onCheckedChange={switchTo}
          disabled={setAside !== null || saving || (!emails && !checked)}
          aria-labelledby="email-domain-heading"
          aria-describedby="email-domain-description"
        />
      </div>
      {!emails && setAside === null && (
        <div>
          <PageLink href={workspaceSectionPath("email-settings")} className={DOMAIN_LIST_BUTTON}>
            Set up email
          </PageLink>
        </div>
      )}
      {on && setAside === null && (
        <>
          <DomainList
            id="email_domain"
            label="Add a domain"
            listLabel="Domains that can join"
            listed={listed}
            onListed={(changed) => setDraft(sameDomains(changed, domains) ? null : changed)}
            domainOf={emailDomainOf}
            most={MAX_EMAIL_DOMAINS}
            tooMany={TOO_MANY_DOMAINS}
            none={NO_EMAIL_DOMAINS}
            disabled={saving}
            autoFocus={adding}
          />
          {free.length > 0 && (
            <p className={cn(NOTE, "text-negative")}>
              Anyone can get an address at {domainsInWords(free)}, so listing {free.length === 1 ? "it" : "them"} lets almost anyone join.
            </p>
          )}
          {(adding || draft !== null) && (
            <div>
              <button type="button" onClick={save} disabled={saving || listed.length === 0} className={DOMAIN_LIST_BUTTON}>
                {adding ? "Save and turn on" : "Save domains"}
              </button>
            </div>
          )}
          {checked && <ShareableLink id="email_sign_up" label="Share with people at your domains" url={emailSignUpUrl()} sharing={EMAIL_SIGN_UP_LINK} />}
          <p className={NOTE}>
            Ember emails an address at most {EMAILS_PER_ADDRESS} links an hour, whoever asks, so nobody can use it to fill someone's inbox.{" "}
            {turnstile ? (
              "Cloudflare Turnstile checks that whoever asks for a link is a person."
            ) : (
              `Until Cloudflare Turnstile checks that whoever asks is a person, ${EMAIL_LINKS_PER_NETWORK} links can be asked for from a network in an hour. Setting up Turnstile lifts that limit.`
            )}
          </p>
          {!turnstile && <SetUpTurnstile onSetUp={onSetUpTurnstile} />}
        </>
      )}
    </section>
  );
}
