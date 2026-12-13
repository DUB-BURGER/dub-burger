"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const router=useRouter();
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [error,setError]=useState("");
  const [busy,setBusy]=useState(false);

  async function submit(e:React.FormEvent) {
    e.preventDefault(); setBusy(true); setError("");
    const supabase=createClient();
    const {error:loginError}=await supabase.auth.signInWithPassword({email,password});
    if(loginError){setError("تعذر تسجيل الدخول. تحقق من البريد وكلمة المرور.");setBusy(false);return;}
    router.replace("/admin"); router.refresh();
  }

  return <main className="container" style={{maxWidth:460}}>
    <div className="panel">
      <div className="brand" style={{color:"var(--red)",textAlign:"center"}}>DUB BURGER</div>
      <h1 style={{textAlign:"center"}}>دخول الإدارة</h1>
      {error && <div className="notice error">{error}</div>}
      <form onSubmit={submit}>
        <label className="label">البريد الإلكتروني</label>
        <input className="field" type="email" required value={email} onChange={e=>setEmail(e.target.value)} autoComplete="username"/>
        <label className="label">كلمة المرور</label>
        <input className="field" type="password" required value={password} onChange={e=>setPassword(e.target.value)} autoComplete="current-password"/>
        <button className="btn" style={{width:"100%"}} disabled={busy}>{busy?"جاري الدخول...":"تسجيل الدخول"}</button>
      </form>
    </div>
  </main>;
}
