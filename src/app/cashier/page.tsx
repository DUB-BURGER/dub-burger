
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type OrderItem = {
  id: string;
  product_name: string;
  unit_price: number;
  quantity: number;
  size_label: string | null;
  customer_note: string | null;
  line_total: number;
};

type TableInfo = {
  table_number: number;
  label: string | null;
};

type Order = {
  id: string;
  order_number: number;
  dining_table_id: string;
  customer_name: string | null;
  status: string;
  payment_status: string;
  subtotal: number;
  total: number;
  notes: string | null;
  created_at: string;
  dining_tables: TableInfo | TableInfo[] | null;
  order_items: OrderItem[];
};

type TableGroup = {
  id: string;
  number: number;
  label: string;
  orders: Order[];
  items: OrderItem[];
  total: number;
};

export default function CashierPage() {
  const router = useRouter();

  const [orders, setOrders] = useState<Order[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [lastUpdate, setLastUpdate] = useState<Date | null>(null);
  const [showPayment, setShowPayment] = useState(false);
  const [paying, setPaying] = useState(false);

  const money = (value: number) =>
    `${Number(value || 0).toLocaleString("ar-IQ")} د.ع`;

  const loadOrders = useCallback(async () => {
    try {
      const supabase = createClient();

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        router.replace("/login");
        return;
      }

      const response = await fetch("/api/cashier/orders", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      });

      const result = await response.json();

      if (response.status === 401) {
        await supabase.auth.signOut();
        router.replace("/login");
        return;
      }

      if (!response.ok) {
        setError(result.error || "تعذر تحميل الطلبات.");
        setLoading(false);
        return;
      }

      setOrders(result.orders || []);
      setLastUpdate(new Date());
      setError("");
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من الإنترنت.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    void loadOrders();

    const timer = window.setInterval(() => {
      void loadOrders();
    }, 5000);

    return () => window.clearInterval(timer);
  }, [loadOrders]);

  const tables = useMemo(() => {
    const grouped = new Map<string, TableGroup>();

    for (const order of orders) {
      const rawTable = order.dining_tables;
      const table = Array.isArray(rawTable) ? rawTable[0] : rawTable;

      const tableNumber = table?.table_number ?? 0;
      const tableLabel = table?.label || `طاولة ${tableNumber}`;

      if (!grouped.has(order.dining_table_id)) {
        grouped.set(order.dining_table_id, {
          id: order.dining_table_id,
          number: tableNumber,
          label: tableLabel,
          orders: [],
          items: [],
          total: 0,
        });
      }

      const group = grouped.get(order.dining_table_id)!;

      group.orders.push(order);
      group.items.push(...(order.order_items || []));
      group.total += Number(order.total || 0);
    }

    return Array.from(grouped.values()).sort(
      (a, b) => a.number - b.number
    );
  }, [orders]);

  const activeTable = tables.find(
    (table) => table.id === selectedTable
  );

  const totalUnpaid = tables.reduce(
    (sum, table) => sum + table.total,
    0
  );

  const orderCount = orders.length;

  async function signOut() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  async function confirmPayment() {
    if (!activeTable || paying) return;

    setPaying(true);
    setError("");
    setSuccess("");

    try {
      const supabase = createClient();

      const {
        data: { session },
        error: sessionError,
      } = await supabase.auth.getSession();

      if (sessionError || !session) {
        router.replace("/login");
        return;
      }

      const response = await fetch("/api/cashier/pay", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          tableId: activeTable.id,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.ok) {
        setError(result.error || "تعذر إتمام عملية الدفع.");
        return;
      }

      const paidCount = result.payment?.orders_count ?? activeTable.orders.length;
      const paidAmount = result.payment?.amount ?? activeTable.total;

      setShowPayment(false);
      setSelectedTable(null);

      setSuccess(
        `تم تسجيل الدفع بنجاح. عدد الطلبات: ${paidCount}، المبلغ: ${money(Number(paidAmount))}`
      );

      await loadOrders();
    } catch {
      setError("حدث خطأ أثناء الدفع. تحقق من الاتصال ثم حدّث الطلبات.");
    } finally {
      setPaying(false);
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="brand">DUB BURGER</div>

        <div className="topline">
          <span>شاشة الكاشير</span>
          <button className="header-link" onClick={signOut}>
            تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="container">
        <div className="topline" style={{ marginBottom: 20 }}>
          <div>
            <h1 style={{ margin: 0 }}>طلبات الطاولات</h1>
            <p className="muted" style={{ margin: "5px 0" }}>
              جميع طلبات الجالسين مجمعة حسب الطاولة.
            </p>
          </div>

          <button
            className="btn btn-yellow"
            onClick={() => void loadOrders()}
          >
            تحديث الطلبات
          </button>
        </div>

        {error && <div className="notice error">{error}</div>}

        {success && (
          <div
            className="notice"
            style={{
              background: "#e7f8e9",
              color: "#176b2c",
              marginBottom: 15,
            }}
          >
            {success}
          </div>
        )}

        <div className="table-grid" style={{ marginBottom: 22 }}>
          <div className="panel">
            <div className="muted">الطاولات التي لديها حساب مفتوح</div>
            <h2 style={{ margin: "8px 0", color: "var(--red)" }}>
              {tables.length}
            </h2>
          </div>

          <div className="panel">
            <div className="muted">عدد الطلبات الواردة</div>
            <h2 style={{ margin: "8px 0", color: "var(--red)" }}>
              {orderCount}
            </h2>
          </div>

          <div className="panel">
            <div className="muted">إجمالي الحسابات غير المدفوعة</div>
            <h2 style={{ margin: "8px 0", color: "var(--red)" }}>
              {money(totalUnpaid)}
            </h2>
          </div>
        </div>

        <div className="topline" style={{ marginBottom: 12 }}>
          <b>الطلبات الحالية</b>
          <small className="muted">
            {lastUpdate
              ? `آخر تحديث: ${lastUpdate.toLocaleTimeString("ar-IQ")}`
              : "بانتظار التحديث"}
          </small>
        </div>

        {loading ? (
          <div className="panel">جاري تحميل الطلبات...</div>
        ) : tables.length === 0 ? (
          <div className="panel" style={{ textAlign: "center", padding: 35 }}>
            <div style={{ fontSize: 45 }}>🍔</div>
            <h3>لا توجد طلبات مفتوحة حالياً</h3>
            <p className="muted">
              ستظهر الطاولات هنا فور إرسال الزبائن لطلباتهم.
            </p>
          </div>
        ) : (
          <div className="table-grid">
            {tables.map((table) => (
              <button
                key={table.id}
                onClick={() => {
                  setSelectedTable(table.id);
                  setShowPayment(false);
                  setError("");
                }}
                style={{
                  textAlign: "right",
                  cursor: "pointer",
                  border: "2px solid var(--yellow)",
                  borderRadius: 17,
                  padding: 17,
                  background: "white",
                  fontFamily: "inherit",
                }}
              >
                <div className="topline">
                  <strong style={{ fontSize: 19 }}>
                    طاولة {table.number}
                  </strong>
                  <span
                    style={{
                      background: "#fff0c2",
                      padding: "5px 9px",
                      borderRadius: 20,
                      fontSize: 12,
                      fontWeight: 800,
                    }}
                  >
                    {table.orders.length} طلبات واردة
                  </span>
                </div>

                <p className="muted" style={{ margin: "8px 0" }}>
                  {table.label}
                </p>

                <div className="topline">
                  <span className="muted">
                    {table.items.reduce(
                      (sum, item) => sum + item.quantity,
                      0
                    )}{" "}
                    قطعة
                  </span>
                  <strong className="price">
                    {money(table.total)}
                  </strong>
                </div>

                <div
                  className="btn"
                  style={{
                    display: "block",
                    textAlign: "center",
                    marginTop: 13,
                  }}
                >
                  عرض تفاصيل الطاولة
                </div>
              </button>
            ))}
          </div>
        )}

        {activeTable && (
          <div
            className="panel"
            style={{
              marginTop: 25,
              border: "2px solid var(--red)",
            }}
          >
            <div className="topline">
              <div>
                <h2 style={{ margin: 0 }}>
                  تفاصيل الطاولة رقم {activeTable.number}
                </h2>
                <p className="muted">
                  {activeTable.orders.length} طلبات مستقلة مجمعة في حساب واحد
                </p>
              </div>

              <button
                className="small-btn danger"
                onClick={() => {
                  setSelectedTable(null);
                  setShowPayment(false);
                }}
                disabled={paying}
              >
                إغلاق التفاصيل
              </button>
            </div>

            {activeTable.orders.map((order) => (
              <div
                key={order.id}
                style={{
                  borderTop: "1px solid #eee",
                  padding: "15px 0",
                }}
              >
                <div className="topline">
                  <b>الطلب #{order.order_number}</b>
                  <span className="muted">
                    {new Date(order.created_at).toLocaleTimeString("ar-IQ")}
                  </span>
                </div>

                {order.customer_name && (
                  <p className="muted">
                    اسم الزبون: {order.customer_name}
                  </p>
                )}

                {order.notes && (
                  <p className="notice">
                    ملاحظات الطلب: {order.notes}
                  </p>
                )}

                {(order.order_items || []).map((item) => (
                  <div
                    key={item.id}
                    className="topline"
                    style={{
                      padding: "8px 0",
                      borderBottom: "1px solid #f1f1f1",
                    }}
                  >
                    <div>
                      <b>{item.product_name}</b>
                      {item.size_label && (
                        <small className="muted">
                          {" "}— {item.size_label}
                        </small>
                      )}
                      <div className="muted">
                        {item.quantity} × {money(Number(item.unit_price))}
                      </div>
                      {item.customer_note && (
                        <small style={{ color: "var(--red)" }}>
                          ملاحظة: {item.customer_note}
                        </small>
                      )}
                    </div>

                    <b>{money(Number(item.line_total))}</b>
                  </div>
                ))}

                <div className="topline" style={{ marginTop: 10 }}>
                  <span>مجموع هذا الطلب</span>
                  <b>{money(Number(order.total))}</b>
                </div>
              </div>
            ))}

            <div
              style={{
                background: "#fff5d8",
                borderRadius: 13,
                padding: 17,
                marginTop: 12,
              }}
            >
              <div className="topline">
                <h3 style={{ margin: 0 }}>إجمالي حساب الطاولة</h3>
                <strong className="price">
                  {money(activeTable.total)}
                </strong>
              </div>

              <p className="muted" style={{ marginBottom: 0 }}>
                هذا المجموع يشمل جميع الطلبات غير المدفوعة لهذه الطاولة.
              </p>
            </div>

            <button
              className="btn btn-yellow"
              style={{
                width: "100%",
                marginTop: 18,
                padding: 15,
                fontSize: 17,
              }}
              onClick={() => {
                setError("");
                setShowPayment(true);
              }}
              disabled={paying}
            >
              إتمام الدفع
            </button>
          </div>
        )}

        {showPayment && activeTable && (
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="payment-title"
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 1000,
              background: "rgba(0,0,0,0.65)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: 18,
            }}
          >
            <div
              className="panel"
              style={{
                width: "100%",
                maxWidth: 430,
                border: "3px solid var(--yellow)",
                borderRadius: 18,
                padding: 22,
                textAlign: "center",
              }}
            >
              <div style={{ fontSize: 42 }}>💵</div>

              <h2 id="payment-title" style={{ marginTop: 8 }}>
                تأكيد دفع الطاولة رقم {activeTable.number}
              </h2>

              <p className="muted">
                استلم المبلغ من الزبون وتأكد منه قبل التأكيد.
              </p>

              <div
                style={{
                  background: "#fff5d8",
                  padding: 16,
                  borderRadius: 12,
                  margin: "18px 0",
                }}
              >
                <div className="muted">المبلغ المطلوب استلامه</div>
                <strong
                  className="price"
                  style={{ fontSize: 25, display: "block", marginTop: 8 }}
                >
                  {money(activeTable.total)}
                </strong>
                <div className="muted" style={{ marginTop: 8 }}>
                  {activeTable.orders.length} طلبات ضمن حساب واحد
                </div>
              </div>

              <p style={{ fontWeight: 700, color: "var(--red)" }}>
                لن يتم إغلاق الحساب إلا بعد ضغطك على زر تأكيد الدفع.
              </p>

              <button
                className="btn btn-yellow"
                style={{
                  width: "100%",
                  padding: 14,
                  marginTop: 8,
                  opacity: paying ? 0.6 : 1,
                }}
                onClick={() => void confirmPayment()}
                disabled={paying}
              >
                {paying
                  ? "جاري تسجيل الدفع..."
                  : "تم استلام المبلغ – تأكيد الدفع"}
              </button>

              <button
                className="small-btn danger"
                style={{
                  width: "100%",
                  padding: 12,
                  marginTop: 10,
                }}
                onClick={() => setShowPayment(false)}
                disabled={paying}
              >
                رجوع – لم يتم الدفع
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}
