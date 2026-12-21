import React, { useCallback, useEffect, useState } from 'react';
import {
  Plus,
  Trash2,
  Upload,
  Eye,
  EyeOff,
  Loader2,
  Edit3,
  Box,
  Image as ImageIcon,
  Star,
} from 'lucide-react';
import type { AdminStoreStats, StoreCategoryId, StoreProduct, StoreRarity, WebUser } from '../types';
import { RARITY_STYLE, storeApi } from '../storeApi';

interface AdminStoreTabProps {
  currentUser: WebUser;
  apiToken: string | null;
}

const CATEGORY_OPTIONS: Array<{ id: Exclude<StoreCategoryId, 'all'>; label: string }> = [
  { id: 'skins', label: 'Skins (اسکین)' },
  { id: 'capes', label: 'Capes (شنل)' },
  { id: 'glasses', label: '3D Glasses (عینک)' },
  { id: 'hats', label: 'Hats (کلاه و تاج)' },
  { id: 'back', label: 'Back Accessories (پشت)' },
  { id: 'wings', label: 'Wings (بال)' },
  { id: 'accessories', label: '3D Accessories (سه‌بعدی)' },
  { id: 'other', label: 'Other Cosmetics (سایر)' },
];

const RARITY_OPTIONS: StoreRarity[] = ['COMMON', 'RARE', 'EPIC', 'LEGENDARY', 'MYTHIC'];
const ATTACHMENT_OPTIONS: Array<StoreProduct['attachment']> = [
  'head',
  'face',
  'body',
  'back',
  'rightShoulder',
  'leftShoulder',
  'world',
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('خطا در خواندن فایل.'));
    reader.readAsDataURL(file);
  });
}

