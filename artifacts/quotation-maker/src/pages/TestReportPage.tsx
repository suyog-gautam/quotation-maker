import { useMemo, useState, useRef } from "react";
import NepaliDate from "nepali-date-converter";
import {
  Maximize2,
  X,
  Minus,
  Plus,
  Trash2,
  Copy,
  FileDown,
  Printer,
  FlaskConical,
  RefreshCw,
  AlertTriangle,
} from "lucide-react";
import "./quotation.css";
import "./test-report.css";
import { PIPE_DATA } from "@/data/pipeData";
import { SavedWorkControls } from "@/components/SavedWorkControls";
import {
  EMPTY_OBSERVED,
  STANDARD,
  nsPNsForSize,
  pnNumber,
  requirementsFor,
  sampleObserved,
  buildRows,
  type Observed,
  type Status,
} from "@/data/ns40";
import {
  buildReportDocx,
  buildReportHTML,
  downloadBlob,
  pagesFor,
  type ReportHeader,
  type ReportPipe,
} from "@/lib/reportExport";
import { useToast } from "@/hooks/use-toast";

// ─── helpers ──────────────────────────────────────────────────────────────────

function todayBSDotted() {
  try {
    const nd = new NepaliDate(new Date());
    const p = (n: number) => String(n).padStart(2, "0");
    return `${nd.getYear()}.${p(nd.getMonth() + 1)}.${p(nd.getDate())}`;
  } catch {
    return "";
  }
}

const newId = () => Math.random().toString(36).slice(2, 10);

const newPipe = (): ReportPipe => ({
  id: newId(),
  dnMm: null,
  pn: null,
  batchNo: "",
  length: "",
  totalQty: "",
  observed: { ...EMPTY_OBSERVED },
});

