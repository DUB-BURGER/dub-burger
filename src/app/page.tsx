
"use client";

import { useEffect, useState } from "react";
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
  const [cartOpen, setCartOpen] = useState(false);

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
          const response = await fetch("/api/menu/popular", {
            cache: "no-store",
          });

          if (response.ok) {
            const result = await response.json();
            setPopularItems(result.items || []);
          }
        } catch {
          // القائمة العادية تبقى متاحة
        }
      }

      setLoading(false);
    })();
  }, []);

  const popularProducts = popularItems
    .map((item) => ({
      product: products.find((p) => p.id === item.product_id),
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

  const changeQuantity = (id: string, amount: number) => {
    setCart((current) =>
      current
        .map((item) =>
          item.product.id === id
            ? { ...item, quantity: item.quantity + amount }
            : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const cartCount = cart.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const cartTotal = cart.reduce(
    (sum, item) =>
      sum + Number(item.product.price) * item.quantity,
    0
  );

  async function requestWaiter() {
    if (
      sessionState !== "valid" ||
      waiterSending ||
      waiterRequested
    ) {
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
      } else {
        setWaiterRequested(true);
        setWaiterMessage(
          "تم استدعاء النادل. سيأتي إليك قريباً."
        );
      }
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
      setCartOpen(false);
    } catch {
      setError("تعذر الاتصال بالخادم. حاول مرة أخرى.");
    }

    setSending(false);
  };

  const renderProduct = (
    product: Product,
    popularQuantity?: number
  ) => (
    <article className="menu-product" key={product.id}>
      <div className="menu-product-image">
        {product.image_url ? (
          <img src={product.image_url} alt={product.name} />
        ) : (
          <div className="menu-no-image">🍔</div>
        )}

        <button
          className="menu-add-button"
          type="button"
          disabled={sessionState !== "valid"}
          onClick={() => addToCart(product)}
          aria-label={`إضافة ${product.name} إلى السلة`}
        >
          +
        </button>
      </div>

      <div className="menu-product-info">
        <h3>{product.name}</h3>

        {product.description && (
          <p>{product.description}</p>
        )}

        {product.size_label && (
          <small>{product.size_label}</small>
        )}

        <strong className="menu-price">
          {money(Number(product.price))}
        </strong>

        {popularQuantity !== undefined && (
          <small className="popular-label">
            🔥 الأكثر طلباً
          </small>
        )}
      </div>
    </article>
  );

  return (
    <div className="restaurant-page">
      <header className="restaurant-header">
        <div className="restaurant-brand">
          <span className="restaurant-logo-dub">DUB</span>
          <span className="restaurant-logo-burger">BURGER</span>
        </div>

        <a className="restaurant-menu-icon" href="#categories">
          ☰
        </a>
      </header>

      <nav className="restaurant-categories" id="categories">
        <a href="#cat-popular">🔥 اختيارات على ذوقك</a>

        {categories.map((category) => (
          <a key={category.id} href={`#cat-${category.id}`}>
            {category.name}
          </a>
        ))}
      </nav>

      <main className="restaurant-content">
        {tableNo && (
          <div className="restaurant-table-info">
            الطاولة: {tableLabel || tableNo}
          </div>
        )}

        {sessionState === "checking" && (
          <div className="notice">
            جاري التحقق من الطاولة...
          </div>
        )}

        {sessionState === "valid" && (
          <div className="notice success">
            تم التحقق من الطاولة بنجاح.
          </div>
        )}

        {sessionState === "none" && (
          <div className="notice">
            لطلب الطعام، امسح رمز QR الموجود على طاولتك أولاً.
          </div>
        )}

        {sessionState === "invalid" && (
          <div className="notice error">
            {error || "رمز QR غير صالح. امسح الرمز مرة أخرى."}
          </div>
        )}

        {error && sessionState !== "invalid" && (
          <div className="notice error">{error}</div>
        )}

        {successOrder && (
          <div className="notice success">
            <h3>تم إرسال طلبك بنجاح! 🎉</h3>
            <p>رقم الطلب: #{successOrder.number}</p>
            <p>الطاولة: {successOrder.tableNumber}</p>
            <p>المجموع: {money(successOrder.total)}</p>
            <p>تم استلام طلبك وسيبدأ المطعم بتجهيزه.</p>
          </div>
        )}

        {loading ? (
          <p className="menu-loading">جاري تحميل القائمة...</p>
        ) : (
          <>
            <section id="cat-popular" className="menu-section">
              <h2>الأكثر طلباً</h2>

              {popularProducts.length ? (
                <div className="menu-list">
                  {popularProducts.map((item) =>
                    renderProduct(item.product, item.quantity)
                  )}
                </div>
              ) : (
                <div className="menu-empty">
                  ستظهر الوجبات الأكثر طلباً هنا.
                </div>
              )}
            </section>

            {categories.map((category) => {
              const list = products.filter(
                (product) => product.category_id === category.id
              );

              return (
                <section
                  className="menu-section"
                  id={`cat-${category.id}`}
                  key={category.id}
                >
                  <h2>{category.name}</h2>

                  {list.length ? (
                    <div className="menu-list">
                      {list.map((product) => renderProduct(product))}
                    </div>
                  ) : (
                    <div className="menu-empty">
                      لا توجد وجبات في هذا القسم حالياً.
                    </div>
                  )}
                </section>
              );
            })}
          </>
        )}
      </main>

      {cartOpen && (
        <div
          className="cart-overlay"
          onClick={() => setCartOpen(false)}
        >
          <section
            className="cart-bottom-sheet"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="سلة الطلبات"
          >
            <div className="cart-sheet-handle"></div>

            <div className="cart-sheet-header">
              <h2>🛒 سلة الطلبات</h2>

              <button
                type="button"
                className="cart-close-button"
                onClick={() => setCartOpen(false)}
                aria-label="إغلاق السلة"
              >
                ×
              </button>
            </div>

            {cart.length === 0 ? (
              <p className="cart-empty-message">
                السلة فارغة. أضف الوجبات التي تريدها.
              </p>
            ) : (
              cart.map((item) => (
                <div className="cart-item" key={item.product.id}>
                  <div>
                    <strong>{item.product.name}</strong>
                    <p>
                      {money(
                        Number(item.product.price) * item.quantity
                      )}
                    </p>
                  </div>

                  <div className="cart-quantity">
                    <button
                      type="button"
                      onClick={() =>
                        changeQuantity(item.product.id, -1)
                      }
                    >
                      −
                    </button>

                    <b>{item.quantity}</b>

                    <button
                      type="button"
                      onClick={() =>
                        changeQuantity(item.product.id, 1)
                      }
                    >
                      +
                    </button>
                  </div>
                </div>
              ))
            )}

            <div className="cart-total">
              <strong>المجموع</strong>
              <strong>{money(cartTotal)}</strong>
            </div>

            <label className="label">
              اسمك (اختياري)
            </label>

            <input
              className="field"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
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
              onChange={(e) => setNotes(e.target.value)}
              placeholder="أي ملاحظات إضافية للمطعم..."
              maxLength={500}
            />

            <button
              className="restaurant-send-button"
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

            <p className="cart-note">
              ستُضاف طلبات بقية الجالسين إلى حساب الطاولة نفسها.
            </p>
          </section>
        </div>
      )}

      {sessionState === "valid" && (
        <div className="waiter-area">
          {waiterMessage && (
            <div className="waiter-message">
              {waiterMessage}
            </div>
          )}

          <button
            type="button"
            className={`waiter-button ${
              waiterRequested ? "requested" : ""
            }`}
            onClick={requestWaiter}
            disabled={waiterSending || waiterRequested}
          >
            <span>✋</span>
            {waiterSending
              ? "جاري الاستدعاء..."
              : waiterRequested
                ? "تم استدعاء النادل"
                : "استدعاء النادل"}
          </button>
        </div>
      )}

      <button
        type="button"
        className="floating-cart-button"
        onClick={() => setCartOpen(true)}
        aria-label="فتح سلة الطلبات"
      >
        <span className="floating-cart-icon">🛒</span>
        <span>السلة</span>

        {cartCount > 0 && (
          <b>{cartCount}</b>
        )}
      </button>
    </div>
  );
}
