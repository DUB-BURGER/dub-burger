
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { createClient } from "@/lib/supabase/client";

type DiningTable = {
  id: string;
  table_number: number;
  label: string | null;
  is_active: boolean;
  created_at: string;
};

type Category = {
  id: string;
  name: string;
  image_url: string | null;
  sort_order: number;
  is_active: boolean;
};

type Product = {
  id: string;
  category_id: string;
  name: string;
  description: string | null;
  image_url: string | null;
  size_label: string | null;
  price: number;
  prep_time_minutes: number;
  is_available: boolean;
  is_published: boolean;
  sort_order: number;
};

async function sha256(value: string) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

const emptyProduct = {
  category_id: "",
  name: "",
  description: "",
  image_url: "",
  size_label: "",
  price: "",
  prep_time_minutes: "15",
  is_available: true,
  is_published: true,
};

export default function AdminPage() {
  const router = useRouter();
  const supabase = createClient();

  const [tables, setTables] = useState<DiningTable[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [profileName, setProfileName] = useState("الإدارة");

  const [section, setSection] = useState<
    "tables" | "add-table" | "categories" | "products"
  >("tables");

  const [menuOpen, setMenuOpen] = useState(false);

  const [newLabel, setNewLabel] = useState("");
  const [newNumber, setNewNumber] = useState("");
  const [qr, setQr] = useState<{ number: number; url: string } | null>(null);

  const [categoryName, setCategoryName] = useState("");
  const [categoryImage, setCategoryImage] = useState("");
  const [categoryImageFile, setCategoryImageFile] = useState<File | null>(null);
  const [editingCategory, setEditingCategory] = useState<string | null>(null);

  const [productForm, setProductForm] = useState(emptyProduct);
  const [productImageFile, setProductImageFile] = useState<File | null>(null);
  const [editingProduct, setEditingProduct] = useState<string | null>(null);

  function notifyError(text: string) {
    setError(text);
    setMessage("");
  }

  function notifySuccess(text: string) {
    setMessage(text);
    setError("");
  }

  async function load() {
    setLoading(true);
    setError("");

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      router.replace("/login");
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name,role,is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (!profile || profile.role !== "manager" || !profile.is_active) {
      await supabase.auth.signOut();
      router.replace("/login");
      return;
    }

    setProfileName(profile.full_name || "الإدارة");

    const [tableResult, categoryResult, productResult] =
      await Promise.all([
        supabase
          .from("dining_tables")
          .select("id,table_number,label,is_active,created_at")
          .order("table_number"),

        supabase
          .from("categories")
          .select("id,name,image_url,sort_order,is_active")
          .order("sort_order"),

        supabase
          .from("products")
          .select(
            "id,category_id,name,description,image_url,size_label,price,prep_time_minutes,is_available,is_published,sort_order"
          )
          .order("sort_order"),
      ]);

    if (tableResult.error) notifyError("تعذر تحميل الطاولات.");
    else setTables(tableResult.data || []);

    if (categoryResult.error) notifyError("تعذر تحميل الأقسام.");
    else setCategories(categoryResult.data || []);

    if (productResult.error) notifyError("تعذر تحميل الوجبات.");
    else setProducts(productResult.data || []);

    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, []);

  async function addTable(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setMessage("");
    setQr(null);

    const requested = Number(newNumber);
    const number =
      requested > 0
        ? requested
        : Math.max(0, ...tables.map((t) => t.table_number)) + 1;

    if (!Number.isSafeInteger(number) || number < 1) {
      notifyError("رقم الطاولة غير صحيح.");
      setBusy(false);
      return;
    }

    if (tables.some((t) => t.table_number === number)) {
      notifyError("رقم الطاولة مستخدم بالفعل.");
      setBusy(false);
      return;
    }

    const token = crypto.randomUUID();
    const tokenHash = await sha256(token);

    const { data, error: insertError } = await supabase
      .from("dining_tables")
      .insert({
        table_number: number,
        label: newLabel.trim() || `طاولة ${number}`,
        qr_token_hash: tokenHash,
        is_active: true,
      })
      .select("id,table_number,label,is_active,created_at")
      .single();

    if (insertError) {
      notifyError("تعذرت إضافة الطاولة. " + insertError.message);
      setBusy(false);
      return;
    }

    const base =
      process.env.NEXT_PUBLIC_SITE_URL || window.location.origin;

    setQr({
      number,
      url: `${base}/?table=${number}&token=${encodeURIComponent(token)}`,
    });

    notifySuccess(`تمت إضافة الطاولة ${number}. احتفظ برمز QR الآن.`);

    setTables((prev) =>
      [...prev, data].sort((a, b) => a.table_number - b.table_number)
    );

    setNewLabel("");
    setNewNumber("");
    setBusy(false);
  }

  async function deactivateTable(table: DiningTable) {
    if (
      !confirm(
        `هل تريد إخفاء الطاولة ${table.table_number}؟ ستبقى الطلبات السابقة محفوظة.`
      )
    )
      return;

    setBusy(true);

    const { error } = await supabase
      .from("dining_tables")
      .update({ is_active: false })
      .eq("id", table.id);

    if (error) notifyError("تعذر إخفاء الطاولة.");
    else {
      notifySuccess("تم إخفاء الطاولة مع الاحتفاظ بسجلها.");
      await load();
    }

    setBusy(false);
  }

  async function uploadMenuImage(
    file: File,
    folder: "categories" | "products"
  ) {
    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      throw new Error("اختر صورة بصيغة JPG أو PNG أو WebP.");
    }

    if (file.size > 5 * 1024 * 1024) {
      throw new Error("حجم الصورة يجب ألا يتجاوز 5 ميغابايت.");
    }

    const extension =
      file.type === "image/png"
        ? "png"
        : file.type === "image/webp"
          ? "webp"
          : "jpg";

    const path = `${folder}/${crypto.randomUUID()}.${extension}`;

    const { error } = await supabase.storage
      .from("menu-images")
      .upload(path, file, {
        cacheControl: "31536000",
        contentType: file.type,
        upsert: false,
      });

    if (error) throw error;

    const { data } = supabase.storage
      .from("menu-images")
      .getPublicUrl(path);

    return data.publicUrl;
  }

  async function saveCategory(e: React.FormEvent) {
    e.preventDefault();

    const name = categoryName.trim();

    if (!name) {
      notifyError("اكتب اسم القسم.");
      return;
    }

    setBusy(true);

    let imageUrl = categoryImage.trim() || null;

    try {
      if (categoryImageFile) {
        imageUrl = await uploadMenuImage(
          categoryImageFile,
          "categories"
        );
      }
    } catch (err) {
      notifyError(
        err instanceof Error ? err.message : "تعذر رفع صورة القسم."
      );
      setBusy(false);
      return;
    }

    const values = {
      name,
      image_url: imageUrl,
    };

    const result = editingCategory
      ? await supabase
          .from("categories")
          .update(values)
          .eq("id", editingCategory)
      : await supabase.from("categories").insert({
          ...values,
          sort_order: categories.length + 1,
          is_active: true,
        });

    if (result.error) {
      notifyError("تعذر حفظ القسم: " + result.error.message);
    } else {
      notifySuccess(
        editingCategory ? "تم تحديث القسم." : "تمت إضافة القسم."
      );
      setCategoryName("");
      setCategoryImage("");
      setCategoryImageFile(null);
      setEditingCategory(null);
      await load();
    }

    setBusy(false);
  }

  function editCategory(category: Category) {
    setCategoryName(category.name);
    setCategoryImage(category.image_url || "");
    setCategoryImageFile(null);
    setEditingCategory(category.id);
    setSection("categories");
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function deleteCategoryImage() {
    if (!editingCategory || !categoryImage || busy) return;

    if (!confirm("هل تريد حذف صورة هذا القسم؟")) return;

    setBusy(true);
    setError("");
    setMessage("");

    const { error } = await supabase
      .from("categories")
      .update({ image_url: null })
      .eq("id", editingCategory);

    if (error) {
      notifyError("تعذر حذف صورة القسم: " + error.message);
    } else {
      setCategoryImage("");
      setCategoryImageFile(null);

      setCategories((prev) =>
        prev.map((category) =>
          category.id === editingCategory
            ? { ...category, image_url: null }
            : category
        )
      );

      notifySuccess("تم حذف صورة القسم.");
    }

    setBusy(false);
  }

  // حذف القسم مع منع حذفه إذا كان يحتوي على وجبات
  async function deleteCategory(category: Category) {
    if (busy) return;

    if (
      !confirm(
        `هل تريد حذف قسم "${category.name}"؟ لا يمكن التراجع عن هذا الإجراء.`
      )
    ) {
      return;
    }

    setBusy(true);
    setError("");
    setMessage("");

    const { count, error: countError } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("category_id", category.id);

    if (countError) {
      notifyError("تعذر التحقق من وجبات القسم.");
      setBusy(false);
      return;
    }

    if ((count || 0) > 0) {
      notifyError(
        `لا يمكن حذف هذا القسم لأنه يحتوي على ${count} وجبة. انقل الوجبات إلى قسم آخر أولاً.`
      );
      setBusy(false);
      return;
    }

    const { error: deleteError } = await supabase
      .from("categories")
      .delete()
      .eq("id", category.id);

    if (deleteError) {
      notifyError("تعذر حذف القسم: " + deleteError.message);
    } else {
      setCategories((prev) =>
        prev.filter((item) => item.id !== category.id)
      );

      if (editingCategory === category.id) {
        setEditingCategory(null);
        setCategoryName("");
        setCategoryImage("");
        setCategoryImageFile(null);
      }

      notifySuccess("تم حذف القسم بنجاح.");
    }

    setBusy(false);
  }

  async function toggleCategory(category: Category) {
    const next = !category.is_active;

    if (
      !confirm(
        next
          ? "هل تريد تفعيل هذا القسم؟"
          : "هل تريد إخفاء هذا القسم من قائمة الزبائن؟"
      )
    )
      return;

    setBusy(true);

    const { error } = await supabase
      .from("categories")
      .update({ is_active: next })
      .eq("id", category.id);

    if (error) notifyError("تعذر تحديث القسم.");
    else {
      notifySuccess("تم تحديث حالة القسم.");
      await load();
    }

    setBusy(false);
  }

  function updateProductField(
    field: keyof typeof emptyProduct,
    value: string | boolean
  ) {
    setProductForm((prev) => ({ ...prev, [field]: value }));
  }

  function editProduct(product: Product) {
    setProductForm({
      category_id: product.category_id,
      name: product.name,
      description: product.description || "",
      image_url: product.image_url || "",
      size_label: product.size_label || "",
      price: String(product.price),
      prep_time_minutes: String(product.prep_time_minutes),
      is_available: product.is_available,
      is_published: product.is_published,
    });

    setProductImageFile(null);
    setEditingProduct(product.id);
    setSection("products");
    setMenuOpen(false);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetProductForm() {
    setProductForm(emptyProduct);
    setProductImageFile(null);
    setEditingProduct(null);
  }

  async function saveProduct(e: React.FormEvent) {
    e.preventDefault();

    const price = Number(productForm.price);
    const prepTime = Number(productForm.prep_time_minutes);

    if (!productForm.category_id) {
      notifyError("اختر القسم الذي تنتمي إليه الوجبة.");
      return;
    }

    if (!productForm.name.trim()) {
      notifyError("اكتب اسم الوجبة.");
      return;
    }

    if (!Number.isFinite(price) || price <= 0) {
      notifyError("أدخل سعراً صحيحاً.");
      return;
    }

    if (!Number.isInteger(prepTime) || prepTime < 0) {
      notifyError("أدخل مدة تحضير صحيحة.");
      return;
    }

    setBusy(true);

    let imageUrl = productForm.image_url.trim() || null;

    try {
      if (productImageFile) {
        imageUrl = await uploadMenuImage(
          productImageFile,
          "products"
        );
      }
    } catch (err) {
      notifyError(
        err instanceof Error ? err.message : "تعذر رفع صورة الوجبة."
      );
      setBusy(false);
      return;
    }

    const values = {
      category_id: productForm.category_id,
      name: productForm.name.trim(),
      description: productForm.description.trim() || null,
      image_url: imageUrl,
      size_label: productForm.size_label.trim() || null,
      price,
      prep_time_minutes: prepTime,
      is_available: productForm.is_available,
      is_published: productForm.is_published,
    };

    const result = editingProduct
      ? await supabase
          .from("products")
          .update(values)
          .eq("id", editingProduct)
      : await supabase.from("products").insert({
          ...values,
          sort_order: products.length + 1,
        });

    if (result.error) {
      notifyError("تعذر حفظ الوجبة: " + result.error.message);
    } else {
      notifySuccess(
        editingProduct ? "تم تحديث الوجبة." : "تمت إضافة الوجبة."
      );
      resetProductForm();
      await load();
    }

    setBusy(false);
  }

  async function toggleProduct(
    product: Product,
    field: "is_available" | "is_published"
  ) {
    setBusy(true);

    const { error } = await supabase
      .from("products")
      .update({ [field]: !product[field] })
      .eq("id", product.id);

    if (error) notifyError("تعذر تحديث الوجبة.");
    else {
      notifySuccess("تم تحديث حالة الوجبة.");
      await load();
    }

    setBusy(false);
  }

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const activeCategories = categories.filter((c) => c.is_active);

  return (
    <>
      <header
        className="site-header"
        dir="rtl"
        style={{ position: "relative" }}
      >
        <button
          type="button"
          className="header-link"
          aria-label="فتح القائمة"
          aria-expanded={menuOpen}
          onClick={() => setMenuOpen((open) => !open)}
          style={{
            fontSize: 25,
            minWidth: 44,
            padding: "4px 12px",
            marginLeft: "auto",
            zIndex: 1,
          }}
        >
          ☰
        </button>

        <div
          className="brand"
          style={{
            position: "absolute",
            left: "50%",
            transform: "translateX(-50%)",
            whiteSpace: "nowrap",
          }}
        >
          DUB BURGER
        </div>

        <div className="topline" style={{ marginRight: "auto" }}>
          <span>{profileName}</span>
          <button className="header-link" onClick={signOut}>
            تسجيل الخروج
          </button>
        </div>
      </header>

      <main className="container">
        <div className="admin-shell">
          {menuOpen && (
            <div
              onClick={() => setMenuOpen(false)}
              style={{
                position: "fixed",
                inset: 0,
                zIndex: 1000,
                background: "rgba(0,0,0,.55)",
              }}
            />
          )}

          {menuOpen && (
            <aside
              className="sidebar"
              style={{
                position: "fixed",
                top: 0,
                right: 0,
                bottom: 0,
                zIndex: 1001,
                width: "min(82vw, 320px)",
                padding: 24,
                background: "#fff",
                boxShadow: "-8px 0 30px rgba(0,0,0,.2)",
                display: "flex",
                flexDirection: "column",
                gap: 18,
                overflowY: "auto",
              }}
            >
              <div className="topline">
                <b>لوحة الإدارة</b>

                <button
                  type="button"
                  className="header-link"
                  onClick={() => setMenuOpen(false)}
                  aria-label="إغلاق القائمة"
                  style={{ fontSize: 24 }}
                >
                  ×
                </button>
              </div>

              <button
                className="header-link"
                onClick={() => {
                  setSection("tables");
                  setMenuOpen(false);
                }}
              >
                إدارة الطاولات
              </button>

              <button
                className="header-link"
                onClick={() => {
                  setSection("add-table");
                  setMenuOpen(false);
                  setQr(null);
                }}
              >
                ＋ إضافة طاولة
              </button>

              <button
                className="header-link"
                onClick={() => {
                  setSection("categories");
                  setMenuOpen(false);
                }}
              >
                إدارة الأقسام
              </button>

              <button
                className="header-link"
                onClick={() => {
                  setSection("products");
                  setMenuOpen(false);
                }}
              >
                إدارة الوجبات
              </button>
            </aside>
          )}

          <section>
            {error && <div className="notice error">{error}</div>}
            {message && <div className="notice success">{message}</div>}

            {loading ? (
              <p>جاري تحميل البيانات...</p>
            ) : (
              <>
                {section === "tables" && (
                  <>
                    <h2 className="section-title">كل الطاولات</h2>

                    <div className="table-grid">
                      {tables.map((table) => (
                        <article className="table-card" key={table.id}>
                          <div className="topline">
                            <b>طاولة {table.table_number}</b>
                            <span className="muted">
                              {table.is_active ? "نشطة" : "مخفية"}
                            </span>
                          </div>

                          <p className="muted">
                            {table.label || "بدون اسم"}
                          </p>

                          {table.is_active && (
                            <button
                              className="small-btn danger"
                              disabled={busy}
                              onClick={() => void deactivateTable(table)}
                            >
                              إخفاء الطاولة
                            </button>
                          )}
                        </article>
                      ))}

                      {tables.length === 0 && (
                        <p className="muted">لا توجد طاولات بعد.</p>
                      )}
                    </div>
                  </>
                )}

                {section === "add-table" && (
                  <>
                    <h1>إضافة طاولة جديدة</h1>

                    <div className="panel" style={{ margin: "18px 0" }}>
                      <form onSubmit={addTable}>
                        <label className="label">
                          رقم الطاولة (اتركه فارغاً للترقيم التلقائي)
                        </label>

                        <input
                          className="field"
                          type="number"
                          min="1"
                          value={newNumber}
                          onChange={(e) => setNewNumber(e.target.value)}
                          placeholder="مثلاً 12"
                        />

                        <label className="label">اسم اختياري</label>

                        <input
                          className="field"
                          value={newLabel}
                          onChange={(e) => setNewLabel(e.target.value)}
                          placeholder="مثلاً طاولة الحديقة"
                        />

                        <button className="btn" disabled={busy}>
                          {busy
                            ? "يرجى الانتظار..."
                            : "＋ إضافة الطاولة وإنشاء QR"}
                        </button>
                      </form>
                    </div>

                    {qr && (
                      <div
                        className="panel"
                        style={{
                          marginBottom: 18,
                          textAlign: "center",
                        }}
                      >
                        <h3>رمز QR للطاولة {qr.number}</h3>

                        <QRCodeSVG
                          value={qr.url}
                          size={220}
                          level="H"
                          includeMargin
                        />

                        <p className="muted">
                          احتفظ بهذا الرمز واطبعه لوضعه على الطاولة.
                        </p>

                        <button
                          className="btn btn-yellow"
                          onClick={() => window.print()}
                        >
                          طباعة رمز QR
                        </button>
                      </div>
                    )}
                  </>
                )}

                {section === "categories" && (
                  <>
                    <h1>إدارة أقسام الطعام</h1>

                    <p className="muted">
                      أضف أقسام القائمة مثل البرغر والبطاطا والمشروبات.
                    </p>

                    <div className="panel" style={{ margin: "18px 0" }}>
                      <h2>
                        {editingCategory ? "تعديل القسم" : "إضافة قسم جديد"}
                      </h2>

                      <form onSubmit={saveCategory}>
                        <label className="label">اسم القسم</label>

                        <input
                          className="field"
                          value={categoryName}
                          onChange={(e) => setCategoryName(e.target.value)}
                          placeholder="مثلاً: البرغر"
                          maxLength={100}
                          required
                        />

                        {categoryImage && !categoryImageFile && (
                          <>
                            <img
                              src={categoryImage}
                              alt="صورة القسم الحالية"
                              className="product-image"
                              style={{ maxWidth: 180, marginTop: 10 }}
                            />

                            {editingCategory && (
                              <button
                                type="button"
                                className="small-btn danger"
                                disabled={busy}
                                onClick={deleteCategoryImage}
                                style={{ display: "block", marginTop: 10 }}
                              >
                                حذف الصورة
                              </button>
                            )}
                          </>
                        )}

                        <label className="label">
                          تحميل صورة القسم من الجهاز (اختياري)
                        </label>

                        <input
                          className="field"
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) =>
                            setCategoryImageFile(e.target.files?.[0] || null)
                          }
                        />

                        {categoryImageFile && (
                          <p className="muted">
                            الصورة المختارة: {categoryImageFile.name}
                          </p>
                        )}

                        <button className="btn" disabled={busy}>
                          {busy
                            ? "يرجى الانتظار..."
                            : editingCategory
                              ? "حفظ التعديلات"
                              : "＋ إضافة القسم"}
                        </button>

                        {editingCategory && (
                          <button
                            type="button"
                            className="small-btn"
                            style={{ marginRight: 8 }}
                            onClick={() => {
                              setEditingCategory(null);
                              setCategoryName("");
                              setCategoryImage("");
                              setCategoryImageFile(null);
                            }}
                          >
                            إلغاء التعديل
                          </button>
                        )}
                      </form>
                    </div>

                    <h2 className="section-title">الأقسام الحالية</h2>

                    <div className="table-grid">
                      {categories.map((category) => (
                        <article className="table-card" key={category.id}>
                          {category.image_url && (
                            <img
                              src={category.image_url}
                              alt={category.name}
                              className="product-image"
                            />
                          )}

                          <h3>{category.name}</h3>

                          <p className="muted">
                            {category.is_active ? "نشط" : "مخفي"}
                          </p>

                          <div className="table-actions">
                            <button
                              className="small-btn"
                              onClick={() => editCategory(category)}
                            >
                              تعديل
                            </button>

                            <button
                              className="small-btn danger"
                              disabled={busy}
                              onClick={() => void toggleCategory(category)}
                            >
                              {category.is_active ? "إخفاء" : "تفعيل"}
                            </button>

                            <button
                              className="small-btn danger"
                              disabled={busy}
                              onClick={() => void deleteCategory(category)}
                            >
                              حذف القسم
                            </button>
                          </div>
                        </article>
                      ))}

                      {categories.length === 0 && (
                        <p className="muted">
                          لا توجد أقسام بعد. أضف أول قسم من الأعلى.
                        </p>
                      )}
                    </div>
                  </>
                )}

                {section === "products" && (
                  <>
                    <h1>إدارة الوجبات</h1>

                    <p className="muted">
                      أضف الوجبات وحدد أسعارها وصورها ومدة تحضيرها.
                    </p>

                    <div className="panel" style={{ margin: "18px 0" }}>
                      <h2>
                        {editingProduct ? "تعديل الوجبة" : "إضافة وجبة جديدة"}
                      </h2>

                      {activeCategories.length === 0 ? (
                        <div className="notice">
                          يجب إضافة قسم نشط أولاً قبل إضافة الوجبات.

                          <button
                            className="btn"
                            style={{ display: "block", marginTop: 12 }}
                            onClick={() => setSection("categories")}
                          >
                            الانتقال إلى إدارة الأقسام
                          </button>
                        </div>
                      ) : (
                        <form onSubmit={saveProduct}>
                          <label className="label">القسم</label>

                          <select
                            className="field"
                            value={productForm.category_id}
                            onChange={(e) =>
                              updateProductField("category_id", e.target.value)
                            }
                            required
                          >
                            <option value="">اختر القسم</option>

                            {activeCategories.map((category) => (
                              <option key={category.id} value={category.id}>
                                {category.name}
                              </option>
                            ))}
                          </select>

                          <label className="label">اسم الوجبة</label>

                          <input
                            className="field"
                            value={productForm.name}
                            onChange={(e) =>
                              updateProductField("name", e.target.value)
                            }
                            placeholder="مثلاً: دوب برغر"
                            maxLength={150}
                            required
                          />

                          <label className="label">وصف الوجبة</label>

                          <textarea
                            className="field"
                            rows={3}
                            value={productForm.description}
                            onChange={(e) =>
                              updateProductField("description", e.target.value)
                            }
                            placeholder="اكتب مكونات الوجبة..."
                          />

                          {productForm.image_url && !productImageFile && (
                            <img
                              src={productForm.image_url}
                              alt="صورة الوجبة الحالية"
                              className="product-image"
                              style={{ maxWidth: 180, marginTop: 10 }}
                            />
                          )}

                          <label className="label">
                            تحميل صورة الوجبة من الجهاز (اختياري)
                          </label>

                          <input
                            className="field"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={(e) =>
                              setProductImageFile(e.target.files?.[0] || null)
                            }
                          />

                          {productImageFile && (
                            <p className="muted">
                              الصورة المختارة: {productImageFile.name}
                            </p>
                          )}

                          <label className="label">الحجم (اختياري)</label>

                          <input
                            className="field"
                            value={productForm.size_label}
                            onChange={(e) =>
                              updateProductField("size_label", e.target.value)
                            }
                            placeholder="مثلاً: عادي أو كبير"
                          />

                          <label className="label">
                            السعر بالدينار العراقي
                          </label>

                          <input
                            className="field"
                            type="number"
                            min="1"
                            step="1"
                            value={productForm.price}
                            onChange={(e) =>
                              updateProductField("price", e.target.value)
                            }
                            placeholder="مثلاً: 7500"
                            required
                          />

                          <label className="label">
                            مدة التحضير بالدقائق
                          </label>

                          <input
                            className="field"
                            type="number"
                            min="0"
                            step="1"
                            value={productForm.prep_time_minutes}
                            onChange={(e) =>
                              updateProductField(
                                "prep_time_minutes",
                                e.target.value
                              )
                            }
                            required
                          />

                          <label className="label">
                            <input
                              type="checkbox"
                              checked={productForm.is_available}
                              onChange={(e) =>
                                updateProductField(
                                  "is_available",
                                  e.target.checked
                                )
                              }
                            />{" "}
                            الوجبة متوفرة للطلب
                          </label>

                          <label className="label">
                            <input
                              type="checkbox"
                              checked={productForm.is_published}
                              onChange={(e) =>
                                updateProductField(
                                  "is_published",
                                  e.target.checked
                                )
                              }
                            />{" "}
                            نشر الوجبة في قائمة الزبائن
                          </label>

                          <div style={{ marginTop: 18 }}>
                            <button className="btn" disabled={busy}>
                              {busy
                                ? "يرجى الانتظار..."
                                : editingProduct
                                  ? "حفظ تعديلات الوجبة"
                                  : "＋ إضافة الوجبة"}
                            </button>

                            {editingProduct && (
                              <button
                                type="button"
                                className="small-btn"
                                style={{ marginRight: 8 }}
                                onClick={resetProductForm}
                              >
                                إلغاء التعديل
                              </button>
                            )}
                          </div>
                        </form>
                      )}
                    </div>

                    <h2 className="section-title">الوجبات الحالية</h2>

                    <div className="product-grid">
                      {products.map((product) => {
                        const category = categories.find(
                          (c) => c.id === product.category_id
                        );

                        return (
                          <article
                            className="product-card"
                            key={product.id}
                          >
                            {product.image_url ? (
                              <img
                                src={product.image_url}
                                alt={product.name}
                                className="product-image"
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

                            <p className="muted">
                              {category?.name || "قسم غير معروف"}
                            </p>

                            {product.description && (
                              <p className="muted">
                                {product.description}
                              </p>
                            )}

                            {product.size_label && (
                              <p>{product.size_label}</p>
                            )}

                            <p className="price">
                              {Number(product.price).toLocaleString("ar-IQ")} د.ع
                            </p>

                            <p className="muted">
                              مدة التحضير: {product.prep_time_minutes} دقيقة
                            </p>

                            <p className="muted">
                              {product.is_available
                                ? "متوفرة"
                                : "غير متوفرة"}{" "}
                              |{" "}
                              {product.is_published ? "منشورة" : "غير منشورة"}
                            </p>

                            <div className="table-actions">
                              <button
                                className="small-btn"
                                onClick={() => editProduct(product)}
                              >
                                تعديل
                              </button>

                              <button
                                className="small-btn"
                                disabled={busy}
                                onClick={() =>
                                  void toggleProduct(product, "is_available")
                                }
                              >
                                {product.is_available
                                  ? "إيقاف التوفر"
                                  : "إتاحة"}
                              </button>

                              <button
                                className="small-btn danger"
                                disabled={busy}
                                onClick={() =>
                                  void toggleProduct(product, "is_published")
                                }
                              >
                                {product.is_published
                                  ? "إلغاء النشر"
                                  : "نشر"}
                              </button>
                            </div>
                          </article>
                        );
                      })}

                      {products.length === 0 && (
                        <p className="muted">
                          لا توجد وجبات بعد. أضف أول وجبة من الأعلى.
                        </p>
                      )}
                    </div>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      </main>
    </>
  );
}
