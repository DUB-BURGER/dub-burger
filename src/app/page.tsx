"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
type Category={id:string;name:string;image_url:string|null};
type Product={id:string;category_id:string;name:string;description:string|null;image_url:string|null;size_label:string|null;price:number;prep_time_minutes:number};
export default function HomePage(){
 const [categories,setCategories]=useState<Category[]>([]),[products,setProducts]=useState<Product[]>([]);
 const [loading,setLoading]=useState(true),[error,setError]=useState(""),[tableNo,setTableNo]=useState(""),[tableLabel,setTableLabel]=useState("");
 const [sessionState,setSessionState]=useState<"none"|"checking"|"valid"|"invalid">("none");
 useEffect(()=>{const params=new URLSearchParams(window.location.search),table=params.get("table")||"",token=params.get("token")||"";
 setTableNo(table);const supabase=createClient();
 (async()=>{if(table||token){setSessionState("checking");if(!table||!token)setSessionState("invalid");else try{
 const res=await fetch("/api/guest/session",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({table,token})});
 const result=await res.json();if(!res.ok){setError(result.error||"تعذر التحقق من رمز الطاولة.");setSessionState("invalid");}
 else{setTableLabel(result.table?.label||"");setSessionState("valid");window.history.replaceState({},"",`/?table=${encodeURIComponent(table)}`);}
 }catch{setError("تعذر الاتصال بالخادم للتحقق من الطاولة.");setSessionState("invalid");}}
 const [cats,items]=await Promise.all([
 supabase.from("categories").select("id,name,image_url").eq("is_active",true).order("sort_order"),
 supabase.from("products").select("id,category_id,name,description,image_url,size_label,price,prep_time_minutes").eq("is_published",true).eq("is_available",true).order("sort_order")]);
 if(cats.error||items.error)setError("تعذر تحميل القائمة. تحقق من اتصال الإنترنت وإعدادات Supabase.");
 else{setCategories(cats.data||[]);setProducts(items.data||[]);}setLoading(false);})();},[]);
 return <><header className="site-header"><div className="brand">DUB BURGER</div><Link className="header-link" href="/login">دخول الإدارة</Link></header>
 <main className="container"><section className="hero"><div><h1>طعم يستاهل التجربة 🍔</h1><div>أهلاً بك في دوب بركر، اختر وجبتك من قائمتنا.</div>
 {tableNo&&<p><b>رقم الطاولة: {tableNo}</b>{tableLabel?` — ${tableLabel}`:""}</p>}</div><div style={{fontSize:58}}>🍔</div></section>
 {sessionState==="checking"&&<div className="notice">جاري التحقق من رمز الطاولة وفتح الجلسة...</div>}
 {sessionState==="valid"&&<div className="notice success">تم التحقق من الطاولة بنجاح. أهلاً بك!</div>}
 {sessionState==="invalid"&&<div className="notice error">{error||"لم يتم التحقق من الطاولة. امسح رمز QR الصحيح مرة أخرى."}</div>}
 <h2 className="section-title">الأقسام</h2><div className="category-row">{categories.map(c=><a className="category-pill" key={c.id} href={`#cat-${c.id}`}>{c.name}</a>)}
 {!loading&&categories.length===0&&<span className="muted">لا توجد أقسام منشورة حالياً.</span>}</div>
 {error&&sessionState!=="invalid"&&<div className="notice error">{error}</div>}
 {loading?<p>جاري تحميل القائمة...</p>:categories.map(cat=>{const list=products.filter(p=>p.category_id===cat.id);return <section id={`cat-${cat.id}`} key={cat.id}>
 <h2 className="section-title">{cat.name}</h2><div className="product-grid">{list.map(p=><article className="product-card" key={p.id}>
 {p.image_url?<img className="product-image" src={p.image_url} alt={p.name}/>:<div className="product-image" style={{display:"grid",placeItems:"center",fontSize:48}}>🍔</div>}
 <h3>{p.name}</h3>{p.description&&<p className="muted">{p.description}</p>}{p.size_label&&<small>{p.size_label}</small>}
 <div className="topline"><span className="price">{Number(p.price).toLocaleString("ar-IQ")} د.ع</span><small>⏱ {p.prep_time_minutes} دقيقة</small></div></article>)}</div></section>;})}
 <div className="notice">هذه المرحلة تتحقق من QR وتفتح جلسة آمنة للطاولة. إرسال الطلبات والدفع وتتبع الطلب ستضاف في المرحلة التالية.</div></main></>;
}
