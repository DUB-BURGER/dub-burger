
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: "إعدادات الخادم غير مكتملة." },
      { status: 500 }
    );
  }

  const db = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  const { data, error } = await db
    .from("order_items")
    .select(`
      product_id,
      quantity,
      orders!inner (
        status
      )
    `)
    .not("product_id", "is", null)
    .neq("orders.status", "cancelled")
    .limit(1000);

  if (error) {
    return NextResponse.json(
      { error: "تعذر حساب الوجبات الأكثر طلباً." },
      { status: 503 }
    );
  }

  const totals = new Map<string, number>();

  for (const item of data || []) {
    if (!item.product_id) continue;

    const current = totals.get(item.product_id) || 0;

    totals.set(
      item.product_id,
      current + Number(item.quantity || 0)
    );
  }

  const items = Array.from(totals.entries())
    .map(([product_id, quantity]) => ({
      product_id,
      quantity,
    }))
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 10);

  return NextResponse.json(
    { items },
    {
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    }
  );
}
