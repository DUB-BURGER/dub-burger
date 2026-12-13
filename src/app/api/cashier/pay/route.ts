
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publicKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !publicKey || !serviceKey) {
    return NextResponse.json(
      { error: "إعدادات الخادم غير مكتملة." },
      { status: 500 }
    );
  }

  const authorization = request.headers.get("authorization") || "";
  const accessToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  if (!accessToken || accessToken.length > 4096) {
    return NextResponse.json(
      { error: "يجب تسجيل الدخول أولاً." },
      { status: 401 }
    );
  }

  const authClient = createClient(url, publicKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const {
    data: { user },
    error: authError,
  } = await authClient.auth.getUser(accessToken);

  if (authError || !user) {
    return NextResponse.json(
      { error: "جلسة الدخول غير صالحة." },
      { status: 401 }
    );
  }

  let body: { tableId?: string };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "بيانات الطلب غير صالحة." },
      { status: 400 }
    );
  }

  const tableId = body.tableId || "";

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  if (!uuidPattern.test(tableId)) {
    return NextResponse.json(
      { error: "رقم الطاولة غير صالح." },
      { status: 400 }
    );
  }

  const db = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data: profile, error: profileError } = await db
    .from("profiles")
    .select("role,is_active")
    .eq("id", user.id)
    .maybeSingle();

  if (
    profileError ||
    !profile ||
    !profile.is_active ||
    !["manager", "cashier"].includes(profile.role)
  ) {
    return NextResponse.json(
      { error: "ليس لديك صلاحية إتمام الدفع." },
      { status: 403 }
    );
  }

  const { data, error } = await db.rpc("complete_table_payment", {
    p_table_id: tableId,
    p_cashier_id: user.id,
  });

  if (error) {
    console.error("Cashier payment error:", error.message);

    return NextResponse.json(
      { error: error.message || "تعذر إتمام الدفع." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    ok: true,
    payment: data,
  });
}
