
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

type CartItem = {
  productId?: unknown;
  quantity?: unknown;
  customerNote?: unknown;
};

export async function POST(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    return NextResponse.json(
      { error: "إعدادات الخادم غير مكتملة." },
      { status: 500 }
    );
  }

  // قراءة جلسة الزبون من ملف تعريف الارتباط الآمن
  const cookie = request.cookies.get("dub_guest_session")?.value || "";
  const separator = cookie.indexOf(".");

  if (separator < 1) {
    return NextResponse.json(
      { error: "انتهت الجلسة. امسح رمز الطاولة مرة أخرى." },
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
      { error: "جلسة الزبون غير صالحة." },
      { status: 401 }
    );
  }

  let body: {
    items?: unknown;
    customerName?: unknown;
    notes?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "بيانات الطلب غير صالحة." },
      { status: 400 }
    );
  }

  if (!Array.isArray(body.items) || body.items.length < 1 || body.items.length > 30) {
    return NextResponse.json(
      { error: "السلة فارغة أو تحتوي على عدد كبير من الأصناف." },
      { status: 400 }
    );
  }

  const items = body.items as CartItem[];

  for (const item of items) {
    if (
      typeof item.productId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.productId) ||
      !Number.isSafeInteger(item.quantity) ||
      Number(item.quantity) < 1 ||
      Number(item.quantity) > 20 ||
      (item.customerNote !== undefined &&
        (typeof item.customerNote !== "string" || item.customerNote.length > 300))
    ) {
      return NextResponse.json(
        { error: "يوجد صنف أو كمية أو ملاحظة غير صالحة." },
        { status: 400 }
      );
    }
  }

  const customerName =
    typeof body.customerName === "string"
      ? body.customerName.trim().slice(0, 80)
      : null;

  const notes =
    typeof body.notes === "string"
      ? body.notes.trim().slice(0, 500)
      : null;

  const db = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });

  // التحقق من الجلسة وعدم قبول الجلسات المنتهية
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

  // التأكد من أن الطاولة ما زالت مفعّلة
  const { data: table, error: tableError } = await db
    .from("dining_tables")
    .select("id,table_number,is_active")
    .eq("id", session.dining_table_id)
    .maybeSingle();

  if (tableError || !table || !table.is_active) {
    return NextResponse.json(
      { error: "هذه الطاولة غير مفعّلة حالياً." },
      { status: 403 }
    );
  }

  // جلب الأسعار والأسماء من قاعدة البيانات، وليس من هاتف الزبون
  const productIds = [...new Set(items.map((item) => String(item.productId)))];

  const { data: products, error: productsError } = await db
    .from("products")
    .select("id,name,price,size_label,is_available,is_published")
    .in("id", productIds);

  if (productsError || !products || products.length !== productIds.length) {
    return NextResponse.json(
      { error: "تعذر التحقق من أصناف الطلب." },
      { status: 400 }
    );
  }

  const productMap = new Map(products.map((product) => [product.id, product]));

  const orderItems = [];
  let subtotal = 0;

  for (const item of items) {
    const product = productMap.get(String(item.productId));
    const quantity = Number(item.quantity);

    if (!product || !product.is_available || !product.is_published) {
      return NextResponse.json(
        { error: "أحد الأصناف لم يعد متاحاً. حدّث القائمة وحاول مجدداً." },
        { status: 409 }
      );
    }

    const unitPrice = Number(product.price);

    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      return NextResponse.json(
        { error: "تعذر التحقق من سعر أحد الأصناف." },
        { status: 400 }
      );
    }

    const lineTotal = Math.round(unitPrice * quantity * 100) / 100;
    subtotal += lineTotal;

    orderItems.push({
      product_id: product.id,
      product_name: product.name,
      unit_price: unitPrice,
      quantity,
      size_label: product.size_label,
      customer_note:
        typeof item.customerNote === "string"
          ? item.customerNote.trim().slice(0, 300) || null
          : null,
      customizations: [],
      line_total: lineTotal,
    });
  }

  subtotal = Math.round(subtotal * 100) / 100;

  // إنشاء طلب مستقل لهذا الهاتف، مع ربطه بالطاولة المشتركة
  // order_number يُترك لقاعدة البيانات كي تولّده تلقائياً
  const { data: order, error: orderError } = await db
    .from("orders")
    .insert({
      dining_table_id: table.id,
      guest_session_id: session.id,
      customer_name: customerName,
      status: "received",
      payment_status: "unpaid",
      subtotal,
      total: subtotal,
      notes,
    })
    .select("id,order_number")
    .single();

  if (orderError || !order) {
    return NextResponse.json(
      { error: "تعذر تسجيل الطلب حالياً. حاول مرة أخرى." },
      { status: 503 }
    );
  }

  // حفظ أصناف الطلب
  const rows = orderItems.map((item) => ({
    ...item,
    order_id: order.id,
  }));

  const { error: itemsError } = await db
    .from("order_items")
    .insert(rows);

  if (itemsError) {
    // منع بقاء طلب بلا أصناف إذا فشل الحفظ
    await db.from("orders").delete().eq("id", order.id);

    return NextResponse.json(
      { error: "لم يكتمل حفظ أصناف الطلب. يرجى المحاولة مرة أخرى." },
      { status: 503 }
    );
  }

  return NextResponse.json({
    ok: true,
    message: "تم إرسال طلبك بنجاح.",
    order: {
      id: order.id,
      number: order.order_number,
      tableNumber: table.table_number,
      total: subtotal,
      status: "received",
    },
  });
}
