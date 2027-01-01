import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
  Paragraph,
  ImageRun,
  HorizontalPositionRelativeFrom,
  VerticalPositionRelativeFrom,
  TextWrappingType,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  VerticalMergeType,
  WidthType,
} from "docx";
import {
  buildRows,
  requirementsFor,
  type Observed,
  type ReportRow,
} from "@/data/ns40";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface ReportHeader {
  title: string;
  date: string;
  issuedTo: string;
  delivery: string;
  testAsPer: string;
  visualInspection: string;
  truckNo: string;
  contractId: string;
  labName: string;
}

export interface ReportPipe {
  id: string;
  dnMm: number | null;
  pn: number | null;
  batchNo: string;
  length: string;
  totalQty: string;
  observed: Observed;
}

export const WATERMARK = "SAMPLE";
const letterhead = new URL(
  import.meta.env.BASE_URL + "ashirwad-letterhead.jpeg",
  document.baseURI,
).href;
const SIGNATURE_MM = 30;

// Page geometry – A4 with room for the Ashirwad letterhead (logo band on top,
// address band at the bottom). Same values as Test_Report_Lamjung.docx.
export const PAGE = {
  topMm: 56,
  bottomMm: 40,
  sideMm: 21,
  twips: { top: 3175, bottom: 2268, side: 1191, header: 283, footer: 283 },
  widthTwips: 11906,
  heightTwips: 16838,
};

export interface PageData {
  pipe: ReportPipe;
  pipeLine: string;
  rows: ReportRow[];
}

export function pagesFor(pipes: ReportPipe[]): PageData[] {
  const out: PageData[] = [];
  for (const pipe of pipes) {
    if (pipe.dnMm == null || pipe.pn == null) continue;
    const req = requirementsFor(pipe.dnMm, pipe.pn);
    if (!req) continue;
    out.push({
      pipe,
      pipeLine: `PE-100 PN ${pipe.pn} DN ${pipe.dnMm} SDR ${req.sdr}`,
      rows: buildRows(req, pipe.observed),
    });
  }
  return out;
}

export function displayTitle(h: ReportHeader, sample: boolean) {
  const t = h.title.trim() || "Test Report of HDPE Pipes";
  return sample && !/^sample\b/i.test(t) ? `Sample ${t}` : t;
}

function detailLines(
  h: ReportHeader,
  p: PageData,
): { label: string; value: string; bold: boolean }[] {
  const lines = [
    { label: "Issued to:", value: h.issuedTo, bold: true },
    { label: "Delivery:", value: h.delivery, bold: true },
    { label: "Pipe Size & pressure:", value: p.pipeLine, bold: true },
    { label: "Test as per:", value: h.testAsPer, bold: false },
    { label: "Batch no:", value: p.pipe.batchNo, bold: false },
    {
      label: "Length of Pcs./Coil:",
      value: inMeters(p.pipe.length),
      bold: false,
    },
    { label: "Total quantity:", value: inMeters(p.pipe.totalQty), bold: false },
    { label: "Visual inspection:", value: h.visualInspection, bold: false },
    { label: "Truck no:", value: h.truckNo, bold: false },
  ];
  if (h.contractId.trim())
    lines.push({ label: "Contract ID:", value: h.contractId, bold: false });
  return lines;
}

// ─── HTML (preview + PDF via print) ──────────────────────────────────────────

const esc = (s: string) =>
  s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");

const inMeters = (value: string) =>
  value.trim() ? `${value.trim()} meters` : "";

