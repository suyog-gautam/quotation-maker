import {
  useState,
  useLayoutEffect,
  useRef,
  useMemo,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Minus, Plus, Printer, X } from "lucide-react";
import {
  formats,
  formatNum as num,
  formatQuantity,
  itemTotalWeight,
  totalsFor,
  type QuoteFormat,
  type SavedQuotationData,
} from "@/lib/quotation";
import "./quotation-preview.css";

type Props = Required<SavedQuotationData> & {
  rate: number;
  setFormat: (value: QuoteFormat) => void;
  setWeight: (value: boolean) => void;
  close: () => void;
  printTab: Window | null;
};

const letterhead = import.meta.env.BASE_URL + "ashirwad-letterhead.jpeg";

// Keep very long optional text splittable across sheets.
function chunks(text: string) {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > 440 || rest.split("\n", 17).length > 16) {
    const limit = Math.min(440, rest.split("\n", 16).join("\n").length);
    const space = Math.max(
      rest.lastIndexOf(" ", limit),
      rest.lastIndexOf("\n", limit),
    );
    const stop = space >= limit * 0.7 ? space + 1 : limit;
    parts.push(rest.slice(0, stop));
    rest = rest.slice(stop);
  }
  if (rest) parts.push(rest);
  return parts;
}

function documentBlocks({
  items,
  rate,
  header,
  details: d,
  format,
  includeWeight,
}: Props) {
  const totals = totalsFor(items, rate);
  const blocks: ReactNode[] = [];
  const formal = format === "Formal";
  const modern = format === "Modern";
  const line = (...fields: (string | undefined)[]) =>
    fields
      .map((f) => f?.trim())
      .filter(Boolean)
      .join("\n");
  const from = modern
    ? chunks(line(d.fromName, d.fromAddress, d.fromExtra))
    : [];
  const to = chunks(line(d.toName, header.address, d.toExtra));
  const title = header.title.trim();
  if (title || header.date)
    blocks.push(
      <div className="paper-title">
        {title && <h1>{title}</h1>}
        {header.date && <span>Date: {header.date}</span>}
      </div>,
    );
  for (let i = 0; i < Math.max(from.length, to.length); i++) {
    blocks.push(
      <div className="paper-parties">
        {from[i] && (
          <div>
            <b>From</b>
            {from[i]}
          </div>
        )}
        {to[i] && (
          <div>
            {(modern || formal) && <b>To</b>}
            {to[i]}
          </div>
        )}
      </div>,
    );
  }
  if (formal) {
    for (const [i, part] of chunks(d.subject ?? "").entries())
      blocks.push(
        <strong className="paper-copy">
          {!i && "Subject: "}
          {part}
        </strong>,
      );
    for (const part of chunks(d.intro ?? ""))
      blocks.push(<div className="paper-copy">{part}</div>);
  }
  const tableStart = blocks.length;
  const row = (children: ReactNode, heading = false) => (
    <div
      className={
        "paper-row" +
        (includeWeight ? " weighted" : "") +
        (heading ? " heading" : "")
      }
    >
      {children}
    </div>
  );
  blocks.push(
    <div>
      {formal && <h2>Bill of Quantities</h2>}
      {row(
        <>
          <span>S.N.</span>
          <span>Item description</span>
          <span>Qty (m)</span>
          {includeWeight && <span>Weight (kg)</span>}
          <span>Rate/m (Rs.)</span>
          <span>Amount (Rs.)</span>
        </>,
        true,
      )}
    </div>,
  );
  items.forEach((it, i) =>
    blocks.push(
      row(
        <>
          <span>{i + 1}</span>
          <span>
            {it.dnLabel} {it.pn} PE Pipe
          </span>
          <span>{formatQuantity(it.quantity)}</span>
          {includeWeight && <span>{num(itemTotalWeight(it))}</span>}
          <span>{num(it.avgWeight * rate)}</span>
          <span>{num(it.quantity * (it.avgWeight * rate))}</span>
        </>,
      ),
    ),
  );
  const tableEnd = blocks.length;
  blocks.push(
    <div className="paper-totals">
      {includeWeight && (
        <div>
          Total weight<span>{num(totals.weight)} kg</span>
        </div>
      )}
      <div>
        Subtotal<span>Rs. {num(totals.subtotal)}</span>
      </div>
      <div>
        VAT (13%)<span>Rs. {num(totals.vat)}</span>
      </div>
      <div>
        Grand total (incl. VAT)<span>Rs. {num(totals.total)}</span>
      </div>
    </div>,
  );
  if (format !== "Classic") {
    for (const [i, part] of chunks(d.terms ?? "").entries())
      blocks.push(
        <div className="paper-copy">
          {!i && <h2>Terms and conditions</h2>}
          {part}
        </div>,
      );
    for (const [i, part] of chunks(d.signatory ?? "").entries())
      blocks.push(
        <div className="paper-sign">
          {!i && <hr />}
          {part}
        </div>,
      );
  }
  return { blocks, tableStart, tableEnd };
}

