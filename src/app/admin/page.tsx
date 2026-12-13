"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { createClient } from "@/lib/supabase/client";

type DiningTable={id:string;table_number:number;label:string|null;is_active:boolean;created_at:string};

async function sha256(value:string) {
  const bytes=new TextEncoder().encode(value);
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash)).map(b=>b.toString(16).padStart(2,"0")).join("");
}

export default function AdminPage() {
  const router=useRouter();
  const [tables,setTables]=useState<DiningTable[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState("");
  const [error,setError]=useState("");
  const [profileName,setProfileName]=useState("الإدارة");
  const [newLabel,setNewLabel]=useState("");
  const [newNumber,setNewNumber]=useState("");
  const [qr,setQr]=useState<{number:number;url:string}|null>(null);
  const supabase=createClient();

  async function load() {
    setLoading(true); setError("");
    const {data:{user},error:userError}=await supabase.auth.getUser();
    if(userError || !user){router.replace("/login");return;}
    const {data:profile}=await supabase.from("profiles").select("full_name,role,is_active").eq("id",user.id).maybeSingle();
    if(!profile || profile.role!=="manager" || !profile.is_active){await supabase.auth.signOut();router.replace("/login");return;}
    setProfileName(profile.full_name || "الإدارة");
    const {data,error:loadError}=await supabase.from("dining_tables").select("id,table_number,label,is_active,created_at").order("table_number");
    if(loadError)setError("تعذر تحميل الطاولات. تحقق من سياسات قاعدة البيانات.");
    setTables(data||[]); setLoading(false);
  }

  useEffect(()=>{void load();},[]);

  async function addTable(e:React.FormEvent) {
    e.preventDefault(); setBusy(true);setError("");setMessage("");setQr(null);
    const requested=Number(newNumber);
    const number=requested>0?requested:Math.max(0,...tables.map(t=>t.table_number))+1;
    if(!Number.isSafeInteger(number)||number<1){setError("رقم الطاولة غير صحيح.");setBusy(false);return;}
    if(tables.some(t=>t.table_number===number)){setError("رقم الطاولة مستخدم بالفعل.");setBusy(false);return;}
    const token=crypto.randomUUID();
    const tokenHash=await sha256(token);
    const {data,error:insertError}=await supabase.from("dining_tables").insert({
      table_number:number,label:newLabel.trim()||`طاولة ${number}`,qr_token_hash:tokenHash,is_active:true
    }).select("id,table_number,label,is_active,created_at").single();
    if(insertError){setError(insertError.message.includes("duplicate")?"رقم الطاولة مستخدم بالفعل.":"تعذرت إضافة الطاولة. تحقق من صلاحيات المدير.");setBusy(false);return;}
    const base=process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;
    setQr({number,url:`${base}/?table=${number}&token=${encodeURIComponent(token)}`});
    setMessage(`تمت إضافة الطاولة ${number}. احفظ رمز QR الظاهر الآن؛ لن نعرض الرمز السري مرة أخرى.`);
    setTables(prev=>[...prev,data].sort((a,b)=>a.table_number-b.table_number));
    setNewLabel("");setNewNumber("");setBusy(false);await load();
  }

  async function deactivate(table:DiningTable) {
    if(!confirm(`هل تريد إخفاء الطاولة ${table.table_number}؟ ستبقى الطلبات السابقة محفوظة.`))return;
    setBusy(true);setError("");setMessage("");
    const {error:updateError}=await supabase.from("dining_tables").update({is_active:false}).eq("id",table.id);
    if(updateError)setError("تعذر إخفاء الطاولة.");
    else {setMessage(`تم إخفاء الطاولة ${table.table_number} مع الاحتفاظ بسجلها.`);await load();}
    setBusy(false);
  }

  async function signOut(){await supabase.auth.signOut();router.replace("/login");router.refresh();}

  return <>
    <header className="site-header"><div className="brand">DUB BURGER</div><div className="topline"><span>{profileName}</span><button className="header-link" onClick={signOut}>تسجيل الخروج</button></div></header>
    <main className="container">
      <div className="admin-shell">
        <aside className="sidebar"><b>لوحة الإدارة</b><Link href="/admin">إدارة الطاولات</Link><Link href="/">معاينة قائمة الزبون</Link></aside>
        <section>
          <div className="topline"><div><h1 style={{margin:"0 0 4px"}}>إدارة الطاولات</h1><span className="muted">يمكنك إضافة عدد غير محدود عملياً من الطاولات.</span></div><b>الطاولات النشطة: {tables.filter(t=>t.is_active).length}</b></div>
          {error&&<div className="notice error">{error}</div>}
          {message&&<div className="notice success">{message}</div>}
          <div className="panel" style={{margin:"18px 0"}}>
            <h2 style={{marginTop:0}}>إضافة طاولة جديدة</h2>
            <form onSubmit={addTable}>
              <label className="label">رقم الطاولة (اتركه فارغاً للترقيم التلقائي)</label>
              <input className="field" type="number" min="1" value={newNumber} onChange={e=>setNewNumber(e.target.value)} placeholder="مثلاً 12"/>
              <label className="label">اسم اختياري</label>
              <input className="field" value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder="مثلاً طاولة الحديقة"/>
              <button className="btn" disabled={busy}>{busy?"يرجى الانتظار...":"＋ إضافة الطاولة وإنشاء QR"}</button>
            </form>
          </div>
          {qr&&<div className="panel" style={{marginBottom:18,textAlign:"center"}}>
            <h3>رمز QR للطاولة {qr.number}</h3>
            <QRCodeSVG value={qr.url} size={220} level="H" includeMargin/>
            <p className="muted">اطبع هذا الرمز وضعه على الطاولة. احتفظ به الآن قبل الانتقال إلى صفحة أخرى.</p>
            <button className="btn btn-yellow" onClick={()=>window.print()}>طباعة رمز QR</button>
          </div>}
          <h2 className="section-title">كل الطاولات</h2>
          {loading?<p>جاري التحميل...</p>:<div className="table-grid">
            {tables.map(t=><article className="table-card" key={t.id}>
              <div className="topline"><b>طاولة {t.table_number}</b><span className="muted">{t.is_active?"نشطة":"مخفية"}</span></div>
              <p className="muted">{t.label||"بدون اسم"}</p>
              {t.is_active&&<div className="table-actions"><button className="small-btn danger" disabled={busy} onClick={()=>void deactivate(t)}>إخفاء الطاولة</button></div>}
            </article>)}
            {tables.length===0&&<p className="muted">لا توجد طاولات بعد. أضف أول طاولة من الأعلى.</p>}
          </div>}
        </section>
      </div>
    </main>
  </>;
}