export function buildReportHTML(
  h: ReportHeader,
  pipes: ReportPipe[],
  sample: boolean,
  opts: { print: boolean; includeLetterhead: boolean },
) {
  const pages = pagesFor(pipes);
  const title = esc(displayTitle(h, sample));
  const body = pages
    .map((p) => {
      const lines = detailLines(h, p)
        .map(
          (l) =>
            `<li class="${l.bold ? "b" : ""}"><span class="lbl">${esc(l.label)}</span><span>${esc(l.value)}</span></li>`,
        )
        .join("");
      const rows = p.rows
        .map(
          (r, j) => `
      <tr>
        <td class="c">${r.sn}</td>
        <td>${esc(r.characteristic)}</td>
        ${j === 0 ? `<td class="c m" rowspan="${p.rows.length}">${esc(h.testAsPer)}</td>` : ""}
        <td class="c">${esc(r.required)}</td>
        <td class="c">${esc(r.observed)}</td>
        <td class="c ${r.status === "Not OK" ? "bad" : ""}">${esc(r.status)}</td>
      </tr>`,
        )
        .join("");
      return `
    <section class="page">
      ${opts.includeLetterhead ? `<img class="letterhead" alt="Ashirwad Pipe Industries" src="${esc(letterhead)}">` : ""}
      <div class="content">
      ${sample ? `<div class="wm">${WATERMARK}</div>` : ""}
      <div class="results">
      <header><h1>${title}</h1><span>Date: ${esc(h.date)}</span></header>
      <ul>${lines}</ul>
      <table>
        <colgroup><col style="width:7%"><col style="width:25%"><col style="width:12%"><col style="width:23%"><col style="width:21%"><col style="width:12%"></colgroup>
        <thead><tr><th>S.N.</th><th>Characteristics</th><th>Test method</th><th>Required value</th><th>Observed value</th><th>Status</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
      </div>
      <p class="lab">${esc(h.labName)}</p>
      </div>
    </section>`;
    })
    .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>${title}</title>
  <style>
    @page{size:A4 portrait;margin:0}
    *{box-sizing:border-box}
    html{color-scheme:only light;print-color-adjust:exact;-webkit-print-color-adjust:exact}
    body{margin:0;background:#e6e8ec;font:11pt/1.25 Calibri,Carlito,"Segoe UI",Arial,sans-serif;color:#202632}
    .page{position:relative;width:210mm;height:296.9mm;overflow:hidden;background:white;break-after:page}
    .page:last-child{break-after:auto}
    .letterhead{position:absolute;inset:0;width:100%;height:100%}
    .content{position:absolute;inset:${PAGE.topMm}mm ${PAGE.sideMm}mm ${PAGE.bottomMm}mm;overflow-wrap:anywhere}
    .results{transform-origin:top center}
    h1{font-size:15pt;text-align:center;margin:0 0 5mm}
    header span{display:block;text-align:right;font-size:10pt}
    ul{margin:4mm 0;padding:0}
    li{display:grid;grid-template-columns:47mm 1fr;padding:0.45mm 0}
    .lbl{color:#485263}
    .b{font-weight:700}
    table{width:100%;border-collapse:collapse;table-layout:fixed;font-size:10pt}
    th,td{border:1px solid #9aa5b2;padding:3pt;vertical-align:middle}
    th{font-size:9pt;background:#edf0f4;text-align:center}
    td.c{text-align:center}
    td.m{font-size:8.5pt}
    td.bad{color:#b7192d;font-weight:700}
    .lab{text-align:right;margin:${SIGNATURE_MM}mm 0 0;font-weight:bold;position:absolute;right:0}
    .wm{position:absolute;inset:0;display:grid;place-items:center;font-size:125pt;font-weight:800;color:rgba(192,0,0,.16);transform:rotate(-40deg);pointer-events:none;z-index:2;letter-spacing:6pt}
    @media screen{body{padding:12px}.page{margin:0 auto 12px;box-shadow:0 2px 8px #20263222}}
    @media print{body{background:white;zoom:1!important}}
  </style></head><body>
  ${pages.length ? body : '<p style="text-align:center">Choose size and pressure to see the report.</p>'}
  <script>
    // Fit long fields without scaling the letterhead or the signature space.
    function fit(){
      if(!document.documentElement.clientWidth)return;
      document.body.style.zoom="1";
      for(const box of document.querySelectorAll(".content")){
      const results=box.querySelector(".results"),lab=box.querySelector(".lab");
      const available=box.clientHeight-lab.offsetHeight-parseFloat(getComputedStyle(lab).marginTop)-2;
      const scale=Math.min(1,available/results.offsetHeight);
      results.style.transform="scale("+scale+")";
      lab.style.top=results.offsetHeight*scale+"px";
    }
      document.body.style.zoom=String(Math.min(1,document.documentElement.clientWidth/818));
    }
    fit(); window.addEventListener("resize",fit); window.addEventListener("beforeprint",fit);
    document.querySelectorAll("img").forEach(img=>img.onerror=()=>{img.alt="Letterhead unavailable. Please reload.";});
    ${opts.print ? `window.onload=()=>{if([...document.images].every(img=>img.naturalWidth))window.print();else alert("Letterhead unavailable. Please reload and try again.")}` : ""}
  </script></body></html>`;
}

// ─── Word (.docx) ────────────────────────────────────────────────────────────

const FONT = "Calibri";
// Word uses the paragraph style when a value is completely replaced.
const reportText = { font: FONT, color: "auto", size: 22 };
const run = (text: string, o: { bold?: boolean; size?: number } = {}) =>
  new TextRun({
    text,
    ...reportText,
    bold: o.bold,
    size: o.size ?? reportText.size,
  });

const line = { style: BorderStyle.SINGLE, size: 4, color: "9AA5B2" };
const borders = { top: line, bottom: line, left: line, right: line };
const COLS = [680, 2380, 1140, 2190, 2000, 1134]; // sums to 9524 = A4 width − side margins

function cell(
  text: string,
  width: number,
  o: {
    heading?: boolean;
    center?: boolean;
    bold?: boolean;
    size?: number;
    vMerge?: (typeof VerticalMergeType)[keyof typeof VerticalMergeType];
    middle?: boolean;
  } = {},
) {
  return new TableCell({
    width: { size: width, type: WidthType.DXA },
    borders,
    shading: o.heading
      ? { type: ShadingType.CLEAR, fill: "EDF0F4" }
      : undefined,
    verticalMerge: o.vMerge,
    verticalAlign: o.middle ? VerticalAlign.CENTER : VerticalAlign.TOP,
    margins: { left: 80, right: 80, top: 30, bottom: 30 },
    children: [
      new Paragraph({
        spacing: { before: 0, after: 0, line: 240 },
        alignment: o.center ? AlignmentType.CENTER : AlignmentType.LEFT,
        children: [run(text, { bold: o.bold, size: o.size ?? 20 })],
      }),
    ],
  });
}

function pageChildren(
  h: ReportHeader,
  p: PageData,
  sample: boolean,
  first: boolean,
  background: ImageRun | null,
) {
  const kids: (Paragraph | Table)[] = [];
  kids.push(
    new Paragraph({
      pageBreakBefore: !first,
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: 283 },
      keepNext: true,
      children: [
        ...(background ? [background] : []),
        run(displayTitle(h, sample), { bold: true, size: 30 }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: 0, after: 227 },
      keepNext: true,
      children: [run(`Date: ${h.date}`, { size: 20 })],
    }),
  );
  for (const l of detailLines(h, p)) {
    kids.push(
      new Paragraph({
        spacing: { before: 0, after: 30, line: 240 },
        tabStops: [{ type: "left", position: 2700 }],
        children: [
          run(l.label, { bold: l.bold }),
          run("\t"),
          run(l.value, { bold: l.bold }),
        ],
      }),
    );
  }
  kids.push(
    new Paragraph({
      children: [],
      spacing: { before: 0, after: 0, line: 100 },
    }),
  );

  const head = new TableRow({
    tableHeader: true,
    children: [
      "S.N.",
      "Characteristics",
      "Test method",
      "Required value",
      "Observed value",
      "Status",
    ].map((t, i) =>
      cell(t, COLS[i], { center: true, bold: true, heading: true, size: 18 }),
    ),
  });
  const rows = p.rows.map(
    (r, j) =>
      new TableRow({
        cantSplit: true,
        children: [
          cell(String(r.sn), COLS[0]),
          cell(r.characteristic, COLS[1]),
          cell(j === 0 ? h.testAsPer : "", COLS[2], {
            center: true,
            middle: true,
            size: 17,
            vMerge:
              j === 0 ? VerticalMergeType.RESTART : VerticalMergeType.CONTINUE,
          }),
          cell(r.required, COLS[3], { center: true }),
          cell(r.observed, COLS[4], { center: true }),
          cell(r.status, COLS[5], {
            center: true,
            bold: r.status === "Not OK",
          }),
        ],
      }),
  );
  kids.push(
    new Table({
      width: { size: 9524, type: WidthType.DXA },
      columnWidths: COLS,
      rows: [head, ...rows],
    }),
  );

  kids.push(
    new Paragraph({
      alignment: AlignmentType.RIGHT,
      spacing: { before: Math.round((SIGNATURE_MM * 1440) / 25.4), after: 0 },
      children: [run(h.labName, { bold: true })],
    }),
  );
  return kids;
}

// Word adapts automatic text to the page theme, but leaves JPEG pixels white.
// Remove the white matte only behind the editable body. Compositing these
// translucent watermark pixels on white paper restores the original colors.
async function wordLetterhead() {
  const response = await fetch(letterhead);
  if (
    !response.ok ||
    !response.headers.get("content-type")?.startsWith("image/")
  ) {
    throw new Error("Letterhead unavailable. Please reload and try again.");
  }
  const source = await response.blob();
  const image = await createImageBitmap(source);
  const canvas = document.createElement("canvas");
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare the Word letterhead.");
  ctx.drawImage(image, 0, 0);
  image.close();
  const top = Math.floor((canvas.height * PAGE.topMm) / 297);
  const bottom = Math.ceil((canvas.height * (297 - PAGE.bottomMm)) / 297);
  const pixels = ctx.getImageData(0, top, canvas.width, bottom - top);
  const data = pixels.data;
  for (let i = 0; i < data.length; i += 4) {
    const white = Math.min(data[i], data[i + 1], data[i + 2]);
    const alpha = 255 - white;
    data[i + 3] = alpha;
    if (!alpha) continue;
    for (let c = i; c < i + 3; c++) {
      data[c] = ((data[c] - white) * 255) / alpha;
    }
  }
  ctx.putImageData(pixels, 0, top);
  const png = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/png"),
  );
  if (!png) throw new Error("Could not encode the Word letterhead.");
  return png.arrayBuffer();
}

export async function buildReportDocx(
  h: ReportHeader,
  pipes: ReportPipe[],
  sample: boolean,
  includeLetterhead: boolean,
): Promise<Blob> {
  const pages = pagesFor(pipes);
  const artwork = includeLetterhead ? await wordLetterhead() : null;
  // Anchor the artwork to each pipe's title so Word doesn't dim it as an inactive header.
  const letterheadImage = () =>
    artwork &&
    new ImageRun({
      type: "png",
      data: artwork,
      transformation: {
        width: (210 * 96) / 25.4,
        height: (297 * 96) / 25.4,
      },
      floating: {
        horizontalPosition: {
          relative: HorizontalPositionRelativeFrom.PAGE,
          offset: 0,
        },
        verticalPosition: {
          relative: VerticalPositionRelativeFrom.PAGE,
          offset: 0,
        },
        behindDocument: true,
        allowOverlap: true,
        wrap: { type: TextWrappingType.NONE },
      },
    });
  const doc = new Document({
    creator: h.labName,
    title: displayTitle(h, sample),
    styles: {
      default: { document: { run: reportText } },
      paragraphStyles: [{ id: "Normal", name: "Normal", run: reportText }],
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: PAGE.widthTwips, height: PAGE.heightTwips },
            margin: {
              top: PAGE.twips.top,
              bottom: PAGE.twips.bottom,
              left: PAGE.twips.side,
              right: PAGE.twips.side,
              header: PAGE.twips.header,
              footer: PAGE.twips.footer,
            },
          },
        },
        children: pages.flatMap((p, i) =>
          pageChildren(h, p, sample, i === 0, letterheadImage()),
        ),
      },
    ],
  });
  return Packer.toBlob(doc);
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
