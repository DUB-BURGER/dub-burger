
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
  addonIds?: unknown;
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

  let body: { items?: unknown };

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "بيانات الطلب غير صالحة." },
      { status: 400 }
    );
  }

  if (
    !Array.isArray(body.items) ||
    body.items.length < 1 ||
    body.items.length > 30
  ) {
    return NextResponse.json(
      { error: "السلة فارغة أو تحتوي على عدد كبير من الأصناف." },
      { status: 400 }
    );
  }

  const items = body.items as CartItem[];

  const uuidPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

  for (const item of items) {
    if (
      typeof item.productId !== "string" ||
      !uuidPattern.test(item.productId) ||
      !Number.isSafeInteger(item.quantity) ||
      Number(item.quantity) < 1 ||
      Number(item.quantity) > 20 ||
      (item.addonIds !== undefined &&
        (!Array.isArray(item.addonIds) ||
          item.addonIds.length > 20 ||
          !item.addonIds.every(
            (id) => typeof id === "string" && uuidPattern.test(id)
          )))
    ) {
      return NextResponse.json(
        { error: "يوجد صنف أو كمية أو إضافة غير صالحة." },
        { status: 400 }
      );
    }

   if (
  item.customerNote !== undefined &&
  item.customerNote !== null &&
  (typeof item.customerNote !== "string" ||
    item.customerNote.length > 500)
) {
  return NextResponse.json(
    { error: "الملاحظة غير صالحة أو طويلة جداً." },
    { status: 400 }
  );
   }
    
    const ids = (item.addonIds || []) as string[];

    if (new Set(ids).size !== ids.length) {
      return NextResponse.json(
        { error: "توجد إضافة مكررة في أحد الأصناف." },
        { status: 400 }
      );
    }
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
      { error: "هذه الطاولة غير مفعّلة حالياً." },
      { status: 403 }
    );
  }

  const productIds = [
    ...new Set(items.map((item) => String(item.productId))),
  ];

  const { data: products, error: productsError } = await db
    .from("products")
    .select("id,name,price,size_label,is_available,is_published")
    .in("id", productIds);

  if (
    productsError ||
    !products ||
    products.length !== productIds.length
  ) {
    return NextResponse.json(
      { error: "تعذر التحقق من أصناف الطلب." },
      { status: 400 }
    );
  }

  const allAddonIds = [
    ...new Set(
      items.flatMap((item) => (item.addonIds || []) as string[])
    ),
  ];

  let addonRows: {
    id: string;
    name: string;
    price: number;
    is_active: boolean;
  }[] = [];

  let relationRows: {
    product_id: string;
    addon_id: string;
  }[] = [];

  if (allAddonIds.length > 0) {
    const [addonResult, relationResult] = await Promise.all([
      db
        .from("addons")
        .select("id,name,price,is_active")
        .in("id", allAddonIds),

      db
        .from("product_addons")
        .select("product_id,addon_id")
        .in("product_id", productIds)
        .in("addon_id", allAddonIds),
    ]);

    if (addonResult.error || relationResult.error) {
      return NextResponse.json(
        { error: "تعذر التحقق من الإضافات المختارة." },
        { status: 400 }
      );
    }

    addonRows = addonResult.data || [];
    relationRows = relationResult.data || [];

    if (addonRows.length !== allAddonIds.length) {
      return NextResponse.json(
        { error: "إحدى الإضافات المختارة لم تعد موجودة." },
        { status: 400 }
      );
    }
  }

  const productMap = new Map(
    products.map((product) => [product.id, product])
  );

  const addonMap = new Map(
    addonRows.map((addon) => [addon.id, addon])
  );

  const orderItems = [];
  let subtotal = 0;

  for (const item of items) {
    const product = productMap.get(String(item.productId));
    const quantity = Number(item.quantity);
    const selectedIds = (item.addonIds || []) as string[];

    if (!product || !product.is_available || !product.is_published) {
      return NextResponse.json(
        {
          error:
            "أحد الأصناف لم يعد متاحاً. حدّث القائمة وحاول مجدداً.",
        },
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

    const selectedAddons = [];

    for (const addonId of selectedIds) {
      const addon = addonMap.get(addonId);

      const isLinked = relationRows.some(
        (relation) =>
          relation.product_id === product.id &&
          relation.addon_id === addonId
      );

      if (!addon || !addon.is_active || !isLinked) {
        return NextResponse.json(
          {
            error:
              "إحدى الإضافات غير متاحة لهذه الوجبة. حدّث القائمة وحاول مجدداً.",
          },
          { status: 409 }
        );
      }

      const addonPrice = Number(addon.price);

      if (!Number.isFinite(addonPrice) || addonPrice < 0) {
        return NextResponse.json(
          { error: "تعذر التحقق من سعر إحدى الإضافات." },
          { status: 400 }
        );
      }

      selectedAddons.push({
        id: addon.id,
        name: addon.name,
        price: addonPrice,
      });
    }

    const addonsTotal = selectedAddons.reduce(
      (sum, addon) => sum + addon.price,
      0
    );

    const finalUnitPrice = unitPrice + addonsTotal;
    const lineTotal =
      Math.round(finalUnitPrice * quantity * 100) / 100;

    subtotal += lineTotal;

    orderItems.push({
      product_id: product.id,
      product_name: product.name,
      unit_price: unitPrice,
      quantity,
      size_label: product.size_label,
      customer_note:
  typeof item.customerNote === "string"
    ? item.customerNote.trim() || null
    : null,
      customizations: selectedAddons,
      line_total: lineTotal,
    });
  }

  subtotal = Math.round(subtotal * 100) / 100;

  const { data: order, error: orderError } = await db
    .from("orders")
    .insert({
      dining_table_id: table.id,
      guest_session_id: session.id,
      customer_name: null,
      status: "received",
      payment_status: "unpaid",
      subtotal,
      total: subtotal,
      notes: null,
    })
    .select("id,order_number")
    .single();

  if (orderError || !order) {
    return NextResponse.json(
      { error: "تعذر تسجيل الطلب حالياً. حاول مرة أخرى." },
      { status: 503 }
    );
  }

  const rows = orderItems.map((item) => ({
    ...item,
    order_id: order.id,
  }));

  const { error: itemsError } = await db
    .from("order_items")
    .insert(rows);

  if (itemsError) {
    await db.from("orders").delete().eq("id", order.id);

    return NextResponse.json(
      {
        error:
          "لم يكتمل حفظ أصناف الطلب. يرجى المحاولة مرة أخرى.",
      },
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