export function AdminStoreTab({ currentUser, apiToken }: AdminStoreTabProps) {
  const [products, setProducts] = useState<StoreProduct[]>([]);
  const [stats, setStats] = useState<AdminStoreStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<'image' | 'model' | null>(null);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Form state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<Exclude<StoreCategoryId, 'all'>>('hats');
  const [rarity, setRarity] = useState<StoreRarity>('EPIC');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [modelUrl, setModelUrl] = useState('');
  const [modelFormat, setModelFormat] = useState<StoreProduct['modelFormat']>('procedural');
  const [geometryKey, setGeometryKey] = useState('other_crystal');
  const [attachment, setAttachment] = useState<StoreProduct['attachment']>('head');
  const [primaryColor, setPrimaryColor] = useState('#7C3AED');
  const [secondaryColor, setSecondaryColor] = useState('#1E1B2E');
  const [accentColor, setAccentColor] = useState('#E879F9');
  const [animated, setAnimated] = useState(false);
  const [featured, setFeatured] = useState(false);
  const [enabled, setEnabled] = useState(true);

  const loadAll = useCallback(async () => {
    setLoading(true);
    const [prodRes, statRes] = await Promise.all([
      storeApi.adminGetProducts(currentUser, apiToken),
      storeApi.adminGetStats(currentUser, apiToken),
    ]);
    if (prodRes.ok && Array.isArray(prodRes.data)) setProducts(prodRes.data);
    else if (!prodRes.ok) setMsg({ type: 'err', text: prodRes.error || 'خطا در بارگذاری محصولات.' });
    if (statRes.ok && statRes.data) setStats(statRes.data);
    setLoading(false);
  }, [currentUser, apiToken]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const resetForm = () => {
    setEditingId(null);
    setName('');
    setCategory('hats');
    setRarity('EPIC');
    setDescription('');
    setImageUrl('');
    setModelUrl('');
    setModelFormat('procedural');
    setGeometryKey('other_crystal');
    setAttachment('head');
    setPrimaryColor('#7C3AED');
    setSecondaryColor('#1E1B2E');
    setAccentColor('#E879F9');
    setAnimated(false);
    setFeatured(false);
    setEnabled(true);
  };

  const handleEditStart = (p: StoreProduct) => {
    setMsg(null);
    setEditingId(p.id);
    setName(p.name);
    setCategory(p.category);
    setRarity(p.rarity);
    setDescription(p.description);
    setImageUrl(p.imageUrl);
    setModelUrl(p.modelUrl);
    setModelFormat(p.modelFormat);
    setGeometryKey(p.geometryKey);
    setAttachment(p.attachment);
    setPrimaryColor(p.primaryColor);
    setSecondaryColor(p.secondaryColor);
    setAccentColor(p.accentColor);
    setAnimated(p.animated);
    setFeatured(p.featured);
    setEnabled(p.enabled);
  };

  const handleAssetUpload = async (file: File | undefined, kind: 'image' | 'model') => {
    if (!file) return;
    setMsg(null);
    setUploading(kind);
    try {
      const dataBase64 = await fileToBase64(file);
      const res = await storeApi.adminUploadAsset(
        { fileName: file.name, contentType: file.type, dataBase64 },
        currentUser,
        apiToken
      );
      if (res.ok && res.data?.url) {
        if (kind === 'image') {
          setImageUrl(res.data.url);
        } else {
          setModelUrl(res.data.url);
          setModelFormat(res.data.format === 'gltf' ? 'gltf' : 'glb');
          setGeometryKey('custom_glb');
        }
        setMsg({ type: 'ok', text: `فایل ${file.name} با موفقیت آپلود و اعتبارسنجی شد.` });
      } else {
        setMsg({ type: 'err', text: res.error || 'آپلود فایل ناموفق بود.' });
      }
    } catch (err) {
      setMsg({ type: 'err', text: err instanceof Error ? err.message : 'خطا در آپلود فایل.' });
    } finally {
      setUploading(null);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsg(null);
    setBusy(true);
    try {
      const payload: Partial<StoreProduct> = {
        name: name.trim(),
        category,
        rarity,
        description: description.trim(),
        imageUrl: imageUrl.trim(),
        modelUrl: modelUrl.trim(),
        modelFormat,
        geometryKey: geometryKey.trim() || (modelUrl ? 'custom_glb' : 'other_crystal'),
        attachment,
        primaryColor,
        secondaryColor,
        accentColor,
        animated,
        featured,
        enabled,
      };
      const res = editingId
        ? await storeApi.adminUpdateProduct(editingId, payload, currentUser, apiToken)
        : await storeApi.adminCreateProduct(payload, currentUser, apiToken);
      if (res.ok) {
        setMsg({ type: 'ok', text: editingId ? 'محصول با موفقیت ویرایش شد.' : 'محصول رایگان جدید به فروشگاه اضافه شد.' });
        resetForm();
        await loadAll();
      } else {
        setMsg({ type: 'err', text: res.error || 'ذخیره محصول ناموفق بود.' });
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEnabled = async (p: StoreProduct) => {
    setBusy(true);
    const res = await storeApi.adminToggleProductStatus(p.id, !p.enabled, currentUser, apiToken);
    if (res.ok) {
      await loadAll();
      setMsg({ type: 'ok', text: !p.enabled ? 'محصول فعال شد.' : 'محصول غیرفعال شد.' });
    } else {
      setMsg({ type: 'err', text: res.error || 'تغییر وضعیت ناموفق بود.' });
    }
    setBusy(false);
  };

  const handleDelete = async (id: string) => {
    setBusy(true);
    const res = await storeApi.adminDeleteProduct(id, currentUser, apiToken);
    if (res.ok) {
      if (editingId === id) resetForm();
      await loadAll();
      setMsg({ type: 'ok', text: 'محصول حذف شد.' });
    } else {
      setMsg({ type: 'err', text: res.error || 'حذف محصول ناموفق بود.' });
    }
    setBusy(false);
  };

  const inputClass =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500';

  return (
    <div className="space-y-6">
      {/* Stats Strip */}
      {stats && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: 'کل محصولات', value: stats.totalProducts },
            { label: 'محصولات فعال', value: stats.enabledProducts },
            { label: 'کل دریافت‌ها (Claims)', value: stats.totalClaims },
            { label: 'حساب‌های Minecraft متصل', value: stats.linkedAccounts },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-white/[0.08] bg-[#111119] p-4 space-y-1"
            >
              <div className="text-[11px] text-slate-400">{stat.label}</div>
              <div className="text-2xl font-bold text-white font-mono tabular-nums">{stat.value}</div>
            </div>
          ))}
        </div>
      )}

      {msg && (
        <div
          className={`rounded-xl px-4 py-3 text-xs ${
            msg.type === 'ok'
              ? 'bg-emerald-500/10 border border-emerald-500/30 text-emerald-200'
              : 'bg-red-500/10 border border-red-500/30 text-red-200'
          }`}
        >
          {msg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Create / Edit Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4 h-fit"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-white">
              {editingId ? 'ویرایش محصول فروشگاه' : 'افزودن محصول جدید ($0 رایگان)'}
            </h2>
            {editingId && (
              <button type="button" onClick={resetForm} className="text-xs text-slate-400 hover:text-white cursor-pointer">
                انصراف
              </button>
            )}
          </div>

          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="نام محصول (مثلاً Void Dragon Crown)"
            dir="ltr"
            required
            className={inputClass}
          />

          <div className="grid grid-cols-2 gap-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as Exclude<StoreCategoryId, 'all'>)}
              className={inputClass}
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c.id} value={c.id} className="bg-[#0B0B11]">
                  {c.label}
                </option>
              ))}
            </select>

            <select
              value={rarity}
              onChange={(e) => setRarity(e.target.value as StoreRarity)}
              className={inputClass}
            >
              {RARITY_OPTIONS.map((r) => (
                <option key={r} value={r} className="bg-[#0B0B11]">
                  {r}
                </option>
              ))}
            </select>
          </div>

          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="توضیحات محصول..."
            rows={3}
            className={inputClass}
          />

          {/* Image Upload */}
          <div className="space-y-1.5">
            <label className="text-[11px] text-slate-300 block">تصویر محصول (PNG/JPG/WEBP یا URL)</label>
            <div className="flex items-center gap-2">
              <input
                value={imageUrl}
                onChange={(e) => setImageUrl(e.target.value)}
                placeholder="/api/store/assets/..."
                dir="ltr"
                className={inputClass}
              />
              <label className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-[11px] font-semibold text-purple-200 cursor-pointer">
                {uploading === 'image' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ImageIcon className="w-3.5 h-3.5" />}
                آپلود
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleAssetUpload(e.target.files?.[0], 'image')}
                />
              </label>
            </div>
          </div>

          {/* 3D GLB/GLTF Upload */}
          <div className="space-y-1.5">
            <label className="text-[11px] text-slate-300 block">مدل سه‌بعدی (GLB / GLTF — اختیاری)</label>
            <div className="flex items-center gap-2">
              <input
                value={modelUrl}
                onChange={(e) => setModelUrl(e.target.value)}
                placeholder="/api/store/assets/..."
                dir="ltr"
                className={inputClass}
              />
              <label className="shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-[11px] font-semibold text-purple-200 cursor-pointer">
                {uploading === 'model' ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Box className="w-3.5 h-3.5" />}
                GLB
                <input
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={(e) => void handleAssetUpload(e.target.files?.[0], 'model')}
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">نقطه اتصال (Attachment)</span>
              <select
                value={attachment}
                onChange={(e) => setAttachment(e.target.value as StoreProduct['attachment'])}
                className={inputClass}
              >
                {ATTACHMENT_OPTIONS.map((a) => (
                  <option key={a} value={a} className="bg-[#0B0B11]">
                    {a}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-[11px] text-slate-400">کلید مدل داخلی</span>
              <input
                value={geometryKey}
                onChange={(e) => setGeometryKey(e.target.value)}
                dir="ltr"
                className={inputClass}
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {[
              { label: 'اصلی', value: primaryColor, set: setPrimaryColor },
              { label: 'ثانویه', value: secondaryColor, set: setSecondaryColor },
              { label: 'تأکید', value: accentColor, set: setAccentColor },
            ].map((c) => (
              <label key={c.label} className="flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B0B11] px-2.5 py-2 text-[11px] text-slate-300">
                <input
                  type="color"
                  value={c.value}
                  onChange={(e) => c.set(e.target.value)}
                  className="w-5 h-5 rounded cursor-pointer bg-transparent border-0"
                />
                <span>{c.label}</span>
              </label>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-300">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="accent-purple-500" />
              فعال در فروشگاه
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={featured} onChange={(e) => setFeatured(e.target.checked)} className="accent-purple-500" />
              پیشنهاد ویژه
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={animated} onChange={(e) => setAnimated(e.target.checked)} className="accent-purple-500" />
              متحرک (Animated)
            </label>
          </div>

          <button
            type="submit"
            disabled={busy || Boolean(uploading)}
            className="w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : editingId ? <Upload className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            {editingId ? 'ذخیره تغییرات محصول' : 'افزودن به KOMA Store'}
          </button>
        </form>

        {/* Product List */}
        <div className="lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden h-fit">
          <div className="px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between">
            <h3 className="text-sm font-bold text-white">لیست محصولات ({products.length})</h3>
            <span className="text-[11px] text-emerald-300 font-semibold">همه محصولات: $0 / FREE</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-xs text-slate-400">در حال بارگذاری...</div>
          ) : (
            <div className="divide-y divide-white/[0.07] max-h-[680px] overflow-y-auto">
              {products.map((p) => {
                const r = RARITY_STYLE[p.rarity] || RARITY_STYLE.RARE;
                return (
                  <div
                    key={p.id}
                    className={`p-4 flex items-center justify-between gap-3 ${!p.enabled ? 'opacity-55' : ''}`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div
                        className="w-10 h-10 rounded-xl border border-white/10 shrink-0 overflow-hidden flex items-center justify-center"
                        style={{
                          background: `linear-gradient(135deg, ${p.primaryColor}, ${p.secondaryColor})`,
                        }}
                      >
                        {p.imageUrl ? (
                          <img src={p.imageUrl} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" />
                        ) : (
                          <Box className="w-4 h-4 text-white/80" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-white truncate" dir="ltr">
                            {p.name}
                          </span>
                          {p.featured && <Star className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                          <span>{p.category}</span>
                          <span>·</span>
                          <span className={r.text}>{r.label}</span>
                          <span>·</span>
                          <span className="font-mono text-purple-300">{p.claimCount} claims</span>
                          {p.modelUrl && <span className="text-fuchsia-300">· {p.modelFormat.toUpperCase()}</span>}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleToggleEnabled(p)}
                        title={p.enabled ? 'غیرفعال کردن' : 'فعال کردن'}
                        className="p-2 rounded-lg border border-white/10 hover:bg-white/[0.06] text-slate-300 cursor-pointer"
                      >
                        {p.enabled ? <Eye className="w-3.5 h-3.5 text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-slate-500" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleEditStart(p)}
                        title="ویرایش"
                        className="p-2 rounded-lg border border-white/10 hover:bg-white/[0.06] text-purple-300 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleDelete(p.id)}
                        title="حذف"
                        className="p-2 rounded-lg border border-white/10 hover:bg-red-500/15 text-slate-400 hover:text-red-300 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
