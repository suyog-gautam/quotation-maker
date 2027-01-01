import { useState, useRef, type PointerEvent } from "react";
import {
  Plus,
  Trash2,
  FileText,
  X,
  ChevronDown,
  Pencil,
  Check,
  Download,
  FileSpreadsheet,
  FileDown,
  GripVertical,
  Layers,
} from "lucide-react";
import {
  PIPE_SIZES,
  getAvailablePNs,
  getAvgWeight,
  type PNRating,
} from "@/data/pipeData";
import { SavedWorkControls } from "@/components/SavedWorkControls";
import { BsDatePicker, todayString } from "@/components/BsDatePicker";
import {
  QuotationPreview,
  openQuotationTab,
} from "@/components/QuotationPreview";
import {
  type SavedQuotationData,
  type QuotationItem,
  type QuoteDetails,
  formats,
  type QuoteFormat,
  formatNum as num,
  formatQuantity as qty,
  itemTotalWeight,
  totalsFor,
  isSavedQuotationData,
  exportExcel,
} from "@/lib/quotation";
import "./quotation.css";

function PipeEntry({
  item,
  rate,
  commit,
  cancel,
}: {
  item?: QuotationItem;
  rate: number;
  commit: (item: QuotationItem) => void;
  cancel?: () => void;
}) {
  const [size, setSize] = useState(item?.dnLabel ?? "");
  const [pn, setPn] = useState<PNRating | "">(item?.pn ?? "");
  const [quantity, setQuantity] = useState(item ? String(item.quantity) : "");
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const choices = PIPE_SIZES.filter((s) =>
    s.toLowerCase().includes(size.toLowerCase()),
  );
  const ratings = getAvailablePNs(size);
  const weight = pn && getAvgWeight(size, pn);
  const q = Number(quantity);
  function selectSize(s: string) {
    setSize(s);
    setPn("");
    setError("");
  }
  return (
    <form
      className="q-entry"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (!weight || !pn)
          return setError(
            "Choose a pipe size and one of its available PN ratings.",
          );
        if (!Number.isFinite(q) || q <= 0)
          return setError("Enter a quantity greater than zero.");
        commit({
          id: item?.id ?? Math.random().toString(36).slice(2),
          dnLabel: size,
          pn,
          avgWeight: weight,
          quantity: q,
        });
        if (!item) {
          selectSize("");
          setQuantity("");
          if (window.matchMedia("(pointer:fine)").matches)
            search.current?.focus();
          setOpen(false);
        }
      }}
    >
      <div className="q-entry-fields">
        <div
          className="relative"
          onBlur={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
          }}
        >
          <label className="q-field">
            Pipe size
            <input
              ref={search}
              autoComplete="off"
              placeholder="Search size"
              value={size}
              onFocus={(e) => {
                e.target.select();
                setOpen(true);
              }}
              onClick={() => setOpen(true)}
              onKeyDown={(e) => {
                if (e.key === "Escape") setOpen(false);
                if (open && e.key === "Enter" && choices.length) {
                  e.preventDefault();
                  selectSize(choices[0]);
                  setOpen(false);
                }
              }}
              onChange={(e) => {
                selectSize(e.target.value);
                setOpen(true);
              }}
            />
          </label>
          {open && (
            <div className="q-sizes">
              {choices.map((s) => (
                <button
                  key={s}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    selectSize(s);
                    setOpen(false);
                  }}
                >
                  {s}
                </button>
              ))}
              {!choices.length && <p>No matching size</p>}
            </div>
          )}
        </div>
        <label className="q-field">
          Pressure rating
          <select
            value={pn}
            disabled={!ratings.length}
            onChange={(e) => {
              setPn(e.target.value as PNRating);
              setError("");
            }}
          >
            <option value="">Select PN</option>
            {ratings.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </label>
        <label className="q-field">
          Quantity (m)
          <input
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder="e.g. 125.5"
            value={quantity}
            onChange={(e) => {
              setQuantity(e.target.value);
              setError("");
            }}
          />
        </label>
        <div className="flex gap-1">
          <button className="q-btn primary flex-1">
            {item ? (
              <>
                <Check />
                Update
              </>
            ) : (
              <>
                <Plus />
                Add item
              </>
            )}
          </button>
          {cancel && (
            <button
              className="q-btn"
              type="button"
              onClick={cancel}
              aria-label="Cancel edit"
            >
              <X />
            </button>
          )}
        </div>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-red-700">
          {error}
        </p>
      )}
      {weight && (
        <div className="q-live">
          <span>{weight} kg/m</span>
          {q > 0 && <span>{num(weight * q)} kg</span>}
          {rate > 0 && (
            <>
              <span>Rs. {num(weight * rate)}/m</span>
              {q > 0 && <b>Rs. {num(q * (weight * rate))}</b>}
            </>
          )}
        </div>
      )}
    </form>
  );
}