// Measure at actual A4 width. Zoom applies only to the visible copies.
function paginate(
  heights: number[],
  limit: number,
  start: number,
  end: number,
) {
  const pages: number[][] = [[]];
  let used = 0;
  heights.forEach((height, i) => {
    const keepNext = i === start || i === end - 1;
    const required = height + (keepNext ? heights[i + 1] : 0);
    if (used && used + required > limit) {
      const repeat = i > start && i < end;
      pages.push(repeat ? [start] : []);
      used = repeat ? heights[start] : 0;
    }
    pages[pages.length - 1].push(i);
    used += height;
  });
  return pages;
}

// Open during the click so popup blockers don't intercept delayed layout/image work.
export function openQuotationTab() {
  const tab = window.open("", "_blank");
  if (!tab) {
    window.alert("Allow pop-ups for this site to print the quotation.");
    return null;
  }
  tab.document.title = "Print quotation";
  tab.document.body.textContent = "Preparing quotation…";
  return tab;
}

function printSheets(tab: Window, viewer: HTMLElement) {
  if (tab.closed) return;
  const doc = tab.document;
  // Only copy the finalized pages, without measurement elements or editor controls.
  const sheets = Array.from(
    viewer.querySelectorAll(".q-sheet-frame"),
    (node) => node.outerHTML,
  ).join("");
  const styles = Array.from(
    document.head.querySelectorAll('style,link[rel="stylesheet"]'),
    (node) => node.outerHTML,
  ).join("");
  doc.open();
  doc.write(`<!doctype html><html><head><meta charset="utf-8"><title>Quotation</title>
    ${styles}
    <style>@media screen {
      .q-sheet-frame {width:210mm!important;height:297mm!important}
      .q-sheet {transform:none!important}
    }</style></head>
    <body><div class="quote-preview"><div class="q-viewer">${sheets}</div></div></body></html>`);
  tab.addEventListener(
    "load",
    () => {
      if (!Array.from(doc.images).every((image) => image.naturalWidth)) {
        doc.body.textContent =
          "Letterhead unavailable. Please close this tab and try again.";
        return;
      }
      tab.print();
    },
    { once: true },
  );
  doc.close();
}

