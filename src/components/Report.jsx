// src/components/Report.jsx
import React, { useState, useMemo } from "react";
import { C, CATEGORIES, fmtTk, SM, buildUPCEBars } from "../utils/constants";
import Skeleton, { CardSkeleton } from "./Skeleton"; 
import { OptiLogo } from "./Icons"; 

const inp = {
  padding: "8px 12px",
  borderRadius: 8,
  border: "1px solid var(--border-color)",
  background: "var(--bg-main)",
  color: "var(--text-main)",
  fontSize: 12,
  outline: "none"
};

// --- LOCAL DATE FORMATTER HELPER (Prevents UTC timezone drift) ---
const getLocalDateStr = (d = new Date()) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
};

// --- SAFE MONEY FORMATTER ---
const formatMoney = (val) => {
  const num = Number(val);
  if (isNaN(num)) return "৳0.00";
  return "৳" + num.toLocaleString("en", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

// --- HUMAN READABLE GLASS NAME RESOLVER ---
const getReadableGlassName = (t) => {
  if (t.glassName && !t.glassName.includes("_")) return t.glassName;
  const rawId = t.glassTypeId || t.glassType || "";
  const parts = rawId.split("_");
  const mat = t.material || parts[0] || "";
  const coat = t.coating || parts[1] || "";
  const col = t.color || parts[2] || "";

  const mObj = CATEGORIES.materials.find(m => m.id === mat);
  const cObj = CATEGORIES.coatings.find(c => c.id === coat);
  const clObj = CATEGORIES.colors.find(c => c.id === col);

  const mName = mObj?.n || mat;
  const cName = cObj?.n || coat;
  const clName = clObj?.n || col;

  if (mName || cName || clName) {
    return [mName, cName, clName].filter(Boolean).join(" - ");
  }
  return t.glassName || rawId || "সাধারণ চশমার গ্লাস";
};

// --- MINI BARCODE GENERATOR FOR PDF TABLES ---
function getMiniBarcode(code) {
  const { bars } = buildUPCEBars(code || "000000");
  const X = 1.2;
  let x = 0;
  let rects = "";
  bars.forEach(b => {
    if (b.dark) rects += `<rect x="${x.toFixed(2)}" y="0" width="${(b.u * X).toFixed(2)}" height="18" fill="#000"/>`;
    x += b.u * X;
  });
  return `<svg width="${x.toFixed(1)}" height="18">${rects}</svg>`;
}

// --- POPUP / IFRAME SAFE PRINT DISPATCHER ---
const printContent = (html) => {
  const win = window.open("", "_blank");
  if (win) {
    win.document.open();
    win.document.write(html);
    win.document.close();
  } else {
    // Popup was blocked by browser - fallback to hidden iframe printing
    const iframe = document.createElement("iframe");
    iframe.style.position = "fixed";
    iframe.style.right = "0";
    iframe.style.bottom = "0";
    iframe.style.width = "0";
    iframe.style.height = "0";
    iframe.style.border = "0";
    document.body.appendChild(iframe);
    const doc = iframe.contentWindow.document;
    doc.open();
    doc.write(html);
    doc.close();
    iframe.contentWindow.focus();
    setTimeout(() => {
      iframe.contentWindow.print();
      setTimeout(() => document.body.removeChild(iframe), 2000);
    }, 500);
  }
};

export default function Report({ txns, loading = false }) {
  // Default to "all" so the user immediately sees all records on initial load
  const [reportType, setReportType] = useState("all");
  const [dateRange, setDateRange] = useState({ start: "", end: "" });
  const [filterGlass, setFilterGlass] = useState("all");
  const [filterType, setFilterType] = useState("all");

  const setDatePreset = (type) => {
    setReportType(type);
    const d = new Date();
    if (type === "all") {
      setDateRange({ start: "", end: "" });
    } else if (type === "daily") {
      const todayStr = getLocalDateStr(d);
      setDateRange({ start: todayStr, end: todayStr });
    } else if (type === "monthly") {
      const start = getLocalDateStr(new Date(d.getFullYear(), d.getMonth(), 1));
      const end = getLocalDateStr(new Date(d.getFullYear(), d.getMonth() + 1, 0));
      setDateRange({ start, end });
    } else if (type === "yearly") {
      const start = `${d.getFullYear()}-01-01`;
      const end = `${d.getFullYear()}-12-31`;
      setDateRange({ start, end });
    }
  };

  // --- THE ENTERPRISE FINANCIAL ENGINE ---
  const reportData = useMemo(() => {
    if (!txns) return null;

    // 1. Data Normalizer (Bridges C# Backend format to React UI format)
    const normalizedTxns = (txns || []).map(t => {
      const dt = t.timestamp ? new Date(t.timestamp) : new Date();
      const localDate = t.date || getLocalDateStr(dt);
      const localTime = t.time || dt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", second: "2-digit" });
      const resolvedGlassType = t.glassTypeId || t.glassType || "";
      const readableGlassName = getReadableGlassName(t);

      return {
        ...t,
        id: t.id || t.Id || Math.random().toString(),
        date: localDate,
        time: localTime,
        glassType: resolvedGlassType,
        glassName: readableGlassName,
        add: t.add !== undefined && t.add !== null && t.add !== "" ? String(t.add) : "N/A",
        qty: Number(t.qty) || 0,
        unitPrice: Number(t.unitPrice) || 0,
        totalPrice: Number(t.totalPrice) || 0,
        barcode: t.barcode || ""
      };
    });

    // 2. Cost Maps (Tracks cost by barcode, and fallback by combination for items without barcodes)
    const costMap = {};
    const comboCostMap = {};
    normalizedTxns.forEach(t => {
      if (t.direction === "in" && (t.subtype === "purchase" || t.subtype === "import") && t.qty > 0) {
        if (t.barcode) {
          if (!costMap[t.barcode]) costMap[t.barcode] = { qty: 0, cost: 0 };
          costMap[t.barcode].qty += t.qty;
          costMap[t.barcode].cost += t.totalPrice;
        }
        const comboKey = `${t.glassType || t.material}|S${t.sph}|C${t.cyl}|A${t.add}`;
        if (!comboCostMap[comboKey]) comboCostMap[comboKey] = { qty: 0, cost: 0 };
        comboCostMap[comboKey].qty += t.qty;
        comboCostMap[comboKey].cost += t.totalPrice;
      }
    });

    const getAvgCost = (t) => {
      if (t.barcode && costMap[t.barcode] && costMap[t.barcode].qty > 0) {
        return costMap[t.barcode].cost / costMap[t.barcode].qty;
      }
      const comboKey = `${t.glassType || t.material}|S${t.sph}|C${t.cyl}|A${t.add}`;
      if (comboCostMap[comboKey] && comboCostMap[comboKey].qty > 0) {
        return comboCostMap[comboKey].cost / comboCostMap[comboKey].qty;
      }
      return t.unitPrice || 0;
    };

    // 3. Filtered transactions according to selected range and criteria
    const filteredTxns = normalizedTxns.filter(t => {
      const matchDate = (!dateRange.start || t.date >= dateRange.start) && (!dateRange.end || t.date <= dateRange.end);
      const matchGlass = filterGlass === "all" ||
        (t.material && t.material === filterGlass) ||
        (t.glassType && t.glassType.startsWith(filterGlass)) ||
        (t.glassTypeId && t.glassTypeId.startsWith(filterGlass));
      const matchType = filterType === "all" || t.subtype === filterType;
      return matchDate && matchGlass && matchType;
    });

    let sumImport = 0, sumPurchase = 0, sumSale = 0, sumUse = 0, sumBroken = 0;
    let revSales = 0, costPurchases = 0;
    let totalCogs = 0, totalUseLoss = 0, totalBrokenLoss = 0;
    const glassPL = {};
    const comboPL = {};

    filteredTxns.forEach(t => {
      if (t.subtype === "import") sumImport += t.qty;
      if (t.subtype === "purchase") { sumPurchase += t.qty; costPurchases += t.totalPrice; }
      if (t.subtype === "sale") { sumSale += t.qty; revSales += t.totalPrice; }
      if (t.subtype === "use") {
        sumUse += t.qty;
        // Retail sale with revenue
        if (t.totalPrice > 0) {
          revSales += t.totalPrice;
        }
      }
      if (t.subtype === "broken") sumBroken += t.qty;

      const avgCost = getAvgCost(t);
      const isOut = t.direction === "out";

      const gKey = t.glassType || "other";
      if (!glassPL[gKey]) glassPL[gKey] = { name: t.glassName, rev: 0, qtySold: 0, cogs: 0, useLoss: 0, brokenLoss: 0 };
      const comboKey = `${t.glassName}|S${t.sph} C${t.cyl} ${t.add !== "N/A" ? "A" + t.add : ""}`;
      if (!comboPL[comboKey]) comboPL[comboKey] = { name: t.glassName, pwr: `S${t.sph} C${t.cyl}`, buyQty: 0, sellQty: 0, rev: 0, avgCost, cogs: 0 };

      if (t.direction === "in") comboPL[comboKey].buyQty += t.qty;
      if (isOut) {
        if (t.subtype === "sale" || (t.subtype === "use" && t.totalPrice > 0)) {
          const itemCogs = t.qty * avgCost;
          totalCogs += itemCogs;
          glassPL[gKey].rev += t.totalPrice;
          glassPL[gKey].cogs += itemCogs;
          comboPL[comboKey].sellQty += t.qty;
          comboPL[comboKey].rev += t.totalPrice;
          comboPL[comboKey].cogs += itemCogs;
        } else if (t.subtype === "use" && t.totalPrice === 0) {
          // Internal store usage loss
          const uLoss = t.qty * avgCost;
          totalUseLoss += uLoss;
          glassPL[gKey].useLoss += uLoss;
        } else if (t.subtype === "broken") {
          const bLoss = t.qty * avgCost;
          totalBrokenLoss += bLoss;
          glassPL[gKey].brokenLoss += bLoss;
        }
      }
    });

    const grossProfit = revSales - totalCogs;
    const netProfit = grossProfit - totalUseLoss - totalBrokenLoss;
    const margin = revSales > 0 ? (netProfit / revSales) * 100 : 0;

    return {
      sumImport,
      sumPurchase,
      sumSale,
      sumUse,
      sumBroken,
      revSales,
      costPurchases,
      totalCogs,
      grossProfit,
      totalUseLoss,
      totalBrokenLoss,
      netProfit,
      margin,
      glassPL: Object.values(glassPL),
      comboPL: Object.values(comboPL).filter(c => c.sellQty > 0 || c.buyQty > 0),
      filteredTxns,
      totalTxnsCount: normalizedTxns.length
    };
  }, [txns, dateRange, filterGlass, filterType]);

  // --- STATS HELPER ---
  const counts = {
    all: reportData?.filteredTxns?.length || 0,
    import: reportData?.filteredTxns?.filter(t => t.subtype === "import").length || 0,
    purchase: reportData?.filteredTxns?.filter(t => t.subtype === "purchase").length || 0,
    sale: reportData?.filteredTxns?.filter(t => t.subtype === "sale").length || 0,
    use: reportData?.filteredTxns?.filter(t => t.subtype === "use").length || 0,
    broken: reportData?.filteredTxns?.filter(t => t.subtype === "broken").length || 0,
  };

  // --- 📊 EXCEL / CSV EXPORT ENGINE ---
  const exportToCSV = () => {
    if (!reportData || reportData.filteredTxns.length === 0) {
      return alert("এক্সপোর্ট করার জন্য কোনো তথ্য নেই!");
    }

    const headers = ["তারিখ", "সময়", "ধরন", "গ্লাস", "এসপিএইচ (SPH)", "সিলিন্ডার (CYL)", "অ্যাড (ADD)", "বারকোড", "পরিমাণ", "একক মূল্য (৳)", "মোট মূল্য (৳)", "গ্রাহক/বিবরণ"];
    const escapeCSV = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;

    const rows = reportData.filteredTxns.map(tx => {
      const calcUnitPrice = tx.unitPrice > 0 ? tx.unitPrice : (tx.totalPrice > 0 && tx.qty > 0 ? tx.totalPrice / tx.qty : 0);
      return [
        escapeCSV(tx.date),
        escapeCSV(tx.time),
        escapeCSV(SM[tx.subtype]?.label || tx.subtype),
        escapeCSV(tx.glassName),
        escapeCSV(tx.sph),
        escapeCSV(tx.cyl),
        escapeCSV(tx.add),
        escapeCSV(tx.barcode || "—"),
        escapeCSV(tx.direction === "in" ? `+${tx.qty}` : `-${tx.qty}`),
        escapeCSV(calcUnitPrice.toFixed(2)),
        escapeCSV(tx.totalPrice.toFixed(2)),
        escapeCSV(tx.customerName || tx.note || "—")
      ];
    });

    const csvContent = [headers.map(escapeCSV).join(","), ...rows.map(r => r.join(","))].join("\r\n");
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement("a");
    const dateLabel = dateRange.start || dateRange.end ? `${dateRange.start || "start"}_to_${dateRange.end || "today"}` : "All_Time";
    link.setAttribute("href", URL.createObjectURL(blob));
    link.setAttribute("download", `OptiStock_Report_${dateLabel}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // --- ADVANCED PDF PRINT ENGINE ---
  const executePrint = (printMode) => {
    if (!reportData || reportData.filteredTxns.length === 0) {
      return alert("প্রিন্ট করার জন্য কোনো তথ্য নেই!");
    }

    let printList = [];
    let titleStr = "সম্পূর্ণ রিপোর্ট";

    if (printMode === "all" || printMode === "grouped") {
      printList = reportData.filteredTxns;
    } else {
      printList = reportData.filteredTxns.filter(t => t.subtype === printMode);
      titleStr = `${SM[printMode]?.label || printMode} রিপোর্ট`;
    }

    if (printList.length === 0) {
      return alert("প্রিন্ট করার জন্য কোনো তথ্য নেই!");
    }

    let stIn = 0, stOut = 0, pRev = 0, pCost = 0;
    printList.forEach(t => {
      if (t.direction === "in") {
        stIn += t.qty;
        pCost += t.totalPrice || 0;
      }
      if (t.direction === "out") { 
        stOut += t.qty; 
        if (t.subtype === "sale" || t.subtype === "use") pRev += t.totalPrice || 0; 
      }
    });
    const pLoss = pRev - pCost; 

    const generateRows = (dataList) => {
      return dataList.map(t => {
        const sm = SM[t.subtype] || {};
        const cColor = sm.color || "#000";
        return `
          <tr>
            <td>${t.date}</td><td>${t.time}</td>
            <td><span class="pill" style="color:${cColor}; border-color:${cColor}55; background-color:${cColor}11;">${sm.label || t.subtype}</span></td>
            <td><strong>${t.glassName}</strong></td>
            <td style="font-family:monospace; font-weight:bold;">S${t.sph} C${t.cyl} ${t.add !== "N/A" ? `A${t.add}` : ""}</td>
            <td style="padding-top:6px;">${getMiniBarcode(t.barcode)}</td>
            <td style="font-family:monospace; font-size:9px; color:#0ea5e9;">${t.barcode || "—"}</td>
            <td style="font-weight:bold; color:${t.direction === "in" ? "#16a34a" : "#e11d48"}; font-size:13px;">${t.direction === "in" ? "+" : "-"}${t.qty}</td>
            <td>${t.unitPrice > 0 ? formatMoney(t.unitPrice) : "—"}</td>
            <td style="font-weight:bold;">${t.totalPrice > 0 ? formatMoney(t.totalPrice) : "—"}</td>
            <td style="font-size:10px; color:#475569;">${t.customerName || t.note || "—"}</td>
          </tr>
        `;
      }).join("");
    };

    let tableHtml = "";
    if (printMode === "grouped") {
      ["import", "purchase", "sale", "use", "broken"].forEach(type => {
        const typeList = printList.filter(t => t.subtype === type);
        if (typeList.length > 0) {
          tableHtml += `
            <h3 style="margin-top:30px; color:${SM[type]?.color || '#000'}; border-bottom:2px solid ${SM[type]?.color || '#000'}33; padding-bottom:5px;">${SM[type]?.label || type} (${typeList.length} টি)</h3>
            <table><thead><tr><th>তারিখ</th><th>সময়</th><th>ধরন</th><th>গ্লাস</th><th>প্রেসক্রিপশন</th><th>বারকোড</th><th>কোড</th><th>পরিমাণ</th><th>একক মূল্য</th><th>মোট মূল্য</th><th>গ্রাহক/বিবরণ</th></tr></thead><tbody>${generateRows(typeList)}</tbody></table>
          `;
        }
      });
    } else {
      tableHtml = `<table><thead><tr><th>তারিখ</th><th>সময়</th><th>ধরন</th><th>গ্লাস</th><th>প্রেসক্রিপশন</th><th>বারকোড</th><th>কোড</th><th>পরিমাণ</th><th>একক মূল্য</th><th>মোট মূল্য</th><th>গ্রাহক/বিবরণ</th></tr></thead><tbody>${generateRows(printList)}</tbody></table>`;
    }

    const rangeLabel = dateRange.start || dateRange.end ? `${dateRange.start || "প্রথম হতে"} → ${dateRange.end || "আজ পর্যন্ত"}` : "সব সময় (All Time)";

    const html = `<!DOCTYPE html><html><head><meta charset='UTF-8'><title>Report</title><style>
        body { font-family: 'Segoe UI', sans-serif; padding: 30px; color: #333; }
        .header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 3px solid #0ea5e9; padding-bottom: 10px; margin-bottom: 20px; }
        .stats-row { display: flex; justify-content: space-between; margin-bottom: 25px; }
        .stat-box { border-left: 3px solid #e2e8f0; padding-left: 15px; }
        table { width: 100%; border-collapse: collapse; font-size: 11px; margin-top: 10px; }
        th { border-bottom: 2px solid #cbd5e1; padding: 8px 5px; text-align: left; color: #64748b; font-size: 9px; }
        td { border-bottom: 1px solid #f1f5f9; padding: 8px 5px; vertical-align: middle; }
        .pill { display: inline-block; padding: 2px 8px; border-radius: 12px; font-size: 9px; font-weight: bold; border: 1px solid; }
        .footer { margin-top: 40px; font-size: 10px; color: #94a3b8; display: flex; justify-content: space-between; border-top: 1px solid #e2e8f0; padding-top: 10px; }
        @media print { @page { size: landscape; margin: 10mm; } }
      </style></head><body>
      <div class="header"><div><h1>OptiStock PRO <span>v6</span></h1><p>চশমার গ্লাস ম্যানেজমেন্ট সিস্টেম</p></div><div class="header-right"><h2>${titleStr}</h2><p>পরিসর: ${rangeLabel}</p></div></div>
      <div class="stats-row">
        <div class="stat-box" style="border-color: #22c55e;"><h3 style="color:#16a34a">${stIn}</h3><p>স্টক ইন</p></div>
        <div class="stat-box" style="border-color: #ef4444;"><h3 style="color:#dc2626">${stOut}</h3><p>স্টক আউট</p></div>
        <div class="stat-box" style="border-color: #f59e0b;"><h3 style="color:#d97706">${formatMoney(pRev)}</h3><p>বিক্রয় আয়</p></div>
        <div class="stat-box" style="border-color: #3b82f6;"><h3 style="color:#2563eb">${formatMoney(pCost)}</h3><p>ক্রয় ব্যয়</p></div>
        <div class="stat-box" style="border-color: #8b5cf6;"><h3 style="color:${pLoss >= 0 ? '#16a34a' : '#dc2626'}">${formatMoney(Math.abs(pLoss))}</h3><p>${pLoss >= 0 ? 'লাভ' : 'ক্ষতি'}</p></div>
      </div>
      ${tableHtml}
      <div class="footer"><div>OptiStock PRO v6 — A <span style="font-weight:bold; color:#0ea5e9;">QUANTUM</span> Project</div><div>মোট ${printList.length} টি রেকর্ড</div></div>
      <script>window.onload = function() { window.focus(); window.print(); }</script></body></html>`;
    
    printContent(html);
  };

  // 🚀 SHOW SKELETON ONLY WHILE ACTIVELY LOADING INITIAL DATA
  if (loading && (!txns || txns.length === 0)) {
    return (
      <div className="space-y-6 pb-10">
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 shadow-xl"><Skeleton className="h-20 w-full rounded-xl opacity-20" /></div>
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">{[...Array(7)].map((_, i) => <CardSkeleton key={i} />)}</div>
        <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 shadow-xl"><Skeleton className="h-64 w-full rounded-xl opacity-10" /></div>
      </div>
    );
  }

  return (
    <div className="animate-in fade-in zoom-in-95 duration-500 space-y-6 pb-10">
      
      {/* --- 1. FILTER CONTROLS --- */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-[10px] text-[var(--text-muted)] uppercase font-black tracking-widest flex items-center gap-2">
            <span>◎</span> রিপোর্টের পরিসর ও ফিল্টার
          </h3>
          <span className="text-[10px] text-[#22d3ee] font-mono font-bold bg-[#22d3ee]/10 px-2.5 py-1 rounded-full border border-[#22d3ee]/20">
            ডাটাবেসে মোট লেনদেন: {reportData?.totalTxnsCount || 0} টি
          </span>
        </div>

        <div className="flex flex-wrap gap-4 mb-4">
          <div className="flex bg-[var(--bg-main)] border border-[var(--border-color)] rounded-lg overflow-hidden">
            {[
              { id: "all", l: "সব সময় (All)", i: "🌐" },
              { id: "daily", l: "দৈনিক", i: "🗓️" },
              { id: "monthly", l: "মাসিক", i: "📅" },
              { id: "yearly", l: "বার্ষিক", i: "📊" },
              { id: "custom", l: "কাস্টম", i: "🔎" }
            ].map(btn => (
              <button
                key={btn.id}
                onClick={() => setDatePreset(btn.id)}
                className={`px-3.5 py-2 text-xs font-bold transition-colors ${reportType === btn.id ? "bg-[var(--border-color)] text-[#22d3ee]" : "text-[var(--text-muted)] hover:text-[var(--text-main)]"}`}
              >
                {btn.i} {btn.l}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 bg-[var(--bg-main)] border border-[var(--border-color)] px-3 py-1.5 rounded-lg">
            <span className="text-xs text-[#22d3ee]">🗓️</span>
            <input
              type="date"
              value={dateRange.start}
              onChange={e => { setDateRange({ ...dateRange, start: e.target.value }); setReportType("custom"); }}
              className="bg-transparent text-[var(--text-main)] text-xs outline-none font-mono"
              placeholder="শুরুর তারিখ"
            />
            <span className="text-[var(--text-muted)]">—</span>
            <input
              type="date"
              value={dateRange.end}
              onChange={e => { setDateRange({ ...dateRange, end: e.target.value }); setReportType("custom"); }}
              className="bg-transparent text-[var(--text-main)] text-xs outline-none font-mono"
              placeholder="শেষ তারিখ"
            />
            {(dateRange.start || dateRange.end) && (
              <button
                onClick={() => setDatePreset("all")}
                className="text-[10px] text-red-400 hover:text-red-300 ml-1 px-1.5 py-0.5 rounded bg-red-400/10"
                title="ফিল্টার রিসেট করুন"
              >
                ✕ রিসেট
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-4">
          <div>
            <label className="block text-[9px] text-[var(--text-muted)] font-bold mb-1">গ্লাস ম্যাটেরিয়াল</label>
            <select value={filterGlass} onChange={e => setFilterGlass(e.target.value)} style={inp} className="w-52">
              <option value="all">সব ম্যাটেরিয়াল</option>
              {CATEGORIES.materials.map(g => (
                <option key={g.id} value={g.id}>{g.n}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[9px] text-[var(--text-muted)] font-bold mb-1">লেনদেনের ধরন</label>
            <select value={filterType} onChange={e => setFilterType(e.target.value)} style={inp} className="w-52">
              <option value="all">সব ধরন</option>
              <option value="import">আমদানি (Import)</option>
              <option value="purchase">ক্রয় (Purchase)</option>
              <option value="sale">পাইকারি বিক্রয় (Wholesale)</option>
              <option value="use">খুচরা বিক্রয় (Retail)</option>
              <option value="broken">ভাঙা (Damaged/Broken)</option>
            </select>
          </div>
        </div>
      </div>

      {/* --- 2. TOP SUMMARY METRICS --- */}
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-4">
        {[
          { l: "আমদানি", v: reportData?.sumImport || 0, i: "🚢", c: "#22d3ee" },
          { l: "ক্রয়", v: reportData?.sumPurchase || 0, i: "🛒", c: "#4ade80" },
          { l: "পাইকারি বিক্রয়", v: reportData?.sumSale || 0, i: "💰", c: "#fb923c" },
          { l: "খুচরা বিক্রয়", v: reportData?.sumUse || 0, i: "🏪", c: "#f472b6" },
          { l: "ভাঙা", v: reportData?.sumBroken || 0, i: "💔", c: "#e879f9" },
          { l: "মোট বিক্রয় আয়", v: formatMoney(reportData?.revSales || 0), i: "💵", c: "#fbbf24", tk: true },
          { l: "ক্রয় ব্যয়", v: formatMoney(reportData?.costPurchases || 0), i: "📄", c: "#38bdf8", tk: true }
        ].map((c, i) => (
          <div key={i} className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-xl p-4 flex flex-col justify-between shadow-lg relative overflow-hidden group">
            <div className="absolute top-0 right-0 h-1 w-full" style={{ background: `linear-gradient(90deg, transparent, ${c.c})`, opacity: 0.3 }}></div>
            <div className="text-xl mb-2 opacity-80">{c.i}</div>
            <div>
              <div className={`font-black ${c.tk ? "text-base" : "text-3xl"} font-mono`} style={{ color: c.c }}>{c.v}</div>
              <div className="text-[9px] text-[var(--text-muted)] uppercase font-bold mt-1">{c.l}</div>
            </div>
          </div>
        ))}
      </div>

      {/* --- 3. P&L ANALYSIS --- */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 shadow-xl">
        <h3 className="text-sm font-black text-[var(--text-main)] mb-4 flex items-center gap-2">
          <span>📊</span> লাভ/ক্ষতি বিশ্লেষণ (P&L Analysis)
        </h3>
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4 mb-6">
          <div className="bg-[var(--bg-main)] border border-[var(--border-color)] p-4 rounded-xl">
            <div className="text-sm mb-1">💰</div>
            <div className="text-lg font-mono font-black text-[#4ade80]">{formatMoney(reportData?.revSales || 0)}</div>
            <div className="text-[8px] text-[var(--text-muted)] font-bold">মোট বিক্রয় আয়</div>
          </div>

          <div className="bg-[var(--bg-main)] border border-[var(--border-color)] p-4 rounded-xl">
            <div className="text-sm mb-1">📄</div>
            <div className="text-lg font-mono font-black text-[#fbbf24]">{formatMoney(reportData?.totalCogs || 0)}</div>
            <div className="text-[8px] text-[var(--text-muted)] font-bold">COGS (বিক্রিত মালের ক্রয়মূল্য)</div>
          </div>

          <div className="bg-[var(--bg-main)] border border-[var(--border-color)] p-4 rounded-xl">
            <div className="text-sm mb-1">📈</div>
            <div className="text-lg font-mono font-black text-[#22d3ee]">{formatMoney(reportData?.grossProfit || 0)}</div>
            <div className="text-[8px] text-[var(--text-muted)] font-bold">গ্রস মুনাফা</div>
          </div>

          <div className="bg-[var(--bg-main)] border border-[var(--border-color)] p-4 rounded-xl">
            <div className="text-sm mb-1">🔧</div>
            <div className="text-lg font-mono font-black text-[#fb923c]">- {formatMoney(reportData?.totalUseLoss || 0)}</div>
            <div className="text-[8px] text-[var(--text-muted)] font-bold">ব্যবহারে ক্ষতি</div>
          </div>

          <div className="bg-[var(--bg-main)] border border-[var(--border-color)] p-4 rounded-xl">
            <div className="text-sm mb-1">💔</div>
            <div className="text-lg font-mono font-black text-[#f87171]">- {formatMoney(reportData?.totalBrokenLoss || 0)}</div>
            <div className="text-[8px] text-[var(--text-muted)] font-bold">ভাঙায় ক্ষতি</div>
          </div>

          <div className="bg-[var(--bg-nav)] border border-[var(--border-color)] p-4 rounded-xl relative overflow-hidden">
            <div className="text-sm mb-1">{reportData?.netProfit >= 0 ? "💹" : "⚠️"}</div>
            <div className={`text-xl font-mono font-black ${(reportData?.netProfit || 0) >= 0 ? "text-[#4ade80]" : "text-[#f87171]"}`}>
              {(reportData?.netProfit || 0) >= 0 ? "" : "-"}{formatMoney(Math.abs(reportData?.netProfit || 0))}
            </div>
            <div className="text-[8px] text-[var(--text-muted)] font-bold">নিট লাভ/ক্ষতি</div>
          </div>
        </div>

        <div className="mb-2">
          <div className="flex justify-between text-[10px] text-[var(--text-muted)] font-bold mb-2">
            <span>গ্রস প্রফিট মার্জিন</span>
            <span className="text-[#fbbf24] font-black text-sm">{(reportData?.margin || 0).toFixed(1)}%</span>
          </div>
          <div className="w-full bg-[var(--bg-main)] rounded-full h-2 overflow-hidden border border-[var(--border-color)]">
            <div
              className="h-full bg-gradient-to-r from-[#fb923c] to-[#fbbf24] rounded-full transition-all duration-1000"
              style={{ width: `${Math.max(0, Math.min(100, reportData?.margin || 0))}%` }}
            ></div>
          </div>
          <div className="flex justify-between text-[8px] text-[var(--text-muted)] mt-1 font-mono">
            <span>0%</span>
            <span>লক্ষ্য: ২০%</span>
            <span>100%</span>
          </div>
        </div>
      </div>

      {/* --- 4. REPORT EXPORT UI --- */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-6 shadow-xl relative overflow-hidden">
        <h3 className="text-base font-black text-[var(--text-main)] mb-6 flex items-center gap-2">
          📄 রিপোর্ট এক্সপোর্ট (PDF / Excel)
        </h3>

        <div className="mb-6">
          <div className="text-[10px] text-[var(--text-muted)] font-bold uppercase tracking-widest mb-3">
            <span>▸</span> একসাথে সব ধরন
          </div>
          <div className="flex flex-wrap gap-4">
            <button
              onClick={() => executePrint("all")}
              disabled={counts.all === 0}
              className={`px-6 py-3 rounded-lg font-black tracking-widest transition-all text-xs flex items-center gap-2 shadow-lg ${counts.all > 0 ? "bg-gradient-to-r from-[#0284c7] to-[#0ea5e9] text-white hover:opacity-90 active:scale-95 cursor-pointer" : "bg-gray-600/30 text-gray-500 cursor-not-allowed"}`}
            >
              📄 সম্পূর্ণ রিপোর্ট PDF
            </button>

            <button
              onClick={() => executePrint("grouped")}
              disabled={counts.all === 0}
              className={`px-6 py-3 rounded-lg font-black tracking-widest transition-all text-xs flex items-center gap-2 border ${counts.all > 0 ? "bg-[var(--bg-main)] border-[var(--border-color)] text-[#fbbf24] hover:bg-[#fbbf24]/10 cursor-pointer" : "bg-[var(--bg-main)] border-[var(--border-color)] text-gray-500 opacity-50 cursor-not-allowed"}`}
            >
              📂 সব ধরন আলাদাভাবে (PDF)
            </button>

            <button
              onClick={exportToCSV}
              disabled={counts.all === 0}
              className={`px-6 py-3 rounded-lg font-black tracking-widest transition-all text-xs lg:ml-auto flex items-center gap-2 shadow-lg ${counts.all > 0 ? "bg-gradient-to-r from-[#16a34a] to-[#22c55e] text-white hover:opacity-90 active:scale-95 cursor-pointer" : "bg-gray-600/30 text-gray-500 cursor-not-allowed"}`}
            >
              📊 এক্সেল (CSV) ডাউনলোড
            </button>
          </div>
        </div>

        <div>
          <div className="text-[10px] text-[var(--text-muted)] font-bold uppercase tracking-widest mb-3">
            <span>▸</span> আলাদা ধরন অনুযায়ী PDF
          </div>
          <div className="flex flex-wrap gap-3">
            {["import", "purchase", "sale", "use", "broken"].map(id => (
              <button
                key={id}
                onClick={() => executePrint(id)}
                disabled={counts[id] === 0}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg border transition-all text-xs font-bold ${counts[id] > 0 ? `bg-[var(--bg-nav)] border-[var(--border-color)] text-[var(--text-main)] hover:bg-[var(--border-color)] cursor-pointer` : `bg-[var(--bg-main)] opacity-50 cursor-not-allowed text-gray-500`}`}
              >
                {SM[id]?.icon} {SM[id]?.label} ({counts[id]})
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* --- 5. TRANSACTION LEDGER --- */}
      <div className="bg-[var(--bg-card)] border border-[var(--border-color)] rounded-2xl p-5 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-xs font-black text-[var(--text-muted)] uppercase tracking-widest">
            লেনদেন বিবরণী (Ledger) — ফিল্টারকৃত: {counts.all} টি
          </h3>
          {dateRange.start || dateRange.end ? (
            <span className="text-[10px] text-[var(--text-muted)] font-mono">
              পরিসর: {dateRange.start || "প্রথম"} → {dateRange.end || "আজ"}
            </span>
          ) : (
            <span className="text-[10px] text-[#4ade80] font-mono">
              সব লেনদেন দেখানো হচ্ছে
            </span>
          )}
        </div>

        <div className="overflow-x-auto border border-[var(--border-color)] rounded-xl max-h-[500px] custom-scrollbar">
          <table className="w-full text-left border-collapse text-xs">
            <thead className="bg-[var(--bg-nav)] border-b-2 border-[var(--border-color)] sticky top-0 z-10">
              <tr>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">তারিখ</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">সময়</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">ধরন</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">গ্লাস</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">প্রেসক্রিপশন</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase text-center">পরিমাণ</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">একক মূল্য</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">মোট</th>
                <th className="p-3 text-[10px] font-black text-[var(--text-muted)] uppercase">গ্রাহক/বিবরণ</th>
              </tr>
            </thead>
            <tbody>
              {!reportData || reportData.filteredTxns.length === 0 ? (
                <tr>
                  <td colSpan="9" className="p-10 text-center text-[var(--text-muted)]">
                    <div className="text-3xl mb-2 opacity-50">📂</div>
                    <div className="font-bold text-sm">কোনো লেনদেন পাওয়া যায়নি!</div>
                    <div className="text-xs text-[var(--text-muted)] mt-1">
                      {reportData?.totalTxnsCount > 0
                        ? "নির্বাচিত তারিখ বা ফিল্টারে কোনো ডাটা নেই। উপরের 'সব সময়' বাটনে ক্লিক করে সব রেকর্ড দেখতে পারেন।"
                        : "এখনো কোনো স্টক লেনদেন রেকর্ড করা হয়নি। স্টক এন্ট্রি থেকে লেনদেন শুরু করুন।"}
                    </div>
                  </td>
                </tr>
              ) : (
                reportData.filteredTxns.map((tx) => {
                  const sm = SM[tx.subtype] || {};
                  return (
                    <tr key={tx.id} className="border-b border-[var(--border-color)] hover:bg-[var(--bg-nav)] transition-colors bg-[var(--bg-main)]">
                      <td className="p-3 font-mono text-[var(--text-muted)]">{tx.date}</td>
                      <td className="p-3 font-mono text-[var(--text-muted)]">{tx.time}</td>
                      <td className="p-3">
                        <span style={{ background: (sm.color || "#fff") + "22", color: sm.color || "#fff" }} className="text-[9px] font-black px-2 py-0.5 rounded border border-current whitespace-nowrap">
                          {sm.icon} {sm.label || tx.subtype}
                        </span>
                      </td>
                      <td className="p-3 font-bold text-[var(--text-main)]">{tx.glassName}</td>
                      <td className="p-3 font-mono font-bold text-[#22d3ee] whitespace-nowrap">
                        <span className="text-[#f472b6]">S</span>{tx.sph} <span className="text-[#a3e635] ml-1">C</span>{tx.cyl} {tx.add !== "N/A" && <span className="text-[#c084fc] ml-1">A{tx.add}</span>}
                      </td>
                      <td className={`p-3 text-center font-mono font-black text-sm ${tx.direction === "in" ? "text-[#4ade80]" : "text-[#f87171]"}`}>
                        {tx.direction === "in" ? "+" : "-"}{tx.qty}
                      </td>
                      <td className="p-3 font-mono text-[var(--text-muted)]">
                        {tx.unitPrice > 0 ? formatMoney(tx.unitPrice) : "—"}
                      </td>
                      <td className="p-3 font-mono font-bold text-[#fbbf24]">
                        {tx.totalPrice > 0 ? formatMoney(tx.totalPrice) : "—"}
                      </td>
                      <td className="p-3 text-[10px] text-[var(--text-muted)]">{tx.customerName || tx.note || "—"}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* --- A QUANTUM PROJECT BRANDING --- */}
      <div className="pt-10 border-t border-[var(--border-color)] flex items-center justify-center gap-4 opacity-40">
        <OptiLogo className="w-6 h-6 grayscale" />
        <div className="text-[10px] font-black text-[var(--text-muted)] uppercase tracking-[0.4em]">
          A <span className="text-[#0ea5e9]">QUANTUM</span> Project
        </div>
      </div>

    </div>
  );
}
