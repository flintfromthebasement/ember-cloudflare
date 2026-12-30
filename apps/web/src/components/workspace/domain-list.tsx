import { useRef, useState, type FormEvent } from "react";
import { FIELD_INPUT, Field } from "@/components/field";
import { Xmark } from "@/components/icons/iconoir";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

// A list of domains an administrator changes, then saves, as Email domain's and the sites the Outside AI
// card previews: a field to add to it, and each domain listed, which removes it.

const NOTE = "text-[0.8em] text-muted-foreground max-md:text-[12px]";
/** The buttons of a card with a list of domains, its Save among them. */
export const DOMAIN_LIST_BUTTON = "inline-flex min-h-11 items-center justify-center rounded-[9px] border bg-background px-3.5 py-2.5 font-medium disabled:opacity-50";
/** A domain listed, as New direct message lists the people picked, which removes it. */
const CHIP =
  "inline-flex min-h-9 max-w-full cursor-pointer items-center gap-1 rounded-[20px] border bg-background py-[7px] ps-3 pe-2.5 text-[13px] text-foreground wrap-anywhere disabled:cursor-default disabled:opacity-50 touch:min-h-11";

/** What a domain typed is refused for, naming it. */
const notADomain = (typed: string) => `${typed} isn't a domain, such as example.com.`;

/**
 * The domains and pages' addresses in `typed`, apart by commas, semicolons or spaces. An address goes on
 * to the next space, as it can have commas and semicolons in it, but for any it ends with.
 */
const wordsIn = (typed: string) =>
  typed
    .split(/\s+/)
    .flatMap((run) => (/[/?#]/.test(run) ? run.replace(/[,;]+$/, "") : run.split(/[,;]+/)))
    .filter(Boolean);

/** Whether `domains` lists the same domains as `kept`, in the same order. */
export const sameDomains = (domains: readonly string[], kept: readonly string[]) => domains.length === kept.length && domains.every((domain, index) => domain === kept[index]);

interface Props {
  /** The field's id, which its refusal's starts with. */
  id: string;
  /** What the field is labelled, such as "Add a domain". */
  label: string;
  /** What names the list. */
  listLabel: string;
  /** The domains listed, as changed since they were saved. */
  listed: string[];
  onListed: (domains: string[]) => void;
  /** The domain text typed names, as it's listed, or null when it names none. */
  domainOf: (typed: string) => string | null;
  /** The most that can be listed, and what's said of more. */
  most: number;
  tooMany: string;
  /** What's said while none is listed. */
  none: string;
  disabled: boolean;
  autoFocus?: boolean;
}

/** The list, to add to and remove from, which whatever shows it saves. */
export function DomainList({ id, label, listLabel, listed, onListed, domainOf, most, tooMany, none, disabled, autoFocus }: Props) {
  const [typed, setTyped] = useState("");
  const [refusal, setRefusal] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);

  /** Lists each domain typed, keeping in the field any that isn't one. */
  const add = (event: FormEvent) => {
    event.preventDefault();
    const words = wordsIn(typed);
    const refused = words.filter((word) => domainOf(word) === null);
    const added = [...new Set([...listed, ...words.map(domainOf).filter((domain) => domain !== null)])];
    if (added.length > most) return setRefusal(tooMany);
    onListed(added);
    setTyped(refused.join(" "));
    setRefusal(refused.length > 0 ? notADomain(refused[0]!) : null);
    field.current?.focus();
  };

  return (
    <>
      <form onSubmit={add} className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1 basis-[16em]">
          <Field id={id} label={label}>
            <Input
              ref={field}
              id={id}
              autoFocus={autoFocus}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="example.com"
              value={typed}
              aria-invalid={refusal !== null}
              aria-describedby={refusal === null ? undefined : `${id}-refusal`}
              onChange={(event) => {
                setTyped(event.target.value);
                setRefusal(null);
              }}
              className={FIELD_INPUT}
            />
          </Field>
        </div>
        <button type="submit" disabled={typed.trim() === "" || disabled} className={DOMAIN_LIST_BUTTON}>
          Add
        </button>
      </form>
      {refusal !== null && (
        <p id={`${id}-refusal`} role="alert" className={cn(NOTE, "text-negative")}>
          {refusal}
        </p>
      )}
      {listed.length > 0 ? (
        <ul aria-label={listLabel} className="flex flex-wrap gap-1.5">
          {listed.map((domain) => (
            <li key={domain} className="max-w-full">
              <button type="button" aria-label={`Remove ${domain}`} disabled={disabled} onClick={() => onListed(listed.filter((kept) => kept !== domain))} className={CHIP}>
                {domain}
                <Xmark className="size-4 flex-none" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className={NOTE}>{none}</p>
      )}
    </>
  );
}