export function QuotationPreview(props: Props) {
  const { close, printTab, format, setFormat, includeWeight, setWeight } =
    props;
  const branded = format !== "Classic";
  const { blocks, tableStart, tableEnd } = useMemo(
    () => documentBlocks(props),
    [
      props.items,
      props.header,
      props.details,
      props.rate,
      format,
      includeWeight,
    ],
  );
  const measure = useRef<HTMLDivElement>(null);
  const viewer = useRef<HTMLDivElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number[][]>([]);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [imageState, setImage] = useState<"loading" | "ready" | "failed">(
    "loading",
  );
  const printed = useRef(false);
  const canPrint = pages.length > 0 && (!branded || imageState === "ready");

  useLayoutEffect(() => {
    const root = document.getElementById("root")!;
    const last = document.activeElement;
    root.inert = true;
    toolbar.current?.focus();
    const el = viewer.current!;
    const observer = new ResizeObserver(() => {
      const sheetWidth =
        measure.current!.parentElement!.getBoundingClientRect().width;
      if (sheetWidth) setFit(Math.min(1, (el.clientWidth - 24) / sheetWidth));
    });
    observer.observe(el);
    return () => {
      root.inert = false;
      observer.disconnect();
      if (last instanceof HTMLElement) last.focus();
    };
  }, []);
  useLayoutEffect(() => {
    const box = measure.current!;
    const heights = Array.from(
      box.children,
      (c) => c.getBoundingClientRect().height,
    );
    setPages(paginate(heights, box.clientHeight - 2, tableStart, tableEnd));
    viewer.current?.scrollTo(0, 0);
  }, [blocks, tableStart, tableEnd]);
  useLayoutEffect(() => {
    if (!printTab || !pages.length || printed.current) return;
    printed.current = true;
    printSheets(printTab, viewer.current!);
    close();
  }, [printTab, pages, close]);
  const scale = fit * zoom;
  const render = (i: number) => (
    <div key={i} className="paper-block">
      {blocks[i]}
    </div>
  );
  return createPortal(
    <div
      className="quote-preview"
      role="dialog"
      aria-modal="true"
      aria-label="Quotation preview"
      onKeyDown={(e) => {
        if (e.key === "Escape") close();
      }}
    >
      <div className="q-toolbar" ref={toolbar} tabIndex={-1}>
        <div className="q-switch">
          {formats.map((f) => (
            <button
              key={f}
              aria-pressed={f === format}
              onClick={() => setFormat(f)}
            >
              {f}
            </button>
          ))}
        </div>
        <label>
          <input
            type="checkbox"
            checked={includeWeight}
            onChange={(e) => setWeight(e.target.checked)}
          />{" "}
          Weight
        </label>
        <div className="q-zoom">
          <button
            aria-label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() => setZoom(zoom - 0.25)}
          >
            <Minus />
          </button>
          <button onClick={() => setZoom(1)}>{Math.round(scale * 100)}%</button>
          <button
            aria-label="Zoom in"
            disabled={zoom >= 3}
            onClick={() => setZoom(zoom + 0.25)}
          >
            <Plus />
          </button>
        </div>
        <button
          className="q-btn primary"
          disabled={!canPrint}
          onClick={() => {
            const tab = openQuotationTab();
            if (tab) printSheets(tab, viewer.current!);
          }}
        >
          <Printer />
          Print / Save PDF
        </button>
        <button aria-label="Close preview" onClick={close}>
          <X />
        </button>
      </div>
      {branded && imageState === "failed" && (
        <p role="alert">Letterhead unavailable. Reopen the preview to retry.</p>
      )}
      <div className="q-viewer" ref={viewer}>
        <div className={"q-sheet measure " + format} aria-hidden="true">
          <div className="paper-body" ref={measure}>
            {blocks.map((_, i) => render(i))}
          </div>
        </div>
        {pages.map((page, i) => (
          <div
            key={i}
            className="q-sheet-frame"
            style={{ width: 210 * scale + "mm", height: 297 * scale + "mm" }}
          >
            <article
              className={"q-sheet " + format}
              style={{ transform: "scale(" + scale + ")" }}
            >
              {branded && (
                <img
                  src={letterhead}
                  alt=""
                  onLoad={() => setImage("ready")}
                  onError={() => setImage("failed")}
                />
              )}
              <div className="paper-body">{page.map(render)}</div>
              {pages.length > 1 && (
                <small>
                  {i + 1} / {pages.length}
                </small>
              )}
            </article>
          </div>
        ))}
      </div>
    </div>,
    document.body,
  );
}
