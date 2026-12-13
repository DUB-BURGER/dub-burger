import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
export const runtime = "nodejs";
const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");
function safeEqual(a: string, b: string) {
  const x=Buffer.from(a,"hex"), y=Buffer.from(b,"hex");
  return x.length===y.length && timingSafeEqual(x,y);
}
export async function POST(request: NextRequest) {
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url || !key) return NextResponse.json({error:"إعدادات الخادم غير مكتملة."},{status:500});
  let body:{table?:unknown;token?:unknown};
  try { body=await request.json(); } catch { return NextResponse.json({error:"الطلب غير صالح."},{status:400}); }
  const tableNumber=Number(body.table), token=typeof body.token==="string"?body.token:"";
  if(!Number.isSafeInteger(tableNumber)||tableNumber<1||token.length<20||token.length>200)
    return NextResponse.json({error:"رمز الطاولة غير صالح. امسح رمز QR الموجود على الطاولة."},{status:400});
  const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:table,error}=await db.from("dining_tables").select("id,table_number,label,qr_token_hash,is_active").eq("table_number",tableNumber).maybeSingle();
  if(error) return NextResponse.json({error:"تعذر التحقق من الطاولة حالياً."},{status:503});
  if(!table||!table.is_active||!safeEqual(sha256(token),table.qr_token_hash))
    return NextResponse.json({error:"رمز QR غير صحيح أو أن الطاولة غير مفعّلة."},{status:403});
  const sessionToken=randomBytes(32).toString("base64url");
  const expiresAt=new Date(Date.now()+12*60*60*1000).toISOString();
  const {data:session,error:sessionError}=await db.from("guest_sessions").insert({
    dining_table_id:table.id,session_token_hash:sha256(sessionToken),expires_at:expiresAt
  }).select("id").single();
  if(sessionError||!session) return NextResponse.json({error:"تعذر فتح جلسة الطاولة. حاول مرة أخرى."},{status:503});
  const response=NextResponse.json({ok:true,table:{number:table.table_number,label:table.label},expiresAt});
  response.cookies.set("dub_guest_session",`${session.id}.${sessionToken}`,{
    httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",expires:new Date(expiresAt)
  });
  return response;
}
