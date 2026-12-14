
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

type Product = {
  id: string;
  name: string;
};

type Addon = {
  id: string;
  name: string;
  price: number;
  is_active: boolean;
  sort_order: number;
  image_url: string | null;
};

type ProductAddon = {
  id: string;
  product_id: string;
  addon_id: string;
};

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: "12px",
  border: "1px solid #ddd",
  borderRadius: "10px",
  fontSize: "15px",
  background: "#fff",
};

const buttonStyle: React.CSSProperties = {
  border: 0,
  borderRadius: "10px",
  padding: "10px 16px",
  fontWeight: 800,
  cursor: "pointer",
};

export default function AddonsAdminPage() {
  const router = useRouter();
  const supabase = createClient();

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const [products, setProducts] = useState<Product[]>([]);
  const [addons, setAddons] = useState<Addon[]>([]);
  const [assignments, setAssignments] = useState<ProductAddon[]>([]);

  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  const [selectedProducts, setSelectedProducts] = useState<string[]>([]);
  const [search, setSearch] = useState("");

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [removeImage, setRemoveImage] = useState(false);

  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  function success(text: string) {
    setMessage(text);
    setError("");
  }

  function fail(text: string) {
    setError(text);
    setMessage("");
  }

  async function loadData() {
    setLoading(true);
    setError("");

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      router.replace("/login");
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("role,is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (
      profileError ||
      !profile ||
      profile.role !== "manager" ||
      !profile.is_active
    ) {
      await supabase.auth.signOut();
      router.replace("/login");
      return;
    }

    const [productResult, addonResult, assignmentResult] =
      await Promise.all([
        supabase
          .from("products")
          .select("id,name")
          .order("name"),

        supabase
          .from("addons")
          .select("id,name,price,is_active,sort_order,image_url")
          .order("sort_order")
          .order("name"),

        supabase
          .from("product_addons")
          .select("id,product_id,addon_id"),
      ]);

    if (productResult.error) {
      fail("تعذر تحميل الوجبات: " + productResult.error.message);
    } else {
      setProducts(productResult.data || []);
    }

    if (addonResult.error) {
      fail("تعذر تحميل الإضافات: " + addonResult.error.message);
    } else {
      setAddons((addonResult.data || []) as Addon[]);
    }

    if (assignmentResult.error) {
      fail(
        "تعذر تحميل ربط الإضافات بالوجبات: " +
          assignmentResult.error.message
      );
    } else {
      setAssignments((assignmentResult.data || []) as ProductAddon[]);
    }

    setLoading(false);
  }

  useEffect(() => {
    void loadData();
  }, []);

  function resetForm() {
    setName("");
    setPrice("");
    setEditingId(null);
    setSelectedProducts([]);
    setSelectedFile(null);
    setImagePreview(null);
    setRemoveImage(false);
  }

  function editAddon(addon: Addon) {
    setEditingId(addon.id);
    setName(addon.name);
    setPrice(String(addon.price));

    setSelectedProducts(
      assignments
        .filter((item) => item.addon_id === addon.id)
        .map((item) => item.product_id)
    );

    setSelectedFile(null);
    setImagePreview(addon.image_url || null);
    setRemoveImage(false);

    setMessage("");
    setError("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function handleImageChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];

    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      fail("اختر صورة بصيغة JPG أو PNG أو WEBP.");
      e.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      fail("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");
      e.target.value = "";
      return;
    }

    setSelectedFile(file);
    setImagePreview(URL.createObjectURL(file));
    setRemoveImage(false);
    setError("");
    setMessage("");
  }

  function handleRemoveImage() {
    setSelectedFile(null);
    setImagePreview(null);
    setRemoveImage(true);

    const fileInput = document.getElementById(
      "addon-image"
    ) as HTMLInputElement | null;

    if (fileInput) fileInput.value = "";
  }

  async function uploadAddonImage(file: File): Promise<string> {
    const extension =
      file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : "jpg";

    const path = `addons/${crypto.randomUUID()}.${extension}`;

    const { error: uploadError } = await supabase.storage
      .from("menu-images")
      .upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (uploadError) {
      throw new Error("تعذر رفع الصورة: " + uploadError.message);
    }

    const { data } = supabase.storage
      .from("menu-images")
      .getPublicUrl(path);

    return data.publicUrl;
  }

  function toggleProduct(productId: string) {
    setSelectedProducts((current) =>
      current.includes(productId)
        ? current.filter((id) => id !== productId)
        : [...current, productId]
    );
  }

  async function saveAddon(e: React.FormEvent) {
    e.preventDefault();

    if (busy) return;

    const cleanName = name.trim();
    const numericPrice = Number(price);

    if (!cleanName) {
      fail("اكتب اسم الإضافة.");
      return;
    }

    if (
      price.trim() === "" ||
      !Number.isFinite(numericPrice) ||
      numericPrice < 0
    ) {
      fail("أدخل سعراً صحيحاً للإضافة.");
      return;
    }

    if (selectedProducts.length === 0) {
      fail("حدد وجبة واحدة على الأقل لربط الإضافة بها.");
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    try {
      let imageUrl: string | null = null;

      if (selectedFile) {
        imageUrl = await uploadAddonImage(selectedFile);
      } else if (editingId && !removeImage) {
        imageUrl =
          addons.find((addon) => addon.id === editingId)?.image_url || null;
      }

      let addonId = editingId;

      if (editingId) {
        const { error: updateError } = await supabase
          .from("addons")
          .update({
            name: cleanName,
            price: numericPrice,
            image_url: imageUrl,
            updated_at: new Date().toISOString(),
          })
          .eq("id", editingId);

        if (updateError) {
          throw new Error(
            "تعذر تعديل الإضافة: " + updateError.message
          );
        }
      } else {
        const { data, error: insertError } = await supabase
          .from("addons")
          .insert({
            name: cleanName,
            price: numericPrice,
            image_url: imageUrl,
            is_active: true,
            sort_order: addons.length,
          })
          .select("id")
          .single();

        if (insertError || !data) {
          throw new Error(
            "تعذرت إضافة الإضافة: " +
              (insertError?.message || "")
          );
        }

        addonId = data.id;
      }

      if (!addonId) {
        throw new Error("تعذر تحديد الإضافة.");
      }

      const { error: deleteError } = await supabase
        .from("product_addons")
        .delete()
        .eq("addon_id", addonId);

      if (deleteError) {
        throw new Error(
          "تم حفظ الإضافة، لكن تعذر تحديث الوجبات: " +
            deleteError.message
        );
      }

      const rows = selectedProducts.map((productId) => ({
        product_id: productId,
        addon_id: addonId,
      }));

      const { error: linkError } = await supabase
        .from("product_addons")
        .insert(rows);

      if (linkError) {
        throw new Error(
          "تم حفظ الإضافة، لكن تعذر ربطها بالوجبات: " +
            linkError.message
        );
      }

      success(
        editingId
          ? "تم تعديل الإضافة وتحديث الوجبات المرتبطة بها."
          : "تمت إضافة الإضافة وربطها بالوجبات."
      );

      resetForm();
      await loadData();
    } catch (err) {
      fail(
        err instanceof Error
          ? err.message
          : "حدث خطأ غير متوقع أثناء الحفظ."
      );
    } finally {
      setBusy(false);
    }
  }

  async function toggleActive(addon: Addon) {
    if (busy) return;

    setBusy(true);

    const { error: updateError } = await supabase
      .from("addons")
      .update({
        is_active: !addon.is_active,
        updated_at: new Date().toISOString(),
      })
      .eq("id", addon.id);

    if (updateError) {
      fail("تعذر تغيير حالة الإضافة: " + updateError.message);
    } else {
      success(
        addon.is_active
          ? "تم إيقاف الإضافة."
          : "تم تفعيل الإضافة."
      );
      await loadData();
    }

    setBusy(false);
  }

  async function deleteAddon(addon: Addon) {
    if (busy) return;

    if (!confirm(`هل تريد حذف إضافة "${addon.name}" نهائياً؟`)) {
      return;
    }

    setBusy(true);

    const { error: deleteError } = await supabase
      .from("addons")
      .delete()
      .eq("id", addon.id);

    if (deleteError) {
      fail("تعذر حذف الإضافة: " + deleteError.message);
    } else {
      success("تم حذف الإضافة.");
      if (editingId === addon.id) resetForm();
      await loadData();
    }

    setBusy(false);
  }

  const filteredAddons = addons.filter((addon) =>
    addon.name.toLowerCase().includes(search.trim().toLowerCase())
  );

  const money = (value: number) =>
    `${Number(value).toLocaleString("ar-IQ")} د.ع`;

  if (loading) {
    return (
      <main style={{ padding: 30, textAlign: "center" }}>
        جاري تحميل إدارة الإضافات...
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      style={{
        minHeight: "100vh",
        background: "#f6f6f6",
        padding: "20px 14px 50px",
        color: "#222",
      }}
    >
      <div style={{ maxWidth: 850, margin: "auto" }}>
        <header
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
            marginBottom: 22,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: 25, fontWeight: 900 }}>
              إدارة الإضافات
            </h1>
            <p style={{ color: "#777", margin: "5px 0 0" }}>
              أنشئ الإضافات واربطها بالوجبات التي تريدها.
            </p>
          </div>

          <Link
            href="/admin"
            style={{
              ...buttonStyle,
              background: "#222",
              color: "#fff",
              textDecoration: "none",
            }}
          >
            العودة للإدارة
          </Link>
        </header>

        {message && (
          <div
            style={{
              padding: 13,
              background: "#e4f7e8",
              color: "#176b2b",
              borderRadius: 10,
              marginBottom: 14,
            }}
          >
            {message}
          </div>
        )}

        {error && (
          <div
            style={{
              padding: 13,
              background: "#ffe5e5",
              color: "#a00000",
              borderRadius: 10,
              marginBottom: 14,
              overflowWrap: "anywhere",
            }}
          >
            {error}
          </div>
        )}

        <section
          style={{
            background: "#fff",
            borderRadius: 16,
            padding: 18,
            marginBottom: 25,
            border: "1px solid #eee",
          }}
        >
          <h2 style={{ marginTop: 0, fontSize: 20 }}>
            {editingId ? "تعديل الإضافة" : "إضافة جديدة"}
          </h2>

          <form onSubmit={saveAddon}>
            <label style={{ display: "block", fontWeight: 800, marginBottom: 7 }}>
              اسم الإضافة
            </label>

            <input
              style={inputStyle}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="مثلاً: جبنة إضافية"
              maxLength={120}
              required
            />

            <label
              style={{
                display: "block",
                fontWeight: 800,
                margin: "15px 0 7px",
              }}
            >
              سعر الإضافة بالدينار العراقي
            </label>

            <input
              style={inputStyle}
              type="number"
              min="0"
              step="1"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              placeholder="مثلاً: 500"
              required
            />

            <div style={{ marginTop: 20 }}>
              <label
                htmlFor="addon-image"
                style={{
                  display: "block",
                  fontWeight: 800,
                  marginBottom: 9,
                }}
              >
                صورة الإضافة (اختياري)
              </label>

              {imagePreview && (
                <div style={{ marginBottom: 12 }}>
                  <img
                    src={imagePreview}
                    alt="معاينة صورة الإضافة"
                    style={{
                      width: 150,
                      height: 120,
                      objectFit: "cover",
                      borderRadius: 12,
                      border: "1px solid #ddd",
                      display: "block",
                    }}
                  />
                </div>
              )}

              <input
                id="addon-image"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageChange}
                style={{
                  ...inputStyle,
                  padding: 9,
                }}
              />

              <p style={{ color: "#888", fontSize: 12, marginTop: 7 }}>
                JPG أو PNG أو WEBP، بحد أقصى 5 ميغابايت.
              </p>

              {imagePreview && (
                <button
                  type="button"
                  onClick={handleRemoveImage}
                  style={{
                    ...buttonStyle,
                    background: "#ffe5e5",
                    color: "#a00000",
                    marginTop: 5,
                  }}
                >
                  حذف الصورة
                </button>
              )}
            </div>

            <div style={{ marginTop: 22 }}>
              <h3 style={{ fontSize: 17, marginBottom: 5 }}>
                اختر الوجبات التي تحتوي على هذه الإضافة
              </h3>

              <p style={{ color: "#888", fontSize: 13, marginTop: 0 }}>
                يمكنك اختيار وجبة واحدة أو عدة وجبات.
              </p>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill,minmax(190px,1fr))",
                  gap: 9,
                  marginTop: 12,
                }}
              >
                {products.map((product) => {
                  const checked = selectedProducts.includes(product.id);

                  return (
                    <label
                      key={product.id}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 9,
                        padding: 12,
                        borderRadius: 10,
                        border: checked
                          ? "1px solid #d85b20"
                          : "1px solid #e5e5e5",
                        background: checked ? "#fff4ed" : "#fff",
                        cursor: "pointer",
                        fontWeight: 700,
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleProduct(product.id)}
                      />
                      {product.name}
                    </label>
                  );
                })}
              </div>

              {products.length === 0 && (
                <p style={{ color: "#888" }}>
                  لا توجد وجبات في قاعدة البيانات.
                </p>
              )}
            </div>

            <div
              style={{
                display: "flex",
                gap: 10,
                marginTop: 22,
                flexWrap: "wrap",
              }}
            >
              <button
                type="submit"
                disabled={busy}
                style={{
                  ...buttonStyle,
                  background: "#c91525",
                  color: "#fff",
                  flex: 1,
                  minWidth: 150,
                  opacity: busy ? 0.6 : 1,
                }}
              >
                {busy
                  ? "جاري الحفظ..."
                  : editingId
                    ? "حفظ التعديلات"
                    : "إضافة الإضافة"}
              </button>

              {editingId && (
                <button
                  type="button"
                  onClick={resetForm}
                  style={{
                    ...buttonStyle,
                    background: "#eee",
                    color: "#333",
                  }}
                >
                  إلغاء التعديل
                </button>
              )}
            </div>
          </form>
        </section>

        <section>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 12,
              flexWrap: "wrap",
              marginBottom: 12,
            }}
          >
            <h2 style={{ margin: 0, fontSize: 21 }}>
              الإضافات المسجلة ({addons.length})
            </h2>

            <input
              style={{ ...inputStyle, maxWidth: 230 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ابحث عن إضافة..."
            />
          </div>

          {filteredAddons.length === 0 ? (
            <div
              style={{
                background: "#fff",
                padding: 25,
                borderRadius: 14,
                textAlign: "center",
                color: "#888",
              }}
            >
              لا توجد إضافات مسجلة حتى الآن.
            </div>
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              {filteredAddons.map((addon) => {
                const linkedProducts = assignments
                  .filter((item) => item.addon_id === addon.id)
                  .map((item) =>
                    products.find((product) => product.id === item.product_id)
                  )
                  .filter((product): product is Product => Boolean(product));

                return (
                  <article
                    key={addon.id}
                    style={{
                      background: "#fff",
                      border: "1px solid #eee",
                      borderRadius: 14,
                      padding: 16,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 12,
                        flexWrap: "wrap",
                      }}
                    >
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 13,
                        }}
                      >
                        {addon.image_url ? (
                          <img
                            src={addon.image_url}
                            alt={addon.name}
                            style={{
                              width: 85,
                              height: 85,
                              objectFit: "cover",
                              borderRadius: 12,
                              border: "1px solid #eee",
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 85,
                              height: 85,
                              borderRadius: 12,
                              background: "#f3f3f3",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "#999",
                              fontSize: 12,
                            }}
                          >
                            بدون صورة
                          </div>
                        )}

                        <div>
                          <h3 style={{ margin: "0 0 5px", fontSize: 18 }}>
                            {addon.name}
                          </h3>

                          <strong style={{ color: "#c91525" }}>
                            {money(Number(addon.price))}
                          </strong>

                          <div
                            style={{
                              marginTop: 8,
                              fontSize: 13,
                              color: "#777",
                            }}
                          >
                            {addon.is_active ? "مفعّلة" : "متوقفة"}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          gap: 7,
                          flexWrap: "wrap",
                          alignItems: "center",
                        }}
                      >
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => editAddon(addon)}
                          style={{
                            ...buttonStyle,
                            background: "#eee",
                          }}
                        >
                          تعديل
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => toggleActive(addon)}
                          style={{
                            ...buttonStyle,
                            background: addon.is_active ? "#fff0d8" : "#e4f7e8",
                            color: "#333",
                          }}
                        >
                          {addon.is_active ? "إيقاف" : "تفعيل"}
                        </button>

                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => deleteAddon(addon)}
                          style={{
                            ...buttonStyle,
                            background: "#ffe5e5",
                            color: "#a00000",
                          }}
                        >
                          حذف
                        </button>
                      </div>
                    </div>

                    <div
                      style={{
                        borderTop: "1px solid #eee",
                        marginTop: 14,
                        paddingTop: 12,
                      }}
                    >
                      <strong style={{ fontSize: 13 }}>
                        الوجبات المرتبطة:
                      </strong>

                      <div
                        style={{
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 7,
                          marginTop: 8,
                        }}
                      >
                        {linkedProducts.length ? (
                          linkedProducts.map((product) => (
                            <span
                              key={product.id}
                              style={{
                                background: "#f3f3f3",
                                padding: "5px 10px",
                                borderRadius: 20,
                                fontSize: 12,
                              }}
                            >
                              {product.name}
                            </span>
                          ))
                        ) : (
                          <span style={{ color: "#999", fontSize: 13 }}>
                            لا توجد وجبات مرتبطة.
                          </span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
