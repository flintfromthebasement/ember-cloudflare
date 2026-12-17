import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ScrollIntoViewContext } from "@/hooks/use-scroll-into-view";
import { cn } from "@/lib/utils";

/** A message's line, as `.message-content` sets it, where the browser can't say, as where nothing's laid out. */
const LINE_HEIGHT_PX = 22;

/**
 * How many lines past those it shows a long message runs before it folds, so that Show more never hides
 * only a line or two, which would take longer to open than to read.
 */
const SPARE_LINES = 4;

/**
 * A folded message fades out over its last lines by fading itself, rather than by laying a colour over
 * them, so it fades into whatever's behind it: a hover's tint, a mention's, an open thread's, a post's
 * card, or a custom theme.
 */
const FADED = "overflow-hidden [mask-image:linear-gradient(to_bottom,black_calc(100%-3.5rem),transparent_100%)]";

interface Props {
  /** How many lines it shows folded. */
  lines: number;
  /**
   * Whether it opens as it shows, and again as this turns true, as for the message a permalink goes to.
   * Show less still folds it.
   */
  opened: boolean;
  /** Where it goes in the message's grid. */
  className?: string;
  /** The message's text (`MessageBody`), and nothing else of it. */
  children: ReactNode;
}

/**
 * A message's text, which folds past `lines` lines behind Show more, as a bot's card folds its text and
 * Slack folds a long message, fading out over its last lines. It folds only once it runs `SPARE_LINES`
 * past them, measured as it's laid out, and again as its width changes it. Show more and Show less don't
 * reach the message itself, as a tap on it may do something of its own, and the timeline lets it grow
 * and shrink from its top, as it does an editor. Folding it again brings its top back into view, where
 * it had scrolled away. Folded, its text is all there to select, copy and find, and a link the keyboard
 * reaches in what's folded away, or a match the browser's Find scrolls to there, opens it.
 */
export function LongMessage({ lines, opened, className, children }: Props) {
  const clip = useRef<HTMLDivElement>(null);
  const textId = useId();
  const [long, setLong] = useState(false);
  const [open, setOpen] = useState(opened);
  const [wasOpened, setWasOpened] = useState(opened);
  // Opened, as by a permalink, it opens again, however it was left.
  if (opened !== wasOpened) {
    setWasOpened(opened);
    if (opened) setOpen(true);
  }
  const [lineHeight, setLineHeight] = useState(LINE_HEIGHT_PX);
  const resizing = useContext(ScrollIntoViewContext);
  const folding = useRef(false);

  useLayoutEffect(() => {
    const text = clip.current!.firstElementChild;
    if (!text) return;
    const measure = () => {
      const line = parseFloat(getComputedStyle(text).lineHeight) || LINE_HEIGHT_PX;
      const height = (text as HTMLElement).offsetHeight || linesWithoutLayout(text) * line;
      setLineHeight(line);
      setLong(height > (lines + SPARE_LINES) * line);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => observer.disconnect();
  }, [lines]);

  // Folded again, the message's top comes back into view where it had scrolled away, once it's laid out
  // folded. Wholly in view, it stays where it is.
  useEffect(() => {
    if (open || !folding.current) return;
    folding.current = false;
    // Folded, it starts at its top, wherever it was scrolled to while it was open.
    clip.current!.scrollTop = 0;
    const frame = requestAnimationFrame(() => clip.current?.closest("article")?.scrollIntoView({ behavior: "smooth", block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const folded = long && !open;

  const show = (whole: boolean) => {
    // The timeline leaves the message to change from its top, rather than keep the place of what's below
    // it, until it has settled the change, two frames on.
    const settled = resizing();
    requestAnimationFrame(() => requestAnimationFrame(settled));
    folding.current = !whole;
    setOpen(whole);
  };

  return (
    <div className={className}>
      <div
        ref={clip}
        id={textId}
        // Something focused where it's folded away, as a link the keyboard reaches, which the browser may
        // have scrolled the fold to show, opens it, so it shows where it is.
        onFocus={(event) => folded && foldsAway(event.target, event.currentTarget) && show(true)}
        // As does the browser scrolling the fold itself, as finding text in the page does to show a match.
        onScroll={(event) => folded && event.currentTarget.scrollTop > 0 && show(true)}
        className={cn(folded && FADED)}
        style={folded ? { maxHeight: lines * lineHeight } : undefined}
      >
        {children}
      </div>
      {long && (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={textId}
          onClick={(event) => {
            event.stopPropagation();
            show(!open);
          }}
          className="block cursor-pointer text-sm font-medium text-link hover:underline touch:min-h-11"
        >
          {open ? "Show less" : "Show more"}
        </button>
      )}
    </div>
  );
}

/** Whether `element` is out of sight in `fold`, below its fold or scrolled into it. */
const foldsAway = (element: Element, fold: HTMLElement) => fold.scrollTop > 0 || element.getBoundingClientRect().bottom > fold.getBoundingClientRect().bottom;

/**
 * About how many lines `text` shows where nothing's laid out, as in tests, so it folds there as it would
 * in a browser: one for each paragraph, list item, heading and line break, and each of its code's lines.
 */
function linesWithoutLayout(text: Element): number {
  const blocks = text.querySelectorAll("p, li, h1, h2, h3, h4, h5, h6, br").length;
  const code = [...text.querySelectorAll("pre")].reduce((lines, pre) => lines + (pre.textContent ?? "").split("\n").length, 0);
  return blocks + code;
}
