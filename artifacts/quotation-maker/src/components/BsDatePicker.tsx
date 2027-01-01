import { useState, useRef, useEffect } from "react";
import NepaliDate from "nepali-date-converter";
import { Calendar } from "lucide-react";
// ─── Bikram Sambat helpers ─────────────────────────────────────────────────────

const BS_MONTHS = [
  "Baisakh",
  "Jestha",
  "Ashadh",
  "Shrawan",
  "Bhadra",
  "Ashwin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];

function todayBS() {
  try {
    const nd = new NepaliDate(new Date());
    return { year: nd.getYear(), month: nd.getMonth(), day: nd.getDate() };
  } catch {
    return { year: 2082, month: 1, day: 20 };
  }
}

function formatBSDate(year: number, month: number, day: number) {
  return `${day} ${BS_MONTHS[month]} ${year}`;
}

export function BsDatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (v: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const init = todayBS();
  const [year, setYear] = useState(init.year);
  const [month, setMonth] = useState(init.month);
  const [day, setDay] = useState(init.day);

  useEffect(() => {
    if (!open) return;
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node))
        setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const confirm = () => {
    onChange(formatBSDate(year, month, day));
    setOpen(false);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => {
          const [d, m, y] = value.split(" ");
          if (Number(d) && BS_MONTHS.includes(m) && Number(y)) {
            setDay(+d);
            setMonth(BS_MONTHS.indexOf(m));
            setYear(+y);
          }
          setOpen(!open);
        }}
        className="w-full text-left flex items-center justify-between gap-2 group border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-700 hover:border-red-300 hover:bg-red-50 transition-colors"
      >
        <span className={value ? "" : "text-slate-400 italic"}>
          {value || "Select BS date…"}
        </span>
        <Calendar className="w-3.5 h-3.5 text-slate-300 group-hover:text-red-400 flex-shrink-0 transition-colors" />
      </button>
      {open && (
        <div className="absolute z-50 top-full left-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-xl p-3 w-80 max-w-[calc(100vw-54px)]">
          <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
            Select BS Date
          </p>
          <div className="grid grid-cols-[1fr_60px_80px] gap-1 mb-4 [&>select]:min-w-0 [&>select]:w-full [&>select]:px-1">
            {/* Month */}
            <select
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="flex-1 border border-slate-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              {BS_MONTHS.map((m, i) => (
                <option key={i} value={i}>
                  {m}
                </option>
              ))}
            </select>
            {/* Day */}
            <select
              value={day}
              onChange={(e) => setDay(Number(e.target.value))}
              className="w-16 border border-slate-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              {Array.from({ length: 32 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
            {/* Year */}
            <select
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-24 border border-slate-300 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
            >
              {Array.from({ length: 20 }, (_, i) => 2075 + i).map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-between items-center">
            <span className="text-xs text-slate-400">
              {formatBSDate(year, month, day)}
            </span>
            <button
              onClick={confirm}
              className="bg-red-700 hover:bg-red-800 text-white px-4 py-1.5 rounded-lg text-sm font-medium transition-colors"
            >
              Set Date
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
export function todayString() {
  const bs = todayBS();
  return formatBSDate(bs.year, bs.month, bs.day);
}
