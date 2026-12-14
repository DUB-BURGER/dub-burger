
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

type Addon = {
  id: string;
  name: string;
  price: number;
  image_url: string | null;
  is_active: boolean;
};

type ProductAddon = {
  product_id: string;
  addon_id: string;
};

type CartItem = {
  product: Product;
  quantity: number;
  addons: Addon[];
  customerNote: string;
};

type PopularItem = {
  product_id: string;
  quantity: number;
};

export default function HomePage() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [addons, setAddons] = useState<Addon[]>([]);
  const [productAddons, setProductAddons] = useState<ProductAddon[]>([]);
  const [popularItems, setPopularItems] = useState<PopularItem[]>([]);

  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);

  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [selectedAddonIds, setSelectedAddonIds] = useState<string[]>([]);
  const [detailQuantity, setDetailQuantity] = useState(1);
  const [detailNote, setDetailNote] = useState("");

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tableNo, setTableNo] = useState("");
  const [tableLabel, setTableLabel] = useState("");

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
            }
          } catch {
            setError("تعذر الاتصال بالخادم للتحقق من الطاولة.");
            setSessionState("invalid");
          }
        }
      }

      const [cats, items, addonResult, relationResult] =
        await Promise.all([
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

          supabase
            .from("addons")
            .select("id,name,price,image_url,is_active")
            .eq("is_active", true)
            .order("sort_order"),

          supabase
            .from("product_addons")
            .select("product_id,addon_id"),
        ]);

      if (cats.error || items.error) {
        setError("تعذر تحميل القائمة. تحقق من اتصال الإنترنت.");
      } else {
        setCategories(cats.data || []);
        setProducts(items.data || []);
      }

      if (addonResult.error) {
        console.error("تعذر تحميل الإضافات:", addonResult.error);
      } else {
        setAddons((addonResult.data || []) as Addon[]);
      }

      if (relationResult.error) {
        console.error("تعذر تحميل ربط الإضافات:", relationResult.error);
      } else {
        setProductAddons(
          (relationResult.data || []) as ProductAddon[]
        );
      }

      try {
        const response = await fetch("/api/menu/popular", {
          cache: "no-store",
        });

        if (response.ok) {
          const result = await response.json();
          setPopularItems(result.items || []);
        }
      } catch {
        // تبقى القائمة العادية متاحة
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

  function getProductAddons(productId: string) {
    const ids = productAddons
      .filter((item) => item.product_id === productId)
      .map((item) => item.addon_id);

    return addons.filter((addon) => ids.includes(addon.id));
  }

  function openProduct(product: Product) {
    setSelectedProduct(product);
    setSelectedAddonIds([]);
    setDetailQuantity(1);
    setDetailNote("");
    setError("");
  }

  function closeProduct() {
    setSelectedProduct(null);
    setSelectedAddonIds([]);
    setDetailQuantity(1);
    setDetailNote("");
  }

  function toggleAddon(addonId: string) {
    setSelectedAddonIds((current) =>
      current.includes(addonId)
        ? current.filter((id) => id !== addonId)
        : [...current, addonId]
    );
  }

  function addToCart(
  product: Product,
  selectedAddons: Addon[] = [],
  quantity = 1,
  customerNote = ""
) {
    setSuccessOrder(null);

    const addonKey = selectedAddons
      .map((addon) => addon.id)
      .sort()
      .join(",");

    setCart((current) => {
      const existing = current.find((item) => {
        const currentKey = item.addons
          .map((addon) => addon.id)
          .sort()
          .join(",");

        return (
  item.product.id === product.id &&
  currentKey === addonKey &&
  (item.customerNote || "") === customerNote
);
      });

      if (existing) {
        return current.map((item) =>
          item === existing
            ? { ...item, quantity: item.quantity + quantity }
            : item
        );
      }

      return [
        ...current,
        {
          product,
          quantity,
          addons: selectedAddons,
          customerNote,
        },
      ];
    });
  }

  function changeQuantity(
    productId: string,
    addonIds: string[],
    amount: number
  ) {
    const key = addonIds.slice().sort().join(",");

    setCart((current) =>
      current
        .map((item) => {
          const itemKey = item.addons
            .map((addon) => addon.id)
            .sort()
            .join(",");

          if (item.product.id === productId && itemKey === key) {
            return { ...item, quantity: item.quantity + amount };
          }

          return item;
        })
        .filter((item) => item.quantity > 0)
    );
  }

  function itemPrice(item: CartItem) {
    return (
      Number(item.product.price) +
      item.addons.reduce((sum, addon) => sum + Number(addon.price), 0)
    );
  }

  const cartCount = cart.reduce(
    (sum, item) => sum + item.quantity,
    0
  );

  const cartTotal = cart.reduce(
    (sum, item) => sum + itemPrice(item) * item.quantity,
    0
  );

  const detailAddons = selectedProduct
    ? getProductAddons(selectedProduct.id)
    : [];

  const selectedAddons = detailAddons.filter((addon) =>
    selectedAddonIds.includes(addon.id)
  );

  const detailTotal = selectedProduct
    ? (
        Number(selectedProduct.price) +
        selectedAddons.reduce(
          (sum, addon) => sum + Number(addon.price),
          0
        )
      ) * detailQuantity
    : 0;

  function confirmAddToCart() {
    if (!selectedProduct) return;

    addToCart(selectedProduct, selectedAddons, detailQuantity, detailNote);
    closeProduct();
  }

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
          items: cart.map((item) => ({
            productId: item.product.id,
            quantity: item.quantity,
            addonIds: item.addons.map((addon) => addon.id),
            customerNote: item.customerNote,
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
    <article
      className="menu-product"
      key={product.id}
      onClick={() => openProduct(product)}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          openProduct(product);
        }
      }}
      style={{ cursor: "pointer" }}
    >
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
          onClick={(e) => {
            e.stopPropagation();
            addToCart(product);
          }}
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

        <small style={{ color: "#c91525", marginTop: 7 }}>
          اضغط لعرض التفاصيل
        </small>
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

      {selectedProduct && (
        <div
          className="product-detail-overlay"
          onClick={closeProduct}
        >
          <section
            className="product-detail-sheet"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label={`تفاصيل ${selectedProduct.name}`}
          >
            <div className="product-detail-header">
              <span className="product-detail-handle"></span>

              <button
                type="button"
                className="product-detail-close"
                onClick={closeProduct}
                aria-label="إغلاق"
              >
                ×
              </button>
            </div>

            {selectedProduct.image_url ? (
              <img
                className="product-detail-image"
                src={selectedProduct.image_url}
                alt={selectedProduct.name}
              />
            ) : (
              <div className="product-detail-no-image">🍔</div>
            )}

            <div className="product-detail-content">
              <h2>{selectedProduct.name}</h2>

              {selectedProduct.description && (
                <p className="product-detail-description">
                  {selectedProduct.description}
                </p>
              )}

              {selectedProduct.size_label && (
                <p className="product-detail-size">
                  {selectedProduct.size_label}
                </p>
              )}

              <div className="product-detail-base-price">
                السعر الأساسي: {money(Number(selectedProduct.price))}
              </div>

              {detailAddons.length > 0 && (
                <section className="product-addons-section">
                  <h3>الإضافات</h3>
                  <p>اختر الإضافات التي ترغب بها (اختياري).</p>

                  <div className="product-addons-list">
                    {detailAddons.map((addon) => {
                      const checked = selectedAddonIds.includes(addon.id);

                      return (
                        <label
                          key={addon.id}
                          className={`product-addon-option ${
                            checked ? "selected" : ""
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleAddon(addon.id)}
                          />

                          {addon.image_url && (
                            <img
                              src={addon.image_url}
                              alt={addon.name}
                            />
                          )}

                          <span className="product-addon-name">
                            {addon.name}
                          </span>

                          <strong>
                            + {money(Number(addon.price))}
                          </strong>
                        </label>
                      );
                    })}
                  </div>
                </section>
              )}
              <section className="product-note-section">
  <h3>لديك ملاحظات إضافية؟</h3>
  <textarea
    value={detailNote}
    onChange={(e) => setDetailNote(e.target.value)}
    placeholder="أضف ملاحظة"
    rows={3}
  />
</section>
            </div>

            <div className="product-detail-footer">
              <div className="product-detail-quantity">
                <button
                  type="button"
                  onClick={() =>
                    setDetailQuantity((q) => Math.max(1, q - 1))
                  }
                >
                  −
                </button>

                <strong>{detailQuantity}</strong>

                <button
                  type="button"
                  onClick={() =>
                    setDetailQuantity((q) => Math.min(20, q + 1))
                  }
                >
                  +
                </button>
              </div>

              <button
                type="button"
                className="product-detail-add-button"
                disabled={sessionState !== "valid"}
                onClick={confirmAddToCart}
              >
                أضف إلى السلة - {money(detailTotal)}
              </button>
            </div>
          </section>
        </div>
      )}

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
                <div
                  className="cart-item"
                  key={`${item.product.id}-${item.addons.map((a) => a.id).sort().join("-")}`}
                >
                  <div>
                    <strong>{item.product.name}</strong>

                    {item.addons.length > 0 && (
                      <div className="cart-addon-list">
                        {item.addons.map((addon) => (
                          <small key={addon.id}>
                            + {addon.name} ({money(Number(addon.price))})
                          </small>
                        ))}
                      </div>
                    )}

                    <p>
                      {money(itemPrice(item) * item.quantity)}
                    </p>
                  </div>

                  <div className="cart-quantity">
                    <button
                      type="button"
                      onClick={() =>
                        changeQuantity(
                          item.product.id,
                          item.addons.map((a) => a.id),
                          -1
                        )
                      }
                    >
                      −
                    </button>

                    <b>{item.quantity}</b>

                    <button
                      type="button"
                      onClick={() =>
                        changeQuantity(
                          item.product.id,
                          item.addons.map((a) => a.id),
                          1
                        )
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
