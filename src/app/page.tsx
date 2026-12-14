
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type Category = {
  id: string;
  name: string;
  image_url: string | null;
};

type Product = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  size_label: string | null;
  price: number;
  prep_time_minutes: number | null;
};

type CartItem = {
  product: Product;
  quantity: number;
};

type PopularItem = {
  product_id: string;
  quantity: number;
};

export default function HomePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [popularItems, setPopularItems] = useState<PopularItem[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tableNo, setTableNo] = useState("");
  const [tableLabel, setTableLabel] = useState("");
  const [customerName, setCustomerName] = useState("");
  const [notes, setNotes] = useState("");

  const [sessionState, setSessionState] = useState<
    "none" | "checking" | "valid" | "invalid"
  >("none");

  const [sending, setSending] = useState(false);
  const [waiterSending, setWaiterSending] = useState(false);
  const [waiterRequested, setWaiterRequested] = useState(false);
  const [waiterMessage, setWaiterMessage] = useState("");

  const [successOrder, setSuccessOrder] = useState<{
    number: number;
    total: number;
    tableNumber: number;
  } | null>(null);

  const money = (value: number) =>
    `${Number(value).toLocaleString("ar-IQ")} د.ع`;

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const table = params.get("table") || "";
    const token = params.get("token") || "";

    const supabase = createClient();

    (async () => {
      if (table || token) {
        setTableNo(table);
        setSessionState("checking");

        if (!table || !token) {
          setError("رمز الطاولة غير مكتمل. امسح QR مرة أخرى.");
          setSessionState("invalid");
        } else {
          try {
            const res = await fetch("/api/guest/session", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ table, token }),
            });

            const result = await res.json();

            if (!res.ok) {
              setError(result.error || "تعذر التحقق من الطاولة.");
              setSessionState("invalid");
            } else {
              setTableLabel(result.table?.label || "");
              setSessionState("valid");

              window.history.replaceState(
                {},
                "",
                `/?table=${encodeURIComponent(table)}`
              );
            }
          } catch {
            setError("تعذر الاتصال بالخادم للتحقق من الطاولة.");
            setSessionState("invalid");
          }
        }
      }

      const [cats, items] = await Promise.all([
        supabase
          .from("categories")
          .select("id,name,image_url")
          .eq("is_active", true)
          .order("sort_order"),

        supabase
          .from("products")
          .select(
            "id,category_id,name,description,image_url,size_label,price,prep_time_minutes"
          )
          .eq("is_published", true)
          .eq("is_available", true)
          .order("sort_order"),
      ]);

      if (cats.error || items.error) {
        setError("تعذر تحميل القائمة. تحقق من اتصال الإنترنت.");
      } else {
        setCategories(cats.data || []);
        setProducts(items.data || []);

        try {
          const popularResponse = await fetch("/api/menu/popular", {
            cache: "no-store",
          });

          if (popularResponse.ok) {
            const popularResult = await popularResponse.json();
            setPopularItems(popularResult.items || []);
          }
        } catch {
          // تبقى القائمة العادية متاحة إذا تعذر تحميل الأكثر طلباً
        }
      }

      setLoading(false);
    })();
  }, []);

  const popularProducts = popularItems
    .map((item) => ({
      product: products.find((product) => product.id === item.product_id),
      quantity: item.quantity,
    }))
    .filter(
      (item): item is { product: Product; quantity: number } =>
        Boolean(item.product)
    );

  const addToCart = (product: Product) => {
    setSuccessOrder(null);

    setCart((current) => {
      const existing = current.find(
        (item) => item.product.id === product.id
      );

      if (existing) {
        return current.map((item) =>
          item.product.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }

      return [...current, { product, quantity: 1 }];
    });
  };

  const changeQuantity = (productId: string, amount: number) => {
    setCart((current) =>
      current
        .map((item) =>
          item.product.id === productId
            ? { ...item, quantity: item.quantity + amount }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const removeFromCart = (productId: string) => {
    setCart((current) =>
      current.filter((item) => item.product.id !== productId)
    );
  };

  const cartCount = cart.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const cartTotal = cart.reduce(
    (sum, item) => sum + Number(item.product.price) * item.quantity,
    0
  );

  async function requestWaiter() {
    if (sessionState !== "valid" || waiterSending || waiterRequested) {
      return;
    }

    setWaiterSending(true);
    setWaiterMessage("");

    try {
      const response = await fetch("/api/guest/waiter-call", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
      });

      const result = await response.json();

      if (!response.ok) {
        setWaiterMessage(
          result.error || "تعذر استدعاء النادل. حاول مرة أخرى."
        );
        setWaiterSending(false);
        return;
      }

      setWaiterRequested(true);
      setWaiterMessage("تم استدعاء النادل. سيأتي إليك قريباً.");
    } catch {
      setWaiterMessage("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    }

    setWaiterSending(false);
  }

  const sendOrder = async () => {
    if (sessionState !== "valid") {
      setError("يجب مسح رمز QR للطاولة أولاً.");
      return;
    }

    if (cart.length === 0 || sending) return;

    setSending(true);
    setError("");
    setSuccessOrder(null);

    try {
      const response = await fetch("/api/guest/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: customerName.trim(),
          notes: notes.trim(),
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        setError(result.error || "تعذر إرسال الطلب.");
        setSending(false);
        return;
      }

      setSuccessOrder({
        number: result.order.number,
        total: result.order.total,
        tableNumber: result.order.tableNumber,
      });

      setCart([]);
      setCustomerName("");
      setNotes("");
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    }

    setSending(false);
  };

  const renderProductCard = (
    product: Product,
    popularQuantity?: number
  ) => (
    <article className="product-card" key={product.id}>
      {product.image_url ? (
        <img
          className="product-image"
          src={product.image_url}
          alt={product.name}
        />
      ) : (
        <div
          className="product-image"
          style={{
            display: "grid",
            placeItems: "center",
            fontSize: 48,
          }}
        >
          🍔
        </div>
      )}

      <h3>{product.name}</h3>

      {product.description && (
        <p className="muted">{product.description}</p>
      )}

      {product.size_label && (
        <small>{product.size_label}</small>
      )}

      <div className="topline">
        <span className="price">
          {money(Number(product.price))}
        </span>

        {product.prep_time_minutes !== null &&
          product.prep_time_minutes !== undefined && (
            <small>⏱ {product.prep_time_minutes} دقيقة</small>
          )}
      </div>

      {popularQuantity !== undefined && (
        <p
          style={{
            color: "#b77900",
            fontWeight: "bold",
            fontSize: 13,
            margin: "10px 0 0",
          }}
        >
          🔥 الأكثر طلباً — {popularQuantity} طلب
        </p>
      )}

      <button
        className="btn"
        style={{ width: "100%", marginTop: 14 }}
        disabled={sessionState !== "valid"}
        onClick={() => addToCart(product)}
      >
        + أضف إلى السلة
      </button>
    </article>
  );

  return (
    <>
      <header className="site-header">
        <div className="brand">DUB BURGER</div>
        <Link className="header-link" href="/login">
          دخول الإدارة
        </Link>
      </header>

      <main className="container">
        <section className="hero">
          <div>
            <h1>طعم يستاهل التجربة 🍔</h1>
            <div>
              أهلاً بك في دوب بركر، اختر وجبتك من قائمتنا.
            </div>

            {tableNo && (
              <p>
                <b>رقم الطاولة: {tableNo}</b>
                {tableLabel ? ` — ${tableLabel}` : ""}
              </p>
            )}
          </div>

          <div style={{ fontSize: 58 }}>🍔</div>
        </section>

        {sessionState === "checking" && (
          <div className="notice">
            جاري التحقق من رمز الطاولة وفتح الجلسة...
          </div>
        )}

        {sessionState === "valid" && (
          <div className="notice success">
            <b>تم التحقق من الطاولة بنجاح.</b>
            <br />
            اختر وجباتك وأرسل طلبك عندما تنتهي.
          </div>
        )}

        {sessionState === "invalid" && (
          <div className="notice error">
            {error || "رمز QR غير صالح. امسح الرمز الموجود على الطاولة."}
          </div>
        )}

        {sessionState === "none" && (
          <div className="notice">
            لطلب الطعام، امسح رمز QR الموجود على طاولتك أولاً.
          </div>
        )}

        <h2 className="section-title">الأقسام</h2>

        <div className="category-row">
          <a className="category-pill" href="#cat-popular">
            ⭐ الأكثر طلباً
          </a>

          {categories.map((category) => (
            <a
              className="category-pill"
              key={category.id}
              href={`#cat-${category.id}`}
            >
              {category.name}
            </a>
          ))}

          {!loading && categories.length === 0 && (
            <span className="muted">
              لا توجد أقسام منشورة حالياً.
            </span>
          )}
        </div>

        {error && sessionState !== "invalid" && (
          <div className="notice error">{error}</div>
        )}

        {successOrder && (
          <div className="notice success">
            <h3 style={{ marginTop: 0 }}>
              تم إرسال طلبك بنجاح! 🎉
            </h3>
            <p>
              رقم الطلب: <b>#{successOrder.number}</b>
            </p>
            <p>
              الطاولة: <b>{successOrder.tableNumber}</b>
            </p>
            <p>
              المجموع: <b>{money(successOrder.total)}</b>
            </p>
            <p>تم استلام طلبك وسيبدأ المطعم بتجهيزه.</p>
          </div>
        )}

        {loading ? (
          <p>جاري تحميل القائمة...</p>
        ) : (
          <>
            <section id="cat-popular">
              <h2 className="section-title">
                ⭐ الأكثر طلباً
              </h2>

              {popularProducts.length > 0 ? (
                <div className="product-grid">
                  {popularProducts.map((item) =>
                    renderProductCard(
                      item.product,
                      item.quantity
                    )
                  )}
                </div>
              ) : (
                <div className="notice">
                  ستظهر هنا الوجبات الأكثر طلباً تلقائياً بعد
                  استقبال الطلبات.
                </div>
              )}
            </section>

            {categories.map((category) => {
              const list = products.filter(
                (product) => product.category_id === category.id
              );

              return (
                <section
                  id={`cat-${category.id}`}
                  key={category.id}
                >
                  <h2 className="section-title">
                    {category.name}
                  </h2>

                  <div className="product-grid">
                    {list.map((product) =>
                      renderProductCard(product)
                    )}
                  </div>
                </section>
              );
            })}
          </>
        )}

        <section
          id="cart"
          className="panel"
          style={{
            marginTop: 35,
            border: "2px solid #ffc928",
          }}
        >
          <div className="topline">
            <h2 style={{ margin: 0 }}>🛒 سلة طلباتي</h2>
            <b>{cartCount} قطعة</b>
          </div>

          {cart.length === 0 ? (
            <p className="muted">
              السلة فارغة. أضف الوجبات التي تريدها.
            </p>
          ) : (
            <div style={{ marginTop: 15 }}>
              {cart.map((item) => (
                <div
                  key={item.product.id}
                  style={{
                    borderBottom: "1px solid #eee",
                    padding: "13px 0",
                  }}
                >
                  <div className="topline">
                    <b>{item.product.name}</b>
                    <b className="price">
                      {money(
                        Number(item.product.price) * item.quantity
                      )}
                    </b>
                  </div>

                  <div
                    className="topline"
                    style={{ marginTop: 10 }}
                  >
                    <div style={{ display: "flex", gap: 8 }}>
                      <button
                        className="small-btn"
                        onClick={() =>
                          changeQuantity(item.product.id, -1)
                        }
                      >
                        −
                      </button>

                      <b style={{ padding: "5px 10px" }}>
                        {item.quantity}
                      </b>

                      <button
                        className="small-btn"
                        onClick={() =>
                          changeQuantity(item.product.id, 1)
                        }
                      >
                        +
                      </button>
                    </div>

                    <button
                      className="small-btn danger"
                      onClick={() =>
                        removeFromCart(item.product.id)
                      }
                    >
                      حذف
                    </button>
                  </div>
                </div>
              ))}

              <div
                className="topline"
                style={{ marginTop: 18 }}
              >
                <b>إجمالي السلة</b>
                <strong className="price">
                  {money(cartTotal)}
                </strong>
              </div>
            </div>
          )}

          <label className="label">اسمك (اختياري)</label>
          <input
            className="field"
            value={customerName}
            onChange={(event) =>
              setCustomerName(event.target.value)
            }
            placeholder="مثلاً: أحمد"
            maxLength={80}
          />

          <label className="label">
            ملاحظات الطلب (اختياري)
          </label>
          <textarea
            className="field"
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="أي ملاحظات إضافية للمطعم..."
            maxLength={500}
          />

          <button
            className="btn"
            style={{
              width: "100%",
              padding: 15,
              fontSize: 17,
            }}
            disabled={
              cart.length === 0 ||
              sending ||
              sessionState !== "valid"
            }
            onClick={sendOrder}
          >
            {sending
              ? "جاري إرسال الطلب..."
              : "إرسال الطلب إلى المطعم"}
          </button>

          <p className="muted" style={{ fontSize: 12 }}>
            سيتم إرسال طلبك مستقلاً، وستُضاف طلبات بقية الجالسين
            إلى حساب الطاولة نفسها.
          </p>
        </section>
      </main>

      {sessionState === "valid" && (
        <div
          style={{
            position: "fixed",
            bottom: 18,
            right: 0,
            left: 0,
            zIndex: 999,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
            pointerEvents: "none",
          }}
        >
          {waiterMessage && (
            <div
              style={{
                background: "#222",
                color: "#fff",
                padding: "10px 16px",
                borderRadius: 12,
                fontSize: 13,
                boxShadow: "0 3px 15px rgba(0,0,0,.2)",
                maxWidth: "90%",
                textAlign: "center",
              }}
            >
              {waiterMessage}
            </div>
          )}

          <button
            type="button"
            onClick={requestWaiter}
            disabled={waiterSending || waiterRequested}
            aria-label="استدعاء النادل"
            style={{
              pointerEvents: "auto",
              border: "none",
              borderRadius: 40,
              padding: "13px 25px",
              minWidth: 190,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 12,
              fontSize: 17,
              fontWeight: "bold",
              color: "#fff",
              background: waiterRequested
                ? "#168443"
                : "#777",
              boxShadow: "0 4px 18px rgba(0,0,0,.25)",
              cursor:
                waiterSending || waiterRequested
                  ? "default"
                  : "pointer",
              opacity: waiterSending ? 0.8 : 1,
            }}
          >
            <span style={{ fontSize: 27 }}>✋</span>
            <span>
              {waiterSending
                ? "جاري الاستدعاء..."
                : waiterRequested
                  ? "تم استدعاء النادل"
                  : "استدعاء النادل"}
            </span>
          </button>
        </div>
      )}
    </>
  );
}
