
import { createHash, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

const sha256 = (value: string) =>
  createHash("sha256").update(value).digest("hex");

function safeEqual(a: string, b: string) {
  try {
    const x = Buffer.from(a, "hex");
    const y = Buffer.from(b, "hex");
    return x.length === y.length && timingSafeEqual(x, y);
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return NextResponse.json(
      { error: "إعدادات الخادم غير مكتملة." },
      { status: 500 }
    );
  }

  const cookie =
    request.cookies.get("dub_guest_session")?.value || "";

  const separator = cookie.indexOf(".");

  if (separator < 1) {
    return NextResponse.json(
      { error: "امسح رمز QR للطاولة مرة أخرى." },
      { status: 401 }
    );
  }

  const sessionId = cookie.slice(0, separator);
  const sessionToken = cookie.slice(separator + 1);

  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId) ||
    sessionToken.length < 30 ||
    sessionToken.length > 100
  ) {
    return NextResponse.json(
      { error: "جلسة الطاولة غير صالحة." },
      { status: 401 }
    );
  }

  const db = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: session, error: sessionError } = await db
    .from("guest_sessions")
    .select("id,dining_table_id,session_token_hash,expires_at")
    .eq("id", sessionId)
    .maybeSingle();

  if (
    sessionError ||
    !session ||
    new Date(session.expires_at).getTime() <= Date.now() ||
    !safeEqual(sha256(sessionToken), session.session_token_hash)
  ) {
    return NextResponse.json(
      { error: "انتهت جلسة الطاولة. امسح رمز QR مرة أخرى." },
      { status: 401 }
    );
  }

  const { data: table, error: tableError } = await db
    .from("dining_tables")
    .select("id,table_number,is_active")
    .eq("id", session.dining_table_id)
    .maybeSingle();

  if (tableError || !table || !table.is_active) {
    return NextResponse.json(
      { error: "الطاولة غير مفعّلة حالياً." },
      { status: 403 }
    );
  }

  const { data: existingCall, error: existingError } = await db
    .from("waiter_calls")
    .select("id,status")
    .eq("guest_session_id", session.id)
    .eq("status", "pending")
    .limit(1)
    .maybeSingle();

  if (existingError) {
    return NextResponse.json(
      { error: "تعذر التحقق من طلب النادل." },
      { status: 503 }
    );
  }

  if (existingCall) {
    return NextResponse.json({
      ok: true,
      alreadyRequested: true,
      message: "طلب النادل مسجل بالفعل.",
    });
  }

  const { error: insertError } = await db
    .from("waiter_calls")
    .insert({
      dining_table_id: table.id,
      guest_session_id: session.id,
      status: "pending",
    });

  if (insertError) {
    return NextResponse.json(
      { error: "تعذر إرسال طلب النادل. حاول مرة أخرى." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: "تم استدعاء النادل بنجاح.",
    tableNumber: table.table_number,
  });
}