export default function QuotationPage() {
  const [header, setHeader] = useState(() => ({
    title: "QUOTATION",
    date: todayString(),
    address: "",
  }));
  const [details, setDetails] = useState<QuoteDetails>({});
  const [format, setFormat] = useState<QuoteFormat>("Classic");
  const [includeWeight, setWeight] = useState(false);
  const [items, setItems] = useState<QuotationItem[]>([]);
  const [globalRatePerKg, setRate] = useState("");
  const [editing, edit] = useState<string | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [target, setTarget] = useState<number | null>(null);
  const [preview, show] = useState<"preview" | Window | null>(null);
  const [version, reset] = useState(0);
  const download = useRef<HTMLDetailsElement>(null);
  const rate =
    Number(globalRatePerKg) > 0 && Number.isFinite(Number(globalRatePerKg))
      ? Number(globalRatePerKg)
      : 0;
  const totals = totalsFor(items, rate);
  const ready =
    !!rate && items.length > 0 && Number.isFinite(totals.total) && !editing;
  const data = {
    header,
    items,
    globalRatePerKg,
    details,
    format,
    includeWeight,
  };
  function load(saved: SavedQuotationData) {
    setHeader(saved.header);
    setDetails(saved.details ?? {});
    setFormat(saved.format ?? "Classic");
    setWeight(saved.includeWeight ?? false);
    setItems(saved.items);
    setRate(saved.globalRatePerKg);
    edit(null);
    reset((v) => v + 1);
  }
  function field(
    key: keyof QuoteDetails,
    label: string,
    placeholder = "",
    multi = false,
  ) {
    const props = {
      value: details[key] ?? "",
      placeholder,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => setDetails({ ...details, [key]: e.target.value }),
    };
    return (
      <label className="q-field">
        {label}
        {multi ? <textarea rows={3} {...props} /> : <input {...props} />}
      </label>
    );
  }
  function move(from: number, to: number) {
    if (to < 0 || to >= items.length || to === from) return;
    const next = items.slice();
    next.splice(to, 0, ...next.splice(from, 1));
    setItems(next);
  }
  function rowUnder(e: PointerEvent) {
    const row = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest<HTMLElement>("[data-line]");
    return row ? Number(row.dataset.line) : null;
  }
  const money = (value: number) => (rate ? "Rs. " + num(value) : "—");
  return (
    <div className="quote-app">
      <main>
        <header className="q-top">
          <div>
            <div className="q-brand">Ashirwad Pipe Industries</div>
            <h1>Pipe quotation</h1>
          </div>
          <div className="q-actions">
            <SavedWorkControls<SavedQuotationData>
              kind="quotation"
              title={details.toName?.trim() || header.title}
              summary={
                items.length +
                " items · " +
                num(totals.weight) +
                " kg · " +
                money(totals.total) +
                " incl. VAT"
              }
              data={data}
              isData={isSavedQuotationData}
              onLoad={load}
              disabled={!!editing}
            />
            <details
              className="q-download"
              ref={download}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget))
                  e.currentTarget.open = false;
              }}
            >
              <summary className="q-btn" aria-label="Download">
                <Download />
                <span>Download</span>
                <ChevronDown />
              </summary>
              <div>
                <button
                  disabled={!ready}
                  onClick={() => {
                    download.current!.open = false;
                    show(openQuotationTab());
                  }}
                >
                  <FileDown />
                  Print / Save PDF
                </button>
                <button
                  disabled={!items.length || !!editing}
                  onClick={() => {
                    download.current!.open = false;
                    exportExcel(header, items, rate);
                  }}
                >
                  <FileSpreadsheet />
                  Excel workbook
                </button>
              </div>
            </details>
            <button
              className="q-btn primary"
              disabled={!ready}
              onClick={() => show("preview")}
            >
              <FileText />
              Preview
            </button>
          </div>
        </header>
        <details className="q-panel q-info">
          <summary>
            <FileText />
            <strong>Quotation details</strong>
            <span>Optional</span>
            <small>{format}</small>
            <ChevronDown />
          </summary>
          <div className="q-meta">
            <div className="q-fields">
              <label className="q-field">
                Title
                <input
                  value={header.title}
                  onChange={(e) =>
                    setHeader({ ...header, title: e.target.value })
                  }
                />
              </label>
              <div className="q-field">
                Date (BS)
                <div className="flex items-center gap-1 [&>div]:flex-1">
                  <BsDatePicker
                    value={header.date}
                    onChange={(date) => setHeader({ ...header, date })}
                  />
                  {header.date && (
                    <button
                      aria-label="Clear date"
                      className="q-icon"
                      onClick={() => setHeader({ ...header, date: "" })}
                    >
                      <X />
                    </button>
                  )}
                </div>
              </div>
              <label className="q-field">
                Document format
                <select
                  value={format}
                  onChange={(e) => setFormat(e.target.value as QuoteFormat)}
                >
                  {formats.map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="q-parties">
              {format === "Modern" && (
                <section>
                  <h3>From</h3>
                  {field("fromName", "Sender name")}
                  {field("fromAddress", "Sender address")}
                  {field(
                    "fromExtra",
                    "Additional sender details",
                    "VAT number, email, phone…",
                    true,
                  )}
                </section>
              )}
              <section>
                <h3>To</h3>
                {field("toName", "Recipient name")}
                <label className="q-field">
                  Recipient address
                  <input
                    value={header.address}
                    onChange={(e) =>
                      setHeader({ ...header, address: e.target.value })
                    }
                  />
                </label>
                {field(
                  "toExtra",
                  "Additional recipient details",
                  "VAT number, email, phone…",
                  true,
                )}
              </section>
            </div>
            {format === "Formal" && (
              <>
                {!details.subject && !details.intro && (
                  <button
                    className="q-btn justify-self-start"
                    onClick={() =>
                      setDetails({
                        ...details,
                        subject: "Quotation for HDPE pipe (PE-100)",
                        intro:
                          "Dear Sir or Madam,\n\nWe are here by present the supply of HDPE Pipe Quotation as per your Requirement.",
                      })
                    }
                  >
                    Use sample letter wording
                  </button>
                )}
                {field(
                  "subject",
                  "Subject",
                  "Quotation for HDPE pipe (PE-100)",
                )}
                {field("intro", "Introduction", "Dear Sir or Madam, …", true)}
              </>
            )}
            {format !== "Classic" && (
              <div className="q-parties">
                {field("terms", "Terms and conditions", "", true)}
                {field("signatory", "Signatory", "Name and designation", true)}
              </div>
            )}
          </div>
        </details>
        <div className="q-workspace">
          <div className="min-w-0">
            <section className="q-panel q-add">
              <h2>Add pipe</h2>
              <PipeEntry
                key={version}
                rate={rate}
                commit={(line) => setItems([...items, line])}
              />
            </section>
            <section className="q-panel q-lines">
              <div className="flex items-center gap-2">
                <h2>Line items</h2>
                <b className="q-count">{items.length}</b>
                {items.length > 0 && (
                  <button
                    className="ml-auto text-red-700 text-sm"
                    onClick={() => {
                      if (
                        window.confirm(
                          "Clear all items from this draft? Saved quotations will be kept.",
                        )
                      ) {
                        setItems([]);
                        edit(null);
                      }
                    }}
                  >
                    Clear all
                  </button>
                )}
              </div>
              {!items.length ? (
                <div className="q-empty">
                  <Layers />
                  <strong>No pipes added yet</strong>
                  <p>
                    Select a size and pressure rating, then enter the length in
                    metres.
                  </p>
                </div>
              ) : (
                <div className="q-table">
                  <div className="q-row q-head">
                    <span>Pipe / PN</span>
                    <span>Weight (kg)</span>
                    <span>Qty (m)</span>
                    <span>Rs./m</span>
                    <span>Amount (Rs.)</span>
                  </div>
                  {items.map((it, i) =>
                    editing === it.id ? (
                      <div
                        key={it.id}
                        className="q-edit"
                        onKeyDown={(e) => {
                          if (e.key === "Escape") edit(null);
                        }}
                      >
                        <PipeEntry
                          item={it}
                          rate={rate}
                          cancel={() => edit(null)}
                          commit={(next) => {
                            setItems(
                              items.map((x) => (x.id === it.id ? next : x)),
                            );
                            edit(null);
                          }}
                        />
                      </div>
                    ) : (
                      <div
                        className={"q-row" + (target === i ? " q-over" : "")}
                        key={it.id}
                        data-line={i}
                      >
                        <div>
                          <strong>
                            {it.dnLabel} · {it.pn}
                          </strong>
                          <small>{it.avgWeight} kg/m</small>
                        </div>
                        <div>
                          <small>Weight (kg)</small>
                          {num(itemTotalWeight(it))}
                        </div>
                        <div>
                          <small>Quantity (m)</small>
                          {qty(it.quantity)}
                        </div>
                        <div>
                          <small>Rs./m</small>
                          {rate ? num(it.avgWeight * rate) : "—"}
                        </div>
                        <div>
                          <small>Amount (Rs.)</small>
                          <strong>
                            {rate
                              ? num(it.quantity * (it.avgWeight * rate))
                              : "—"}
                          </strong>
                        </div>
                        <div className="q-tools">
                          <button
                            className="q-icon touch-none cursor-grab"
                            aria-label="Reorder pipe with drag or arrow keys"
                            onKeyDown={(e) => {
                              if (["ArrowUp", "ArrowDown"].includes(e.key)) {
                                e.preventDefault();
                                move(i, i + (e.key === "ArrowUp" ? -1 : 1));
                              }
                            }}
                            onPointerDown={(e) => {
                              e.currentTarget.setPointerCapture(e.pointerId);
                              setDrag(i);
                            }}
                            onPointerMove={(e) => {
                              if (drag === i) setTarget(rowUnder(e));
                            }}
                            onPointerUp={(e) => {
                              const to = rowUnder(e);
                              if (drag === i && to !== null) move(i, to);
                              setDrag(null);
                              setTarget(null);
                            }}
                            onLostPointerCapture={() => {
                              setDrag(null);
                              setTarget(null);
                            }}
                          >
                            <GripVertical />
                          </button>
                          <button
                            className="q-icon"
                            aria-label="Edit row"
                            disabled={!!editing}
                            onClick={() => edit(it.id)}
                          >
                            <Pencil />
                          </button>
                          <button
                            className="q-icon"
                            aria-label="Remove row"
                            onClick={() =>
                              setItems(items.filter((x) => x.id !== it.id))
                            }
                          >
                            <Trash2 />
                          </button>
                        </div>
                      </div>
                    ),
                  )}
                </div>
              )}
            </section>
          </div>
          <aside className="q-panel">
            <h2>Pricing</h2>
            <label className="q-field">
              Rate per kg (Rs.)
              <input
                type="number"
                step="any"
                min="0"
                inputMode="decimal"
                value={globalRatePerKg}
                placeholder="0.00"
                onChange={(e) => setRate(e.target.value)}
              />
            </label>
            {!rate && (items.length > 0 || globalRatePerKg) && (
              <p className="text-red-700 mt-2">
                Enter a positive rate to preview.
              </p>
            )}
            <dl>
              <div>
                <dt>Total weight</dt>
                <dd>{num(totals.weight)} kg</dd>
              </div>
              <div>
                <dt>Subtotal</dt>
                <dd>{money(totals.subtotal)}</dd>
              </div>
              <div>
                <dt>VAT (13%)</dt>
                <dd>{money(totals.vat)}</dd>
              </div>
            </dl>
            <div className="q-total">
              Grand total · incl. VAT<strong>{money(totals.total)}</strong>
            </div>
          </aside>
        </div>
      </main>
      {preview && (
        <QuotationPreview
          {...data}
          rate={rate}
          setFormat={setFormat}
          setWeight={setWeight}
          close={() => show(null)}
          printTab={preview === "preview" ? null : preview}
        />
      )}
    </div>
  );
}
