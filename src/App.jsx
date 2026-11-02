// src/App.jsx
import React, { useState, useMemo, useEffect } from "react";
import { C, fmtTk, today, makeKey, API_BASE_URL } from "./utils/constants"; 
import { useToast } from "./components/ToastContext"; 

// --- IMPORTING OUR MODULAR COMPONENTS ---
import Login from "./components/Login"; 
import Dashboard from "./components/Dashboard";
import StockEntry from "./components/StockEntry";
import PreOrderManager from "./components/PreOrderManager"; 
import Heatmap from "./components/Heatmap";
import Scanner from "./components/Scanner";
import InvoiceList from "./components/InvoiceList";
import Report from "./components/Report";
import StockBrowser from "./components/StockBrowser";
import LabelPrint from "./components/LabelPrint";
import AdminPanel from "./components/AdminPanel";
import Feedback from "./components/Feedback"; 
import { OptiLogo } from "./components/Icons"; 

class ErrorBoundary extends React.Component {
  constructor(props) { super(props); this.state = { hasError: false, error: null, errorInfo: null }; }
  static getDerivedStateFromError(error) { return { hasError: true, error }; }
  componentDidCatch(error, errorInfo) { this.setState({ errorInfo }); console.error("Crash:", error, errorInfo); }
  render() {
    if (this.state.hasError) return (
      <div style={{padding:40,background:"var(--bg-card)",color:"#f87171",minHeight:"100vh",fontFamily:"monospace"}}>
        <h2 style={{borderBottom:"1px solid #f8717140", paddingBottom:10}}>⚠️ OPTISTOCK CRASHED!</h2>
        <p style={{fontSize:18, marginTop:20}}><strong>Error:</strong> {this.state.error?.toString()}</p>
        <pre style={{marginTop:20,background:"var(--bg-main)",padding:20,borderRadius:8, border:"1px solid var(--border-color)"}}>{this.state.errorInfo?.componentStack}</pre>
        <button onClick={() => window.location.reload()} style={{marginTop: 20, padding: "10px 20px", background: "#f87171", color: "#fff", border: "none", borderRadius: "8px", cursor: "pointer", fontWeight: "bold"}}>রিলোড করুন (Reload)</button>
      </div>
    );
    return this.props.children;
  }
}