interface SavedTestReportData {
  header: ReportHeader;
  pipes: ReportPipe[];
  sample: boolean;
  includeLetterhead?: boolean;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSavedTestReportData(value: unknown): value is SavedTestReportData {
  if (
    !isObject(value) ||
    !isObject(value.header) ||
    !Array.isArray(value.pipes) ||
    typeof value.sample !== "boolean" ||
    (value.includeLetterhead !== undefined &&
      typeof value.includeLetterhead !== "boolean")
  )
    return false;
  const header = value.header;
  const headerFields: (keyof ReportHeader)[] = [
    "title",
    "date",
    "issuedTo",
    "delivery",
    "testAsPer",
    "visualInspection",
    "truckNo",
    "contractId",
    "labName",
  ];
  if (!headerFields.every((field) => typeof header[field] === "string"))
    return false;

  return value.pipes.every((pipe) => {
    if (!isObject(pipe) || !isObject(pipe.observed)) return false;
    const observed = pipe.observed;
    return (
      typeof pipe.id === "string" &&
      (pipe.dnMm === null ||
        (typeof pipe.dnMm === "number" && Number.isFinite(pipe.dnMm))) &&
      (pipe.pn === null ||
        (typeof pipe.pn === "number" && Number.isFinite(pipe.pn))) &&
      typeof pipe.batchNo === "string" &&
      typeof pipe.length === "string" &&
      typeof pipe.totalQty === "string" &&
      [
        "odMin",
        "odMax",
        "wallMin",
        "wallMax",
        "reversion",
        "carbonBlack",
        "mfr",
      ].every((field) => typeof observed[field] === "string") &&
      (observed.dispersion === "" ||
        observed.dispersion === "Satisfactory" ||
        observed.dispersion === "Not satisfactory") &&
      (observed.creep === "" ||
        observed.creep === "Did not burst during testing" ||
        observed.creep === "Burst during testing")
    );
  });
}

/** Sizes from the price list that NS 40 covers. */
const SIZES = PIPE_DATA.filter((p) => nsPNsForSize(p.dnMm).length > 0);

/** PN classes offered for a size: in the price list AND in NS 40 Table 4 for PE 100. */
function pnsFor(dnMm: number): number[] {
  const spec = PIPE_DATA.find((p) => p.dnMm === dnMm);
  const ns = new Set(nsPNsForSize(dnMm));
  const listed = spec ? Object.keys(spec.avgWeights).map(pnNumber) : [];
  return [...new Set(listed)].filter((pn) => ns.has(pn)).sort((a, b) => a - b);
}

const inputCls = "report-input";

function numericDecimal(value: string) {
  const numeric = value.replace(/[^\d.]/g, "");
  const point = numeric.indexOf(".");
  return point === -1
    ? numeric
    : `${numeric.slice(0, point + 1)}${numeric.slice(point + 1).replace(/\./g, "")}`;
}

function StatusPill({ s }: { s: Status }) {
  if (!s) return <span className="text-xs text-slate-300">—</span>;
  return (
    <span
      className={`inline-block text-xs font-semibold px-2 py-0.5 rounded-full ${
        s === "OK"
          ? "bg-emerald-100 text-emerald-700"
          : "bg-red-100 text-red-700"
      }`}
    >
      {s}
    </span>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="q-field">
      <span>
        {label}
        {required && <span className="text-red-600"> *</span>}
      </span>
      {children}
    </label>
  );
}

// ─── page ─────────────────────────────────────────────────────────────────────

export default function TestReportPage() {
  const { toast } = useToast();
  const [header, setHeader] = useState<ReportHeader>({
    title: "Test Report of HDPE Pipes",
    date: todayBSDotted(),
    issuedTo: "",
    delivery: "site- ",
    testAsPer: STANDARD,
    visualInspection:
      "Good-Internal & External surface are free of contaminants.",
    truckNo: "",
    contractId: "",
    labName: "Ashirwad Testing Laboratory",
  });
  const [pipes, setPipes] = useState<ReportPipe[]>([newPipe()]);
  const [sample, setSample] = useState(false);
  const [includeLetterhead, setIncludeLetterhead] = useState(true);
  const letterheadControl = (
    <label className="flex items-center gap-2 text-sm font-medium cursor-pointer py-2">
      <input
        type="checkbox"
        className="size-4 accent-red-700"
        checked={includeLetterhead}
        onChange={(e) => setIncludeLetterhead(e.target.checked)}
      />
      Include letterhead
    </label>
  );
  const dialog = useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = useState(1);
  const [busy, setBusy] = useState(false);

  const setH =
    (k: keyof ReportHeader) => (e: React.ChangeEvent<HTMLInputElement>) =>
      setHeader((h) => ({ ...h, [k]: e.target.value }));

  const updatePipe = (id: string, patch: Partial<ReportPipe>) =>
    setPipes((ps) => ps.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  const updateObs = (id: string, patch: Partial<Observed>) =>
    setPipes((ps) =>
      ps.map((p) =>
        p.id === id ? { ...p, observed: { ...p.observed, ...patch } } : p,
      ),
    );

  const fillSample = (p: ReportPipe): ReportPipe => {
    const req =
      p.dnMm != null && p.pn != null
        ? requirementsFor(p.dnMm, p.pn)
        : undefined;
    return {
      ...p,
      observed: req ? sampleObserved(req) : { ...EMPTY_OBSERVED },
    };
  };

  const choose = (id: string, dnMm: number | null, pn: number | null) =>
    setPipes((ps) =>
      ps.map((p) => {
        if (p.id !== id) return p;
        const next = { ...p, dnMm, pn };
        return sample ? fillSample(next) : next;
      }),
    );

  const toggleSample = () => {
    if (sample) {
      // Leaving sample mode: wipe the illustrative values so they can't end up in a real report.
      setPipes((ps) =>
        ps.map((p) => ({ ...p, observed: { ...EMPTY_OBSERVED } })),
      );
      setSample(false);
      toast({
        title: "Sample mode off",
        description: "Sample values were cleared. Enter the measured values.",
      });
    } else {
      if (
        pipes.some((p) => Object.values(p.observed).some(Boolean)) &&
        !window.confirm(
          "Replace all measurements in this draft with sample values? Save your measurements first if you need them.",
        )
      )
        return;
      setPipes((ps) => ps.map(fillSample));
      setSample(true);
    }
  };

  const pages = useMemo(() => pagesFor(pipes), [pipes]);
  const previewHTML = useMemo(
    () =>
      buildReportHTML(header, pipes, sample, {
        print: false,
        includeLetterhead,
      }),
    [header, pipes, sample, includeLetterhead],
  );

  // ── validation ──
  const problems = useMemo(() => {
    const out: string[] = [];
    if (!header.issuedTo.trim()) out.push("Issued to is required.");
    if (!header.date.trim()) out.push("Date is required.");
    pipes.forEach((p, i) => {
      const n = `Pipe ${i + 1}`;
      if (p.dnMm == null || p.pn == null) {
        out.push(`${n}: choose size and pressure.`);
        return;
      }
      if (!p.batchNo.trim()) out.push(`${n}: batch no is required.`);
      if (!p.length.trim()) out.push(`${n}: length of pcs./coil is required.`);
      if (!p.totalQty.trim()) out.push(`${n}: total quantity is required.`);
      if (!sample) {
        const o = p.observed;
        if (
          [
            o.odMin,
            o.odMax,
            o.wallMin,
            o.wallMax,
            o.reversion,
            o.carbonBlack,
            o.dispersion,
            o.mfr,
            o.creep,
          ].some((v) => !String(v).trim())
        )
          out.push(`${n}: fill in every observed value.`);
      }
    });
    return out;
  }, [header, pipes, sample]);

  const notOkCount = pages.reduce(
    (n, p) => n + p.rows.filter((r) => r.status === "Not OK").length,
    0,
  );

  const guard = () => {
    if (problems.length) {
      toast({
        title: "Report incomplete",
        description: problems[0],
        variant: "destructive",
      });
      return false;
    }
    if (notOkCount > 0) {
      toast({
        title: `${notOkCount} result(s) are Not OK`,
        description: "They will be shown as Not OK on the report.",
      });
    }
    return true;
  };

  const fileBase = () => {
    const who =
      header.issuedTo
        .trim()
        .replace(/[^\w]+/g, "_")
        .slice(0, 40) || "Report";
    return `${sample ? "SAMPLE_" : ""}Test_Report_${who}`;
  };

  const handlePDF = () => {
    if (!guard()) return;
    const win = window.open("", "_blank");
    if (!win) {
      toast({
        title: "Pop-up blocked — allow pop-ups and try again",
        variant: "destructive",
      });
      return;
    }
    win.document.write(
      buildReportHTML(header, pipes, sample, {
        print: true,
        includeLetterhead,
      }),
    );
    win.document.close();
  };

  const handleWord = async () => {
    if (!guard()) return;
    setBusy(true);
    try {
      downloadBlob(
        await buildReportDocx(header, pipes, sample, includeLetterhead),
        `${fileBase()}.docx`,
      );
    } catch (e) {
      toast({
        title: "Could not create the Word file",
        description: String(e),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  };

  const loadTestReport = (saved: SavedTestReportData) => {
    setHeader(saved.header);
    setPipes(saved.pipes);
    setSample(saved.sample);
    setIncludeLetterhead(saved.includeLetterhead ?? true);
  };

  return (
    <div className="quote-app report-app">
      <main>
        <header className="q-top">
          <div>
            <div className="q-brand">Ashirwad Pipe Industries</div>
            <h1>Pipe test report</h1>
            <p className="text-sm text-slate-500 mt-1">PE 100 · {STANDARD}</p>
          </div>
          <div className="q-actions">
            <SavedWorkControls<SavedTestReportData>
              kind="test-report"
              title={header.title}
              summary={`${sample ? "Sample" : "Real"} report · ${pipes.length} pipe${pipes.length === 1 ? "" : "s"}`}
              data={{ header, pipes, sample, includeLetterhead }}
              isData={isSavedTestReportData}
              onLoad={loadTestReport}
            />

            <button
              className="q-btn report-action"
              aria-label="Download Word"
              disabled={busy}
              onClick={handleWord}
            >
              <FileDown />
              Word
            </button>
            <button
              className="q-btn report-action"
              aria-label="Print or save PDF"
              onClick={handlePDF}
            >
              <Printer />
              PDF
            </button>
            <button
              className="q-btn primary"
              onClick={() => dialog.current?.showModal()}
            >
              <Maximize2 />
              Preview
            </button>
          </div>
        </header>
        <div className="report-workspace">
          <div className="space-y-5 min-w-0">
            {/* Sample mode */}
            <div
              className={`rounded-2xl border p-4 flex items-start gap-3 ${sample ? "bg-amber-50 border-amber-300" : "bg-white border-slate-200"}`}
            >
              <FlaskConical
                className={`w-5 h-5 mt-0.5 flex-shrink-0 ${sample ? "text-amber-600" : "text-slate-400"}`}
              />
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <p className="text-sm font-semibold text-slate-800">
                    Sample mode
                  </p>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Sample mode"
                    aria-checked={sample}
                    onClick={toggleSample}
                    className={`relative inline-flex h-6 w-11 rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-amber-500 ${sample ? "bg-amber-500" : "bg-slate-300"}`}
                  >
                    <span
                      className={`inline-block h-5 w-5 mt-0.5 rounded-full bg-white shadow transition-transform ${sample ? "translate-x-5" : "translate-x-0.5"}`}
                    />
                  </button>
                </div>
                <p className="text-xs text-slate-600 mt-1">
                  {sample ? (
                    <>
                      Observed values are auto-filled with example numbers
                      inside the NS limits. The heading becomes{" "}
                      <b className="text-red-700">“Sample …”</b> in the PDF and
                      Word file, and the PDF also carries a diagonal SAMPLE
                      watermark. Turning sample mode off clears these values.
                    </>
                  ) : (
                    "Enter lab measurements to check results against NS 40. Turn on sample mode for example values."
                  )}
                </p>
              </div>
            </div>

            {/* Report details */}
            <section className="q-panel space-y-4">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h2>Report details</h2>
                {letterheadControl}
              </div>
              <Field label="Heading">
                <input
                  className={inputCls}
                  value={header.title}
                  onChange={setH("title")}
                />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Date (BS)" required>
                  <input
                    className={inputCls}
                    value={header.date}
                    onChange={setH("date")}
                    placeholder="2082.06.21"
                  />
                </Field>
                <Field label="Test as per">
                  <input
                    className={inputCls}
                    value={header.testAsPer}
                    onChange={setH("testAsPer")}
                  />
                </Field>
              </div>
              <Field label="Issued to" required>
                <input
                  className={inputCls}
                  value={header.issuedTo}
                  onChange={setH("issuedTo")}
                  placeholder="e.g. Water Supply and Sewerage Management Office, Lamjung"
                />
              </Field>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Field label="Delivery">
                  <input
                    className={inputCls}
                    value={header.delivery}
                    onChange={setH("delivery")}
                  />
                </Field>
                <Field label="Truck no">
                  <input
                    className={inputCls}
                    value={header.truckNo}
                    onChange={setH("truckNo")}
                    placeholder="State2-03-001ka0141"
                  />
                </Field>
                <Field label="Contract ID (optional)">
                  <input
                    className={inputCls}
                    value={header.contractId}
                    onChange={setH("contractId")}
                  />
                </Field>
                <Field label="Laboratory">
                  <input
                    className={inputCls}
                    value={header.labName}
                    onChange={setH("labName")}
                  />
                </Field>
              </div>
              <Field label="Visual inspection">
                <input
                  className={inputCls}
                  value={header.visualInspection}
                  onChange={setH("visualInspection")}
                />
              </Field>
            </section>

            {/* Pipes */}
            {pipes.map((p, idx) => {
              const req =
                p.dnMm != null && p.pn != null
                  ? requirementsFor(p.dnMm, p.pn)
                  : undefined;
              const rows = req ? buildRows(req, p.observed) : [];
              const o = p.observed;
              const st = (i: number) => rows[i]?.status ?? "";
              const ro = sample;
              return (
                <section key={p.id} className="q-panel report-pipe space-y-4">
                  <div className="flex items-center justify-between gap-2">
                    <h2>
                      Pipe {idx + 1}{" "}
                      {req && (
                        <span className="q-count">
                          DN {p.dnMm} · PN {p.pn}
                        </span>
                      )}
                    </h2>
                    <div className="flex items-center gap-1">
                      {sample && req && (
                        <button
                          type="button"
                          title="New sample values"
                          onClick={() =>
                            setPipes((ps) =>
                              ps.map((x) =>
                                x.id === p.id ? fillSample(x) : x,
                              ),
                            )
                          }
                          className="p-1.5 rounded-md text-amber-600 hover:bg-amber-50"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        title="Duplicate pipe"
                        onClick={() =>
                          setPipes((ps) => {
                            const i = ps.findIndex((x) => x.id === p.id);
                            const c = {
                              ...ps[i],
                              id: newId(),
                              observed: { ...ps[i].observed },
                            };
                            return [
                              ...ps.slice(0, i + 1),
                              c,
                              ...ps.slice(i + 1),
                            ];
                          })
                        }
                        className="p-1.5 rounded-md text-slate-500 hover:bg-slate-100"
                      >
                        <Copy className="w-4 h-4" />
                      </button>
                      {pipes.length > 1 && (
                        <button
                          type="button"
                          title="Remove pipe"
                          onClick={() =>
                            setPipes((ps) => ps.filter((x) => x.id !== p.id))
                          }
                          className="p-1.5 rounded-md text-red-500 hover:bg-red-50"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <Field label="Size (DN)" required>
                      <select
                        className={inputCls}
                        value={p.dnMm ?? ""}
                        onChange={(e) => {
                          const dn = e.target.value
                            ? Number(e.target.value)
                            : null;
                          const keep =
                            dn != null &&
                            p.pn != null &&
                            pnsFor(dn).includes(p.pn)
                              ? p.pn
                              : null;
                          choose(p.id, dn, keep);
                        }}
                      >
                        <option value="">Select size</option>
                        {SIZES.map((s) => (
                          <option key={s.dnMm} value={s.dnMm}>
                            {s.dnLabel}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <Field label="Pressure (PN)" required>
                      <select
                        className={inputCls}
                        value={p.pn ?? ""}
                        disabled={p.dnMm == null}
                        onChange={(e) =>
                          choose(
                            p.id,
                            p.dnMm,
                            e.target.value ? Number(e.target.value) : null,
                          )
                        }
                      >
                        <option value="">Select PN</option>
                        {p.dnMm != null &&
                          pnsFor(p.dnMm).map((pn) => (
                            <option key={pn} value={pn}>
                              PN {pn}
                            </option>
                          ))}
                      </select>
                    </Field>
                    <Field label="SDR (NS 40)">
                      <input
                        className={inputCls}
                        value={req ? `SDR ${req.sdr}` : ""}
                        disabled
                        readOnly
                      />
                    </Field>
                    <Field label="Batch no" required>
                      <input
                        className={inputCls}
                        value={p.batchNo}
                        onChange={(e) =>
                          updatePipe(p.id, { batchNo: e.target.value })
                        }
                      />
                    </Field>
                    <div className="col-span-2">
                      <Field label="Length of Pcs./Coil (meters)" required>
                        <input
                          className={inputCls}
                          inputMode="decimal"
                          value={p.length}
                          placeholder="e.g. 100"
                          onChange={(e) =>
                            updatePipe(p.id, {
                              length: numericDecimal(e.target.value),
                            })
                          }
                        />
                      </Field>
                    </div>
                    <div className="col-span-2">
                      <Field label="Total quantity (meters)" required>
                        <input
                          className={inputCls}
                          inputMode="decimal"
                          value={p.totalQty}
                          placeholder="e.g. 5000.00"
                          onChange={(e) =>
                            updatePipe(p.id, {
                              totalQty: numericDecimal(e.target.value),
                            })
                          }
                        />
                      </Field>
                    </div>
                  </div>

                  {req ? (
                    <div className="report-observations">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                            <th className="py-2 px-1 font-medium">Test</th>
                            <th className="py-2 px-1 font-medium">
                              Required (NS 40)
                            </th>
                            <th className="py-2 px-1 font-medium">
                              Observed{" "}
                              {sample && (
                                <span className="text-amber-600">(sample)</span>
                              )}
                            </th>
                            <th className="py-2 px-1 font-medium text-center">
                              Status
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          <tr>
                            <td className="py-2 px-1">Outside diameter</td>
                            <td className="py-2 px-1 text-slate-600 tabular-nums">
                              {rows[0].required}
                            </td>
                            <td className="py-2 px-1">
                              <div className="flex items-center gap-1">
                                <input
                                  className={inputCls}
                                  inputMode="decimal"
                                  placeholder="min"
                                  aria-label="Minimum outside diameter"
                                  value={o.odMin}
                                  disabled={ro}
                                  onChange={(e) =>
                                    updateObs(p.id, { odMin: e.target.value })
                                  }
                                />
                                <span className="text-slate-400">–</span>
                                <input
                                  className={inputCls}
                                  inputMode="decimal"
                                  placeholder="max"
                                  aria-label="Maximum outside diameter"
                                  value={o.odMax}
                                  disabled={ro}
                                  onChange={(e) =>
                                    updateObs(p.id, { odMax: e.target.value })
                                  }
                                />
                              </div>
                            </td>
                            <td className="py-2 px-1 text-center">
                              <StatusPill s={st(0)} />
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-1">Wall thickness</td>
                            <td className="py-2 px-1 text-slate-600 tabular-nums">
                              {rows[1].required}
                            </td>
                            <td className="py-2 px-1">
                              <div className="flex items-center gap-1">
                                <input
                                  className={inputCls}
                                  inputMode="decimal"
                                  placeholder="min"
                                  aria-label="Minimum wall thickness"
                                  value={o.wallMin}
                                  disabled={ro}
                                  onChange={(e) =>
                                    updateObs(p.id, { wallMin: e.target.value })
                                  }
                                />
                                <span className="text-slate-400">–</span>
                                <input
                                  className={inputCls}
                                  inputMode="decimal"
                                  placeholder="max"
                                  aria-label="Maximum wall thickness"
                                  value={o.wallMax}
                                  disabled={ro}
                                  onChange={(e) =>
                                    updateObs(p.id, { wallMax: e.target.value })
                                  }
                                />
                              </div>
                            </td>
                            <td className="py-2 px-1 text-center">
                              <StatusPill s={st(1)} />
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-1">
                              Reversion at 110°C (%)
                            </td>
                            <td className="py-2 px-1 text-slate-600">
                              Maximum 3%
                            </td>
                            <td className="py-2 px-1">
                              <input
                                className={inputCls}
                                inputMode="decimal"
                                aria-label="Reversion"
                                value={o.reversion}
                                disabled={ro}
                                onChange={(e) =>
                                  updateObs(p.id, { reversion: e.target.value })
                                }
                              />
                            </td>
                            <td className="py-2 px-1 text-center">
                              <StatusPill s={st(2)} />
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-1">Carbon black (%)</td>
                            <td className="py-2 px-1 text-slate-600">
                              2.5±0.5%
                            </td>
                            <td className="py-2 px-1">
                              <input
                                className={inputCls}
                                inputMode="decimal"
                                aria-label="Carbon black"
                                value={o.carbonBlack}
                                disabled={ro}
                                onChange={(e) =>
                                  updateObs(p.id, {
                                    carbonBlack: e.target.value,
                                  })
                                }
                              />
                            </td>
                            <td className="py-2 px-1 text-center">
                              <StatusPill s={st(3)} />
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-1">
                              Carbon black dispersion
                            </td>
                            <td className="py-2 px-1 text-slate-600">
                              Should be satisfactory
                            </td>
                            <td className="py-2 px-1">
                              <select
                                className={inputCls}
                                aria-label="Carbon black dispersion"
                                value={o.dispersion}
                                disabled={ro}
                                onChange={(e) =>
                                  updateObs(p.id, {
                                    dispersion: e.target
                                      .value as Observed["dispersion"],
                                  })
                                }
                              >
                                <option value="">Select</option>
                                <option>Satisfactory</option>
                                <option>Not satisfactory</option>
                              </select>
                            </td>
                            <td className="py-2 px-1 text-center">
                              <StatusPill s={st(4)} />
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-1">
                              Melt flow rate (gm/10 min)
                            </td>
                            <td className="py-2 px-1 text-slate-600">
                              0.40-1.10gm/10 min
                            </td>
                            <td className="py-2 px-1">
                              <input
                                className={inputCls}
                                inputMode="decimal"
                                aria-label="Melt flow rate"
                                value={o.mfr}
                                disabled={ro}
                                onChange={(e) =>
                                  updateObs(p.id, { mfr: e.target.value })
                                }
                              />
                            </td>
                            <td className="py-2 px-1 text-center">
                              <StatusPill s={st(5)} />
                            </td>
                          </tr>
                          <tr>
                            <td className="py-2 px-1">
                              Creep rupture 80°C (48 hrs)
                            </td>
                            <td className="py-2 px-1 text-slate-600">
                              Should not burst {req.pn} kgf/cm²
                            </td>
                            <td className="py-2 px-1">
                              <select
                                className={inputCls}
                                aria-label="Creep rupture"
                                value={o.creep}
                                disabled={ro}
                                onChange={(e) =>
                                  updateObs(p.id, {
                                    creep: e.target.value as Observed["creep"],
                                  })
                                }
                              >
                                <option value="">Select</option>
                                <option>Did not burst during testing</option>
                                <option>Burst during testing</option>
                              </select>
                            </td>
                            <td className="py-2 px-1 text-center">
                              <StatusPill s={st(6)} />
                            </td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400">
                      Choose a size and pressure to load the NS 40 required
                      values.
                    </p>
                  )}
                </section>
              );
            })}

            <button
              type="button"
              onClick={() =>
                setPipes((ps) => [
                  ...ps,
                  sample ? fillSample(newPipe()) : newPipe(),
                ])
              }
              className="w-full border-2 border-dashed border-slate-300 rounded-2xl py-3 text-sm font-medium text-slate-600 hover:border-red-400 hover:text-red-700 flex items-center justify-center gap-2"
            >
              <Plus className="w-4 h-4" /> Add another pipe (new page)
            </button>
          </div>

          <aside className="q-panel report-overview">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2>Live preview</h2>
                <p className="text-xs text-slate-500">
                  A4 · {pages.length} of {pipes.length} pipes selected
                </p>
              </div>
              <button
                className="q-icon"
                aria-label="Expand report"
                onClick={() => dialog.current?.showModal()}
              >
                <Maximize2 />
              </button>
            </div>
            {problems.length > 0 && (
              <details className="report-status">
                <summary>
                  {problems.length} required{" "}
                  {problems.length === 1 ? "step" : "steps"} remaining
                </summary>
                <ul>
                  {problems.map((m) => (
                    <li key={m}>{m}</li>
                  ))}
                </ul>
              </details>
            )}
            {notOkCount > 0 && (
              <p className="text-red-700 flex gap-2 items-center">
                <AlertTriangle size={16} />
                {notOkCount} result(s) Not OK against NS 40.
              </p>
            )}
            {!problems.length && (
              <strong>{sample ? "Sample ready" : "Ready to export"}</strong>
            )}
            {pages.length ? (
              <iframe title="Report preview" srcDoc={previewHTML} />
            ) : (
              <div className="report-placeholder">
                <FlaskConical />
                <strong>Preview your test report</strong>
                <p>
                  Select a pipe size and pressure to see the results on Ashirwad
                  letterhead.
                </p>
              </div>
            )}
          </aside>
        </div>
        <dialog
          ref={dialog}
          className="report-dialog"
          onClose={() => setZoom(1)}
          aria-label="Test report preview"
        >
          <header>
            <div className="flex items-center">
              <button
                className="q-icon"
                aria-label="Zoom out"
                disabled={zoom <= 1}
                onClick={() => setZoom(zoom - 0.25)}
              >
                <Minus />
              </button>
              <button onClick={() => setZoom(1)}>
                {zoom === 1 ? "Fit" : Math.round(zoom * 100) + "%"}
              </button>
              <button
                className="q-icon"
                aria-label="Zoom in"
                disabled={zoom >= 2.5}
                onClick={() => setZoom(zoom + 0.25)}
              >
                <Plus />
              </button>
            </div>
            <button className="q-btn" onClick={handleWord} disabled={busy}>
              Word
            </button>
            <button className="q-btn primary" onClick={handlePDF}>
              PDF
            </button>
            <button
              className="q-icon"
              aria-label="Close preview"
              onClick={() => dialog.current?.close()}
            >
              <X />
            </button>
          </header>
          <div className="flex justify-center bg-white">
            {letterheadControl}
          </div>
          {problems.length > 0 && (
            <p className="text-center p-2 bg-amber-50 text-amber-900">
              {problems[0]}
            </p>
          )}
          <div className="overflow-auto flex-1">
            <iframe
              title="Full report preview"
              srcDoc={previewHTML}
              style={{
                width: "100%",
                transform: `scale(${zoom})`,
                transformOrigin: "top left",
              }}
            />
          </div>
        </dialog>
      </main>
    </div>
  );
}
