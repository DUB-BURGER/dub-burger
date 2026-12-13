
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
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
      { error: "جلسة الدخول غير صالحة. سجل الدخول مرة أخرى." },
      { status: 401 }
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
      { error: "ليس لديك صلاحية الوصول إلى شاشة الكاشير." },
      { status: 403 }
    );
  }

  const { data: orders, error: ordersError } = await db
    .from("orders")
    .select(`
      id,
      order_number,
      dining_table_id,
      customer_name,
      status,
      payment_status,
      subtotal,
      total,
      notes,
      created_at,
      dining_tables (
        table_number,
        label
      ),
      order_items (
        id,
        product_name,
        unit_price,
        quantity,
        size_label,
        customer_note,
        line_total
      )
    `)
    .eq("payment_status", "unpaid")
    .order("created_at", { ascending: true });

  if (ordersError) {
    return NextResponse.json(
      { error: "تعذر تحميل طلبات الطاولات." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    orders: orders || [],
  });
}