// 🚀 NEW: OPTIMIZED LIVE CLOCK COMPONENT
const LiveClock = () => {
  const [time, setTime] = useState(new Date());

  useEffect(() => {
    const timer = setInterval(() => setTime(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const dateStr = time.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const timeStr = time.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true });

  return (
    <div style={{ textAlign: "right", marginRight: 5, paddingRight: 15, borderRight: "1px solid var(--border-color)" }}>
      <div style={{ fontSize: 13, fontWeight: 900, color: "var(--text-main)", fontVariantNumeric: "tabular-nums", letterSpacing: "0.5px" }}>
        {timeStr}
      </div>
      <div style={{ fontSize: 9, color: "var(--text-muted)", fontWeight: 800, textTransform: "uppercase", letterSpacing: "1px", marginTop: 2 }}>
        {dateStr}
      </div>
    </div>
  );
};

const ALL_TABS = [
  {id:"dashboard", icon:"◈", label:"ড্যাশবোর্ড"},
  {id:"entry",     icon:"⊕", label:"স্টক এন্ট্রি"},
  {id:"preorder",  icon:"📦", label:"প্রি-অর্ডার"},
  {id:"heatmap",   icon:"⊞", label:"হিটম্যাপ"},
  {id:"scanner",   icon:"◫", label:"বারকোড স্ক্যানার"},
  {id:"print",     icon:"🏷️", label:"লেবেল প্রিন্ট"},
  {id:"invoices",  icon:"🧾", label:"ইনভয়েস তালিকা"},
  {id:"browser",   icon:"≡", label:"স্টক ব্রাউজার"},
  {id:"report",    icon:"◎", label:"রিপোর্ট"},
  {id:"admin",     icon:"⚙️", label:"অ্যাডমিন প্যানেল"},
  {id:"feedback",  icon:"💬", label:"ফিডব্যাক"} 
];

function MainApp({ authUser, onLogout }) {
  const toast = useToast(); 
  const [stock, setStock] = useState({});
  const [txns, setTxns] = useState([]);
  const [tab, setTab] = useState(authUser.allowedTabs[0] || "entry"); 
  const [loading, setLoading] = useState(true);

  // Theme State Logic
  const [theme, setTheme] = useState(localStorage.getItem("optistock_theme") || "dark");

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    localStorage.setItem("optistock_theme", theme);
  }, [theme]);

  // --- 🌐 FETCH CLOUD DATA WITH JWT 🌐 ---
  useEffect(() => {
    const fetchCloudData = async () => {
      setLoading(true);
      try {
        const headers = {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${authUser.token}`
        };

        const txResponse = await fetch(`${API_BASE_URL}/api/Transactions?pageSize=1000`, { headers }); 
        
        if (txResponse.ok) {
          const result = await txResponse.json();
          const cloudTxns = result.data || []; 
          
          const formattedTxns = cloudTxns.map(tx => {
            const dt = tx.timestamp ? new Date(tx.timestamp) : new Date();
            const localDate = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
            return {
              ...tx,
              id: tx.id,
              date: localDate, 
              // 🚀 Now storing the FULL exact time from the database
              time: dt.toLocaleTimeString("en-GB", { hour: '2-digit', minute: '2-digit', second: '2-digit' }), 
              glassType: tx.glassTypeId, 
              add: tx.add || "N/A"
            };
          });
          setTxns(formattedTxns);
        } else {
           if(txResponse.status === 401) onLogout();
           throw new Error("লেনদেন ডাটা লোড ব্যর্থ হয়েছে");
        }

        const stockResponse = await fetch(`${API_BASE_URL}/api/StockEntries`, { headers }); 
        
        if (stockResponse.ok) {
          const cloudStock = await stockResponse.json();
          const newStockState = {};
          
          cloudStock.forEach(entry => {
            const syntheticGlassId = `${entry.material}_${entry.coating}_${entry.color}`;
            if (!newStockState[syntheticGlassId]) newStockState[syntheticGlassId] = {};
            
            const formatPower = (num) => (num === 0 ? "0.00" : num > 0 ? `+${num.toFixed(2)}` : num.toFixed(2));
            const sphStr = formatPower(entry.sph);
            const cylStr = formatPower(entry.cyl);
            const addStr = entry.add === 0 ? "0.00" : entry.add.toFixed(2);
            
            const designStr = entry.design || entry.glassDesign || (entry.add > 0 ? "progressive" : "single_vision");
            const baseKey = makeKey(sphStr, cylStr, addStr, designStr);
            
            const key = `${baseKey}_ax${entry.axis || 0}`;
            
            newStockState[syntheticGlassId][key] = entry.qty;
          });
          setStock(newStockState);
        } else {
           throw new Error("স্টক ডাটা লোড ব্যর্থ হয়েছে");
        }

      } catch (error) {
        console.error("Cloud Fetch Error:", error);
        toast.error("সার্ভারের সাথে কানেকশন বিচ্ছিন্ন হয়েছে!"); 
      } finally {
        setLoading(false);
      }
    };

    fetchCloudData();
  }, [authUser.token]); 

  const visibleTabs = ALL_TABS.filter(t => t.id === "feedback" || authUser.allowedTabs.includes(t.id) || (t.id === "preorder" && authUser.role === "Admin"));

  // --- 🌐 GLOBAL HEADER LIVE STATS (DYNAMIC) ---
  const stats = useMemo(() => {
    let total = 0; 
    Object.values(stock).forEach(glassObj => {
      Object.values(glassObj).forEach(qty => { if(qty > 0) total += qty; });
    });

    const todayStr = new Date().toISOString().split('T')[0];
    const todayTx = txns.filter(t => t.date === todayStr);

    const sum = (arr, sub) => arr.filter(t => t.subtype === sub).reduce((s, t) => s + t.qty, 0);
    const sumIn = (arr) => arr.filter(t => t.direction === "in").reduce((s, t) => s + t.qty, 0);

    return {
      total, 
      todayPurchase: sumIn(todayTx), 
      todayWholesale: sum(todayTx, "sale"), 
      todayRetail: sum(todayTx, "use")
    };
  }, [stock, txns]);

  return (
    <div style={{fontFamily:"sans-serif", minHeight:"100vh", background:C.bg0, color:C.txt, overflowX:"hidden", width:"100%", transition: "all 0.3s"}}>
      
      {/* GLOBAL HEADER */}
      <div style={{background: "var(--bg-nav)", borderBottom:"1px solid "+C.bdr, padding:"12px 24px", display:"flex", flexWrap:"wrap", alignItems:"center", gap:15, position:"sticky", top:0, zIndex:50, transition: "all 0.3s"}}>
        <OptiLogo className="w-8 h-8" />
        <div style={{flexGrow: 1}}>
          <div style={{fontSize:18, fontWeight:900, color:C.cyan, letterSpacing:"-0.5px"}}>OptiStock <span style={{fontSize:11, color:C.muted, fontWeight:500}}>PRO v6</span></div>
          <div style={{fontSize:8, color:C.muted, fontWeight:900, letterSpacing:"2px", textTransform:"uppercase"}}>
             A <span style={{color:C.cyan}}>QUANTUM</span> Project
          </div>
        </div>
        
        {/* LIVE VIEW WIDGETS */}
        <div style={{display:"flex", gap:15, alignItems:"center", flexWrap:"wrap"}}>
          <div style={{display:"flex", gap:6, flexWrap:"wrap"}}>
            {[
              {l:"ক্রয়", v:stats.todayPurchase, c:C.green},
              {l:"পাইকারি", v:stats.todayWholesale, c:C.rose},
              {l:"খুচরা", v:stats.todayRetail, c:"#fb923c"}
            ].map(k => (
              <div key={k.l} style={{background:k.c+"11", border:"1px solid "+k.c+"33", borderRadius:8, padding:"4px 10px", textAlign:"center", minWidth:45}}>
                <div style={{fontSize:13, fontWeight:900, color:k.c}}>{k.v}</div>
                <div style={{fontSize:7, color:C.txts, fontWeight:"bold", textTransform:"uppercase"}}>{k.l}</div>
              </div>
            ))}
            <div style={{background:C.cyan+"11", border:"1px solid "+C.cyan+"44", borderRadius:8, padding:"4px 10px", textAlign:"center", minWidth:55, boxShadow:"0 0 15px "+C.cyan+"11"}}>
              <div style={{fontSize:13, fontWeight:900, color:C.cyan}}>{stats.total}</div>
              <div style={{fontSize:7, color:C.txts, fontWeight:"bold", textTransform:"uppercase"}}>মোট স্টক</div>
            </div>
          </div>

          <div style={{borderLeft:"1px solid "+C.bdr, paddingLeft:15, display:"flex", alignItems:"center", gap:12}}>
            
            {/* 🚀 ADDED LIVE CLOCK HERE */}
            <LiveClock />
            
            {/* SUN/MOON THEME TOGGLE BUTTON */}
            <button 
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} 
              style={{
                background: theme === 'dark' ? '#1a2540' : '#f8fafc', 
                border: "1px solid "+C.bdr, 
                color: theme === 'dark' ? '#fde047' : '#0f172a', 
                padding: "8px 12px", 
                borderRadius: 20, 
                cursor: "pointer", 
                fontSize: 14, 
                fontWeight: "bold", 
                display: "flex", 
                alignItems: "center", 
                gap: 6,
                transition: "all 0.3s",
                boxShadow: "0 2px 5px rgba(0,0,0,0.1)"
              }}
              title="Toggle Theme"
            >
              {theme === 'dark' ? '☀️ Light' : '🌙 Dark'}
            </button>

            <div style={{textAlign:"right", marginLeft: 10}}>
              <div style={{fontSize:11, fontWeight:900, color:C.txt}}>{authUser.name}</div>
              <div style={{fontSize:8, color: authUser.role === "Admin" ? C.purple : C.green, textTransform:"uppercase", fontWeight:900, letterSpacing:0.5}}>{authUser.role}</div>
            </div>
            
            <button onClick={onLogout} style={{background:"transparent", border:"1px solid #f8717133", color:"#f87171", padding:"6px 10px", borderRadius:8, cursor:"pointer", fontSize:10, fontWeight:"bold", transition:"all 0.2s"}} onMouseOver={(e)=>e.target.style.background="#f8717111"} onMouseOut={(e)=>e.target.style.background="transparent"}>
              লগআউট 🚪
            </button>
          </div>
        </div>
      </div>

      {/* NAVIGATION TABS */}
      <div className="custom-scrollbar" style={{display:"flex", background:"var(--bg-nav)", borderBottom:"1px solid "+C.bdr, padding:"0 20px", overflowX:"auto", whiteSpace:"nowrap", WebkitOverflowScrolling:"touch", gap:5}}>
        {visibleTabs.map(t => (
          <button key={t.id} onClick={() => setTab(t.id)} 
            style={{padding:"14px 20px", background:"none", border:"none", borderBottom:"3px solid "+(tab===t.id?C.cyan:"transparent"), cursor:"pointer", color:tab===t.id?C.cyan:"var(--text-main)", opacity:tab===t.id?1:0.45, fontSize:13, fontWeight:tab===t.id?900:600, transition:"all 0.3s", display:"flex", alignItems:"center", gap:8}}>
            <span style={{fontSize:15}}>{t.icon}</span>{t.label}
          </button>
        ))}
      </div>

      {/* MAIN VIEW CONTENT */}
      <div style={{padding:24, maxWidth:1600, margin:"0 auto", width:"100%"}}>
        {tab === "dashboard" && <Dashboard stock={stock} txns={txns} />}
        {tab === "entry" && <StockEntry authUser={authUser} stock={stock} setStock={setStock} txns={txns} setTxns={setTxns} />}
        {tab === "preorder" && <PreOrderManager authUser={authUser} />}
        {tab === "heatmap" && <Heatmap authUser={authUser} stock={stock} setStock={setStock} txns={txns} setTxns={setTxns} />}
        {tab === "scanner" && <Scanner authUser={authUser} stock={stock} setStock={setStock} txns={txns} setTxns={setTxns} />}
        {tab === "print" && <LabelPrint stock={stock} />}
        {tab === "invoices" && <InvoiceList txns={txns} />}
        {tab === "browser" && <StockBrowser stock={stock} setStock={setStock} authUser={authUser} />}
        {tab === "report" && <Report txns={txns} loading={loading} />}
        {tab === "admin" && <AdminPanel authUser={authUser} />}
        {tab === "feedback" && <Feedback />}
      </div>
    </div>
  );
}

export default function App() {
  const [authUser, setAuthUser] = useState(() => {
    const saved = localStorage.getItem("optistock_user");
    return saved ? JSON.parse(saved) : null;
  });

  const handleLogout = () => {
    localStorage.removeItem("optistock_user");
    setAuthUser(null);
  };

  // 🚀 AUTO-LOGOUT ON 1 HOUR OF INACTIVITY
  useEffect(() => {
    if (!authUser) return;

    let inactivityTimer;

    const resetTimer = () => {
      clearTimeout(inactivityTimer);
      // 3,600,000 ms = 1 Hour
      inactivityTimer = setTimeout(() => {
        handleLogout();
        alert("নিরাপত্তার স্বার্থে ১ ঘণ্টা নিষ্ক্রিয় থাকায় আপনাকে স্বয়ংক্রিয়ভাবে লগআউট করা হয়েছে।\n(Logged out due to 1 hour of inactivity)");
      }, 3600000);
    };

    const activeEvents = ['mousemove', 'keydown', 'mousedown', 'scroll', 'touchstart'];
    
    activeEvents.forEach(evt => window.addEventListener(evt, resetTimer));
    resetTimer();

    return () => {
      clearTimeout(inactivityTimer);
      activeEvents.forEach(evt => window.removeEventListener(evt, resetTimer));
    };
  }, [authUser]);

  return (
    <ErrorBoundary>
      {!authUser ? (
        <Login onLogin={setAuthUser} />
      ) : (
        <MainApp authUser={authUser} onLogout={handleLogout} />
      )}
    </ErrorBoundary>
  );
}