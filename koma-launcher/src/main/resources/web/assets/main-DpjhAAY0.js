import { $ as Package, A as MeshBasicMaterial, B as TextureLoader, C as DirectionalLight, Ct as require_client, F as PerspectiveCamera, G as User, H as Vector3, I as PointLight, J as Sparkles, K as Upload, L as RingGeometry, M as MeshStandardMaterial, N as NearestFilter, O as MathUtils, Q as Plus, R as SRGBColorSpace, St as Query, Tt as __toESM, U as require_jsx_runtime, W as X, X as ShieldCheck, Y as Shield, Z as Search, _ as Box3, _t as appwriteDatabases, at as Crown, b as Clock, bt as isAppwriteConfigured, ct as Check, d as GLTFLoader, dt as createLucideIcon, et as LoaderCircle, f as OrbitControls, gt as appwriteAccount, h as AmbientLight, ht as APPWRITE_STATUS_DOC_ID, i as disposeThreeObject, it as Download, k as Mesh, lt as Box, m as WebGLRenderer, mt as APPWRITE_DATABASE_ID, n as animateCosmeticGroup, nt as Image, ot as Cpu, pt as APPWRITE_COLLECTIONS, q as Trash2, r as buildThreeCosmeticGroup, rt as Glasses, st as Copy, tt as Layers, ut as ArrowRight, v as BoxGeometry, vt as appwriteTeams, w as Group, wt as require_react, x as Color, xt as ID, y as CanvasTexture, yt as getFriendlyAppwriteError, z as Scene } from "./src-BaAg2pOO.js";
// src/website/appwriteService.ts
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_client = require_client();
function formatPersianDate$1(isoOrDate) {
	const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
	if (Number.isNaN(d.getTime())) return String(isoOrDate);
	try {
		return new Intl.DateTimeFormat("fa-IR", {
			year: "numeric",
			month: "long",
			day: "numeric"
		}).format(d);
	} catch {
		return d.toISOString().slice(0, 10);
	}
}
function clampText(raw, maxLen) {
	return raw.trim().slice(0, maxLen);
}
function sanitizeDocId(raw, prefix) {
	const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);
	if (!cleaned) return ID.unique();
	return (cleaned.startsWith(`${prefix}-`) ? cleaned : `${prefix}-${cleaned}`).slice(0, 36);
}
function normalizeHttpUrl$1(raw, allowRelative = false) {
	const trimmed = raw.trim();
	if (!trimmed) return "";
	if (allowRelative && trimmed.startsWith("./")) return trimmed.slice(0, 500);
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString().slice(0, 500);
	} catch {
		return "";
	}
	return "";
}
function parseLines(raw, maxItems, maxLen) {
	return (Array.isArray(raw) ? raw : raw.split("\n")).map((line) => clampText(String(line), maxLen)).filter(Boolean).slice(0, maxItems);
}
function parseParagraphs(raw, maxItems, maxLen) {
	return (Array.isArray(raw) ? raw : raw.split(/\n\s*\n/)).map((p) => clampText(String(p), maxLen)).filter(Boolean).slice(0, maxItems);
}
function requireAppwrite() {
	if (!isAppwriteConfigured() || !appwriteAccount || !appwriteDatabases) throw new Error("Appwrite هنوز متصل نشده است.");
	return {
		account: appwriteAccount,
		databases: appwriteDatabases,
		teams: appwriteTeams
	};
}
async function resolveAppwriteRole(user) {
	if (Array.isArray(user.labels) && user.labels.includes("admin")) return "ADMIN";
	if (appwriteTeams) try {
		if ((await appwriteTeams.list([Query.limit(25)])).teams.some((t) => t.$id === "admins")) return "ADMIN";
	} catch {}
	return "USER";
}
async function mapAppwriteUser(user) {
	const role = await resolveAppwriteRole(user);
	return {
		id: user.$id,
		username: clampText(user.name || user.email.split("@")[0] || "کاربر KOMA", 60),
		email: user.email,
		role,
		createdAt: user.$createdAt,
		createdAtFa: formatPersianDate$1(user.$createdAt),
		provider: "appwrite"
	};
}
async function getCurrentAppwriteUser() {
	if (!appwriteAccount) return null;
	try {
		return mapAppwriteUser(await appwriteAccount.get());
	} catch {
		return null;
	}
}
async function signInWithAppwrite(email, password) {
	const { account } = requireAppwrite();
	await account.createEmailPasswordSession(email.trim().toLowerCase(), password);
	return mapAppwriteUser(await account.get());
}
async function signUpWithAppwrite(payload) {
	const { account } = requireAppwrite();
	const cleanName = clampText(payload.username, 60);
	if (cleanName.length < 2) throw new Error("نام کاربری باید حداقل ۲ کاراکتر باشد.");
	if (payload.password.length < 8) throw new Error("رمز عبور باید حداقل ۸ کاراکتر باشد.");
	await account.create(ID.unique(), payload.email.trim().toLowerCase(), payload.password, cleanName);
	await account.createEmailPasswordSession(payload.email.trim().toLowerCase(), payload.password);
	return mapAppwriteUser(await account.get());
}
async function resetPasswordAppwrite(email) {
	const { account } = requireAppwrite();
	const redirectUrl = `${window.location.origin}${window.location.pathname}#/login`;
	await account.createRecovery(email.trim().toLowerCase(), redirectUrl);
}
async function updateAppwriteUsername(name) {
	const { account } = requireAppwrite();
	const cleaned = clampText(name, 60);
	if (cleaned.length < 2) throw new Error("نام کاربری باید حداقل ۲ کاراکتر باشد.");
	return (await account.updateName(cleaned)).name;
}
async function updateAppwritePassword(newPassword, oldPassword) {
	const { account } = requireAppwrite();
	if (newPassword.length < 8) throw new Error("رمز عبور جدید باید حداقل ۸ کاراکتر باشد.");
	await account.updatePassword(newPassword, oldPassword);
}
async function signOutAppwrite() {
	if (!appwriteAccount) return;
	try {
		await appwriteAccount.deleteSession("current");
	} catch {}
}
function mapReleaseDoc(doc) {
	return {
		id: String(doc.$id || doc.id || ""),
		version: String(doc.version || "1.0.0"),
		name: String(doc.name || `KOMA Launcher ${doc.version || ""}`),
		channel: doc.channel === "beta" ? "beta" : "stable",
		releaseDate: String(doc.releaseDate || ""),
		releaseDateFa: String(doc.releaseDateFa || ""),
		fileName: String(doc.fileName || "KOMA-Launcher-Setup.exe"),
		fileSizeBytes: Number(doc.fileSizeBytes || 0),
		fileSizeLabel: String(doc.fileSizeLabel || ""),
		os: String(doc.os || "Windows 10 / 11 (x64)"),
		downloadUrl: String(doc.downloadUrl || ""),
		sha256: String(doc.sha256 || ""),
		mandatory: Boolean(doc.mandatory),
		isLatest: Boolean(doc.isLatest),
		changelog: Array.isArray(doc.changelog) ? doc.changelog.map(String) : []
	};
}
function mapNewsDoc(doc) {
	return {
		id: String(doc.$id || doc.id || ""),
		slug: String(doc.slug || doc.$id || ""),
		title: String(doc.title || ""),
		category: String(doc.category || "اطلاعیه"),
		author: String(doc.author || "تیم KOMA"),
		date: String(doc.date || ""),
		dateFa: String(doc.dateFa || ""),
		readTime: String(doc.readTime || "۲ دقیقه"),
		imageUrl: String(doc.imageUrl || ""),
		summary: String(doc.summary || ""),
		content: Array.isArray(doc.content) ? doc.content.map(String) : [],
		pinned: Boolean(doc.pinned)
	};
}
async function fetchAppwriteReleases() {
	if (!appwriteDatabases) return [];
	try {
		let res;
		try {
			res = await appwriteDatabases.listDocuments(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, [Query.orderDesc("releaseDate"), Query.limit(50)]);
		} catch {
			res = await appwriteDatabases.listDocuments(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, [Query.limit(50)]);
		}
		const items = res.documents.map((d) => mapReleaseDoc(d));
		items.sort((a, b) => {
			if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1;
			return b.releaseDate.localeCompare(a.releaseDate);
		});
		return items;
	} catch {
		return [];
	}
}
async function fetchAppwriteNews() {
	if (!appwriteDatabases) return [];
	try {
		let res;
		try {
			res = await appwriteDatabases.listDocuments(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, [Query.orderDesc("date"), Query.limit(50)]);
		} catch {
			res = await appwriteDatabases.listDocuments(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, [Query.limit(50)]);
		}
		const items = res.documents.map((d) => mapNewsDoc(d));
		items.sort((a, b) => {
			if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
			return b.date.localeCompare(a.date);
		});
		return items;
	} catch {
		return [];
	}
}
async function fetchAppwriteStatus() {
	if (!appwriteDatabases) return null;
	try {
		const doc = await appwriteDatabases.getDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.status, APPWRITE_STATUS_DOC_ID);
		return {
			online: doc.online !== false,
			maintenance: Boolean(doc.maintenance),
			maintenanceMessage: String(doc.maintenanceMessage || ""),
			estimatedReturn: String(doc.estimatedReturn || ""),
			latestVersion: String(doc.latestVersion || "1.0.0"),
			minimumVersion: String(doc.minimumVersion || "1.0.0")
		};
	} catch {
		return null;
	}
}
async function appwriteCreateRelease(payload) {
	const { databases } = requireAppwrite();
	const version = clampText(payload.version, 32);
	if (!/^\d+\.\d+\.\d+([\-+][a-zA-Z0-9._]+)?$/.test(version)) throw new Error("شماره نسخه معتبر نیست (مثال صحیح: 1.0.1).");
	const downloadUrl = normalizeHttpUrl$1(payload.downloadUrl, false);
	if (!downloadUrl) throw new Error("لینک دانلود باید با https:// یا http:// شروع شود.");
	const docId = sanitizeDocId(version, "rel");
	const now = /* @__PURE__ */ new Date();
	const isLatest = payload.isLatest !== false;
	const changelog = parseLines(payload.changelog, 40, 300);
	if (isLatest) {
		const existing = await fetchAppwriteReleases();
		await Promise.all(existing.filter((r) => r.isLatest && r.id !== docId).map((r) => databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, r.id, { isLatest: false })));
	}
	const sizeBytes = Math.max(0, Math.round(payload.fileSizeBytes || 0));
	const data = {
		version,
		name: clampText(payload.name || `KOMA Launcher ${version}`, 120),
		channel: payload.channel === "beta" ? "beta" : "stable",
		releaseDate: now.toISOString().slice(0, 10),
		releaseDateFa: clampText(formatPersianDate$1(now), 60),
		fileName: clampText(payload.fileName || "KOMA-Launcher-Setup.exe", 120),
		...sizeBytes > 0 ? { fileSizeBytes: sizeBytes } : {},
		fileSizeLabel: clampText(payload.fileSizeLabel || "GitHub Releases", 80),
		os: clampText(payload.os || "Windows 10 / 11 (x64)", 80),
		downloadUrl,
		sha256: clampText(payload.sha256 || "", 128),
		mandatory: Boolean(payload.mandatory),
		isLatest,
		changelog: changelog.length > 0 ? changelog : [`انتشار نسخه ${version} لانچر KOMA`]
	};
	try {
		await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
	} catch (err) {
		const code = typeof err === "object" && err !== null && "code" in err ? Number(err.code) : 0;
		const msg = err instanceof Error ? err.message.toLowerCase() : "";
		if (code === 404 || msg.includes("not found")) await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
		else throw err;
	}
	return fetchAppwriteReleases();
}
async function appwriteDeleteRelease(id) {
	const { databases } = requireAppwrite();
	await databases.deleteDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, id);
	return fetchAppwriteReleases();
}
async function appwriteSaveNews(editingId, payload) {
	const { databases } = requireAppwrite();
	const title = clampText(payload.title, 200);
	const summary = clampText(payload.summary, 500);
	const content = parseParagraphs(payload.content, 60, 4e3);
	if (!title || !summary || content.length === 0) throw new Error("عنوان، خلاصه و متن کامل خبر الزامی هستند.");
	const imageUrl = normalizeHttpUrl$1(payload.imageUrl || "", true);
	if (editingId) await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, editingId, {
		title,
		category: clampText(payload.category || "اطلاعیه", 60),
		imageUrl,
		summary,
		content,
		pinned: Boolean(payload.pinned)
	});
	else {
		const now = /* @__PURE__ */ new Date();
		const docId = sanitizeDocId(String(now.getTime()), "news");
		await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, docId, {
			slug: sanitizeDocId(title, "post").toLowerCase(),
			title,
			category: clampText(payload.category || "اطلاعیه", 60),
			author: "تیم KOMA",
			date: now.toISOString().slice(0, 10),
			dateFa: clampText(formatPersianDate$1(now), 60),
			readTime: `${Math.max(1, Math.ceil(content.join(" ").split(/\s+/).length / 180))} دقیقه`,
			imageUrl,
			summary,
			content,
			pinned: Boolean(payload.pinned)
		});
	}
	return fetchAppwriteNews();
}
async function appwriteDeleteNews(id) {
	const { databases } = requireAppwrite();
	await databases.deleteDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, id);
	return fetchAppwriteNews();
}
async function appwriteSaveStatus(status) {
	const { databases } = requireAppwrite();
	const data = {
		online: Boolean(status.online),
		maintenance: Boolean(status.maintenance),
		maintenanceMessage: clampText(status.maintenanceMessage, 300),
		estimatedReturn: clampText(status.estimatedReturn, 80),
		latestVersion: clampText(status.latestVersion || "1.0.0", 32),
		minimumVersion: clampText(status.minimumVersion || "1.0.0", 32)
	};
	try {
		await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.status, APPWRITE_STATUS_DOC_ID, data);
	} catch {
		await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.status, APPWRITE_STATUS_DOC_ID, data);
	}
	return status;
}
async function appwriteSeedFromStatic() {
	const { databases } = requireAppwrite();
	let releasesCount = 0;
	let newsCount = 0;
	const [relRes, newsRes] = await Promise.all([fetch("./data/releases.json", { cache: "no-cache" }), fetch("./data/news.json", { cache: "no-cache" })]);
	if (relRes.ok) {
		const items = await relRes.json();
		for (const item of items.slice(0, 10)) {
			const downloadUrl = normalizeHttpUrl$1(item.downloadUrl, false);
			if (!downloadUrl) continue;
			const docId = sanitizeDocId(item.version, "rel");
			const sizeBytes = Math.max(0, Math.round(item.fileSizeBytes || 0));
			const data = {
				version: clampText(item.version, 32),
				name: clampText(item.name || `KOMA Launcher ${item.version}`, 120),
				channel: item.channel === "beta" ? "beta" : "stable",
				releaseDate: clampText(item.releaseDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), 32),
				releaseDateFa: clampText(item.releaseDateFa || formatPersianDate$1(/* @__PURE__ */ new Date()), 60),
				fileName: clampText(item.fileName || "KOMA-Launcher-Setup.exe", 120),
				...sizeBytes > 0 ? { fileSizeBytes: sizeBytes } : {},
				fileSizeLabel: clampText(item.fileSizeLabel || "GitHub Releases", 80),
				os: clampText(item.os || "Windows 10 / 11 (x64)", 80),
				downloadUrl,
				sha256: clampText(item.sha256 || "", 128),
				mandatory: Boolean(item.mandatory),
				isLatest: Boolean(item.isLatest),
				changelog: parseLines(item.changelog || [], 40, 300)
			};
			try {
				await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
			} catch (err) {
				const code = typeof err === "object" && err !== null && "code" in err ? Number(err.code) : 0;
				const msg = err instanceof Error ? err.message.toLowerCase() : "";
				if (code === 404 || msg.includes("not found")) await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.releases, docId, data);
				else throw err;
			}
			releasesCount++;
		}
	}
	if (newsRes.ok) {
		const items = await newsRes.json();
		for (const item of items.slice(0, 10)) {
			const content = parseParagraphs(item.content || [], 60, 4e3);
			if (content.length === 0) continue;
			const docId = sanitizeDocId(item.id || item.slug, "news");
			const data = {
				slug: clampText(item.slug || docId, 120),
				title: clampText(item.title, 200),
				category: clampText(item.category || "اطلاعیه", 60),
				author: clampText(item.author || "تیم KOMA", 80),
				date: clampText(item.date || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10), 32),
				dateFa: clampText(item.dateFa || formatPersianDate$1(/* @__PURE__ */ new Date()), 60),
				readTime: clampText(item.readTime || "۲ دقیقه", 40),
				imageUrl: normalizeHttpUrl$1(item.imageUrl || "", true),
				summary: clampText(item.summary, 500),
				content,
				pinned: Boolean(item.pinned)
			};
			try {
				await databases.updateDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, docId, data);
			} catch {
				await databases.createDocument(APPWRITE_DATABASE_ID, APPWRITE_COLLECTIONS.news, docId, data);
			}
			newsCount++;
		}
	}
	return {
		releasesCount,
		newsCount
	};
}
// src/website/api.ts
var API_BASE = "".trim().replace(/\/+$/, "");
function isExternalApiConfigured() {
	return Boolean(API_BASE);
}
function buildApiUrl(path) {
	return API_BASE ? `${API_BASE}${path}` : path;
}
function safeExternalHref(raw) {
	if (!raw) return "#";
	const trimmed = raw.trim();
	if (trimmed.startsWith("./") || trimmed.startsWith("/")) return trimmed;
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
	} catch {
		return "#";
	}
	return "#";
}
async function requestJson(path, options = {}, token) {
	const headers = {
		"Content-Type": "application/json",
		...options.headers || {}
	};
	if (token) headers.Authorization = `Bearer ${token}`;
	try {
		const res = await fetch(buildApiUrl(path), {
			...options,
			headers
		});
		if (!(res.headers.get("content-type") || "").includes("application/json")) return {
			ok: false,
			status: res.status,
			backendOffline: true,
			error: "سرور بک‌اند متصل نیست."
		};
		const body = await res.json();
		if (!res.ok) return {
			ok: false,
			status: res.status,
			error: typeof body?.error === "string" ? body.error : "درخواست با خطا مواجه شد."
		};
		return {
			ok: true,
			status: res.status,
			data: body
		};
	} catch {
		return {
			ok: false,
			status: 0,
			backendOffline: true,
			error: "امکان اتصال به سرور API وجود ندارد."
		};
	}
}
async function fetchReleases() {
	if (isAppwriteConfigured()) {
		const cloudItems = await fetchAppwriteReleases();
		if (cloudItems.length > 0) return {
			items: cloudItems,
			source: "appwrite"
		};
	}
	if (isExternalApiConfigured()) {
		const apiRes = await requestJson("/api/launcher/releases");
		if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) return {
			items: apiRes.data,
			source: "api"
		};
	}
	try {
		const staticRes = await fetch(`./data/releases.json?t=${Date.now()}`, { cache: "no-store" });
		if (staticRes.ok) {
			const data = await staticRes.json();
			return {
				items: Array.isArray(data) ? data : [],
				source: "static"
			};
		}
	} catch {}
	return {
		items: [],
		source: "static"
	};
}
async function fetchNews() {
	if (isAppwriteConfigured()) {
		const cloudItems = await fetchAppwriteNews();
		if (cloudItems.length > 0) return {
			items: cloudItems,
			source: "appwrite"
		};
	}
	if (isExternalApiConfigured()) {
		const apiRes = await requestJson("/api/news");
		if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) return {
			items: apiRes.data,
			source: "api"
		};
	}
	try {
		const staticRes = await fetch(`./data/news.json?t=${Date.now()}`, { cache: "no-store" });
		if (staticRes.ok) {
			const data = await staticRes.json();
			return {
				items: Array.isArray(data) ? data : [],
				source: "static"
			};
		}
	} catch {}
	return {
		items: [],
		source: "static"
	};
}
var authApi = {
	logout: (token) => requestJson("/api/auth/logout", { method: "POST" }, token),
	login: (payload) => requestJson("/api/auth/login", {
		method: "POST",
		body: JSON.stringify(payload)
	})
};
// src/website/githubCms.ts
var DEFAULT_GITHUB_REPO = "mahdyuugglandy/komalauncher";
var SESSION_KEY = "koma_gh_admin_session";
function utf8ToBase64(text) {
	const bytes = new TextEncoder().encode(text);
	let binary = "";
	for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
	return btoa(binary);
}
function base64ToUtf8(b64) {
	const binary = atob(b64.replace(/\s+/g, ""));
	const bytes = new Uint8Array(binary.length);
	for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
	return new TextDecoder().decode(bytes);
}
function formatPersianDate(date) {
	try {
		return new Intl.DateTimeFormat("fa-IR", {
			year: "numeric",
			month: "long",
			day: "numeric"
		}).format(date);
	} catch {
		return date.toISOString().slice(0, 10);
	}
}
function sanitizeRepo(raw) {
	const cleaned = raw.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\.git$/i, "").replace(/^\/+|\/+$/g, "");
	if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(cleaned)) throw new Error("نام مخزن معتبر نیست (مثال صحیح: mahdyuugglandy/komalauncher).");
	return cleaned;
}
function sanitizeId(raw, prefix) {
	const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 64);
	if (!cleaned) return `${prefix}-${Date.now()}`;
	return cleaned.startsWith(`${prefix}-`) ? cleaned.slice(0, 80) : `${prefix}-${cleaned}`.slice(0, 80);
}
function normalizeHttpUrl(raw, allowRelative = false) {
	const trimmed = raw.trim();
	if (!trimmed) return "";
	if (allowRelative && trimmed.startsWith("./")) return trimmed.slice(0, 500);
	try {
		const parsed = new URL(trimmed);
		if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString().slice(0, 500);
	} catch {
		return "";
	}
	return "";
}
function ghHeaders(token) {
	return {
		Authorization: `Bearer ${token}`,
		Accept: "application/vnd.github+json",
		"X-GitHub-Api-Version": "2022-11-28",
		"Content-Type": "application/json"
	};
}
function parseGitHubError(status, bodyText) {
	if (status === 401) return "توکن گیتهاب نامعتبر است یا منقضی شده.";
	if (status === 403) return "این توکن مجوز ویرایش فایل‌های مخزن (Contents: Read and write) را ندارد.";
	if (status === 404) return "مخزن یا فایل مورد نظر پیدا نشد. نام مخزن و دسترسی توکن را بررسی کن.";
	if (status === 409) return "فایل همزمان تغییر کرده است. صفحه را رفرش کن و دوباره ذخیره بزن.";
	try {
		const parsed = JSON.parse(bodyText);
		if (parsed.message) return `خطای گیتهاب (${status}): ${parsed.message}`;
	} catch {}
	return `درخواست به گیتهاب ناموفق بود (کد ${status}).`;
}
function loadSavedGitHubSession() {
	try {
		const raw = sessionStorage.getItem(SESSION_KEY) || localStorage.getItem(SESSION_KEY);
		if (!raw) return null;
		const parsed = JSON.parse(raw);
		if (parsed?.token && parsed?.repo && parsed?.user?.id) return parsed;
	} catch {}
	return null;
}
function saveGitHubSession(session, rememberInBrowser) {
	try {
		sessionStorage.removeItem(SESSION_KEY);
		localStorage.removeItem(SESSION_KEY);
		const serialized = JSON.stringify(session);
		if (rememberInBrowser) localStorage.setItem(SESSION_KEY, serialized);
		else sessionStorage.setItem(SESSION_KEY, serialized);
	} catch {}
}
function clearGitHubSession() {
	try {
		sessionStorage.removeItem(SESSION_KEY);
		localStorage.removeItem(SESSION_KEY);
	} catch {}
}
async function loginWithGitHubToken(rawToken, rawRepo, rememberInBrowser) {
	const token = rawToken.trim();
	if (!token) throw new Error("لطفاً توکن شخصی گیتهاب (Personal Access Token) را وارد کن.");
	const repo = sanitizeRepo(rawRepo || "mahdyuugglandy/komalauncher");
	const userRes = await fetch("https://api.github.com/user", { headers: ghHeaders(token) });
	if (!userRes.ok) throw new Error(parseGitHubError(userRes.status, await userRes.text()));
	const ghUser = await userRes.json();
	const repoRes = await fetch(`https://api.github.com/repos/${repo}`, { headers: ghHeaders(token) });
	if (!repoRes.ok) throw new Error(parseGitHubError(repoRes.status, await repoRes.text()));
	const repoInfo = await repoRes.json();
	if (repoInfo.permissions && !repoInfo.permissions.push && !repoInfo.permissions.admin) throw new Error(`حساب @${ghUser.login} دسترسی نوشتن روی مخزن ${repo} را ندارد.`);
	const branch = repoInfo.default_branch || "main";
	const createdIso = ghUser.created_at || (/* @__PURE__ */ new Date()).toISOString();
	const session = {
		token,
		repo,
		branch,
		user: {
			id: String(ghUser.id),
			username: ghUser.name?.trim() || ghUser.login,
			email: ghUser.email || `@${ghUser.login}`,
			role: "ADMIN",
			createdAt: createdIso,
			createdAtFa: formatPersianDate(new Date(createdIso)),
			provider: "github"
		}
	};
	saveGitHubSession(session, rememberInBrowser);
	return session;
}
async function readRepoJsonFile(session, filePath) {
	const url = `https://api.github.com/repos/${session.repo}/contents/${filePath}?ref=${encodeURIComponent(session.branch)}`;
	const res = await fetch(url, {
		headers: ghHeaders(session.token),
		cache: "no-cache"
	});
	if (res.status === 404) return {
		data: null,
		sha: null
	};
	if (!res.ok) throw new Error(parseGitHubError(res.status, await res.text()));
	const body = await res.json();
	if (!body.content || !body.sha) return {
		data: null,
		sha: body.sha || null
	};
	const text = base64ToUtf8(body.content);
	return {
		data: JSON.parse(text),
		sha: body.sha
	};
}
async function writeRepoJsonFile(session, filePath, data, commitMessage) {
	const existing = await readRepoJsonFile(session, filePath);
	const pretty = `${JSON.stringify(data, null, 2)}\n`;
	const url = `https://api.github.com/repos/${session.repo}/contents/${filePath}`;
	const res = await fetch(url, {
		method: "PUT",
		headers: ghHeaders(session.token),
		body: JSON.stringify({
			message: commitMessage,
			content: utf8ToBase64(pretty),
			branch: session.branch,
			...existing.sha ? { sha: existing.sha } : {}
		})
	});
	if (!res.ok) throw new Error(parseGitHubError(res.status, await res.text()));
}
async function ghFetchReleases(session) {
	const file = await readRepoJsonFile(session, "public/data/releases.json");
	return Array.isArray(file.data) ? file.data : [];
}
async function ghFetchNews(session) {
	const file = await readRepoJsonFile(session, "public/data/news.json");
	return Array.isArray(file.data) ? file.data : [];
}
async function ghFetchStatus(session) {
	const file = await readRepoJsonFile(session, "public/data/status.json");
	if (!file.data) return null;
	return {
		online: file.data.online !== false,
		maintenance: Boolean(file.data.maintenance),
		maintenanceMessage: String(file.data.maintenanceMessage || ""),
		estimatedReturn: String(file.data.estimatedReturn || ""),
		latestVersion: String(file.data.latestVersion || "1.0.0"),
		minimumVersion: String(file.data.minimumVersion || "1.0.0")
	};
}
async function ghCreateRelease(session, payload) {
	const version = payload.version.trim();
	if (!/^\d+\.\d+\.\d+([\-+][a-zA-Z0-9._]+)?$/.test(version)) throw new Error("شماره نسخه معتبر نیست (مثال صحیح: 1.0.1).");
	const downloadUrl = normalizeHttpUrl(payload.downloadUrl, false);
	if (!downloadUrl) throw new Error("لینک دانلود باید با https:// یا http:// شروع شود.");
	const current = await ghFetchReleases(session);
	const now = /* @__PURE__ */ new Date();
	const isLatest = payload.isLatest !== false;
	const id = sanitizeId(version, "rel");
	const changelog = payload.changelog.split("\n").map((line) => line.trim()).filter(Boolean);
	const next = [{
		id,
		version,
		name: payload.name?.trim() || `KOMA Launcher ${version}`,
		channel: payload.channel === "beta" ? "beta" : "stable",
		releaseDate: now.toISOString().slice(0, 10),
		releaseDateFa: formatPersianDate(now),
		fileName: payload.fileName?.trim() || "KOMA-Launcher-Setup.exe",
		fileSizeBytes: Math.max(0, Math.round(payload.fileSizeBytes || 0)),
		fileSizeLabel: payload.fileSizeLabel?.trim() || "GitHub Releases",
		os: payload.os?.trim() || "Windows 10 / 11 (x64)",
		downloadUrl,
		sha256: payload.sha256?.trim() || "",
		mandatory: Boolean(payload.mandatory),
		isLatest,
		changelog: changelog.length > 0 ? changelog : [`انتشار نسخه ${version} لانچر KOMA`]
	}, ...current.filter((r) => r.id !== id && r.version !== version).map((r) => isLatest ? {
		...r,
		isLatest: false
	} : r)];
	await writeRepoJsonFile(session, "public/data/releases.json", next, `Release KOMA Launcher ${version}`);
	return next;
}
async function ghDeleteRelease(session, id) {
	const remaining = (await ghFetchReleases(session)).filter((r) => r.id !== id);
	if (remaining.length > 0 && !remaining.some((r) => r.isLatest)) remaining[0] = {
		...remaining[0],
		isLatest: true
	};
	await writeRepoJsonFile(session, "public/data/releases.json", remaining, `Remove release ${id}`);
	return remaining;
}
async function ghSaveNews(session, editingId, payload) {
	const title = payload.title.trim();
	const summary = payload.summary.trim();
	const content = payload.content.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
	if (!title || !summary || content.length === 0) throw new Error("عنوان، خلاصه و متن کامل خبر الزامی هستند.");
	const current = await ghFetchNews(session);
	const now = /* @__PURE__ */ new Date();
	const imageUrl = normalizeHttpUrl(payload.imageUrl || "", true);
	let next;
	if (editingId) next = current.map((item) => item.id === editingId ? {
		...item,
		title,
		category: payload.category?.trim() || "اطلاعیه",
		imageUrl,
		summary,
		content,
		pinned: Boolean(payload.pinned)
	} : item);
	else next = [{
		id: sanitizeId(String(now.getTime()), "news"),
		slug: sanitizeId(title, "post").toLowerCase(),
		title,
		category: payload.category?.trim() || "اطلاعیه",
		author: "تیم KOMA",
		date: now.toISOString().slice(0, 10),
		dateFa: formatPersianDate(now),
		readTime: `${Math.max(1, Math.ceil(content.join(" ").split(/\s+/).length / 180))} دقیقه`,
		imageUrl,
		summary,
		content,
		pinned: Boolean(payload.pinned)
	}, ...current];
	next.sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		return b.date.localeCompare(a.date);
	});
	await writeRepoJsonFile(session, "public/data/news.json", next, editingId ? `Update news: ${editingId}` : `Add news: ${title.slice(0, 50)}`);
	return next;
}
async function ghDeleteNews(session, id) {
	const next = (await ghFetchNews(session)).filter((n) => n.id !== id);
	await writeRepoJsonFile(session, "public/data/news.json", next, `Delete news: ${id}`);
	return next;
}
async function ghSaveStatus(session, status) {
	const existing = await readRepoJsonFile(session, "public/data/status.json");
	await writeRepoJsonFile(session, "public/data/status.json", {
		...existing.data || {},
		online: Boolean(status.online),
		apiVersion: String(existing.data?.apiVersion || "1.0.0"),
		maintenance: Boolean(status.maintenance),
		maintenanceMessage: status.maintenanceMessage.trim(),
		estimatedReturn: status.estimatedReturn.trim(),
		latestVersion: status.latestVersion.trim() || "1.0.0",
		minimumVersion: status.minimumVersion.trim() || "1.0.0",
		channel: String(existing.data?.channel || "stable"),
		manifestUrl: String(existing.data?.manifestUrl || `https://${session.repo.split("/")[0]}.github.io/${session.repo.split("/")[1]}/data/manifest.json`),
		releasesUrl: String(existing.data?.releasesUrl || `https://${session.repo.split("/")[0]}.github.io/${session.repo.split("/")[1]}/data/releases.json`)
	}, status.maintenance ? "Enable maintenance mode" : "Update launcher status");
	return status;
}
// src/website/storeApi.ts
var cachedAppwriteJwt = null;
function clearStoreAuthCache() {
	cachedAppwriteJwt = null;
}
async function resolveAuthHeaders(user, apiToken) {
	const headers = {};
	if (apiToken) {
		headers.Authorization = `Bearer ${apiToken}`;
		return headers;
	}
	if (user?.provider === "appwrite" && isAppwriteConfigured() && appwriteAccount) {
		if (cachedAppwriteJwt && cachedAppwriteJwt.expiresAt > Date.now()) {
			headers["X-Appwrite-JWT"] = cachedAppwriteJwt.token;
			return headers;
		}
		try {
			const jwtRes = await appwriteAccount.createJWT();
			if (jwtRes?.jwt) {
				cachedAppwriteJwt = {
					token: jwtRes.jwt,
					expiresAt: Date.now() + 6e5
				};
				headers["X-Appwrite-JWT"] = jwtRes.jwt;
			}
		} catch {
			cachedAppwriteJwt = null;
		}
	}
	return headers;
}
var RARITY_RANK = {
	COMMON: 1,
	RARE: 2,
	EPIC: 3,
	LEGENDARY: 4,
	MYTHIC: 5
};
var cachedStaticCategories = null;
var cachedStaticProducts = null;
async function loadStaticCategories() {
	if (cachedStaticCategories) return cachedStaticCategories;
	try {
		const res = await fetch(`./data/store-categories.json?t=${Date.now()}`, { cache: "no-store" });
		if (!res.ok) return null;
		if (!(res.headers.get("content-type") || "").includes("json")) return null;
		const data = await res.json();
		if (Array.isArray(data) && data.length > 0) {
			cachedStaticCategories = data;
			return data;
		}
	} catch {}
	return null;
}
async function loadStaticProducts() {
	if (cachedStaticProducts) return cachedStaticProducts;
	try {
		const res = await fetch(`./data/store-products.json?t=${Date.now()}`, { cache: "no-store" });
		if (!res.ok) return null;
		if (!(res.headers.get("content-type") || "").includes("json")) return null;
		const data = await res.json();
		if (Array.isArray(data)) {
			cachedStaticProducts = data;
			return data;
		}
	} catch {}
	return null;
}
function filterAndSortProducts(source, params) {
	const category = (params.category || "").trim().toLowerCase();
	const rarity = (params.rarity || "").trim().toUpperCase();
	const search = (params.search || "").trim().toLowerCase();
	const sort = (params.sort || "featured").trim().toLowerCase();
	let items = source.filter((p) => p.enabled !== false);
	if (category && category !== "all") items = items.filter((p) => p.category === category);
	if (rarity) items = items.filter((p) => p.rarity === rarity);
	if (search) items = items.filter((p) => p.name.toLowerCase().includes(search) || p.description.toLowerCase().includes(search) || p.category.toLowerCase().includes(search) || Array.isArray(p.tags) && p.tags.some((t) => t.toLowerCase().includes(search)));
	return [...items].sort((a, b) => {
		switch (sort) {
			case "popular":
				if (b.claimCount !== a.claimCount) return b.claimCount - a.claimCount;
				return Number(b.featured) - Number(a.featured);
			case "newest": return (b.createdAt || "").localeCompare(a.createdAt || "");
			case "rarity": return (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
			case "name": return a.name.localeCompare(b.name);
			default:
				if (a.featured !== b.featured) return a.featured ? -1 : 1;
				return (RARITY_RANK[b.rarity] || 0) - (RARITY_RANK[a.rarity] || 0);
		}
	});
}
async function storeRequest(path, options = {}, user = null, apiToken = null) {
	const headers = {
		"Content-Type": "application/json",
		...await resolveAuthHeaders(user, apiToken),
		...options.headers || {}
	};
	try {
		const res = await fetch(buildApiUrl(path), {
			...options,
			headers,
			credentials: "include"
		});
		if (!(res.headers.get("content-type") || "").includes("application/json")) return {
			ok: false,
			status: res.status,
			code: "BACKEND_UNAVAILABLE",
			error: "سرور بک‌اند فروشگاه روی این آدرس فعال نیست. برای ثبت مالکیت و همگام‌سازی انبار، آدرس سرور API را در VITE_API_BASE_URL تنظیم کنید."
		};
		const body = await res.json();
		if (!res.ok) return {
			ok: false,
			status: res.status,
			code: typeof body.code === "string" ? body.code : void 0,
			error: typeof body.error === "string" ? body.error : "درخواست با خطا مواجه شد."
		};
		return {
			ok: true,
			status: res.status,
			data: body,
			source: "api"
		};
	} catch {
		return {
			ok: false,
			status: 0,
			code: "BACKEND_UNAVAILABLE",
			error: "اتصال به سرور فروشگاه برقرار نشد."
		};
	}
}
var storeApi = {
	getCategories: async () => {
		const res = await storeRequest("/api/store/categories");
		if (res.ok && Array.isArray(res.data)) return res;
		if (res.code === "BACKEND_UNAVAILABLE") {
			const fallback = await loadStaticCategories();
			if (fallback) return {
				ok: true,
				status: 200,
				data: fallback,
				source: "static"
			};
		}
		return res;
	},
	getProducts: async (params, user, apiToken) => {
		const qs = new URLSearchParams();
		if (params.category && params.category !== "all") qs.set("category", params.category);
		if (params.search?.trim()) qs.set("search", params.search.trim());
		if (params.rarity) qs.set("rarity", params.rarity);
		if (params.sort) qs.set("sort", params.sort);
		const res = await storeRequest(`/api/store/products${qs.toString() ? `?${qs.toString()}` : ""}`, {}, user, apiToken);
		if (res.ok && Array.isArray(res.data)) return res;
		if (res.code === "BACKEND_UNAVAILABLE") {
			const fallback = await loadStaticProducts();
			if (fallback) return {
				ok: true,
				status: 200,
				data: filterAndSortProducts(fallback, params),
				source: "static"
			};
		}
		return res;
	},
	getProduct: async (id, user, apiToken) => {
		const res = await storeRequest(`/api/store/products/${encodeURIComponent(id)}`, {}, user, apiToken);
		if (res.ok && res.data) return res;
		if (res.code === "BACKEND_UNAVAILABLE") {
			const match = (await loadStaticProducts())?.find((p) => p.id === id || p.slug === id);
			if (match) return {
				ok: true,
				status: 200,
				data: match,
				source: "static"
			};
		}
		return res;
	},
	claimProduct: (id, user, apiToken) => storeRequest(`/api/store/products/${encodeURIComponent(id)}/claim`, { method: "POST" }, user, apiToken),
	getInventory: (user, apiToken) => storeRequest("/api/store/inventory", {}, user, apiToken),
	equipItem: (productId, user, apiToken) => storeRequest(`/api/store/inventory/${encodeURIComponent(productId)}/equip`, { method: "POST" }, user, apiToken),
	unequipItem: (productId, user, apiToken) => storeRequest(`/api/store/inventory/${encodeURIComponent(productId)}/unequip`, { method: "POST" }, user, apiToken),
	createGameTicket: (payload, user, apiToken) => storeRequest("/api/game/ticket", {
		method: "POST",
		body: JSON.stringify(payload)
	}, user, apiToken),
	adminGetStats: (user, apiToken) => storeRequest("/api/admin/store/stats", {}, user, apiToken),
	adminGetProducts: (user, apiToken) => storeRequest("/api/admin/store/products", {}, user, apiToken),
	adminCreateProduct: (payload, user, apiToken) => storeRequest("/api/admin/store/products", {
		method: "POST",
		body: JSON.stringify(payload)
	}, user, apiToken),
	adminUpdateProduct: (id, payload, user, apiToken) => storeRequest(`/api/admin/store/products/${encodeURIComponent(id)}`, {
		method: "PUT",
		body: JSON.stringify(payload)
	}, user, apiToken),
	adminToggleProductStatus: (id, enabled, user, apiToken) => storeRequest(`/api/admin/store/products/${encodeURIComponent(id)}/status`, {
		method: "PATCH",
		body: JSON.stringify({ enabled })
	}, user, apiToken),
	adminDeleteProduct: (id, user, apiToken) => storeRequest(`/api/admin/store/products/${encodeURIComponent(id)}`, { method: "DELETE" }, user, apiToken),
	adminUploadAsset: (payload, user, apiToken) => storeRequest("/api/admin/store/upload", {
		method: "POST",
		body: JSON.stringify(payload)
	}, user, apiToken)
};
var RARITY_STYLE = {
	COMMON: {
		label: "COMMON",
		faLabel: "معمولی",
		text: "text-slate-300",
		border: "border-slate-500/30",
		bg: "bg-slate-500/10",
		glow: "from-slate-500/10"
	},
	RARE: {
		label: "RARE",
		faLabel: "کمیاب",
		text: "text-sky-300",
		border: "border-sky-500/35",
		bg: "bg-sky-500/10",
		glow: "from-sky-500/15"
	},
	EPIC: {
		label: "EPIC",
		faLabel: "حماسی",
		text: "text-purple-300",
		border: "border-purple-500/40",
		bg: "bg-purple-500/15",
		glow: "from-purple-500/20"
	},
	LEGENDARY: {
		label: "LEGENDARY",
		faLabel: "افسانه‌ای",
		text: "text-amber-300",
		border: "border-amber-500/40",
		bg: "bg-amber-500/10",
		glow: "from-amber-500/15"
	},
	MYTHIC: {
		label: "MYTHIC",
		faLabel: "اساطیری",
		text: "text-fuchsia-300",
		border: "border-fuchsia-500/45",
		bg: "bg-fuchsia-500/15",
		glow: "from-fuchsia-500/25"
	}
};
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ArrowLeft = createLucideIcon("arrow-left", [["path", {
	d: "m12 19-7-7 7-7",
	key: "1l729n"
}], ["path", {
	d: "M19 12H5",
	key: "x3x0zl"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var CircleAlert = createLucideIcon("circle-alert", [
	["circle", {
		cx: "12",
		cy: "12",
		r: "10",
		key: "1mglay"
	}],
	["line", {
		x1: "12",
		x2: "12",
		y1: "8",
		y2: "12",
		key: "1pkeuh"
	}],
	["line", {
		x1: "12",
		x2: "12.01",
		y1: "16",
		y2: "16",
		key: "4dfq90"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Database = createLucideIcon("database", [
	["ellipse", {
		cx: "12",
		cy: "5",
		rx: "9",
		ry: "3",
		key: "msslwz"
	}],
	["path", {
		d: "M3 5V19A9 3 0 0 0 21 19V5",
		key: "1wlel7"
	}],
	["path", {
		d: "M3 12A9 3 0 0 0 21 12",
		key: "mv7ke4"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ExternalLink = createLucideIcon("external-link", [
	["path", {
		d: "M15 3h6v6",
		key: "1q9fwt"
	}],
	["path", {
		d: "M10 14 21 3",
		key: "gplh6r"
	}],
	["path", {
		d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6",
		key: "a6xqqp"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var EyeOff = createLucideIcon("eye-off", [
	["path", {
		d: "M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49",
		key: "ct8e1f"
	}],
	["path", {
		d: "M14.084 14.158a3 3 0 0 1-4.242-4.242",
		key: "151rxh"
	}],
	["path", {
		d: "M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143",
		key: "13bj9a"
	}],
	["path", {
		d: "m2 2 20 20",
		key: "1ooewy"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Eye = createLucideIcon("eye", [["path", {
	d: "M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0",
	key: "1nclc0"
}], ["circle", {
	cx: "12",
	cy: "12",
	r: "3",
	key: "1v7zrd"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Feather = createLucideIcon("feather", [
	["path", {
		d: "M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z",
		key: "18jl4k"
	}],
	["path", {
		d: "M16 8 2 22",
		key: "vp34q"
	}],
	["path", {
		d: "M17.5 15H9",
		key: "1oz8nu"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var KeyRound = createLucideIcon("key-round", [["path", {
	d: "M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z",
	key: "1s6t7t"
}], ["circle", {
	cx: "16.5",
	cy: "7.5",
	r: ".5",
	fill: "currentColor",
	key: "w0ekpg"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var LogIn = createLucideIcon("log-in", [
	["path", {
		d: "m10 17 5-5-5-5",
		key: "1bsop3"
	}],
	["path", {
		d: "M15 12H3",
		key: "6jk70r"
	}],
	["path", {
		d: "M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4",
		key: "u53s6r"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var LogOut = createLucideIcon("log-out", [
	["path", {
		d: "m16 17 5-5-5-5",
		key: "1bji2h"
	}],
	["path", {
		d: "M21 12H9",
		key: "dn1m92"
	}],
	["path", {
		d: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4",
		key: "1uf3rs"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Menu = createLucideIcon("menu", [
	["path", {
		d: "M4 5h16",
		key: "1tepv9"
	}],
	["path", {
		d: "M4 12h16",
		key: "1lakjw"
	}],
	["path", {
		d: "M4 19h16",
		key: "1djgab"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Monitor = createLucideIcon("monitor", [
	["rect", {
		width: "20",
		height: "14",
		x: "2",
		y: "3",
		rx: "2",
		key: "48i651"
	}],
	["line", {
		x1: "8",
		x2: "16",
		y1: "21",
		y2: "21",
		key: "1svkeh"
	}],
	["line", {
		x1: "12",
		x2: "12",
		y1: "17",
		y2: "21",
		key: "vw1qmm"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var PenLine = createLucideIcon("pen-line", [["path", {
	d: "M13 21h8",
	key: "1jsn5i"
}], ["path", {
	d: "M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z",
	key: "1a8usu"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var ShoppingBag = createLucideIcon("shopping-bag", [
	["path", {
		d: "M16 10a4 4 0 0 1-8 0",
		key: "1ltviw"
	}],
	["path", {
		d: "M3.103 6.034h17.794",
		key: "awc11p"
	}],
	["path", {
		d: "M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z",
		key: "o988cm"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var SlidersHorizontal = createLucideIcon("sliders-horizontal", [
	["path", {
		d: "M10 5H3",
		key: "1qgfaw"
	}],
	["path", {
		d: "M12 19H3",
		key: "yhmn1j"
	}],
	["path", {
		d: "M14 3v4",
		key: "1sua03"
	}],
	["path", {
		d: "M16 17v4",
		key: "1q0r14"
	}],
	["path", {
		d: "M21 12h-9",
		key: "1o4lsq"
	}],
	["path", {
		d: "M21 19h-5",
		key: "1rlt1p"
	}],
	["path", {
		d: "M21 5h-7",
		key: "1oszz2"
	}],
	["path", {
		d: "M8 10v4",
		key: "tgpxqk"
	}],
	["path", {
		d: "M8 12H3",
		key: "a7s4jb"
	}]
]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Star = createLucideIcon("star", [["path", {
	d: "M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z",
	key: "r04s7s"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Zap = createLucideIcon("zap", [["path", {
	d: "M4 14a1 1 0 0 1-.78-1.63l9.9-10.2a.5.5 0 0 1 .86.46l-1.92 6.02A1 1 0 0 0 13 10h7a1 1 0 0 1 .78 1.63l-9.9 10.2a.5.5 0 0 1-.86-.46l1.92-6.02A1 1 0 0 0 11 14z",
	key: "1xq2db"
}]]);
// src/website/components/Layout.tsx
var import_jsx_runtime = require_jsx_runtime();
function WebsiteLayout({ route, onNavigate, user, latestVersion, children }) {
	const [mobileOpen, setMobileOpen] = import_react.useState(false);
	const navClick = (next, scrollToId) => {
		setMobileOpen(false);
		onNavigate(next, scrollToId);
	};
	const linkClass = (active) => `text-sm font-medium whitespace-nowrap shrink-0 pb-0.5 transition-colors duration-200 cursor-pointer border-b ${active ? "text-white border-purple-500" : "text-slate-400 hover:text-white border-transparent hover:border-white/20"}`;
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "min-h-screen flex flex-col bg-[#09090D] text-slate-100",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("header", {
				className: "sticky top-0 z-40 h-16 border-b border-white/[0.07] bg-[#09090D]/85 backdrop-blur-xl",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "max-w-6xl mx-auto h-full px-5 sm:px-8 flex items-center justify-between gap-8",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							onClick: () => navClick({ page: "home" }),
							className: "flex items-center gap-2.5 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 rounded-md",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("img", {
								src: "./koma-logo.svg",
								alt: "KOMA",
								className: "w-7 h-7 shrink-0",
								referrerPolicy: "no-referrer"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "koma-brand-wordmark text-lg font-bold tracking-tight text-white",
								children: "KOMA"
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("nav", {
							"aria-label": "منوی اصلی",
							className: "hidden md:flex items-center gap-7",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => navClick({ page: "home" }),
									className: linkClass(route.page === "home"),
									children: "خانه"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => navClick({ page: "store" }),
									className: linkClass(route.page === "store"),
									children: "فروشگاه"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => navClick({ page: "download" }),
									className: linkClass(route.page === "download"),
									children: "دانلود"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => navClick({ page: "news" }),
									className: linkClass(route.page === "news" || route.page === "news-detail"),
									children: "اخبار"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => navClick({ page: "home" }, "features"),
									className: linkClass(false),
									children: "امکانات"
								}),
								user ? /* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => navClick(user.role === "ADMIN" && route.page === "admin" ? { page: "admin" } : { page: "dashboard" }),
									className: linkClass(route.page === "dashboard" || route.page === "admin"),
									children: user.role === "ADMIN" ? "پنل من" : "حساب کاربری"
								}) : /* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => navClick({
										page: "auth",
										mode: "login"
									}),
									className: linkClass(route.page === "auth"),
									children: "ورود"
								})
							]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center gap-3 shrink-0",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: () => navClick({ page: "download" }),
								className: "hidden sm:inline-flex items-center justify-center px-4 py-2 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400",
								children: "دانلود لانچر"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: () => setMobileOpen((v) => !v),
								"aria-label": mobileOpen ? "بستن منو" : "باز کردن منو",
								className: "md:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-white/10 text-slate-200 hover:bg-white/5 cursor-pointer",
								children: mobileOpen ? /* @__PURE__ */ import_jsx_runtime.jsx(X, { className: "w-5 h-5" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Menu, { className: "w-5 h-5" })
							})]
						})
					]
				}), mobileOpen && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "md:hidden border-b border-white/[0.08] bg-[#0D0D14] px-5 py-4 space-y-2",
					children: [
						{
							label: "خانه",
							action: () => navClick({ page: "home" })
						},
						{
							label: "فروشگاه KOMA",
							action: () => navClick({ page: "store" })
						},
						{
							label: "دانلود",
							action: () => navClick({ page: "download" })
						},
						{
							label: "اخبار",
							action: () => navClick({ page: "news" })
						},
						{
							label: "امکانات",
							action: () => navClick({ page: "home" }, "features")
						},
						user ? {
							label: "داشبورد کاربری",
							action: () => navClick({ page: "dashboard" })
						} : {
							label: "ورود و ثبت‌نام",
							action: () => navClick({
								page: "auth",
								mode: "login"
							})
						},
						...user?.role === "ADMIN" ? [{
							label: "پنل مدیریت",
							action: () => navClick({ page: "admin" })
						}] : []
					].map((item) => /* @__PURE__ */ import_jsx_runtime.jsx("button", {
						type: "button",
						onClick: item.action,
						className: "block w-full text-right px-3 py-2.5 rounded-lg text-sm font-medium text-slate-200 hover:bg-white/[0.06] cursor-pointer",
						children: item.label
					}, item.label))
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("main", {
				className: "flex-1",
				children
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("footer", {
				className: "border-t border-white/[0.07] bg-[#0B0B11] mt-20",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "max-w-6xl mx-auto px-5 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-4 gap-10",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "md:col-span-2 space-y-3",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center gap-2.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("img", {
										src: "./koma-logo.svg",
										alt: "KOMA",
										className: "w-6 h-6",
										referrerPolicy: "no-referrer"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "koma-brand-wordmark font-bold text-white",
										children: "KOMA Launcher"
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("p", {
									className: "text-sm text-slate-400 leading-relaxed max-w-md",
									children: "لانچر مدرن ماینکرفت برای ویندوز ۱۰ و ۱۱ با مدیریت ایزوله پروفایل‌ها، نصب مستقیم ماد و مودپک از Modrinth و آپدیت خودکار امن."
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("p", {
									className: "text-xs text-slate-500 tabular-nums",
									children: [
										"نسخه فعلی ",
										latestVersion,
										" · پشتیبانی از Java 8 / 17 / 21"
									]
								})
							]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-3",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
								className: "text-sm font-semibold text-white",
								children: "دسترسی سریع"
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("ul", {
								className: "space-y-2 text-sm text-slate-400",
								children: [
									/* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => navClick({ page: "home" }),
										className: "hover:text-white cursor-pointer",
										children: "صفحه اصلی"
									}) }),
									/* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => navClick({ page: "store" }),
										className: "hover:text-white cursor-pointer",
										children: "فروشگاه KOMA Store"
									}) }),
									/* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => navClick({ page: "download" }),
										className: "hover:text-white cursor-pointer",
										children: "دانلود نسخه ویندوز"
									}) }),
									/* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => navClick({ page: "news" }),
										className: "hover:text-white cursor-pointer",
										children: "اخبار و تغییرات"
									}) }),
									/* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("a", {
										href: "./launcher.html",
										className: "hover:text-white transition-colors",
										children: "پیش‌نمایش محیط لانچر"
									}) })
								]
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-3",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
								className: "text-sm font-semibold text-white",
								children: "حساب کاربری"
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("ul", {
								className: "space-y-2 text-sm text-slate-400",
								children: [
									/* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => navClick(user ? { page: "dashboard" } : {
											page: "auth",
											mode: "login"
										}),
										className: "hover:text-white cursor-pointer",
										children: user ? "داشبورد کاربری" : "ورود به حساب"
									}) }),
									!user && /* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => navClick({
											page: "auth",
											mode: "login"
										}),
										className: "hover:text-white cursor-pointer",
										children: "پنل مدیریت (GitHub)"
									}) }),
									user?.role === "ADMIN" && /* @__PURE__ */ import_jsx_runtime.jsx("li", { children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => navClick({ page: "admin" }),
										className: "hover:text-white cursor-pointer",
										children: "پنل مدیریت"
									}) })
								]
							})]
						})
					]
				}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "border-t border-white/[0.06]",
					children: /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "max-w-6xl mx-auto px-5 sm:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "© ۲۰۲۵–۲۰۲۶ KOMA Launcher. تمامی حقوق محفوظ است." }), /* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "این پروژه مستقل است و وابستگی رسمی به Mojang یا Microsoft ندارد." })]
					})
				})]
			})
		]
	});
}
// src/website/pages/HomePage.tsx
function HomePage({ latestRelease, news, onNavigate }) {
	const version = latestRelease?.version || "1.0.0";
	const featuredNews = news.slice(0, 3);
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "relative",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "pointer-events-none absolute inset-x-0 top-0 h-[560px] koma-hero-glow",
				"aria-hidden": "true"
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("section", {
				className: "relative max-w-6xl mx-auto px-5 sm:px-8 pt-14 sm:pt-20 pb-16",
				children: /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "lg:col-span-6 space-y-6",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsxs("p", {
								className: "text-xs sm:text-sm text-purple-300/90 font-medium tabular-nums",
								children: [
									"نسخه رسمی ",
									version,
									" · ویندوز ۱۰ و ۱۱ (۶۴ بیتی)"
								]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("h1", {
								className: "font-bold text-white leading-[1.22] tracking-tight",
								style: {
									fontSize: "clamp(2.25rem, 4.2vw, 3.6rem)",
									textWrap: "balance"
								},
								children: ["تجربه‌ای متفاوت با ", /* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "koma-brand-wordmark text-purple-400",
									children: "KOMA"
								})]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("p", {
								className: "text-base sm:text-lg text-slate-300 leading-relaxed max-w-xl",
								children: "لانچر مدرن ماینکرفت با مدیریت جداگانه پروفایل‌ها، نصب مستقیم ماد و مودپک از Modrinth، اجرای بدون خطای Fabric و Quilt روی ویندوز و سیستم آپدیت خودکار امن."
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex flex-wrap items-center gap-4 pt-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
									type: "button",
									onClick: () => onNavigate({ page: "download" }),
									className: "inline-flex items-center gap-2.5 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-all duration-200 koma-cta-glow whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-purple-400",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx(Download, { className: "w-4 h-4" }), "دانلود لانچر"]
								}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => onNavigate({
										page: "auth",
										mode: "login"
									}),
									className: "inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-medium text-slate-200 border border-white/15 hover:bg-white/[0.06] transition-colors duration-200 whitespace-nowrap shrink-0 cursor-pointer",
									children: "ورود به حساب کاربری"
								})]
							})
						]
					}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "lg:col-span-6",
						children: /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-2xl border border-white/[0.09] bg-[#11111A] overflow-hidden shadow-2xl shadow-purple-950/30",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex items-center justify-between px-4 py-2.5 border-b border-white/[0.07] bg-[#0C0C12]",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center gap-2",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("img", {
										src: "./koma-logo.svg",
										alt: "",
										className: "w-4 h-4",
										referrerPolicy: "no-referrer"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "koma-brand-wordmark text-xs font-semibold text-slate-300",
										children: "KOMA Launcher"
									})]
								}), /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
									className: "font-mono text-[11px] text-slate-500 tabular-nums",
									children: ["v", version]
								})]
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "relative aspect-[16/9] bg-[#0D0D14]",
								children: [
									/* @__PURE__ */ import_jsx_runtime.jsx("img", {
										src: "./src/assets/images/koma_web_hero_1797664575321.jpg",
										alt: "محیط گرافیکی لانچر ماینکرفت KOMA",
										referrerPolicy: "no-referrer",
										className: "w-full h-full object-cover"
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("div", { className: "absolute inset-0 bg-gradient-to-t from-[#09090D]/90 via-[#09090D]/25 to-transparent" }),
									/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
										className: "absolute bottom-4 inset-x-5 flex items-end justify-between gap-4",
										children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "space-y-1",
											children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
												className: "text-xs text-slate-300",
												children: "پروفایل فعال · Fabric 1.21"
											}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
												className: "text-lg font-bold text-white",
												children: "آماده برای اجرای بازی"
											})]
										}), /* @__PURE__ */ import_jsx_runtime.jsxs("a", {
											href: "./launcher.html",
											className: "inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors whitespace-nowrap shrink-0",
											children: ["پیش‌نمایش محیط", /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-3.5 h-3.5" })]
										})]
									})
								]
							})]
						})
					})]
				})
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("section", {
				className: "max-w-6xl mx-auto px-5 sm:px-8 pb-20",
				children: /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "grid grid-cols-2 lg:grid-cols-4 border-y border-white/[0.08] divide-y sm:divide-y-0 lg:divide-x lg:divide-x-reverse divide-white/[0.08]",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "py-6 px-4 sm:px-6",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-xs text-slate-500 mb-1",
								children: "آخرین نسخه منتشرشده"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "font-mono text-lg font-semibold text-white tabular-nums",
								children: version
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "py-6 px-4 sm:px-6",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-xs text-slate-500 mb-1",
								children: "تاریخ انتشار"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-base font-semibold text-white",
								children: latestRelease?.releaseDateFa || "۲۸ آذر ۱۴۰۵"
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "py-6 px-4 sm:px-6",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-xs text-slate-500 mb-1",
								children: "سیستم‌عامل پشتیبانی‌شده"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-base font-semibold text-white",
								children: "Windows 10 / 11 x64"
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "py-6 px-4 sm:px-6",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-xs text-slate-500 mb-1",
								children: "تأیید اصالت فایل"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "font-mono text-base font-semibold text-purple-300",
								children: "SHA-256"
							})]
						})
					]
				})
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("section", {
				id: "features",
				className: "max-w-6xl mx-auto px-5 sm:px-8 py-12 scroll-mt-20",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "max-w-2xl mb-10 space-y-2",
					children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
						className: "text-2xl sm:text-3xl font-bold text-white",
						style: { textWrap: "balance" },
						children: "امکانات اصلی KOMA Launcher"
					}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
						className: "text-sm sm:text-base text-slate-400",
						children: "هر چیزی که برای اجرای سریع، منظم و امن نسخه‌های ماینکرفت و مادها نیاز دارید در یک محیط یکپارچه."
					})]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "grid grid-cols-1 md:grid-cols-3 gap-5",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "md:col-span-2 rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center justify-between",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs text-slate-500 tabular-nums",
										children: "۰۱. دانلود و نصب هوشمند"
									}), /* @__PURE__ */ import_jsx_runtime.jsx(Zap, { className: "w-5 h-5 text-purple-400" })]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
									className: "text-xl font-bold text-white",
									children: "موتور دانلود سریع و مقاوم در برابر قطعی"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("p", {
									className: "text-sm text-slate-400 leading-relaxed max-w-2xl",
									children: "دانلود هم‌زمان کتابخانه‌ها، مودپک‌های Modrinth و فایل‌های صوتی با بافر ۱۲۸ کیلوبایتی، قابلیت ادامه دانلودهای نصفه‌کاره و بررسی دقیق هش قبل از جایگزینی فایل."
								})
							]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center justify-between",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs text-slate-500 tabular-nums",
										children: "۰۲. امنیت"
									}), /* @__PURE__ */ import_jsx_runtime.jsx(ShieldCheck, { className: "w-5 h-5 text-purple-400" })]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
									className: "text-lg font-bold text-white",
									children: "آپدیت خودکار با SHA-256"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("p", {
									className: "text-sm text-slate-400 leading-relaxed",
									children: "بررسی نسخه جدید، دانلود امن و نصب بی‌صدا پس از بسته‌شدن کامل لانچر بدون آسیب به تنظیمات شما."
								})
							]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center justify-between",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs text-slate-500 tabular-nums",
										children: "۰۳. مدیریت جاوا"
									}), /* @__PURE__ */ import_jsx_runtime.jsx(Cpu, { className: "w-5 h-5 text-purple-400" })]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
									className: "text-lg font-bold text-white",
									children: "پشتیبانی از Java 8، 17 و 21"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("p", {
									className: "text-sm text-slate-400 leading-relaxed",
									children: "تشخیص خودکار نسخه‌های جاوای نصب‌شده روی ویندوز و رفع خطای CreateProcess error=206 در پروفایل‌های پرماد."
								})
							]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "md:col-span-2 rounded-2xl border border-white/[0.08] bg-[#111119] p-7 space-y-4",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center justify-between",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs text-slate-500 tabular-nums",
										children: "۰۴. محتوای ماینکرفت"
									}), /* @__PURE__ */ import_jsx_runtime.jsx(Layers, { className: "w-5 h-5 text-purple-400" })]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
									className: "text-xl font-bold text-white",
									children: "مدیریت یکپارچه ماد، شیدر، دنیا و سرورها"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("p", {
									className: "text-sm text-slate-400 leading-relaxed max-w-2xl",
									children: "هر پروفایل پوشه کاملاً جداگانه دارد. می‌توانید مستقیم از Modrinth ماد نصب کنید، فایل‌های نصب‌شده را فعال یا غیرفعال کنید و از دنیاهای خود نسخه پشتیبان ZIP بگیرید."
								})
							]
						})
					]
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("section", {
				className: "max-w-6xl mx-auto px-5 sm:px-8 py-16",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-10",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "space-y-2",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
							className: "text-2xl sm:text-3xl font-bold text-white",
							children: "آخرین اخبار و آپدیت‌ها"
						}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
							className: "text-sm text-slate-400",
							children: "اطلاعیه‌های رسمی، گزارش تغییرات نسخه‌ها و بهبودهای فنی لانچر."
						})]
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => onNavigate({ page: "news" }),
						className: "inline-flex items-center gap-1.5 text-sm font-medium text-purple-400 hover:text-purple-300 cursor-pointer whitespace-nowrap shrink-0",
						children: ["مشاهده همه اخبار", /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-4 h-4" })]
					})]
				}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "grid grid-cols-1 md:grid-cols-3 gap-6",
					children: featuredNews.map((item) => /* @__PURE__ */ import_jsx_runtime.jsxs("article", {
						onClick: () => onNavigate({
							page: "news-detail",
							id: item.id
						}),
						className: "group rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden cursor-pointer hover:border-purple-500/40 transition-colors duration-200 flex flex-col",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
							className: "aspect-[16/10] bg-[#181824] overflow-hidden",
							children: item.imageUrl ? /* @__PURE__ */ import_jsx_runtime.jsx("img", {
								src: item.imageUrl,
								alt: item.title,
								referrerPolicy: "no-referrer",
								className: "w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
							}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", { className: "w-full h-full bg-gradient-to-br from-purple-950/60 to-[#0E0E16]" })
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "p-5 flex-1 flex flex-col justify-between gap-4",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "space-y-2",
								children: [
									/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
										className: "text-xs text-slate-400",
										children: [
											/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: item.category }),
											/* @__PURE__ */ import_jsx_runtime.jsx("span", {
												className: "mx-1.5",
												"aria-hidden": "true",
												children: "·"
											}),
											/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: item.dateFa })
										]
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
										className: "text-base font-bold text-white group-hover:text-purple-300 transition-colors",
										children: item.title
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("p", {
										className: "text-sm text-slate-400 leading-relaxed line-clamp-2",
										children: item.summary
									})
								]
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
								className: "text-xs font-medium text-purple-400 inline-flex items-center gap-1",
								children: ["ادامه مطلب", /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-3.5 h-3.5" })]
							})]
						})]
					}, item.id))
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("section", {
				className: "max-w-6xl mx-auto px-5 sm:px-8 pt-6",
				children: /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "rounded-2xl border border-white/[0.08] bg-[#111119] px-6 sm:px-12 py-12 flex flex-col md:flex-row items-start md:items-center justify-between gap-6",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "space-y-2 max-w-xl",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
							className: "text-2xl font-bold text-white",
							children: "آماده شروع با KOMA هستید؟"
						}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
							className: "text-sm text-slate-400 leading-relaxed",
							children: "فایل نصب ویندوز را دریافت کنید و در کمتر از یک دقیقه اولین پروفایل ماینکرفت خود را بسازید."
						})]
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => onNavigate({ page: "download" }),
						className: "inline-flex items-center gap-2 px-6 py-3 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors koma-cta-glow whitespace-nowrap shrink-0 cursor-pointer",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx(Download, { className: "w-4 h-4" }), "رفتن به صفحه دانلود"]
					})]
				})
			})
		]
	});
}
// src/utils/mcJsonModel.ts
var BOX_FACE_ORDER = [
	"east",
	"west",
	"up",
	"down",
	"south",
	"north"
];
function normalizeTexSlot(rawTex) {
	if (!rawTex) return "primary";
	const clean = rawTex.replace(/^#/, "").toLowerCase();
	if (clean.includes("glow") || clean.includes("emissive")) return "glow";
	if (clean.includes("metal") || clean.includes("trim") || clean.includes("steel")) return "metal";
	if (clean.includes("secondary")) return "secondary";
	return "primary";
}
function loadPixelTexture(url) {
	return new Promise((resolve) => {
		const loader = new TextureLoader();
		loader.setCrossOrigin("anonymous");
		loader.load(url, (tex) => {
			tex.magFilter = NearestFilter;
			tex.minFilter = NearestFilter;
			tex.generateMipmaps = false;
			tex.colorSpace = SRGBColorSpace;
			tex.needsUpdate = true;
			resolve(tex);
		}, void 0, () => resolve(null));
	});
}
/**
* Fetches a Minecraft Java Edition JSON 3D item/cosmetic model and constructs a crisp
* pixelated Three.js Group with arbitrary element bounds and pivot rotations.
*/
async function buildMcJsonModelGroup(modelUrl, options = {}) {
	const res = await fetch(modelUrl, { cache: "no-store" });
	if (!res.ok) throw new Error(`Failed to fetch Minecraft JSON model (${res.status})`);
	const model = await res.json();
	if (!model || !Array.isArray(model.elements) || model.elements.length === 0) throw new Error("Invalid Minecraft JSON model: missing elements");
	const slotUrls = options.modelTextures || {};
	const loadedTextures = {};
	await Promise.all([
		"primary",
		"secondary",
		"metal",
		"glow"
	].map(async (slot) => {
		const url = slotUrls[slot];
		if (!url) return;
		const tex = await loadPixelTexture(url);
		if (tex) loadedTextures[slot] = tex;
	}));
	const primaryColor = options.primaryColor || "#7C3AED";
	const secondaryColor = options.secondaryColor || "#1E1B2E";
	const accentColor = options.accentColor || "#E879F9";
	const makeSlotMaterial = (slot) => {
		const tex = loadedTextures[slot];
		if (slot === "glow") return new MeshStandardMaterial({
			color: tex ? "#ffffff" : accentColor,
			map: tex || null,
			emissive: new Color(tex ? "#ffffff" : accentColor),
			emissiveMap: tex || null,
			emissiveIntensity: tex ? .85 : 1.05,
			roughness: .25,
			metalness: .05,
			transparent: Boolean(tex),
			alphaTest: tex ? .1 : 0
		});
		if (slot === "metal") return new MeshStandardMaterial({
			color: tex ? "#ffffff" : "#94A3B8",
			map: tex || null,
			roughness: .28,
			metalness: .82,
			transparent: Boolean(tex),
			alphaTest: tex ? .1 : 0
		});
		if (slot === "secondary") return new MeshStandardMaterial({
			color: tex ? "#ffffff" : secondaryColor,
			map: tex || null,
			roughness: .72,
			metalness: .12,
			transparent: Boolean(tex),
			alphaTest: tex ? .1 : 0
		});
		return new MeshStandardMaterial({
			color: tex ? "#ffffff" : primaryColor,
			map: tex || null,
			roughness: .65,
			metalness: .18,
			transparent: Boolean(tex),
			alphaTest: tex ? .1 : 0
		});
	};
	const materialCache = {
		primary: makeSlotMaterial("primary"),
		secondary: makeSlotMaterial("secondary"),
		metal: makeSlotMaterial("metal"),
		glow: makeSlotMaterial("glow")
	};
	const root = new Group();
	root.name = model.credit || "mcjson_cosmetic";
	for (const el of model.elements) {
		if (!Array.isArray(el.from) || !Array.isArray(el.to)) continue;
		const minX = Math.min(el.from[0], el.to[0]);
		const maxX = Math.max(el.from[0], el.to[0]);
		const minY = Math.min(el.from[1], el.to[1]);
		const maxY = Math.max(el.from[1], el.to[1]);
		const minZ = Math.min(el.from[2], el.to[2]);
		const maxZ = Math.max(el.from[2], el.to[2]);
		const sx = Math.max(.004, (maxX - minX) / 16);
		const sy = Math.max(.004, (maxY - minY) / 16);
		const sz = Math.max(.004, (maxZ - minZ) / 16);
		const cx = (minX + maxX) / 32 - .5;
		const cy = (minY + maxY) / 32 - .5;
		const cz = (minZ + maxZ) / 32 - .5;
		const geom = new BoxGeometry(sx, sy, sz);
		const faces = el.faces || {};
		const faceSlots = BOX_FACE_ORDER.map((dir) => normalizeTexSlot(faces[dir]?.texture));
		const material = new Set(faceSlots).size === 1 ? materialCache[faceSlots[0]] : faceSlots.map((slot) => materialCache[slot]);
		const mesh = new Mesh(geom, material);
		mesh.name = el.name || "element";
		if (el.rotation && Array.isArray(el.rotation.origin)) {
			const px = el.rotation.origin[0] / 16 - .5;
			const py = el.rotation.origin[1] / 16 - .5;
			const pz = el.rotation.origin[2] / 16 - .5;
			const pivot = new Group();
			pivot.position.set(px, py, pz);
			mesh.position.set(cx - px, cy - py, cz - pz);
			pivot.add(mesh);
			const rad = MathUtils.degToRad(el.rotation.angle || 0);
			if (el.rotation.axis === "x") pivot.rotation.x = rad;
			else if (el.rotation.axis === "y") pivot.rotation.y = rad;
			else if (el.rotation.axis === "z") pivot.rotation.z = rad;
			root.add(pivot);
		} else {
			mesh.position.set(cx, cy, cz);
			root.add(mesh);
		}
	}
	return root;
}
// src/website/components/StoreCosmeticPreview.tsx
function getCategoryIcon(category) {
	switch (category) {
		case "skins": return User;
		case "capes": return Shield;
		case "glasses": return Glasses;
		case "hats": return Crown;
		case "wings": return Feather;
		case "back": return Box;
		default: return Sparkles;
	}
}
function buildMiniSkinPreview(primary, secondary, accent) {
	const group = new Group();
	const matBody = new MeshStandardMaterial({
		color: secondary,
		roughness: .72,
		metalness: .08
	});
	const matPrimary = new MeshStandardMaterial({
		color: primary,
		roughness: .78,
		metalness: .08
	});
	const matAccent = new MeshStandardMaterial({
		color: accent,
		emissive: accent,
		emissiveIntensity: .55,
		roughness: .35
	});
	const head = new Mesh(new BoxGeometry(.8, .8, .8), matPrimary);
	head.position.set(0, 1.1, 0);
	group.add(head);
	const visor = new Mesh(new BoxGeometry(.68, .16, .08), matAccent);
	visor.position.set(0, 1.12, .4);
	group.add(visor);
	const torso = new Mesh(new BoxGeometry(.8, 1.2, .4), matBody);
	torso.position.set(0, .1, 0);
	group.add(torso);
	const stripe = new Mesh(new BoxGeometry(.24, .85, .42), matAccent);
	stripe.position.set(0, .15, 0);
	group.add(stripe);
	const armGeom = new BoxGeometry(.4, 1.15, .4);
	const armL = new Mesh(armGeom, matPrimary);
	armL.position.set(-.62, .1, 0);
	const armR = new Mesh(armGeom, matPrimary);
	armR.position.set(.62, .1, 0);
	group.add(armL, armR);
	const legGeom = new BoxGeometry(.38, 1.1, .38);
	const legL = new Mesh(legGeom, matPrimary);
	legL.position.set(-.21, -1.05, 0);
	const legR = new Mesh(legGeom, matPrimary);
	legR.position.set(.21, -1.05, 0);
	group.add(legL, legR);
	return group;
}
function buildMiniCapePreview(primary, secondary, accent) {
	const group = new Group();
	const canvas = document.createElement("canvas");
	canvas.width = 64;
	canvas.height = 102;
	const ctx = canvas.getContext("2d");
	if (ctx) {
		const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
		grad.addColorStop(0, primary);
		grad.addColorStop(.55, secondary);
		grad.addColorStop(1, primary);
		ctx.fillStyle = grad;
		ctx.fillRect(0, 0, canvas.width, canvas.height);
		ctx.strokeStyle = accent;
		ctx.lineWidth = 4;
		ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);
		ctx.fillStyle = accent;
		ctx.beginPath();
		ctx.moveTo(32, 26);
		ctx.lineTo(48, 50);
		ctx.lineTo(32, 74);
		ctx.lineTo(16, 50);
		ctx.closePath();
		ctx.fill();
	}
	const tex = new CanvasTexture(canvas);
	tex.magFilter = NearestFilter;
	tex.minFilter = NearestFilter;
	tex.colorSpace = SRGBColorSpace;
	const cape = new Mesh(new BoxGeometry(1, 1.6, .08), new MeshStandardMaterial({
		map: tex,
		roughness: .7,
		metalness: .08
	}));
	cape.rotation.x = .14;
	group.add(cape);
	return group;
}
/**
* Interactive 3D preview component for KOMA Store product details modal and cards.
* Supports GLB/GLTF models, procedural 3D cosmetics, skins, capes, and graceful fallback visuals.
*/
function StoreCosmeticPreview({ product, interactive = false, className = "" }) {
	const containerRef = import_react.useRef(null);
	const [fallbackMode, setFallbackMode] = import_react.useState(false);
	const showStaticImage = !interactive && Boolean(product.imageUrl);
	import_react.useEffect(() => {
		if (showStaticImage || !interactive) return;
		const container = containerRef.current;
		if (!container) return;
		let renderer = null;
		try {
			renderer = new WebGLRenderer({
				antialias: true,
				alpha: true,
				powerPreference: "low-power"
			});
		} catch {
			setFallbackMode(true);
			return;
		}
		const width = Math.max(container.clientWidth, 240);
		const height = Math.max(container.clientHeight, 240);
		renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
		renderer.setSize(width, height);
		renderer.outputColorSpace = SRGBColorSpace;
		container.innerHTML = "";
		container.appendChild(renderer.domElement);
		const scene = new Scene();
		const camera = new PerspectiveCamera(36, width / height, .1, 100);
		camera.position.set(1.9, 1.2, 3.2);
		const controls = new OrbitControls(camera, renderer.domElement);
		controls.enableDamping = true;
		controls.enablePan = false;
		controls.minDistance = 1.4;
		controls.maxDistance = 7.5;
		controls.autoRotate = true;
		controls.autoRotateSpeed = 1.6;
		scene.add(new AmbientLight("#e2e8f0", .9));
		const keyLight = new DirectionalLight("#f8fafc", 1.8);
		keyLight.position.set(4, 6, 5);
		scene.add(keyLight);
		const rimLight = new DirectionalLight("#a855f7", 1.5);
		rimLight.position.set(-4, 2, -4);
		scene.add(rimLight);
		const fillLight = new PointLight(product.accentColor || "#c084fc", 1.8, 12);
		fillLight.position.set(0, -1.5, 2.5);
		scene.add(fillLight);
		const ring = new Mesh(new RingGeometry(.85, .98, 48), new MeshBasicMaterial({
			color: "#a855f7",
			transparent: true,
			opacity: .35,
			side: 2
		}));
		ring.rotation.x = -Math.PI / 2;
		ring.position.y = -1.65;
		scene.add(ring);
		const holder = new Group();
		scene.add(holder);
		let activeModel = null;
		let disposed = false;
		const fitAndCenter = (obj, targetSize = 1.8) => {
			const box = new Box3().setFromObject(obj);
			const size = new Vector3();
			const center = new Vector3();
			box.getSize(size);
			box.getCenter(center);
			const scale = targetSize / Math.max(size.x, size.y, size.z, .001);
			obj.scale.setScalar(scale);
			obj.position.sub(center.multiplyScalar(scale));
			const fittedBox = new Box3().setFromObject(obj);
			ring.position.y = fittedBox.min.y - .18;
		};
		const loadProcedural = () => {
			let group;
			if (product.category === "skins" || product.geometryKey === "skin_preset") group = buildMiniSkinPreview(product.primaryColor, product.secondaryColor, product.accentColor);
			else if (product.category === "capes") group = buildMiniCapePreview(product.primaryColor, product.secondaryColor, product.accentColor);
			else {
				const fakeItem = {
					id: product.id,
					name: product.name,
					category: product.category === "wings" ? "back" : product.category === "accessories" ? "other" : product.category,
					description: "",
					geometryKey: product.geometryKey || "other_crystal",
					attachment: product.attachment,
					primaryColor: product.primaryColor,
					secondaryColor: product.secondaryColor,
					accentColor: product.accentColor,
					supportsColor: true,
					animated: product.animated,
					defaultTransform: {
						posX: 0,
						posY: 0,
						posZ: 0,
						rotX: 0,
						rotY: 0,
						rotZ: 0,
						scale: 1
					},
					tags: [],
					addedAt: ""
				};
				group = buildThreeCosmeticGroup(fakeItem, {
					primary: product.primaryColor,
					secondary: product.secondaryColor,
					accent: product.accentColor
				});
			}
			fitAndCenter(group, product.category === "skins" ? 2.4 : 1.9);
			activeModel = group;
			holder.add(group);
		};
		if (Boolean(product.modelUrl) && (product.modelFormat === "mcjson" || product.modelUrl.toLowerCase().endsWith(".json"))) buildMcJsonModelGroup(product.modelUrl, {
			modelTextures: product.modelTextures,
			primaryColor: product.primaryColor,
			secondaryColor: product.secondaryColor,
			accentColor: product.accentColor
		}).then((group) => {
			if (disposed) {
				disposeThreeObject(group);
				return;
			}
			activeModel = group;
			fitAndCenter(activeModel, 2.15);
			holder.add(activeModel);
		}).catch(() => {
			if (disposed) return;
			loadProcedural();
		});
		else if (product.modelUrl && (product.modelFormat === "glb" || product.modelFormat === "gltf")) new GLTFLoader().load(product.modelUrl, (gltf) => {
			if (disposed) return;
			activeModel = gltf.scene;
			fitAndCenter(activeModel, 2);
			holder.add(activeModel);
		}, void 0, () => {
			if (disposed) return;
			loadProcedural();
		});
		else loadProcedural();
		const onResize = () => {
			if (!container || !renderer) return;
			const w = Math.max(container.clientWidth, 160);
			const h = Math.max(container.clientHeight, 160);
			camera.aspect = w / h;
			camera.updateProjectionMatrix();
			renderer.setSize(w, h);
		};
		const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
		ro?.observe(container);
		let rafId = 0;
		const clock = new Clock();
		const tick = () => {
			if (disposed || !renderer) return;
			const elapsed = clock.getElapsedTime();
			if (activeModel) animateCosmeticGroup(activeModel, elapsed, false);
			controls.update();
			renderer.render(scene, camera);
			rafId = requestAnimationFrame(tick);
		};
		tick();
		return () => {
			disposed = true;
			cancelAnimationFrame(rafId);
			ro?.disconnect();
			controls.dispose();
			if (activeModel) disposeThreeObject(activeModel);
			disposeThreeObject(ring);
			renderer?.dispose();
		};
	}, [
		interactive,
		showStaticImage,
		product
	]);
	const Icon = getCategoryIcon(product.category);
	if (showStaticImage) return /* @__PURE__ */ import_jsx_runtime.jsx("div", {
		className: `relative overflow-hidden bg-[#0D0B14] ${className}`,
		children: /* @__PURE__ */ import_jsx_runtime.jsx("img", {
			src: product.imageUrl,
			alt: product.name,
			className: "w-full h-full object-cover",
			referrerPolicy: "no-referrer"
		})
	});
	if (interactive && !fallbackMode) return /* @__PURE__ */ import_jsx_runtime.jsx("div", {
		ref: containerRef,
		className: `relative overflow-hidden bg-[radial-gradient(circle_at_50%_40%,rgba(124,58,237,0.22),#09090D_72%)] ${className}`
	});
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: `relative overflow-hidden flex items-center justify-center ${className}`,
		style: { background: `radial-gradient(circle at 50% 42%, ${product.secondaryColor}99 0%, ${product.primaryColor}55 38%, #09090D 82%)` },
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "absolute w-32 h-32 rounded-full blur-2xl opacity-50",
				style: { backgroundColor: product.accentColor }
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "relative w-20 h-20 rounded-2xl border border-white/15 flex items-center justify-center shadow-2xl backdrop-blur-sm transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3",
				style: {
					background: `linear-gradient(135deg, ${product.primaryColor}ee, ${product.secondaryColor}dd)`,
					boxShadow: `0 12px 36px -8px ${product.accentColor}80`
				},
				children: /* @__PURE__ */ import_jsx_runtime.jsx(Icon, { className: "w-9 h-9 text-white drop-shadow" })
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "absolute bottom-3 left-3 flex items-center gap-1.5",
				children: [
					/* @__PURE__ */ import_jsx_runtime.jsx("span", {
						className: "w-2.5 h-2.5 rounded-full border border-white/25",
						style: { backgroundColor: product.primaryColor }
					}),
					/* @__PURE__ */ import_jsx_runtime.jsx("span", {
						className: "w-2.5 h-2.5 rounded-full border border-white/25",
						style: { backgroundColor: product.secondaryColor }
					}),
					/* @__PURE__ */ import_jsx_runtime.jsx("span", {
						className: "w-2.5 h-2.5 rounded-full border border-white/25",
						style: { backgroundColor: product.accentColor }
					})
				]
			})
		]
	});
}
// src/website/components/ProductDetailModal.tsx
function ProductDetailModal({ product, categoryLabel, user, apiToken, onClose, onClaimed, onNavigate, onRequireLogin }) {
	const [activeImage, setActiveImage] = import_react.useState("3d");
	const [claiming, setClaiming] = import_react.useState(false);
	const [feedback, setFeedback] = import_react.useState(null);
	const rarity = RARITY_STYLE[product.rarity] || RARITY_STYLE.RARE;
	const isOwned = Boolean(product.owned);
	const handleClaim = async () => {
		setFeedback(null);
		if (!user) {
			onRequireLogin(product.id);
			return;
		}
		if (isOwned) return;
		setClaiming(true);
		try {
			const res = await storeApi.claimProduct(product.id, user, apiToken);
			if (res.ok && res.data?.product) {
				onClaimed(res.data.product);
				setFeedback({
					type: "ok",
					text: res.data.message || `${product.name} با موفقیت به انبار حساب KOMA شما اضافه شد!`
				});
			} else if (res.code === "ALREADY_OWNED") {
				onClaimed({
					...product,
					owned: true
				});
				setFeedback({
					type: "ok",
					text: "این آیتم قبلاً در انبار شما ثبت شده است."
				});
			} else setFeedback({
				type: "err",
				text: res.error || "دریافت آیتم با خطا مواجه شد."
			});
		} finally {
			setClaiming(false);
		}
	};
	const gallery = Array.from(new Set([product.imageUrl, ...product.galleryImages || []].filter(Boolean)));
	return /* @__PURE__ */ import_jsx_runtime.jsx("div", {
		className: "fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-black/80 backdrop-blur-md",
		role: "dialog",
		"aria-modal": "true",
		"aria-label": product.name,
		onClick: (e) => {
			if (e.target === e.currentTarget) onClose();
		},
		children: /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
			className: "relative w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl border border-purple-500/25 bg-[#0C0B12] shadow-2xl shadow-purple-950/60",
			children: [/* @__PURE__ */ import_jsx_runtime.jsx("button", {
				type: "button",
				onClick: onClose,
				"aria-label": "بستن",
				className: "absolute top-4 left-4 z-10 w-9 h-9 rounded-full bg-black/60 border border-white/10 text-slate-300 hover:text-white hover:bg-white/10 flex items-center justify-center cursor-pointer transition-colors",
				children: /* @__PURE__ */ import_jsx_runtime.jsx(X, { className: "w-4 h-4" })
			}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "grid grid-cols-1 lg:grid-cols-12",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "lg:col-span-7 border-b lg:border-b-0 lg:border-l border-white/[0.08] bg-[#08070C] flex flex-col",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "relative h-72 sm:h-96 lg:h-[420px] w-full",
						children: [
							activeImage === "3d" ? /* @__PURE__ */ import_jsx_runtime.jsx(StoreCosmeticPreview, {
								product,
								interactive: true,
								className: "w-full h-full"
							}) : /* @__PURE__ */ import_jsx_runtime.jsx("img", {
								src: activeImage,
								alt: product.name,
								className: "w-full h-full object-contain bg-[#08070C]",
								referrerPolicy: "no-referrer"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "pointer-events-none absolute top-4 right-4 flex items-center gap-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("span", {
									className: `inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold tracking-wide border ${rarity.text} ${rarity.border} ${rarity.bg}`,
									children: [/* @__PURE__ */ import_jsx_runtime.jsx(Sparkles, { className: "w-3 h-3" }), rarity.label]
								}), product.modelFormat !== "texture" && /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
									className: "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/65 border border-white/15 text-purple-200",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx(Box, { className: "w-3 h-3" }), product.modelFormat === "glb" || product.modelFormat === "gltf" ? `${product.modelFormat.toUpperCase()} 3D` : "3D PREVIEW"]
								})]
							}),
							activeImage === "3d" && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "pointer-events-none absolute bottom-3 inset-x-4 text-center text-[11px] text-slate-400",
								children: "برای چرخش ۳۶۰ درجه بکشید · اسکرول برای بزرگ‌نمایی"
							})
						]
					}), gallery.length > 0 && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "p-3 border-t border-white/[0.06] flex items-center gap-2 overflow-x-auto",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "button",
							onClick: () => setActiveImage("3d"),
							className: `px-3 py-1.5 rounded-lg text-[11px] font-semibold border cursor-pointer shrink-0 ${activeImage === "3d" ? "border-purple-500 bg-purple-600/20 text-purple-200" : "border-white/10 text-slate-400 hover:text-white"}`,
							children: "پیش‌نمایش 3D"
						}), gallery.map((url) => /* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "button",
							onClick: () => setActiveImage(url),
							className: `w-12 h-10 rounded-lg overflow-hidden border cursor-pointer shrink-0 ${activeImage === url ? "border-purple-500" : "border-white/10 opacity-70 hover:opacity-100"}`,
							children: /* @__PURE__ */ import_jsx_runtime.jsx("img", {
								src: url,
								alt: "",
								className: "w-full h-full object-cover",
								referrerPolicy: "no-referrer"
							})
						}, url))]
					})]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "lg:col-span-5 p-6 sm:p-7 flex flex-col justify-between gap-6",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "space-y-5",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "space-y-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center gap-2 text-xs text-purple-300 font-medium",
									children: [
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: categoryLabel }),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "·" }),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: rarity.faLabel }),
										product.animated && /* @__PURE__ */ import_jsx_runtime.jsxs(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "·" }), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "text-fuchsia-300",
											children: "متحرک (Animated)"
										})] })
									]
								}), /* @__PURE__ */ import_jsx_runtime.jsx("h2", {
									className: "text-2xl font-bold text-white leading-snug",
									dir: "ltr",
									children: product.name
								})]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("p", {
								className: "text-sm text-slate-300 leading-relaxed",
								dir: "ltr",
								children: product.description
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex items-center justify-between p-4 rounded-2xl border border-purple-500/25 bg-purple-500/[0.06]",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "space-y-0.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
										className: "text-[11px] text-slate-400",
										children: "قیمت این آیتم"
									}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
										className: "flex items-baseline gap-2",
										children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "text-2xl font-bold text-white font-mono",
											dir: "ltr",
											children: "$0"
										}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "text-xs font-bold px-2 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-500/30 text-emerald-300",
											children: "FREE"
										})]
									})]
								}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "text-left text-[11px] text-slate-400",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", { children: "دریافت شده" }), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
										className: "font-mono text-sm font-semibold text-purple-200 tabular-nums",
										children: product.claimCount.toLocaleString("en-US")
									})]
								})]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "space-y-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center gap-1.5 text-xs font-semibold text-slate-200",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx(Layers, { className: "w-3.5 h-3.5 text-purple-400" }), "سازگاری و پشتیبانی"]
								}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
									className: "flex flex-wrap gap-1.5",
									children: (product.compatibility || ["KOMA Launcher", "Forge 1.8.9 Mod"]).map((compat) => /* @__PURE__ */ import_jsx_runtime.jsx("span", {
										dir: "ltr",
										className: "px-2.5 py-1 rounded-lg bg-white/[0.04] border border-white/[0.08] text-[11px] text-slate-300",
										children: compat
									}, compat))
								})]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "rounded-2xl border border-white/[0.08] bg-[#12101A] p-3.5 space-y-1.5",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center justify-between gap-2 text-xs",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-slate-400",
										children: "حساب متصل"
									}), !user ? /* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-amber-300 font-medium",
										children: "نیاز به ورود به حساب KOMA"
									}) : /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
										className: "inline-flex items-center gap-1 text-emerald-300 font-semibold",
										children: [
											/* @__PURE__ */ import_jsx_runtime.jsx(ShieldCheck, { className: "w-3.5 h-3.5" }),
											user.username,
											" (KOMA Account)"
										]
									})]
								}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
									className: "text-[11px] text-slate-500",
									children: "پس از دریافت، به‌صورت خودکار در KOMA Launcher و KOMA Clothes همگام می‌شود."
								})]
							}),
							feedback && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: `rounded-xl px-3.5 py-2.5 text-xs leading-relaxed flex items-start gap-2 ${feedback.type === "ok" ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : feedback.type === "warn" ? "bg-amber-500/10 border border-amber-500/30 text-amber-200" : "bg-red-500/10 border border-red-500/30 text-red-200"}`,
								children: [feedback.type === "ok" ? /* @__PURE__ */ import_jsx_runtime.jsx(Check, { className: "w-4 h-4 shrink-0 mt-0.5" }) : /* @__PURE__ */ import_jsx_runtime.jsx(CircleAlert, { className: "w-4 h-4 shrink-0 mt-0.5" }), /* @__PURE__ */ import_jsx_runtime.jsx("span", { children: feedback.text })]
							})
						]
					}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "space-y-2.5",
						children: isOwned ? /* @__PURE__ */ import_jsx_runtime.jsxs(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							disabled: true,
							className: "w-full py-3 rounded-xl bg-emerald-600/20 border border-emerald-500/40 text-emerald-200 text-sm font-bold inline-flex items-center justify-center gap-2",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(Check, { className: "w-4 h-4" }), "OWNED — در انبار شما موجود است"]
						}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "button",
							onClick: () => {
								onClose();
								onNavigate({
									page: "dashboard",
									tab: "inventory"
								});
							},
							className: "w-full py-2.5 rounded-xl border border-purple-500/30 hover:bg-purple-500/10 text-xs font-semibold text-purple-200 cursor-pointer",
							children: "مشاهده در انبار من (My Inventory)"
						})] }) : !user ? /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							onClick: () => onRequireLogin(product.id),
							className: "w-full py-3 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(LogIn, { className: "w-4 h-4" }), "ورود به حساب KOMA برای دریافت"]
						}) : /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							disabled: claiming,
							onClick: handleClaim,
							className: "w-full py-3 rounded-xl bg-gradient-to-l from-purple-600 to-fuchsia-600 hover:from-purple-500 hover:to-fuchsia-500 disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-purple-900/50 transition-all",
							children: [claiming ? /* @__PURE__ */ import_jsx_runtime.jsx(LoaderCircle, { className: "w-4 h-4 animate-spin" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Sparkles, { className: "w-4 h-4" }), claiming ? "در حال ثبت در انبار..." : "GET NOW — FREE ($0)"]
						})
					})]
				})]
			})]
		})
	});
}
// src/website/pages/StorePage.tsx
var SORT_OPTIONS = [
	{
		id: "featured",
		label: "پیشنهادی"
	},
	{
		id: "popular",
		label: "محبوب‌ترین"
	},
	{
		id: "newest",
		label: "جدیدترین"
	},
	{
		id: "rarity",
		label: "کمیاب‌ترین"
	},
	{
		id: "name",
		label: "نام (A–Z)"
	}
];
function StorePage({ user, apiToken, initialProductId, onNavigate, onRequireLogin }) {
	const [categories, setCategories] = import_react.useState([]);
	const [products, setProducts] = import_react.useState([]);
	const [loading, setLoading] = import_react.useState(true);
	const [error, setError] = import_react.useState("");
	const [toast, setToast] = import_react.useState(null);
	const [selectedCategory, setSelectedCategory] = import_react.useState("all");
	const [rarityFilter, setRarityFilter] = import_react.useState("");
	const [sortBy, setSortBy] = import_react.useState("featured");
	const [search, setSearch] = import_react.useState("");
	const [activeProduct, setActiveProduct] = import_react.useState(null);
	const [claimingId, setClaimingId] = import_react.useState(null);
	const loadCategories = import_react.useCallback(async () => {
		const res = await storeApi.getCategories();
		if (res.ok && Array.isArray(res.data)) setCategories(res.data);
	}, []);
	const loadProducts = import_react.useCallback(async () => {
		setLoading(true);
		setError("");
		const res = await storeApi.getProducts({
			category: selectedCategory,
			rarity: rarityFilter || void 0,
			search,
			sort: sortBy
		}, user, apiToken);
		if (res.ok && Array.isArray(res.data)) setProducts(res.data);
		else setError(res.error || "خطا در بارگذاری محصولات فروشگاه.");
		setLoading(false);
	}, [
		selectedCategory,
		rarityFilter,
		search,
		sortBy,
		user,
		apiToken
	]);
	import_react.useEffect(() => {
		loadCategories();
	}, [loadCategories]);
	import_react.useEffect(() => {
		const timer = window.setTimeout(() => {
			loadProducts();
		}, 150);
		return () => window.clearTimeout(timer);
	}, [loadProducts]);
	import_react.useEffect(() => {
		if (!initialProductId) return;
		const match = products.find((p) => p.id === initialProductId || p.slug === initialProductId);
		if (match) setActiveProduct(match);
		else storeApi.getProduct(initialProductId, user, apiToken).then((res) => {
			if (res.ok && res.data) setActiveProduct(res.data);
		});
	}, [
		initialProductId,
		products,
		user,
		apiToken
	]);
	const showToast = (type, text) => {
		setToast({
			type,
			text
		});
		window.setTimeout(() => setToast(null), 4500);
	};
	const categoryMap = import_react.useMemo(() => {
		const map = {};
		for (const c of categories) map[c.id] = c;
		return map;
	}, [categories]);
	const featuredProduct = import_react.useMemo(() => products.find((p) => p.featured) || products[0] || null, [products]);
	const handleProductUpdated = (updated) => {
		setProducts((prev) => prev.map((p) => p.id === updated.id ? {
			...p,
			...updated
		} : p));
		setActiveProduct((prev) => prev && prev.id === updated.id ? {
			...prev,
			...updated
		} : prev);
	};
	const handleQuickClaim = async (e, product) => {
		e.stopPropagation();
		if (product.owned) {
			setActiveProduct(product);
			return;
		}
		if (!user) {
			onRequireLogin(product.id);
			return;
		}
		setClaimingId(product.id);
		try {
			const res = await storeApi.claimProduct(product.id, user, apiToken);
			if (res.ok && res.data?.product) {
				handleProductUpdated(res.data.product);
				showToast("ok", `${product.name} با موفقیت به انبار حساب KOMA شما اضافه شد!`);
			} else if (res.code === "ALREADY_OWNED") handleProductUpdated({
				...product,
				owned: true
			});
			else showToast("err", res.error || "خطا در دریافت آیتم.");
		} finally {
			setClaimingId(null);
		}
	};
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "min-h-screen bg-[#07060B] relative",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				"aria-hidden": "true",
				className: "pointer-events-none fixed inset-x-0 top-16 h-[420px] bg-[radial-gradient(ellipse_65%_55%_at_50%_0%,rgba(147,51,234,0.22),transparent_70%)]"
			}),
			toast && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: `fixed bottom-6 left-6 z-50 px-4 py-3 rounded-2xl border text-xs font-medium shadow-2xl flex items-center gap-2 ${toast.type === "ok" ? "bg-[#0E1A16]/95 border-emerald-500/40 text-emerald-200" : "bg-[#1D0E13]/95 border-red-500/40 text-red-200"}`,
				children: [toast.type === "ok" ? /* @__PURE__ */ import_jsx_runtime.jsx(Check, { className: "w-4 h-4 text-emerald-400" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Sparkles, { className: "w-4 h-4 text-red-400" }), /* @__PURE__ */ import_jsx_runtime.jsx("span", { children: toast.text })]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "relative z-10 border-b border-white/[0.07] bg-[#0A0810]/85 backdrop-blur-md sticky top-16",
				children: /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "max-w-7xl mx-auto px-5 sm:px-8 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar",
					children: categories.map((cat) => {
						const active = selectedCategory === cat.id;
						return /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							onClick: () => setSelectedCategory(cat.id),
							className: `px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer border ${active ? "bg-gradient-to-l from-purple-600 to-violet-600 border-purple-400/50 text-white shadow-lg shadow-purple-900/40" : "bg-[#13101D] border-white/[0.08] text-slate-300 hover:text-white hover:border-purple-500/40"}`,
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: cat.faName }), typeof cat.count === "number" && cat.count > 0 && /* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: `mr-1.5 text-[10px] font-mono ${active ? "text-purple-100" : "text-slate-500"}`,
								children: cat.count
							})]
						}, cat.id);
					})
				})
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-8 space-y-10",
				children: [
					/* @__PURE__ */ import_jsx_runtime.jsxs("section", {
						className: "relative rounded-3xl overflow-hidden border border-purple-500/25 bg-[linear-gradient(125deg,#190E2F_0%,#0B0812_52%,#210D33_100%)] shadow-2xl shadow-purple-950/35",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsx("div", { className: "absolute -top-24 -left-24 w-72 h-72 rounded-full bg-purple-600/25 blur-3xl pointer-events-none" }),
							/* @__PURE__ */ import_jsx_runtime.jsx("div", { className: "absolute -bottom-24 right-10 w-72 h-72 rounded-full bg-fuchsia-600/15 blur-3xl pointer-events-none" }),
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "relative grid grid-cols-1 lg:grid-cols-12 items-center gap-6 p-6 sm:p-10",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "lg:col-span-7 space-y-4",
									children: [
										/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/15 border border-purple-400/35 text-[11px] font-semibold text-purple-200",
											children: [/* @__PURE__ */ import_jsx_runtime.jsx(Sparkles, { className: "w-3.5 h-3.5 text-fuchsia-300" }), "نسخه افتتاحیه KOMA Store · تمام آیتم‌ها $0 و رایگان"]
										}),
										/* @__PURE__ */ import_jsx_runtime.jsxs("h1", {
											className: "text-3xl sm:text-4xl font-extrabold text-white leading-tight",
											children: ["فروشگاه لوازم تزئینی ", /* @__PURE__ */ import_jsx_runtime.jsx("span", {
												className: "koma-brand-wordmark text-purple-400",
												children: "KOMA"
											})]
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("p", {
											className: "text-sm sm:text-base text-slate-300 leading-relaxed max-w-xl",
											children: "بال‌ها، شنل‌های متحرک، عینک‌های سه‌بعدی، کلاه‌ها و همراهان سه‌بعدی را به‌صورت کاملاً رایگان دریافت کنید و به‌محض ورود به KOMA Launcher در بخش Clothes ببینید و تجهیز کنید."
										}),
										/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "flex flex-wrap items-center gap-3 pt-1",
											children: [!user ? /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
												type: "button",
												onClick: () => onNavigate({
													page: "auth",
													mode: "login"
												}),
												className: "inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs sm:text-sm font-bold text-white cursor-pointer transition-colors",
												children: ["ورود به حساب KOMA", /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-4 h-4" })]
											}) : /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
												className: "inline-flex items-center gap-2.5 px-4 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/35 text-xs font-semibold text-emerald-200",
												children: [/* @__PURE__ */ import_jsx_runtime.jsx(ShieldCheck, { className: "w-4 h-4 text-emerald-400" }), /* @__PURE__ */ import_jsx_runtime.jsxs("span", { children: ["حساب KOMA فعال: ", user.username] })]
											}), user && /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
												type: "button",
												onClick: () => onNavigate({
													page: "dashboard",
													tab: "inventory"
												}),
												className: "inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-white/15 bg-white/[0.04] hover:bg-white/[0.08] text-xs sm:text-sm font-semibold text-slate-100 cursor-pointer",
												children: [/* @__PURE__ */ import_jsx_runtime.jsx(Package, { className: "w-4 h-4 text-purple-300" }), "انبار من (My Inventory)"]
											})]
										})
									]
								}), featuredProduct && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
									className: "lg:col-span-5",
									children: /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
										type: "button",
										onClick: () => setActiveProduct(featuredProduct),
										className: "w-full text-right rounded-2xl border border-purple-400/25 bg-[#09080E]/80 overflow-hidden group cursor-pointer hover:border-purple-400/60 transition-all",
										children: [/* @__PURE__ */ import_jsx_runtime.jsx(StoreCosmeticPreview, {
											product: featuredProduct,
											className: "w-full h-44 sm:h-52"
										}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "p-4 flex items-center justify-between gap-3 border-t border-white/[0.07]",
											children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
												className: "min-w-0",
												children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
													className: "text-[11px] text-fuchsia-300 font-semibold",
													children: "پیشنهاد ویژه"
												}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
													className: "text-sm font-bold text-white truncate",
													dir: "ltr",
													children: featuredProduct.name
												})]
											}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
												className: "px-3 py-1 rounded-lg bg-purple-600/25 border border-purple-400/40 text-xs font-bold text-purple-200 font-mono shrink-0",
												children: "$0 FREE"
											})]
										})]
									})
								})]
							})
						]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("section", {
						className: "flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "relative flex-1 max-w-md",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(Search, { className: "w-4 h-4 text-slate-500 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" }), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								type: "search",
								value: search,
								onChange: (e) => setSearch(e.target.value),
								placeholder: "جستجو در نام، دسته‌بندی یا ویژگی...",
								className: "w-full pr-10 pl-4 py-2.5 rounded-xl bg-[#100E18] border border-white/[0.09] text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500"
							})]
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex flex-wrap items-center gap-2.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#100E18] border border-white/[0.09]",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx(SlidersHorizontal, { className: "w-3.5 h-3.5 text-purple-400" }), /* @__PURE__ */ import_jsx_runtime.jsxs("select", {
									value: rarityFilter,
									onChange: (e) => setRarityFilter(e.target.value),
									"aria-label": "فیلتر کمیابی",
									className: "bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer",
									children: [
										/* @__PURE__ */ import_jsx_runtime.jsx("option", {
											value: "",
											className: "bg-[#100E18]",
											children: "همه درجات (Rarity)"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("option", {
											value: "COMMON",
											className: "bg-[#100E18]",
											children: "Common"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("option", {
											value: "RARE",
											className: "bg-[#100E18]",
											children: "Rare"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("option", {
											value: "EPIC",
											className: "bg-[#100E18]",
											children: "Epic"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("option", {
											value: "LEGENDARY",
											className: "bg-[#100E18]",
											children: "Legendary"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("option", {
											value: "MYTHIC",
											className: "bg-[#100E18]",
											children: "Mythic"
										})
									]
								})]
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#100E18] border border-white/[0.09]",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "text-[11px] text-slate-400",
									children: "مرتب‌سازی:"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("select", {
									value: sortBy,
									onChange: (e) => setSortBy(e.target.value),
									"aria-label": "مرتب‌سازی محصولات",
									className: "bg-transparent text-xs text-slate-200 focus:outline-none cursor-pointer",
									children: SORT_OPTIONS.map((opt) => /* @__PURE__ */ import_jsx_runtime.jsx("option", {
										value: opt.id,
										className: "bg-[#100E18]",
										children: opt.label
									}, opt.id))
								})]
							})]
						})]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("section", {
						className: "space-y-4",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex items-center justify-between",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
									className: "text-xl font-bold text-white",
									children: categoryMap[selectedCategory]?.faName || "محصولات فروشگاه"
								}), /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
									className: "text-xs text-slate-400 tabular-nums",
									children: [products.length, " آیتم"]
								})]
							}),
							error && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-xs text-red-200",
								children: error
							}),
							loading ? /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5",
								children: Array.from({ length: 8 }).map((_, idx) => /* @__PURE__ */ import_jsx_runtime.jsx("div", { className: "h-80 rounded-2xl border border-white/[0.06] bg-[#100E18] animate-pulse" }, idx))
							}) : products.length === 0 ? selectedCategory === "all" && !rarityFilter && !search.trim() ? /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "rounded-2xl border border-purple-500/20 bg-[#100E18] py-16 px-6 text-center space-y-2.5",
								children: [
									/* @__PURE__ */ import_jsx_runtime.jsx(Package, { className: "w-10 h-10 text-purple-400/70 mx-auto" }),
									/* @__PURE__ */ import_jsx_runtime.jsx("p", {
										className: "text-base font-bold text-white",
										children: "هنوز کاسمتیکی در فروشگاه منتشر نشده است"
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("p", {
										className: "text-xs text-slate-400 max-w-md mx-auto leading-relaxed",
										children: "همه آیتم‌های پیش‌فرض حذف شده‌اند. مدیر می‌تواند مدل‌های سه‌بعدی (JSON ماینکرفت، GLB/GLTF و تکسچرهای PNG) را از بخش «پنل مدیریت ← فروشگاه» آپلود کند."
									})
								]
							}) : /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "rounded-2xl border border-white/[0.08] bg-[#100E18] py-16 text-center space-y-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("p", {
									className: "text-sm font-semibold text-white",
									children: "آیتمی با این فیلتر پیدا نشد"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => {
										setSelectedCategory("all");
										setRarityFilter("");
										setSearch("");
									},
									className: "text-xs text-purple-400 hover:text-purple-300 cursor-pointer",
									children: "پاک کردن فیلترها"
								})]
							}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5",
								children: products.map((product) => {
									const rarity = RARITY_STYLE[product.rarity] || RARITY_STYLE.RARE;
									const isOwned = Boolean(product.owned);
									const isClaiming = claimingId === product.id;
									return /* @__PURE__ */ import_jsx_runtime.jsxs("article", {
										onClick: () => setActiveProduct(product),
										className: `group rounded-2xl border bg-[#0E0C15] overflow-hidden cursor-pointer transition-all duration-300 hover:-translate-y-1 hover:shadow-2xl hover:shadow-purple-950/50 flex flex-col ${isOwned ? "border-emerald-500/35 hover:border-emerald-400/60" : "border-white/[0.08] hover:border-purple-500/50"}`,
										children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "relative aspect-[4/3] w-full overflow-hidden border-b border-white/[0.06]",
											children: [
												/* @__PURE__ */ import_jsx_runtime.jsx(StoreCosmeticPreview, {
													product,
													className: "w-full h-full"
												}),
												/* @__PURE__ */ import_jsx_runtime.jsx("div", {
													className: "absolute top-3 right-3 flex items-center gap-1.5",
													children: /* @__PURE__ */ import_jsx_runtime.jsx("span", {
														className: `px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider border backdrop-blur-sm ${rarity.text} ${rarity.border} ${rarity.bg}`,
														children: rarity.label
													})
												}),
												/* @__PURE__ */ import_jsx_runtime.jsx("div", {
													className: "absolute top-3 left-3 flex items-center gap-1.5",
													children: product.modelFormat !== "texture" && /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
														className: "inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-black/70 border border-white/15 text-purple-200 backdrop-blur-sm",
														children: [/* @__PURE__ */ import_jsx_runtime.jsx(Box, { className: "w-3 h-3" }), "3D"]
													})
												})
											]
										}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "p-4 flex flex-col justify-between gap-4 flex-1",
											children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
												className: "space-y-1",
												children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
													className: "flex items-center justify-between gap-2",
													children: /* @__PURE__ */ import_jsx_runtime.jsx("h3", {
														className: "text-sm font-bold text-white group-hover:text-purple-200 transition-colors truncate",
														dir: "ltr",
														children: product.name
													})
												}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
													className: "flex items-center justify-between text-[11px] text-slate-400",
													children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: categoryMap[product.category]?.name || product.category }), product.animated && /* @__PURE__ */ import_jsx_runtime.jsx("span", {
														className: "text-fuchsia-300",
														children: "Animated"
													})]
												})]
											}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
												className: "flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]",
												children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
													className: "flex items-center gap-1.5",
													children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
														className: "text-sm font-extrabold text-white font-mono",
														dir: "ltr",
														children: "$0"
													}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
														className: "px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500/15 text-emerald-300 border border-emerald-500/25",
														children: "FREE"
													})]
												}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
													type: "button",
													disabled: isClaiming,
													onClick: (e) => handleQuickClaim(e, product),
													className: `px-3.5 py-1.5 rounded-xl text-[11px] font-bold whitespace-nowrap cursor-pointer transition-all inline-flex items-center gap-1.5 ${isOwned ? "bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 hover:bg-emerald-500/25" : "bg-purple-600 hover:bg-purple-500 text-white shadow-md shadow-purple-900/40"}`,
													children: isClaiming ? /* @__PURE__ */ import_jsx_runtime.jsx(LoaderCircle, { className: "w-3.5 h-3.5 animate-spin" }) : isOwned ? /* @__PURE__ */ import_jsx_runtime.jsxs(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ import_jsx_runtime.jsx(Check, { className: "w-3.5 h-3.5" }), "OWNED"] }) : "GET NOW"
												})]
											})]
										})]
									}, product.id);
								})
							})
						]
					})
				]
			}),
			activeProduct && /* @__PURE__ */ import_jsx_runtime.jsx(ProductDetailModal, {
				product: activeProduct,
				categoryLabel: categoryMap[activeProduct.category]?.faName || activeProduct.category,
				user,
				apiToken,
				onClose: () => setActiveProduct(null),
				onClaimed: handleProductUpdated,
				onNavigate,
				onRequireLogin: (id) => {
					setActiveProduct(null);
					onRequireLogin(id);
				}
			})
		]
	});
}
// src/website/pages/DownloadPage.tsx
function DownloadPage({ releases, source }) {
	const [copiedId, setCopiedId] = import_react.useState(null);
	const [downloadMessage, setDownloadMessage] = import_react.useState("");
	const latest = releases.find((r) => r.isLatest) || releases[0] || null;
	const previous = latest ? releases.filter((r) => r.id !== latest.id) : [];
	const copyHash = async (id, value) => {
		try {
			await navigator.clipboard.writeText(value);
			setCopiedId(id);
			setTimeout(() => setCopiedId(null), 1800);
		} catch {}
	};
	const handleDownloadClick = (rel) => {
		setDownloadMessage(`درخواست دانلود فایل ${rel.fileName} (نسخه ${rel.version}) آغاز شد. پس از دریافت فایل می‌توانید مقدار SHA-256 آن را با کد زیر تطبیق دهید.`);
	};
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-5xl mx-auto px-5 sm:px-8 py-14 space-y-12",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "space-y-3",
				children: [
					/* @__PURE__ */ import_jsx_runtime.jsxs("p", {
						className: "text-xs text-purple-300/90 font-medium",
						children: [
							"توزیع رسمی از طریق GitHub Releases ·",
							" ",
							source === "appwrite" ? "همگام‌سازی زنده با Appwrite" : source === "github" ? "همگام‌سازی زنده با مخزن GitHub" : source === "api" ? "متصل به API" : "مخزن رسمی GitHub Pages"
						]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
						className: "text-3xl sm:text-4xl font-bold text-white",
						children: "دانلود KOMA Launcher"
					}),
					/* @__PURE__ */ import_jsx_runtime.jsx("p", {
						className: "text-sm sm:text-base text-slate-400 max-w-2xl leading-relaxed",
						children: "آخرین نسخه پایدار نصاب ویندوز را به‌صورت مستقیم دریافت کنید. تمام اطلاعات پروفایل‌ها و دنیاهای شما هنگام ارتقا روی نسخه قبلی حفظ می‌شوند."
					})
				]
			}),
			latest ? /* @__PURE__ */ import_jsx_runtime.jsxs("section", {
				className: "rounded-2xl border border-white/[0.09] bg-[#111119] p-6 sm:p-8 space-y-8",
				children: [
					/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "flex flex-col md:flex-row md:items-start justify-between gap-6",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-2",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "text-xs text-slate-400 tabular-nums",
									children: [
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "آخرین نسخه پایدار" }),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "mx-1.5",
											children: "·"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: latest.releaseDateFa }),
										latest.mandatory && /* @__PURE__ */ import_jsx_runtime.jsxs(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "mx-1.5",
											children: "·"
										}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "text-amber-300 font-medium",
											children: "آپدیت مهم"
										})] })
									]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
									className: "text-2xl sm:text-3xl font-bold text-white",
									children: latest.name
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex flex-wrap items-center gap-x-5 gap-y-1.5 text-sm text-slate-300 pt-1",
									children: [
										/* @__PURE__ */ import_jsx_runtime.jsxs("span", {
											className: "inline-flex items-center gap-1.5",
											children: [/* @__PURE__ */ import_jsx_runtime.jsx(Monitor, { className: "w-4 h-4 text-purple-400" }), latest.os]
										}),
										/* @__PURE__ */ import_jsx_runtime.jsxs("span", {
											className: "tabular-nums",
											children: ["حجم فایل: ", latest.fileSizeLabel]
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "font-mono text-xs text-slate-400",
											children: latest.fileName
										})
									]
								})
							]
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("a", {
							href: safeExternalHref(latest.downloadUrl),
							target: "_blank",
							rel: "noopener noreferrer",
							onClick: () => handleDownloadClick(latest),
							className: "inline-flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl text-sm font-semibold text-white bg-purple-600 hover:bg-purple-500 transition-colors koma-cta-glow whitespace-nowrap shrink-0",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(Download, { className: "w-4 h-4" }), "دانلود مستقیم فایل نصب"]
						})]
					}),
					downloadMessage && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						role: "status",
						className: "rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-3 text-sm text-purple-200",
						children: downloadMessage
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "rounded-xl border border-white/[0.07] bg-[#0B0B11] p-4 space-y-2",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center justify-between gap-4",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "inline-flex items-center gap-2 text-xs font-medium text-slate-300",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx(ShieldCheck, { className: "w-4 h-4 text-purple-400" }), "امضای SHA-256 فایل نصب"]
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
								type: "button",
								onClick: () => copyHash(latest.id, latest.sha256),
								className: "inline-flex items-center gap-1.5 text-xs text-purple-400 hover:text-purple-300 cursor-pointer whitespace-nowrap",
								children: [copiedId === latest.id ? /* @__PURE__ */ import_jsx_runtime.jsx(Check, { className: "w-3.5 h-3.5" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Copy, { className: "w-3.5 h-3.5" }), copiedId === latest.id ? "کپی شد" : "کپی"]
							})]
						}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
							dir: "ltr",
							className: "font-mono text-xs text-slate-400 break-all select-all",
							children: latest.sha256
						})]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "space-y-3",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
							className: "text-base font-bold text-white",
							children: "تغییرات این نسخه"
						}), /* @__PURE__ */ import_jsx_runtime.jsx("ul", {
							className: "space-y-2.5 text-sm text-slate-300 leading-relaxed list-disc pr-5",
							children: latest.changelog.map((line, i) => /* @__PURE__ */ import_jsx_runtime.jsx("li", { children: line }, i))
						})]
					})
				]
			}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "rounded-2xl border border-white/[0.08] bg-[#111119] p-10 text-center text-sm text-slate-400",
				children: "هنوز هیچ نسخه‌ای برای دانلود ثبت نشده است."
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("section", {
				className: "space-y-4",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
					className: "text-xl font-bold text-white",
					children: "فهرست نسخه‌های قبلی"
				}), previous.length === 0 ? /* @__PURE__ */ import_jsx_runtime.jsx("p", {
					className: "text-sm text-slate-400 rounded-xl border border-white/[0.07] bg-[#111119] px-5 py-6",
					children: "نسخه ۱.۰.۰ اولین انتشار رسمی KOMA Launcher است. نسخه‌های بعدی پس از انتشار در این جدول نمایش داده می‌شوند."
				}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "overflow-x-auto rounded-xl border border-white/[0.08] bg-[#111119]",
					children: /* @__PURE__ */ import_jsx_runtime.jsxs("table", {
						className: "w-full text-sm text-right",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("thead", {
							className: "border-b border-white/[0.07] text-xs text-slate-400",
							children: /* @__PURE__ */ import_jsx_runtime.jsxs("tr", { children: [
								/* @__PURE__ */ import_jsx_runtime.jsx("th", {
									className: "py-3.5 px-4 font-medium",
									children: "نسخه"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("th", {
									className: "py-3.5 px-4 font-medium",
									children: "تاریخ انتشار"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("th", {
									className: "py-3.5 px-4 font-medium",
									children: "حجم"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("th", {
									className: "py-3.5 px-4 font-medium",
									children: "سیستم‌عامل"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("th", {
									className: "py-3.5 px-4 font-medium",
									children: "SHA-256"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("th", {
									className: "py-3.5 px-4 font-medium",
									children: "دریافت"
								})
							] })
						}), /* @__PURE__ */ import_jsx_runtime.jsx("tbody", {
							className: "divide-y divide-white/[0.06]",
							children: previous.map((rel) => /* @__PURE__ */ import_jsx_runtime.jsxs("tr", {
								className: "hover:bg-white/[0.02]",
								children: [
									/* @__PURE__ */ import_jsx_runtime.jsx("td", {
										className: "py-3.5 px-4 font-mono text-white tabular-nums",
										children: rel.version
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("td", {
										className: "py-3.5 px-4 text-slate-300",
										children: rel.releaseDateFa
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("td", {
										className: "py-3.5 px-4 text-slate-300 tabular-nums",
										children: rel.fileSizeLabel
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("td", {
										className: "py-3.5 px-4 text-slate-400",
										children: rel.os
									}),
									/* @__PURE__ */ import_jsx_runtime.jsxs("td", {
										className: "py-3.5 px-4 font-mono text-xs text-slate-500",
										dir: "ltr",
										children: [rel.sha256.slice(0, 14), "…"]
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("td", {
										className: "py-3.5 px-4",
										children: /* @__PURE__ */ import_jsx_runtime.jsx("a", {
											href: safeExternalHref(rel.downloadUrl),
											target: "_blank",
											rel: "noopener noreferrer",
											className: "text-purple-400 hover:text-purple-300 font-medium whitespace-nowrap",
											children: "دانلود"
										})
									})
								]
							}, rel.id))
						})]
					})
				})]
			})
		]
	});
}
// src/website/pages/NewsPage.tsx
function NewsPage({ news, onNavigate }) {
	const [selectedCategory, setSelectedCategory] = import_react.useState("همه");
	const categories = import_react.useMemo(() => {
		const set = /* @__PURE__ */ new Set(["همه"]);
		for (const item of news) if (item.category) set.add(item.category);
		return Array.from(set);
	}, [news]);
	const filtered = import_react.useMemo(() => {
		if (selectedCategory === "همه") return news;
		return news.filter((n) => n.category === selectedCategory);
	}, [news, selectedCategory]);
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-10",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "space-y-3",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
					className: "text-3xl sm:text-4xl font-bold text-white",
					children: "اخبار و اطلاعیه‌ها"
				}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
					className: "text-sm sm:text-base text-slate-400 max-w-2xl",
					children: "آخرین گزارش‌های انتشار، بهینه‌سازی‌های فنی و اطلاعیه‌های رسمی KOMA Launcher."
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit",
				children: categories.map((cat) => /* @__PURE__ */ import_jsx_runtime.jsx("button", {
					type: "button",
					onClick: () => setSelectedCategory(cat),
					className: `px-4 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${selectedCategory === cat ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"}`,
					children: cat
				}, cat))
			}),
			filtered.length === 0 ? /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "rounded-2xl border border-white/[0.08] bg-[#111119] p-10 text-center text-sm text-slate-400",
				children: "در این دسته‌بندی خبری ثبت نشده است."
			}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6",
				children: filtered.map((item) => /* @__PURE__ */ import_jsx_runtime.jsxs("article", {
					onClick: () => onNavigate({
						page: "news-detail",
						id: item.id
					}),
					className: "group rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden cursor-pointer hover:border-purple-500/40 transition-colors flex flex-col",
					children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "aspect-[16/10] bg-[#181824] overflow-hidden",
						children: item.imageUrl ? /* @__PURE__ */ import_jsx_runtime.jsx("img", {
							src: item.imageUrl,
							alt: item.title,
							referrerPolicy: "no-referrer",
							className: "w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
						}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", { className: "w-full h-full bg-gradient-to-br from-purple-950/60 to-[#0E0E16]" })
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "p-5 flex-1 flex flex-col justify-between gap-4",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-2",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "text-xs text-slate-400",
									children: [
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: item.category }),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "mx-1.5",
											children: "·"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: item.dateFa }),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "mx-1.5",
											children: "·"
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: item.readTime })
									]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
									className: "text-base font-bold text-white group-hover:text-purple-300 transition-colors",
									children: item.title
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("p", {
									className: "text-sm text-slate-400 leading-relaxed line-clamp-3",
									children: item.summary
								})
							]
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
							className: "text-xs font-medium text-purple-400 inline-flex items-center gap-1",
							children: ["مطالعه خبر", /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-3.5 h-3.5" })]
						})]
					})]
				}, item.id))
			})
		]
	});
}
function NewsDetailPage({ article, onNavigate }) {
	if (!article) return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-3xl mx-auto px-5 sm:px-8 py-20 text-center space-y-4",
		children: [/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
			className: "text-2xl font-bold text-white",
			children: "خبر موردنظر پیدا نشد"
		}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
			type: "button",
			onClick: () => onNavigate({ page: "news" }),
			className: "inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-purple-600 text-white text-sm font-medium cursor-pointer",
			children: "بازگشت به اخبار"
		})]
	});
	return /* @__PURE__ */ import_jsx_runtime.jsxs("article", {
		className: "max-w-3xl mx-auto px-5 sm:px-8 py-14 space-y-8",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
				type: "button",
				onClick: () => onNavigate({ page: "news" }),
				className: "inline-flex items-center gap-1.5 text-sm text-slate-400 hover:text-white cursor-pointer",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx(ArrowRight, { className: "w-4 h-4" }), "بازگشت به فهرست اخبار"]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("header", {
				className: "space-y-3",
				children: [
					/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "text-xs text-slate-400",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: article.category }),
							/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "mx-1.5",
								children: "·"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: article.dateFa }),
							/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "mx-1.5",
								children: "·"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("span", { children: ["نویسنده: ", article.author] }),
							/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "mx-1.5",
								children: "·"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("span", { children: [article.readTime, " مطالعه"] })
						]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
						className: "text-3xl sm:text-4xl font-bold text-white leading-snug",
						style: { textWrap: "balance" },
						children: article.title
					}),
					/* @__PURE__ */ import_jsx_runtime.jsx("p", {
						className: "text-base text-slate-300 leading-relaxed",
						children: article.summary
					})
				]
			}),
			article.imageUrl && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "aspect-[16/9] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#111119]",
				children: /* @__PURE__ */ import_jsx_runtime.jsx("img", {
					src: article.imageUrl,
					alt: article.title,
					referrerPolicy: "no-referrer",
					className: "w-full h-full object-cover"
				})
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "space-y-5 text-base text-slate-300 leading-8",
				children: article.content.map((para, idx) => /* @__PURE__ */ import_jsx_runtime.jsx("p", { children: para }, idx))
			})
		]
	});
}
// src/website/pages/AuthPage.tsx
function AuthPage({ initialMode = "login", onAppwriteAuth, onGitHubLogin, onApiLogin, onNavigate }) {
	const appwriteReady = isAppwriteConfigured();
	const apiReady = isExternalApiConfigured();
	const [providerTab, setProviderTab] = import_react.useState(appwriteReady ? "appwrite" : "github");
	const [mode, setMode] = import_react.useState(initialMode);
	const [username, setUsername] = import_react.useState("");
	const [email, setEmail] = import_react.useState("");
	const [password, setPassword] = import_react.useState("");
	const [confirmPassword, setConfirmPassword] = import_react.useState("");
	const [repo, setRepo] = import_react.useState(DEFAULT_GITHUB_REPO);
	const [ghToken, setGhToken] = import_react.useState("");
	const [rememberToken, setRememberToken] = import_react.useState(true);
	const [loading, setLoading] = import_react.useState(false);
	const [error, setError] = import_react.useState("");
	const [success, setSuccess] = import_react.useState("");
	import_react.useEffect(() => {
		setMode(initialMode);
	}, [initialMode]);
	const resetMessages = () => {
		setError("");
		setSuccess("");
	};
	const handleAppwriteLogin = async (e) => {
		e.preventDefault();
		resetMessages();
		if (!email.trim() || !password) {
			setError("لطفاً ایمیل و رمز عبور را وارد کنید.");
			return;
		}
		setLoading(true);
		try {
			if (appwriteReady) {
				const user = await signInWithAppwrite(email, password);
				onAppwriteAuth(user);
				onNavigate(user.role === "ADMIN" ? { page: "admin" } : { page: "dashboard" });
			} else if (apiReady) {
				const res = await authApi.login({
					identifier: email.trim(),
					password,
					rememberMe: true
				});
				if (!res.ok || !res.data) setError(res.error || "ورود ناموفق بود.");
				else {
					onApiLogin(res.data.token, res.data.user);
					onNavigate({ page: "dashboard" });
				}
			} else setError("Appwrite هنوز تنظیم نشده است. متغیرهای VITE_APPWRITE_ENDPOINT و VITE_APPWRITE_PROJECT_ID را اضافه کنید.");
		} catch (err) {
			setError(getFriendlyAppwriteError(err, "ورود ناموفق بود."));
		} finally {
			setLoading(false);
		}
	};
	const handleAppwriteRegister = async (e) => {
		e.preventDefault();
		resetMessages();
		if (username.trim().length < 2) {
			setError("نام کاربری باید حداقل ۲ کاراکتر باشد.");
			return;
		}
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
			setError("لطفاً یک ایمیل معتبر وارد کنید.");
			return;
		}
		if (password.length < 8) {
			setError("رمز عبور باید حداقل ۸ کاراکتر باشد.");
			return;
		}
		if (password !== confirmPassword) {
			setError("رمز عبور و تکرار آن یکسان نیستند.");
			return;
		}
		setLoading(true);
		try {
			const user = await signUpWithAppwrite({
				username: username.trim(),
				email: email.trim(),
				password
			});
			onAppwriteAuth(user);
			onNavigate(user.role === "ADMIN" ? { page: "admin" } : { page: "dashboard" });
		} catch (err) {
			setError(getFriendlyAppwriteError(err, "ثبت‌نام ناموفق بود."));
		} finally {
			setLoading(false);
		}
	};
	const handleForgot = async (e) => {
		e.preventDefault();
		resetMessages();
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
			setError("لطفاً یک ایمیل معتبر وارد کنید.");
			return;
		}
		setLoading(true);
		try {
			await resetPasswordAppwrite(email.trim());
			setSuccess("اگر این ایمیل ثبت شده باشد، لینک بازیابی برایتان ارسال می‌شود.");
		} catch (err) {
			setError(getFriendlyAppwriteError(err, "خطا در ارسال درخواست بازیابی."));
		} finally {
			setLoading(false);
		}
	};
	const handleGitHubSubmit = async (e) => {
		e.preventDefault();
		resetMessages();
		setLoading(true);
		try {
			const session = await loginWithGitHubToken(ghToken, repo, rememberToken);
			setGhToken("");
			onGitHubLogin(session);
			onNavigate({ page: "admin" });
		} catch (err) {
			setError(err instanceof Error ? err.message : "ورود با گیتهاب ناموفق بود.");
		} finally {
			setLoading(false);
		}
	};
	const inputClass = "w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500";
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-lg mx-auto px-5 py-16 space-y-6",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "text-center space-y-2",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
					className: "text-2xl sm:text-3xl font-bold text-white",
					children: providerTab === "github" ? "ورود مدیر سایت (GitHub)" : mode === "register" ? "ساخت حساب کاربری" : mode === "forgot" ? "بازیابی رمز عبور" : "ورود به حساب KOMA"
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("p", {
					className: "text-sm text-slate-400 leading-relaxed",
					children: [
						"متصل به سرویس ابری ",
						/* @__PURE__ */ import_jsx_runtime.jsx("strong", { children: "Appwrite" }),
						" (بدون نیاز به VPS) یا مدیریت مستقیم فایل‌های مخزن ",
						/* @__PURE__ */ import_jsx_runtime.jsx("strong", { children: "GitHub" }),
						"."
					]
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08]",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx("button", {
					type: "button",
					onClick: () => {
						resetMessages();
						setProviderTab("appwrite");
					},
					className: `py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${providerTab === "appwrite" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"}`,
					children: "حساب کاربری (Appwrite)"
				}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
					type: "button",
					onClick: () => {
						resetMessages();
						setProviderTab("github");
					},
					className: `py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${providerTab === "github" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"}`,
					children: "مدیریت مستقیم (GitHub)"
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "rounded-2xl border border-white/[0.09] bg-[#111119] p-6 sm:p-7 space-y-5",
				children: [
					error && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						role: "alert",
						className: "rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200 leading-relaxed",
						children: error
					}),
					success && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						role: "status",
						className: "rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200 leading-relaxed",
						children: success
					}),
					providerTab === "appwrite" && /* @__PURE__ */ import_jsx_runtime.jsxs(import_jsx_runtime.Fragment, { children: [
						!appwriteReady && !apiReady && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 leading-relaxed space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("p", {
								className: "font-semibold",
								children: "Appwrite هنوز به سایت متصل نشده است."
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("p", { children: [
								"فایل راهنمای ",
								/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									dir: "ltr",
									className: "font-mono",
									children: "appwrite/SETUP-FA.md"
								}),
								" را دنبال کن و متغیرهای",
								" ",
								/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									dir: "ltr",
									className: "font-mono",
									children: "VITE_APPWRITE_ENDPOINT"
								}),
								" و",
								" ",
								/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									dir: "ltr",
									className: "font-mono",
									children: "VITE_APPWRITE_PROJECT_ID"
								}),
								" را در GitHub Variables اضافه کن. تا آن زمان می‌توانی از تب",
								" ",
								/* @__PURE__ */ import_jsx_runtime.jsx("strong", { children: "مدیریت مستقیم (GitHub)" }),
								" استفاده کنی."
							] })]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0B11] border border-white/[0.06]",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: () => {
									resetMessages();
									setMode("login");
								},
								className: `py-2 text-xs font-semibold rounded-lg cursor-pointer ${mode === "login" ? "bg-white/10 text-white" : "text-slate-400 hover:text-white"}`,
								children: "ورود"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: () => {
									resetMessages();
									setMode("register");
								},
								className: `py-2 text-xs font-semibold rounded-lg cursor-pointer ${mode === "register" ? "bg-white/10 text-white" : "text-slate-400 hover:text-white"}`,
								children: "ثبت‌نام"
							})]
						}),
						mode === "login" && /* @__PURE__ */ import_jsx_runtime.jsxs("form", {
							onSubmit: handleAppwriteLogin,
							className: "space-y-4",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "block space-y-1.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs font-medium text-slate-300",
										children: "ایمیل"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "email",
										value: email,
										onChange: (e) => setEmail(e.target.value),
										placeholder: "name@example.com",
										autoComplete: "email",
										className: inputClass,
										dir: "ltr"
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "block space-y-1.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs font-medium text-slate-300",
										children: "رمز عبور"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "password",
										value: password,
										onChange: (e) => setPassword(e.target.value),
										placeholder: "••••••••",
										autoComplete: "current-password",
										className: inputClass,
										dir: "ltr"
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("div", {
									className: "flex justify-end text-xs",
									children: /* @__PURE__ */ import_jsx_runtime.jsx("button", {
										type: "button",
										onClick: () => {
											resetMessages();
											setMode("forgot");
										},
										className: "text-purple-400 hover:text-purple-300 cursor-pointer",
										children: "فراموشی رمز عبور؟"
									})
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "submit",
									disabled: loading,
									className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer",
									children: loading ? "در حال ورود..." : "ورود به حساب"
								})
							]
						}),
						mode === "register" && /* @__PURE__ */ import_jsx_runtime.jsxs("form", {
							onSubmit: handleAppwriteRegister,
							className: "space-y-4",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "block space-y-1.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs font-medium text-slate-300",
										children: "نام کاربری"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "text",
										value: username,
										onChange: (e) => setUsername(e.target.value),
										placeholder: "نام کاربری دلخواه",
										autoComplete: "username",
										className: inputClass
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "block space-y-1.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs font-medium text-slate-300",
										children: "ایمیل"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "email",
										value: email,
										onChange: (e) => setEmail(e.target.value),
										placeholder: "name@example.com",
										autoComplete: "email",
										className: inputClass,
										dir: "ltr"
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "block space-y-1.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs font-medium text-slate-300",
										children: "رمز عبور (حداقل ۸ کاراکتر)"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "password",
										value: password,
										onChange: (e) => setPassword(e.target.value),
										placeholder: "••••••••",
										autoComplete: "new-password",
										className: inputClass,
										dir: "ltr"
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "block space-y-1.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs font-medium text-slate-300",
										children: "تکرار رمز عبور"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "password",
										value: confirmPassword,
										onChange: (e) => setConfirmPassword(e.target.value),
										placeholder: "••••••••",
										autoComplete: "new-password",
										className: inputClass,
										dir: "ltr"
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "submit",
									disabled: loading,
									className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer",
									children: loading ? "در حال ثبت‌نام..." : "تکمیل ثبت‌نام"
								})
							]
						}),
						mode === "forgot" && /* @__PURE__ */ import_jsx_runtime.jsxs("form", {
							onSubmit: handleForgot,
							className: "space-y-4",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "block space-y-1.5",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "text-xs font-medium text-slate-300",
										children: "ایمیل ثبت‌شده"
									}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "email",
										value: email,
										onChange: (e) => setEmail(e.target.value),
										placeholder: "name@example.com",
										className: inputClass,
										dir: "ltr"
									})]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "submit",
									disabled: loading,
									className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer",
									children: loading ? "در حال ارسال..." : "ارسال لینک بازیابی"
								}),
								/* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => {
										resetMessages();
										setMode("login");
									},
									className: "w-full text-xs text-slate-400 hover:text-white cursor-pointer",
									children: "بازگشت به صفحه ورود"
								})
							]
						})
					] }),
					providerTab === "github" && /* @__PURE__ */ import_jsx_runtime.jsxs(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ import_jsx_runtime.jsxs("form", {
						onSubmit: handleGitHubSubmit,
						className: "space-y-4",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
								className: "block space-y-1.5",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "text-xs font-medium text-slate-300",
									children: "نام مخزن GitHub"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
									type: "text",
									value: repo,
									onChange: (e) => setRepo(e.target.value),
									placeholder: "mahdyuugglandy/komalauncher",
									dir: "ltr",
									className: inputClass,
									required: true
								})]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
								className: "block space-y-1.5",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "text-xs font-medium text-slate-300",
									children: "توکن شخصی گیتهاب (Personal Access Token)"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
									type: "password",
									value: ghToken,
									onChange: (e) => setGhToken(e.target.value),
									placeholder: "github_pat_... یا ghp_...",
									dir: "ltr",
									autoComplete: "off",
									className: inputClass,
									required: true
								})]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
								className: "inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
									type: "checkbox",
									checked: rememberToken,
									onChange: (e) => setRememberToken(e.target.checked),
									className: "accent-purple-500 rounded"
								}), "فقط در همین مرورگر به خاطر بسپار"]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
								type: "submit",
								disabled: loading,
								className: "w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white cursor-pointer",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx(KeyRound, { className: "w-4 h-4" }), loading ? "در حال بررسی دسترسی..." : "ورود به پنل مدیریت"]
							})
						]
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "rounded-xl border border-purple-500/20 bg-purple-500/[0.06] p-4 space-y-2 text-xs text-slate-300 leading-relaxed",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center gap-2 font-semibold text-purple-200",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(ShieldCheck, { className: "w-4 h-4 text-purple-400 shrink-0" }), "ساخت توکن امن (۳۰ ثانیه)"]
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("ol", {
							className: "list-decimal pr-4 space-y-1",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("li", { children: [
								"از",
								" ",
								/* @__PURE__ */ import_jsx_runtime.jsxs("a", {
									href: "https://github.com/settings/personal-access-tokens/new",
									target: "_blank",
									rel: "noopener noreferrer",
									className: "text-purple-300 underline inline-flex items-center gap-1",
									children: ["GitHub Fine-grained Token", /* @__PURE__ */ import_jsx_runtime.jsx(ExternalLink, { className: "w-3 h-3" })]
								}),
								" ",
								"یک توکن بساز."
							] }), /* @__PURE__ */ import_jsx_runtime.jsxs("li", { children: [
								"مخزن ",
								/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									dir: "ltr",
									className: "font-mono",
									children: "komalauncher"
								}),
								" و مجوز ",
								/* @__PURE__ */ import_jsx_runtime.jsx("strong", { children: "Contents: Read and write" }),
								" را فعال کن."
							] })]
						})]
					})] })
				]
			})
		]
	});
}
// src/website/pages/DashboardPage.tsx
function DashboardPage({ user, apiToken, initialTab = "profile", repo, news, onUserUpdated, onLogout, onNavigate }) {
	const isAppwrite = user.provider === "appwrite";
	const [section, setSection] = import_react.useState(initialTab);
	const [username, setUsername] = import_react.useState(user.username);
	const [profileMsg, setProfileMsg] = import_react.useState(null);
	const [savingProfile, setSavingProfile] = import_react.useState(false);
	const [currentPassword, setCurrentPassword] = import_react.useState("");
	const [newPassword, setNewPassword] = import_react.useState("");
	const [confirmPassword, setConfirmPassword] = import_react.useState("");
	const [pwdMsg, setPwdMsg] = import_react.useState(null);
	const [savingPwd, setSavingPwd] = import_react.useState(false);
	const [inventory, setInventory] = import_react.useState([]);
	const [invLoading, setInvLoading] = import_react.useState(false);
	const [equipBusyId, setEquipBusyId] = import_react.useState(null);
	const [profileVersion, setProfileVersion] = import_react.useState(1);
	import_react.useEffect(() => {
		setSection(initialTab);
	}, [initialTab]);
	const loadInventory = import_react.useCallback(async () => {
		setInvLoading(true);
		const res = await storeApi.getInventory(user, apiToken);
		if (res.ok && res.data) {
			setInventory(res.data.items);
			setProfileVersion(res.data.profileVersion || 1);
		}
		setInvLoading(false);
	}, [user, apiToken]);
	import_react.useEffect(() => {
		loadInventory();
	}, [loadInventory]);
	const handleToggleEquip = async (item) => {
		setEquipBusyId(item.productId);
		try {
			if ((item.equipped ? await storeApi.unequipItem(item.productId, user, apiToken) : await storeApi.equipItem(item.productId, user, apiToken)).ok) await loadInventory();
		} finally {
			setEquipBusyId(null);
		}
	};
	const handleSaveProfile = async (e) => {
		e.preventDefault();
		setProfileMsg(null);
		setSavingProfile(true);
		try {
			const updated = await updateAppwriteUsername(username);
			onUserUpdated({
				...user,
				username: updated
			});
			setProfileMsg({
				type: "ok",
				text: "نام کاربری با موفقیت به‌روزرسانی شد."
			});
		} catch (err) {
			setProfileMsg({
				type: "err",
				text: getFriendlyAppwriteError(err, err instanceof Error ? err.message : "خطا در ذخیره نام.")
			});
		} finally {
			setSavingProfile(false);
		}
	};
	const handleChangePassword = async (e) => {
		e.preventDefault();
		setPwdMsg(null);
		if (newPassword.length < 8) {
			setPwdMsg({
				type: "err",
				text: "رمز عبور جدید باید حداقل ۸ کاراکتر باشد."
			});
			return;
		}
		if (newPassword !== confirmPassword) {
			setPwdMsg({
				type: "err",
				text: "رمز عبور جدید و تکرار آن یکسان نیستند."
			});
			return;
		}
		setSavingPwd(true);
		try {
			await updateAppwritePassword(newPassword, currentPassword);
			setCurrentPassword("");
			setNewPassword("");
			setConfirmPassword("");
			setPwdMsg({
				type: "ok",
				text: "رمز عبور با موفقیت تغییر کرد."
			});
		} catch (err) {
			setPwdMsg({
				type: "err",
				text: getFriendlyAppwriteError(err, "خطا در تغییر رمز عبور.")
			});
		} finally {
			setSavingPwd(false);
		}
	};
	const inputClass = "w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500 disabled:opacity-60";
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-6",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "space-y-1",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("p", {
							className: "text-xs text-slate-400",
							children: [
								"نقش حساب: ",
								user.role === "ADMIN" ? "مدیر سیستم" : "کاربر عادی",
								" · عضویت: ",
								user.createdAtFa
							]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("h1", {
							className: "text-3xl font-bold text-white",
							children: ["خوش آمدید، ", user.username]
						}),
						repo && /* @__PURE__ */ import_jsx_runtime.jsx("p", {
							className: "text-xs text-purple-300 font-mono",
							dir: "ltr",
							children: repo
						})
					]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "flex flex-wrap items-center gap-3",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							onClick: () => onNavigate({ page: "store" }),
							className: "inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(ShoppingBag, { className: "w-4 h-4" }), "فروشگاه KOMA"]
						}),
						user.role === "ADMIN" && /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							onClick: () => onNavigate({ page: "admin" }),
							className: "inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-xs font-semibold text-purple-200 cursor-pointer",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(Shield, { className: "w-4 h-4" }), "پنل مدیریت"]
						}),
						repo && /* @__PURE__ */ import_jsx_runtime.jsxs("a", {
							href: `https://github.com/${repo}/actions`,
							target: "_blank",
							rel: "noopener noreferrer",
							className: "inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(ExternalLink, { className: "w-4 h-4" }), "وضعیت بیلد GitHub Pages"]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							onClick: onLogout,
							className: "inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200 cursor-pointer",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(LogOut, { className: "w-4 h-4" }), "خروج از حساب"]
						})
					]
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit",
				children: [{
					id: "profile",
					label: "حساب KOMA",
					icon: Shield
				}, {
					id: "inventory",
					label: `انبار من (${inventory.length})`,
					icon: Package
				}].map((t) => {
					const Icon = t.icon;
					return /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => setSection(t.id),
						className: `inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${section === t.id ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"}`,
						children: [/* @__PURE__ */ import_jsx_runtime.jsx(Icon, { className: "w-3.5 h-3.5" }), t.label]
					}, t.id);
				})
			}),
			section === "profile" && /* @__PURE__ */ import_jsx_runtime.jsxs("section", {
				className: "rounded-2xl border border-purple-500/25 bg-[linear-gradient(125deg,#130F20_0%,#0E0D15_60%,#160D24_100%)] p-6 space-y-5",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "flex flex-col sm:flex-row sm:items-center justify-between gap-4",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "flex items-center gap-4",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
							className: "w-14 h-14 rounded-xl border border-emerald-500/35 bg-emerald-500/10 flex items-center justify-center",
							children: /* @__PURE__ */ import_jsx_runtime.jsx(ShieldCheck, { className: "w-7 h-7 text-emerald-300" })
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex items-center gap-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
									className: "text-lg font-bold text-white",
									children: "KOMA Unified Account"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "px-2.5 py-0.5 rounded-full text-[11px] font-bold border bg-emerald-500/15 border-emerald-500/35 text-emerald-300",
									children: "Active"
								})]
							}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
								className: "text-xs text-slate-400",
								children: "این تنها حساب مورد نیاز برای KOMA Store، KOMA Launcher، بخش Clothes و ماد Forge 1.8.9 است (بدون نیاز به اتصال مایکروسافت)."
							})]
						})]
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => setSection("inventory"),
						className: "inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsx(Package, { className: "w-4 h-4" }),
							"مشاهده انبار (",
							inventory.length,
							")"
						]
					})]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/[0.07]",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-xl bg-[#09090D]/80 border border-white/[0.06] p-3.5 space-y-1",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-[11px] text-slate-500",
								children: "KOMA User ID"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-xs font-mono text-purple-200 truncate",
								dir: "ltr",
								title: user.id,
								children: user.id
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-xl bg-[#09090D]/80 border border-white/[0.06] p-3.5 space-y-1",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-[11px] text-slate-500",
								children: "آیتم‌های دریافت‌شده"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-sm font-bold text-white font-mono tabular-nums",
								children: inventory.length
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-xl bg-[#09090D]/80 border border-white/[0.06] p-3.5 space-y-1",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-[11px] text-slate-500",
								children: "نسخه همگام‌سازی (Sync Version)"
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "text-sm font-bold text-emerald-300 font-mono tabular-nums",
								dir: "ltr",
								children: ["v", profileVersion]
							})]
						})
					]
				})]
			}),
			section === "inventory" && /* @__PURE__ */ import_jsx_runtime.jsxs("section", {
				className: "space-y-4",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "flex flex-wrap items-center justify-between gap-3",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", { children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
						className: "text-xl font-bold text-white",
						children: "انبار من (My Inventory)"
					}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
						className: "text-xs text-slate-400",
						children: "تمام آیتم‌هایی که از KOMA Store دریافت کرده‌اید به‌صورت خودکار با KOMA Launcher همگام‌سازی می‌شوند."
					})] }), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => onNavigate({ page: "store" }),
						className: "inline-flex items-center gap-1.5 text-xs font-semibold text-purple-400 hover:text-purple-300 cursor-pointer",
						children: ["دریافت آیتم‌های بیشتر", /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-3.5 h-3.5" })]
					})]
				}), invLoading ? /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4",
					children: Array.from({ length: 4 }).map((_, i) => /* @__PURE__ */ import_jsx_runtime.jsx("div", { className: "h-64 rounded-2xl bg-[#111119] border border-white/[0.06] animate-pulse" }, i))
				}) : inventory.length === 0 ? /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "rounded-2xl border border-white/[0.08] bg-[#111119] py-16 px-6 text-center space-y-4",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsx(Sparkles, { className: "w-10 h-10 text-purple-400/70 mx-auto" }),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
								className: "text-base font-bold text-white",
								children: "انبار شما هنوز خالی است"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
								className: "text-xs text-slate-400",
								children: "از KOMA Store اولین آیتم سه‌بعدی رایگان خود را دریافت کنید."
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "button",
							onClick: () => onNavigate({ page: "store" }),
							className: "px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer",
							children: "ورود به KOMA Store"
						})
					]
				}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4",
					children: inventory.map((item) => {
						const rarity = RARITY_STYLE[item.rarity] || RARITY_STYLE.RARE;
						const busy = equipBusyId === item.productId;
						return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: `group rounded-2xl border bg-[#0E0C15] overflow-hidden flex flex-col ${item.equipped ? "border-purple-400/60 shadow-lg shadow-purple-900/30" : "border-white/[0.08]"}`,
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "relative h-36 border-b border-white/[0.06]",
								children: [
									/* @__PURE__ */ import_jsx_runtime.jsx(StoreCosmeticPreview, {
										product: {
											id: item.productId,
											name: item.name,
											category: item.category,
											geometryKey: item.geometryKey,
											modelUrl: item.modelUrl,
											modelFormat: item.modelFormat,
											imageUrl: item.imageUrl,
											attachment: item.attachment,
											primaryColor: item.primaryColor,
											secondaryColor: item.secondaryColor,
											accentColor: item.accentColor,
											animated: item.animated
										},
										className: "w-full h-full"
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: `absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold border ${rarity.text} ${rarity.border} ${rarity.bg}`,
										children: rarity.label
									}),
									/* @__PURE__ */ import_jsx_runtime.jsx("span", {
										className: "absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 border border-emerald-500/40 text-emerald-200",
										children: "OWNED"
									})
								]
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "p-4 flex flex-col justify-between gap-3 flex-1",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "space-y-1",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("h3", {
										className: "text-sm font-bold text-white truncate",
										dir: "ltr",
										children: item.name
									}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
										className: "text-[11px] text-slate-400 flex items-center justify-between",
										children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: item.category }), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
											className: "font-mono",
											children: item.claimedAt.slice(0, 10)
										})]
									})]
								}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									disabled: busy,
									onClick: () => void handleToggleEquip(item),
									className: `w-full py-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${item.equipped ? "bg-purple-600/25 border border-purple-400/50 text-purple-200 hover:bg-purple-600/35" : "bg-purple-600 hover:bg-purple-500 text-white"}`,
									children: busy ? /* @__PURE__ */ import_jsx_runtime.jsx(LoaderCircle, { className: "w-3.5 h-3.5 animate-spin" }) : item.equipped ? /* @__PURE__ */ import_jsx_runtime.jsxs(import_jsx_runtime.Fragment, { children: [/* @__PURE__ */ import_jsx_runtime.jsx(Check, { className: "w-3.5 h-3.5" }), "Equipped (برداشتن)"] }) : "تجهیز در لانچر (Equip)"
								})]
							})]
						}, item.ownershipId);
					})
				})]
			}),
			section === "profile" && isAppwrite && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "grid grid-cols-1 lg:grid-cols-2 gap-6",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("form", {
					onSubmit: handleSaveProfile,
					className: "rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
							className: "text-lg font-bold text-white",
							children: "اطلاعات حساب کاربری"
						}),
						profileMsg && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
							className: `rounded-lg px-3 py-2 text-xs ${profileMsg.type === "ok" ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-red-500/10 border border-red-500/30 text-red-200"}`,
							children: profileMsg.text
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "block space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "text-xs text-slate-300",
								children: "نام کاربری"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								value: username,
								onChange: (e) => setUsername(e.target.value),
								className: inputClass
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "block space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "text-xs text-slate-300",
								children: "ایمیل"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								value: user.email,
								dir: "ltr",
								disabled: true,
								className: inputClass
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "submit",
							disabled: savingProfile,
							className: "px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer",
							children: savingProfile ? "در حال ذخیره..." : "ذخیره تغییرات"
						})
					]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("form", {
					onSubmit: handleChangePassword,
					className: "rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
							className: "text-lg font-bold text-white",
							children: "تغییر رمز عبور"
						}),
						pwdMsg && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
							className: `rounded-lg px-3 py-2 text-xs ${pwdMsg.type === "ok" ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-red-500/10 border border-red-500/30 text-red-200"}`,
							children: pwdMsg.text
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "block space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "text-xs text-slate-300",
								children: "رمز عبور فعلی"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								type: "password",
								value: currentPassword,
								onChange: (e) => setCurrentPassword(e.target.value),
								dir: "ltr",
								className: inputClass
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "block space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "text-xs text-slate-300",
								children: "رمز عبور جدید"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								type: "password",
								value: newPassword,
								onChange: (e) => setNewPassword(e.target.value),
								dir: "ltr",
								className: inputClass
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "block space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "text-xs text-slate-300",
								children: "تکرار رمز عبور جدید"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								type: "password",
								value: confirmPassword,
								onChange: (e) => setConfirmPassword(e.target.value),
								dir: "ltr",
								className: inputClass
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "submit",
							disabled: savingPwd,
							className: "px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer",
							children: savingPwd ? "در حال تغییر..." : "به‌روزرسانی رمز عبور"
						})
					]
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("section", {
				className: "space-y-4",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "flex items-center justify-between",
					children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
						className: "text-lg font-bold text-white",
						children: "آخرین اطلاعیه‌ها"
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => onNavigate({ page: "news" }),
						className: "inline-flex items-center gap-1 text-xs text-purple-400 hover:text-purple-300 cursor-pointer",
						children: ["همه اخبار", /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-3.5 h-3.5" })]
					})]
				}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119]",
					children: news.slice(0, 3).map((item) => /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => onNavigate({
							page: "news-detail",
							id: item.id
						}),
						className: "w-full text-right px-5 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] cursor-pointer",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-1",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-sm font-semibold text-white",
								children: item.title
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "text-xs text-slate-400",
								children: [
									item.category,
									" · ",
									item.dateFa
								]
							})]
						}), /* @__PURE__ */ import_jsx_runtime.jsx(ArrowLeft, { className: "w-4 h-4 text-slate-500 shrink-0" })]
					}, item.id))
				})]
			})
		]
	});
}
// src/website/components/AdminStoreTab.tsx
var CATEGORY_OPTIONS = [
	{
		id: "skins",
		label: "Skins (اسکین)"
	},
	{
		id: "capes",
		label: "Capes (شنل)"
	},
	{
		id: "glasses",
		label: "3D Glasses (عینک)"
	},
	{
		id: "hats",
		label: "Hats (کلاه و تاج)"
	},
	{
		id: "back",
		label: "Back Accessories (پشت)"
	},
	{
		id: "wings",
		label: "Wings (بال)"
	},
	{
		id: "accessories",
		label: "3D Accessories (سه‌بعدی)"
	},
	{
		id: "other",
		label: "Other Cosmetics (سایر)"
	}
];
var RARITY_OPTIONS = [
	"COMMON",
	"RARE",
	"EPIC",
	"LEGENDARY",
	"MYTHIC"
];
var ATTACHMENT_OPTIONS = [
	"head",
	"face",
	"body",
	"back",
	"rightShoulder",
	"leftShoulder",
	"world"
];
function fileToBase64(file) {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onload = () => resolve(String(reader.result || ""));
		reader.onerror = () => reject(/* @__PURE__ */ new Error("خطا در خواندن فایل."));
		reader.readAsDataURL(file);
	});
}
function AdminStoreTab({ currentUser, apiToken }) {
	const [products, setProducts] = import_react.useState([]);
	const [stats, setStats] = import_react.useState(null);
	const [loading, setLoading] = import_react.useState(true);
	const [busy, setBusy] = import_react.useState(false);
	const [uploading, setUploading] = import_react.useState(null);
	const [msg, setMsg] = import_react.useState(null);
	const [editingId, setEditingId] = import_react.useState(null);
	const [name, setName] = import_react.useState("");
	const [category, setCategory] = import_react.useState("wings");
	const [rarity, setRarity] = import_react.useState("EPIC");
	const [description, setDescription] = import_react.useState("");
	const [imageUrl, setImageUrl] = import_react.useState("");
	const [modelUrl, setModelUrl] = import_react.useState("");
	const [modelFormat, setModelFormat] = import_react.useState("procedural");
	const [modelTextures, setModelTextures] = import_react.useState({});
	const [geometryKey, setGeometryKey] = import_react.useState("custom_mcjson");
	const [attachment, setAttachment] = import_react.useState("back");
	const [primaryColor, setPrimaryColor] = import_react.useState("#7C3AED");
	const [secondaryColor, setSecondaryColor] = import_react.useState("#1E1B2E");
	const [accentColor, setAccentColor] = import_react.useState("#E879F9");
	const [animated, setAnimated] = import_react.useState(false);
	const [featured, setFeatured] = import_react.useState(false);
	const [enabled, setEnabled] = import_react.useState(true);
	const loadAll = import_react.useCallback(async () => {
		setLoading(true);
		const [prodRes, statRes] = await Promise.all([storeApi.adminGetProducts(currentUser, apiToken), storeApi.adminGetStats(currentUser, apiToken)]);
		if (prodRes.ok && Array.isArray(prodRes.data)) setProducts(prodRes.data);
		else if (!prodRes.ok) setMsg({
			type: "err",
			text: prodRes.error || "خطا در بارگذاری محصولات."
		});
		if (statRes.ok && statRes.data) setStats(statRes.data);
		setLoading(false);
	}, [currentUser, apiToken]);
	import_react.useEffect(() => {
		loadAll();
	}, [loadAll]);
	const resetForm = () => {
		setEditingId(null);
		setName("");
		setCategory("wings");
		setRarity("EPIC");
		setDescription("");
		setImageUrl("");
		setModelUrl("");
		setModelFormat("procedural");
		setModelTextures({});
		setGeometryKey("custom_mcjson");
		setAttachment("back");
		setPrimaryColor("#7C3AED");
		setSecondaryColor("#1E1B2E");
		setAccentColor("#E879F9");
		setAnimated(false);
		setFeatured(false);
		setEnabled(true);
	};
	const handleEditStart = (p) => {
		setMsg(null);
		setEditingId(p.id);
		setName(p.name);
		setCategory(p.category);
		setRarity(p.rarity);
		setDescription(p.description);
		setImageUrl(p.imageUrl);
		setModelUrl(p.modelUrl);
		setModelFormat(p.modelFormat);
		setModelTextures(p.modelTextures || {});
		setGeometryKey(p.geometryKey);
		setAttachment(p.attachment);
		setPrimaryColor(p.primaryColor);
		setSecondaryColor(p.secondaryColor);
		setAccentColor(p.accentColor);
		setAnimated(p.animated);
		setFeatured(p.featured);
		setEnabled(p.enabled);
	};
	const handleAssetUpload = async (file, kind) => {
		if (!file) return;
		setMsg(null);
		setUploading(kind);
		try {
			const dataBase64 = await fileToBase64(file);
			const res = await storeApi.adminUploadAsset({
				fileName: file.name,
				contentType: file.type,
				dataBase64
			}, currentUser, apiToken);
			if (res.ok && res.data?.url) {
				if (kind === "image") setImageUrl(res.data.url);
				else if (kind === "model") {
					setModelUrl(res.data.url);
					if (res.data.format === "mcjson" || file.name.toLowerCase().endsWith(".json")) {
						setModelFormat("mcjson");
						setGeometryKey("custom_mcjson");
						if (!name.trim()) {
							const pretty = file.name.replace(/\.json$/i, "").replace(/[-_]+/g, " ").replace(/\b\w/g, (ch) => ch.toUpperCase());
							setName(pretty);
						}
					} else {
						setModelFormat(res.data.format === "gltf" ? "gltf" : "glb");
						setGeometryKey("custom_glb");
					}
				} else {
					const slot = kind.replace("tex_", "");
					setModelTextures((prev) => ({
						...prev,
						[slot]: res.data.url
					}));
				}
				setMsg({
					type: "ok",
					text: `فایل ${file.name} با موفقیت آپلود و اعتبارسنجی شد.`
				});
			} else setMsg({
				type: "err",
				text: res.error || "آپلود فایل ناموفق بود."
			});
		} catch (err) {
			setMsg({
				type: "err",
				text: err instanceof Error ? err.message : "خطا در آپلود فایل."
			});
		} finally {
			setUploading(null);
		}
	};
	const handleSubmit = async (e) => {
		e.preventDefault();
		setMsg(null);
		setBusy(true);
		try {
			const cleanedTextures = Object.fromEntries(Object.entries(modelTextures).filter(([, v]) => typeof v === "string" && v.trim()));
			const effectiveFormat = modelUrl.toLowerCase().endsWith(".json") && modelFormat === "procedural" ? "mcjson" : modelFormat;
			const payload = {
				name: name.trim(),
				category,
				rarity,
				description: description.trim(),
				imageUrl: imageUrl.trim(),
				modelUrl: modelUrl.trim(),
				modelFormat: effectiveFormat,
				modelTextures: Object.keys(cleanedTextures).length > 0 ? cleanedTextures : void 0,
				geometryKey: geometryKey.trim() || (effectiveFormat === "mcjson" ? "custom_mcjson" : modelUrl ? "custom_glb" : "other_crystal"),
				attachment,
				primaryColor,
				secondaryColor,
				accentColor,
				animated,
				featured,
				enabled
			};
			const res = editingId ? await storeApi.adminUpdateProduct(editingId, payload, currentUser, apiToken) : await storeApi.adminCreateProduct(payload, currentUser, apiToken);
			if (res.ok) {
				setMsg({
					type: "ok",
					text: editingId ? "محصول با موفقیت ویرایش شد." : "محصول رایگان جدید به فروشگاه اضافه شد."
				});
				resetForm();
				await loadAll();
			} else setMsg({
				type: "err",
				text: res.error || "ذخیره محصول ناموفق بود."
			});
		} finally {
			setBusy(false);
		}
	};
	const handleToggleEnabled = async (p) => {
		setBusy(true);
		const res = await storeApi.adminToggleProductStatus(p.id, !p.enabled, currentUser, apiToken);
		if (res.ok) {
			await loadAll();
			setMsg({
				type: "ok",
				text: !p.enabled ? "محصول فعال شد." : "محصول غیرفعال شد."
			});
		} else setMsg({
			type: "err",
			text: res.error || "تغییر وضعیت ناموفق بود."
		});
		setBusy(false);
	};
	const handleDelete = async (id) => {
		setBusy(true);
		const res = await storeApi.adminDeleteProduct(id, currentUser, apiToken);
		if (res.ok) {
			if (editingId === id) resetForm();
			await loadAll();
			setMsg({
				type: "ok",
				text: "محصول حذف شد."
			});
		} else setMsg({
			type: "err",
			text: res.error || "حذف محصول ناموفق بود."
		});
		setBusy(false);
	};
	const inputClass = "w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500";
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "space-y-6",
		children: [
			stats && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "grid grid-cols-2 sm:grid-cols-4 gap-3",
				children: [
					{
						label: "کل محصولات",
						value: stats.totalProducts
					},
					{
						label: "محصولات فعال",
						value: stats.enabledProducts
					},
					{
						label: "کل دریافت‌ها (Claims)",
						value: stats.totalClaims
					},
					{
						label: "نشست‌های فعال بازی",
						value: stats.activeGameSessions
					}
				].map((stat) => /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "rounded-2xl border border-white/[0.08] bg-[#111119] p-4 space-y-1",
					children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "text-[11px] text-slate-400",
						children: stat.label
					}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "text-2xl font-bold text-white font-mono tabular-nums",
						children: stat.value
					})]
				}, stat.label))
			}),
			msg && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: `rounded-xl px-4 py-3 text-xs ${msg.type === "ok" ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-red-500/10 border border-red-500/30 text-red-200"}`,
				children: msg.text
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "grid grid-cols-1 lg:grid-cols-12 gap-6",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("form", {
					onSubmit: handleSubmit,
					className: "lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4 h-fit",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center justify-between",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
								className: "text-base font-bold text-white",
								children: editingId ? "ویرایش محصول فروشگاه" : "افزودن محصول جدید ($0 رایگان)"
							}), editingId && /* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: resetForm,
								className: "text-xs text-slate-400 hover:text-white cursor-pointer",
								children: "انصراف"
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: name,
							onChange: (e) => setName(e.target.value),
							placeholder: "نام محصول (مثلاً Void Dragon Crown)",
							dir: "ltr",
							required: true,
							className: inputClass
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "grid grid-cols-2 gap-3",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("select", {
								value: category,
								onChange: (e) => setCategory(e.target.value),
								className: inputClass,
								children: CATEGORY_OPTIONS.map((c) => /* @__PURE__ */ import_jsx_runtime.jsx("option", {
									value: c.id,
									className: "bg-[#0B0B11]",
									children: c.label
								}, c.id))
							}), /* @__PURE__ */ import_jsx_runtime.jsx("select", {
								value: rarity,
								onChange: (e) => setRarity(e.target.value),
								className: inputClass,
								children: RARITY_OPTIONS.map((r) => /* @__PURE__ */ import_jsx_runtime.jsx("option", {
									value: r,
									className: "bg-[#0B0B11]",
									children: r
								}, r))
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("textarea", {
							value: description,
							onChange: (e) => setDescription(e.target.value),
							placeholder: "توضیحات محصول...",
							rows: 3,
							className: inputClass
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("label", {
								className: "text-[11px] text-slate-300 block",
								children: "تصویر محصول (PNG/JPG/WEBP یا URL)"
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex items-center gap-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
									value: imageUrl,
									onChange: (e) => setImageUrl(e.target.value),
									placeholder: "/api/store/assets/...",
									dir: "ltr",
									className: inputClass
								}), /* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-[11px] font-semibold text-purple-200 cursor-pointer",
									children: [
										uploading === "image" ? /* @__PURE__ */ import_jsx_runtime.jsx(LoaderCircle, { className: "w-3.5 h-3.5 animate-spin" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Image, { className: "w-3.5 h-3.5" }),
										"آپلود",
										/* @__PURE__ */ import_jsx_runtime.jsx("input", {
											type: "file",
											accept: "image/png,image/jpeg,image/webp",
											className: "hidden",
											onChange: (e) => void handleAssetUpload(e.target.files?.[0], "image")
										})
									]
								})]
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("label", {
								className: "text-[11px] text-slate-300 block",
								children: "مدل سه‌بعدی (JSON ماینکرفت / GLB / GLTF)"
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex items-center gap-2",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
									value: modelUrl,
									onChange: (e) => setModelUrl(e.target.value),
									placeholder: "/api/store/assets/...",
									dir: "ltr",
									className: inputClass
								}), /* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "shrink-0 inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 text-[11px] font-semibold text-purple-200 cursor-pointer whitespace-nowrap",
									children: [
										uploading === "model" ? /* @__PURE__ */ import_jsx_runtime.jsx(LoaderCircle, { className: "w-3.5 h-3.5 animate-spin" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Box, { className: "w-3.5 h-3.5" }),
										"آپلود مدل",
										/* @__PURE__ */ import_jsx_runtime.jsx("input", {
											type: "file",
											accept: ".json,.glb,.gltf",
											className: "hidden",
											onChange: (e) => {
												handleAssetUpload(e.target.files?.[0], "model");
												e.target.value = "";
											}
										})
									]
								})]
							})]
						}),
						(modelFormat === "mcjson" || modelUrl.toLowerCase().endsWith(".json")) && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "rounded-xl border border-purple-500/25 bg-[#0A0912] p-3 space-y-2",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-[11px] font-semibold text-purple-200",
								children: "تکسچرهای مدل JSON (فایل‌های ۱۶×۱۶ PNG — اختیاری)"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "grid grid-cols-2 gap-2",
								children: [
									{
										key: "primary",
										label: "Primary"
									},
									{
										key: "secondary",
										label: "Secondary"
									},
									{
										key: "metal",
										label: "Metal"
									},
									{
										key: "glow",
										label: "Glow"
									}
								].map((slot) => {
									const hasTex = Boolean(modelTextures[slot.key]);
									const isBusy = uploading === `tex_${slot.key}`;
									return /* @__PURE__ */ import_jsx_runtime.jsxs("label", {
										className: `flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg border text-[11px] cursor-pointer transition-colors ${hasTex ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-200" : "border-white/10 bg-[#111119] text-slate-300 hover:border-purple-500/40"}`,
										children: [
											/* @__PURE__ */ import_jsx_runtime.jsx("span", {
												className: "truncate font-mono",
												children: slot.label
											}),
											isBusy ? /* @__PURE__ */ import_jsx_runtime.jsx(LoaderCircle, { className: "w-3.5 h-3.5 animate-spin shrink-0" }) : /* @__PURE__ */ import_jsx_runtime.jsx("span", {
												className: "text-[10px] shrink-0",
												children: hasTex ? "ثبت شد" : "PNG"
											}),
											/* @__PURE__ */ import_jsx_runtime.jsx("input", {
												type: "file",
												accept: "image/png",
												className: "hidden",
												onChange: (e) => {
													handleAssetUpload(e.target.files?.[0], `tex_${slot.key}`);
													e.target.value = "";
												}
											})
										]
									}, slot.key);
								})
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "grid grid-cols-2 gap-3",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
								className: "space-y-1",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "text-[11px] text-slate-400",
									children: "نقطه اتصال (Attachment)"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("select", {
									value: attachment,
									onChange: (e) => setAttachment(e.target.value),
									className: inputClass,
									children: ATTACHMENT_OPTIONS.map((a) => /* @__PURE__ */ import_jsx_runtime.jsx("option", {
										value: a,
										className: "bg-[#0B0B11]",
										children: a
									}, a))
								})]
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("label", {
								className: "space-y-1",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "text-[11px] text-slate-400",
									children: "کلید مدل داخلی"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
									value: geometryKey,
									onChange: (e) => setGeometryKey(e.target.value),
									dir: "ltr",
									className: inputClass
								})]
							})]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("div", {
							className: "grid grid-cols-3 gap-2",
							children: [
								{
									label: "اصلی",
									value: primaryColor,
									set: setPrimaryColor
								},
								{
									label: "ثانویه",
									value: secondaryColor,
									set: setSecondaryColor
								},
								{
									label: "تأکید",
									value: accentColor,
									set: setAccentColor
								}
							].map((c) => /* @__PURE__ */ import_jsx_runtime.jsxs("label", {
								className: "flex items-center gap-2 rounded-xl border border-white/10 bg-[#0B0B11] px-2.5 py-2 text-[11px] text-slate-300",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
									type: "color",
									value: c.value,
									onChange: (e) => c.set(e.target.value),
									className: "w-5 h-5 rounded cursor-pointer bg-transparent border-0"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("span", { children: c.label })]
							}, c.label))
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex flex-wrap items-center gap-4 text-xs text-slate-300",
							children: [
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "inline-flex items-center gap-1.5 cursor-pointer",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "checkbox",
										checked: enabled,
										onChange: (e) => setEnabled(e.target.checked),
										className: "accent-purple-500"
									}), "فعال در فروشگاه"]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "inline-flex items-center gap-1.5 cursor-pointer",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "checkbox",
										checked: featured,
										onChange: (e) => setFeatured(e.target.checked),
										className: "accent-purple-500"
									}), "پیشنهاد ویژه"]
								}),
								/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "inline-flex items-center gap-1.5 cursor-pointer",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "checkbox",
										checked: animated,
										onChange: (e) => setAnimated(e.target.checked),
										className: "accent-purple-500"
									}), "متحرک (Animated)"]
								})
							]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "submit",
							disabled: busy || Boolean(uploading),
							className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-bold text-white inline-flex items-center justify-center gap-1.5 cursor-pointer",
							children: [busy ? /* @__PURE__ */ import_jsx_runtime.jsx(LoaderCircle, { className: "w-4 h-4 animate-spin" }) : editingId ? /* @__PURE__ */ import_jsx_runtime.jsx(Upload, { className: "w-4 h-4" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Plus, { className: "w-4 h-4" }), editingId ? "ذخیره تغییرات محصول" : "افزودن به KOMA Store"]
						})
					]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "lg:col-span-7 rounded-2xl border border-white/[0.08] bg-[#111119] overflow-hidden h-fit",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "px-5 py-3.5 border-b border-white/[0.07] flex items-center justify-between",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("h3", {
							className: "text-sm font-bold text-white",
							children: [
								"لیست محصولات (",
								products.length,
								")"
							]
						}), /* @__PURE__ */ import_jsx_runtime.jsx("span", {
							className: "text-[11px] text-emerald-300 font-semibold",
							children: "همه محصولات: $0 / FREE"
						})]
					}), loading ? /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "p-8 text-center text-xs text-slate-400",
						children: "در حال بارگذاری..."
					}) : products.length === 0 ? /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "p-12 text-center space-y-2",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsx(Box, { className: "w-8 h-8 text-purple-400/60 mx-auto" }),
							/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-sm font-semibold text-white",
								children: "هنوز محصولی اضافه نشده است"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("p", {
								className: "text-xs text-slate-400",
								children: "اولین کاسمتیک خود (فایل .json ماینکرفت، GLB/GLTF یا تصویر PNG) را از فرم کنار آپلود کنید."
							})
						]
					}) : /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "divide-y divide-white/[0.07] max-h-[680px] overflow-y-auto",
						children: products.map((p) => {
							const r = RARITY_STYLE[p.rarity] || RARITY_STYLE.RARE;
							return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: `p-4 flex items-center justify-between gap-3 ${!p.enabled ? "opacity-55" : ""}`,
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center gap-3 min-w-0",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
										className: "w-10 h-10 rounded-xl border border-white/10 shrink-0 overflow-hidden flex items-center justify-center",
										style: { background: `linear-gradient(135deg, ${p.primaryColor}, ${p.secondaryColor})` },
										children: p.imageUrl ? /* @__PURE__ */ import_jsx_runtime.jsx("img", {
											src: p.imageUrl,
											alt: "",
											className: "w-full h-full object-cover",
											referrerPolicy: "no-referrer"
										}) : /* @__PURE__ */ import_jsx_runtime.jsx(Box, { className: "w-4 h-4 text-white/80" })
									}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
										className: "min-w-0 space-y-0.5",
										children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "flex items-center gap-2",
											children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
												className: "text-sm font-semibold text-white truncate",
												dir: "ltr",
												children: p.name
											}), p.featured && /* @__PURE__ */ import_jsx_runtime.jsx(Star, { className: "w-3.5 h-3.5 text-amber-400 shrink-0" })]
										}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
											className: "flex flex-wrap items-center gap-2 text-[11px] text-slate-400",
											children: [
												/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: p.category }),
												/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "·" }),
												/* @__PURE__ */ import_jsx_runtime.jsx("span", {
													className: r.text,
													children: r.label
												}),
												/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "·" }),
												/* @__PURE__ */ import_jsx_runtime.jsxs("span", {
													className: "font-mono text-purple-300",
													children: [p.claimCount, " claims"]
												}),
												p.modelUrl && /* @__PURE__ */ import_jsx_runtime.jsxs("span", {
													className: "text-fuchsia-300",
													children: ["· ", p.modelFormat.toUpperCase()]
												})
											]
										})]
									})]
								}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "flex items-center gap-1.5 shrink-0",
									children: [
										/* @__PURE__ */ import_jsx_runtime.jsx("button", {
											type: "button",
											disabled: busy,
											onClick: () => void handleToggleEnabled(p),
											title: p.enabled ? "غیرفعال کردن" : "فعال کردن",
											className: "p-2 rounded-lg border border-white/10 hover:bg-white/[0.06] text-slate-300 cursor-pointer",
											children: p.enabled ? /* @__PURE__ */ import_jsx_runtime.jsx(Eye, { className: "w-3.5 h-3.5 text-emerald-400" }) : /* @__PURE__ */ import_jsx_runtime.jsx(EyeOff, { className: "w-3.5 h-3.5 text-slate-500" })
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("button", {
											type: "button",
											onClick: () => handleEditStart(p),
											title: "ویرایش",
											className: "p-2 rounded-lg border border-white/10 hover:bg-white/[0.06] text-purple-300 cursor-pointer",
											children: /* @__PURE__ */ import_jsx_runtime.jsx(PenLine, { className: "w-3.5 h-3.5" })
										}),
										/* @__PURE__ */ import_jsx_runtime.jsx("button", {
											type: "button",
											disabled: busy,
											onClick: () => void handleDelete(p.id),
											title: "حذف",
											className: "p-2 rounded-lg border border-white/10 hover:bg-red-500/15 text-slate-400 hover:text-red-300 cursor-pointer",
											children: /* @__PURE__ */ import_jsx_runtime.jsx(Trash2, { className: "w-3.5 h-3.5" })
										})
									]
								})]
							}, p.id);
						})
					})]
				})]
			})
		]
	});
}
// src/website/pages/AdminPage.tsx
function AdminPage({ currentUser, apiToken, ghSession, news, releases, releasesSource, newsSource, onReleasesChange, onNewsChange, onRefreshData, onLogout }) {
	const isAppwrite = currentUser.provider === "appwrite";
	const activeRepo = ghSession?.repo || "mahdyuugglandy/komalauncher";
	const [tab, setTab] = import_react.useState("store");
	const [busy, setBusy] = import_react.useState(false);
	const [copiedJson, setCopiedJson] = import_react.useState(false);
	const [statusMsg, setStatusMsg] = import_react.useState(null);
	const [relVersion, setRelVersion] = import_react.useState("");
	const [relUrl, setRelUrl] = import_react.useState(`https://github.com/${activeRepo}/releases/download/v1.0.1/KOMA-Launcher-Setup.exe`);
	const [relSha256, setRelSha256] = import_react.useState("");
	const [relSizeLabel, setRelSizeLabel] = import_react.useState("");
	const [relMandatory, setRelMandatory] = import_react.useState(false);
	const [relChangelog, setRelChangelog] = import_react.useState("");
	const [editingNewsId, setEditingNewsId] = import_react.useState(null);
	const [newsTitle, setNewsTitle] = import_react.useState("");
	const [newsCategory, setNewsCategory] = import_react.useState("اطلاعیه");
	const [newsSummary, setNewsSummary] = import_react.useState("");
	const [newsImage, setNewsImage] = import_react.useState("");
	const [newsContent, setNewsContent] = import_react.useState("");
	const [newsPinned, setNewsPinned] = import_react.useState(false);
	const [siteStatus, setSiteStatus] = import_react.useState({
		online: true,
		maintenance: false,
		maintenanceMessage: "",
		estimatedReturn: "",
		latestVersion: releases[0]?.version || "1.0.0",
		minimumVersion: "1.0.0"
	});
	import_react.useEffect(() => {
		if (tab !== "status") return;
		if (isAppwrite) fetchAppwriteStatus().then((cfg) => {
			if (cfg) setSiteStatus(cfg);
		});
		else if (ghSession) ghFetchStatus(ghSession).then((cfg) => {
			if (cfg) setSiteStatus(cfg);
		}).catch(() => {});
	}, [
		tab,
		isAppwrite,
		ghSession
	]);
	if (currentUser.role !== "ADMIN") return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-xl mx-auto px-5 py-20 text-center space-y-4",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
				className: "text-2xl font-bold text-white",
				children: "عدم دسترسی به پنل مدیریت"
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("p", {
				className: "text-sm text-slate-400 leading-relaxed",
				children: [
					"برای دسترسی به پنل مدیریت در ",
					/* @__PURE__ */ import_jsx_runtime.jsx("strong", { children: "Appwrite Console → Auth → Users" }),
					" روی حساب خودت بزن و برچسب (Label) با نام",
					" ",
					/* @__PURE__ */ import_jsx_runtime.jsx("span", {
						dir: "ltr",
						className: "font-mono text-purple-300",
						children: "admin"
					}),
					" را اضافه کن (یا عضو تیم",
					" ",
					/* @__PURE__ */ import_jsx_runtime.jsx("span", {
						dir: "ltr",
						className: "font-mono text-purple-300",
						children: "admins"
					}),
					" شو)، سپس یک بار رفرش بزن."
				]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("button", {
				type: "button",
				onClick: onLogout,
				className: "px-4 py-2 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer",
				children: "خروج از حساب"
			})
		]
	});
	const clearNewsForm = () => {
		setEditingNewsId(null);
		setNewsTitle("");
		setNewsCategory("اطلاعیه");
		setNewsSummary("");
		setNewsImage("");
		setNewsContent("");
		setNewsPinned(false);
	};
	const handleSeedInitial = async () => {
		setStatusMsg(null);
		setBusy(true);
		try {
			const result = await appwriteSeedFromStatic();
			await onRefreshData();
			setStatusMsg({
				type: "ok",
				text: `${result.releasesCount} نسخه و ${result.newsCount} خبر اولیه با موفقیت در Appwrite ذخیره شد.`
			});
		} catch (err) {
			setStatusMsg({
				type: "err",
				text: getFriendlyAppwriteError(err, "خطا در انتقال داده‌ها.")
			});
		} finally {
			setBusy(false);
		}
	};
	const handleReleaseSubmit = async (e) => {
		e.preventDefault();
		setStatusMsg(null);
		setBusy(true);
		try {
			if (isAppwrite) {
				onReleasesChange(await appwriteCreateRelease({
					version: relVersion,
					downloadUrl: relUrl,
					sha256: relSha256,
					fileSizeLabel: relSizeLabel,
					mandatory: relMandatory,
					isLatest: true,
					changelog: relChangelog
				}), "appwrite");
				setStatusMsg({
					type: "ok",
					text: `نسخه ${relVersion} در دیتابیس ابری Appwrite ذخیره شد و بلافاصله برای همه کاربران نمایش داده می‌شود!`
				});
			} else if (ghSession) {
				onReleasesChange(await ghCreateRelease(ghSession, {
					version: relVersion,
					downloadUrl: relUrl,
					sha256: relSha256,
					fileSizeLabel: relSizeLabel,
					mandatory: relMandatory,
					isLatest: true,
					changelog: relChangelog
				}), "github");
				setStatusMsg({
					type: "ok",
					text: "نسخه جدید مستقیماً در مخزن GitHub ذخیره شد! ظرف ۱ تا ۲ دقیقه سایت و آپدیت خودکار لانچر به‌روز می‌شوند."
				});
			}
			setRelVersion("");
			setRelSha256("");
			setRelSizeLabel("");
			setRelMandatory(false);
			setRelChangelog("");
		} catch (err) {
			setStatusMsg({
				type: "err",
				text: isAppwrite ? getFriendlyAppwriteError(err, "خطا در ثبت نسخه.") : err instanceof Error ? err.message : "خطا در ثبت نسخه."
			});
		} finally {
			setBusy(false);
		}
	};
	const handleDeleteRelease = async (id) => {
		setStatusMsg(null);
		setBusy(true);
		try {
			if (isAppwrite) onReleasesChange(await appwriteDeleteRelease(id), "appwrite");
			else if (ghSession) onReleasesChange(await ghDeleteRelease(ghSession, id), "github");
			setStatusMsg({
				type: "ok",
				text: "نسخه حذف شد."
			});
		} catch (err) {
			setStatusMsg({
				type: "err",
				text: isAppwrite ? getFriendlyAppwriteError(err, "خطا در حذف نسخه.") : err instanceof Error ? err.message : "خطا در حذف نسخه."
			});
		} finally {
			setBusy(false);
		}
	};
	const handleNewsSubmit = async (e) => {
		e.preventDefault();
		setStatusMsg(null);
		setBusy(true);
		try {
			const payload = {
				title: newsTitle,
				category: newsCategory,
				summary: newsSummary,
				imageUrl: newsImage,
				content: newsContent,
				pinned: newsPinned
			};
			if (isAppwrite) onNewsChange(await appwriteSaveNews(editingNewsId, payload), "appwrite");
			else if (ghSession) onNewsChange(await ghSaveNews(ghSession, editingNewsId, payload), "github");
			clearNewsForm();
			setStatusMsg({
				type: "ok",
				text: editingNewsId ? "خبر با موفقیت ویرایش شد." : "خبر جدید منتشر شد."
			});
		} catch (err) {
			setStatusMsg({
				type: "err",
				text: isAppwrite ? getFriendlyAppwriteError(err, "خطا در ذخیره خبر.") : err instanceof Error ? err.message : "خطا در ذخیره خبر."
			});
		} finally {
			setBusy(false);
		}
	};
	const handleDeleteNews = async (id) => {
		setStatusMsg(null);
		setBusy(true);
		try {
			if (isAppwrite) onNewsChange(await appwriteDeleteNews(id), "appwrite");
			else if (ghSession) onNewsChange(await ghDeleteNews(ghSession, id), "github");
			setStatusMsg({
				type: "ok",
				text: "خبر حذف شد."
			});
		} catch (err) {
			setStatusMsg({
				type: "err",
				text: isAppwrite ? getFriendlyAppwriteError(err, "خطا در حذف خبر.") : err instanceof Error ? err.message : "خطا در حذف خبر."
			});
		} finally {
			setBusy(false);
		}
	};
	const handleStatusSubmit = async (e) => {
		e.preventDefault();
		setStatusMsg(null);
		setBusy(true);
		try {
			if (isAppwrite) await appwriteSaveStatus(siteStatus);
			else if (ghSession) await ghSaveStatus(ghSession, siteStatus);
			setStatusMsg({
				type: "ok",
				text: "وضعیت سرور و حالت نگهداری ذخیره شد."
			});
		} catch (err) {
			setStatusMsg({
				type: "err",
				text: isAppwrite ? getFriendlyAppwriteError(err, "خطا در ذخیره وضعیت.") : err instanceof Error ? err.message : "خطا در ذخیره وضعیت."
			});
		} finally {
			setBusy(false);
		}
	};
	const copyReleasesJson = async () => {
		try {
			await navigator.clipboard.writeText(JSON.stringify(releases, null, 2));
			setCopiedJson(true);
			setTimeout(() => setCopiedJson(false), 1800);
		} catch {
			setStatusMsg({
				type: "err",
				text: "امکان کپی در کلیپ‌بورد وجود ندارد."
			});
		}
	};
	const downloadReleasesJson = () => {
		const blob = new Blob([JSON.stringify(releases, null, 2)], { type: "application/json;charset=utf-8" });
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = "releases.json";
		a.click();
		URL.revokeObjectURL(url);
	};
	const showSeedButton = isAppwrite && (releasesSource === "static" || newsSource === "static");
	const inputClass = "w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500";
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "flex flex-col sm:flex-row sm:items-end justify-between gap-4",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "space-y-2",
					children: [/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
						className: "text-3xl font-bold text-white",
						children: "پنل مدیریت KOMA"
					}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
						className: "text-sm text-slate-400",
						children: isAppwrite ? "متصل به دیتابیس ابری Appwrite — تمامی تغییرات بلافاصله برای همه کاربران ذخیره و نمایش داده می‌شوند." : `متصل مستقیم به مخزن ${activeRepo} روی GitHub.`
					})]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "flex flex-wrap items-center gap-2 shrink-0",
					children: [
						showSeedButton && /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							disabled: busy,
							onClick: handleSeedInitial,
							className: "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-purple-500/40 bg-purple-500/10 hover:bg-purple-500/20 disabled:opacity-50 text-xs font-semibold text-purple-200 cursor-pointer",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(Database, { className: "w-3.5 h-3.5" }), "وارد کردن داده‌های اولیه"]
						}),
						!isAppwrite && ghSession && /* @__PURE__ */ import_jsx_runtime.jsxs("a", {
							href: `https://github.com/${ghSession.repo}/actions`,
							target: "_blank",
							rel: "noopener noreferrer",
							className: "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs text-slate-200",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(ExternalLink, { className: "w-3.5 h-3.5" }), "مشاهده Deploy در Actions"]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
							type: "button",
							onClick: onLogout,
							className: "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-white/15 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx(LogOut, { className: "w-3.5 h-3.5" }), "خروج"]
						})
					]
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit",
				children: [
					{
						id: "store",
						label: "فروشگاه (KOMA Store)"
					},
					{
						id: "releases",
						label: "نسخه‌های لانچر"
					},
					{
						id: "news",
						label: "مدیریت اخبار"
					},
					{
						id: "status",
						label: "وضعیت سرور"
					}
				].map((t) => /* @__PURE__ */ import_jsx_runtime.jsx("button", {
					type: "button",
					onClick: () => {
						setStatusMsg(null);
						setTab(t.id);
					},
					className: `px-4 py-2 text-xs font-semibold rounded-lg cursor-pointer whitespace-nowrap ${tab === t.id ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"}`,
					children: t.label
				}, t.id))
			}),
			statusMsg && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: `rounded-xl px-4 py-3 text-xs leading-relaxed ${statusMsg.type === "ok" ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-red-500/10 border border-red-500/30 text-red-200"}`,
				children: statusMsg.text
			}),
			tab === "store" && /* @__PURE__ */ import_jsx_runtime.jsx(AdminStoreTab, {
				currentUser,
				apiToken
			}),
			tab === "releases" && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "grid grid-cols-1 lg:grid-cols-12 gap-6",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("form", {
					onSubmit: handleReleaseSubmit,
					className: "lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4 h-fit",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
							className: "text-base font-bold text-white",
							children: "انتشار نسخه جدید"
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: relVersion,
							onChange: (e) => {
								const v = e.target.value;
								setRelVersion(v);
								if (v.trim()) setRelUrl(`https://github.com/${activeRepo}/releases/download/v${v.trim().replace(/^v/, "")}/KOMA-Launcher-Setup.exe`);
							},
							placeholder: "شماره نسخه (مثلاً 1.0.1)",
							dir: "ltr",
							className: inputClass,
							required: true
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: relUrl,
							onChange: (e) => setRelUrl(e.target.value),
							placeholder: "لینک دانلود مستقیم (GitHub Releases HTTPS)",
							dir: "ltr",
							className: inputClass,
							required: true
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: relSha256,
							onChange: (e) => setRelSha256(e.target.value),
							placeholder: "SHA-256 فایل نصب (اختیاری)",
							dir: "ltr",
							className: inputClass
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: relSizeLabel,
							onChange: (e) => setRelSizeLabel(e.target.value),
							placeholder: "حجم فایل (مثلاً 68.4 MB)",
							className: inputClass
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("textarea", {
							value: relChangelog,
							onChange: (e) => setRelChangelog(e.target.value),
							placeholder: "تغییرات نسخه (هر مورد در یک خط)",
							rows: 4,
							className: inputClass
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
								type: "checkbox",
								checked: relMandatory,
								onChange: (e) => setRelMandatory(e.target.checked),
								className: "accent-purple-500"
							}), "آپدیت اجباری (لانچر کاربر را به نصب ملزم کند)"]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "submit",
							disabled: busy,
							className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer",
							children: busy ? "در حال ذخیره..." : isAppwrite ? "ذخیره و انتشار در Appwrite" : "ذخیره و انتشار در GitHub"
						})
					]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "lg:col-span-7 space-y-4 h-fit",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "flex flex-wrap items-center justify-between gap-2",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("span", {
							className: "text-xs text-slate-400",
							children: [
								"منبع فعلی:",
								" ",
								releasesSource === "appwrite" ? "دیتابیس ابری Appwrite" : releasesSource === "github" ? "مخزن GitHub" : "فایل اولیه releases.json"
							]
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center gap-2",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
								type: "button",
								onClick: copyReleasesJson,
								className: "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer",
								children: [copiedJson ? /* @__PURE__ */ import_jsx_runtime.jsx(Check, { className: "w-3.5 h-3.5 text-emerald-400" }) : /* @__PURE__ */ import_jsx_runtime.jsx(Copy, { className: "w-3.5 h-3.5" }), copiedJson ? "کپی شد" : "کپی JSON"]
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
								type: "button",
								onClick: downloadReleasesJson,
								className: "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/10 hover:bg-white/[0.06] text-xs text-slate-200 cursor-pointer",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx(Download, { className: "w-3.5 h-3.5" }), "دانلود JSON"]
							})]
						})]
					}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						className: "divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119]",
						children: releases.map((rel) => /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "p-5 flex items-center justify-between gap-4",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "space-y-1 min-w-0",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "text-sm font-semibold text-white",
									children: [
										rel.name,
										" ",
										rel.isLatest ? "· آخرین نسخه" : "",
										" ",
										rel.mandatory ? "· اجباری" : ""
									]
								}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
									className: "text-xs text-slate-400 tabular-nums",
									children: [
										rel.releaseDateFa,
										" · ",
										rel.fileSizeLabel
									]
								})]
							}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								disabled: busy,
								onClick: () => handleDeleteRelease(rel.id),
								"aria-label": "حذف نسخه",
								className: "text-slate-400 hover:text-red-400 disabled:opacity-40 cursor-pointer shrink-0",
								children: /* @__PURE__ */ import_jsx_runtime.jsx(Trash2, { className: "w-4 h-4" })
							})]
						}, rel.id))
					})]
				})]
			}),
			tab === "news" && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "grid grid-cols-1 lg:grid-cols-12 gap-6",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("form", {
					onSubmit: handleNewsSubmit,
					className: "lg:col-span-5 rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4 h-fit",
					children: [
						/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
							className: "text-base font-bold text-white",
							children: editingNewsId ? "ویرایش خبر" : "انتشار خبر جدید"
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: newsTitle,
							onChange: (e) => setNewsTitle(e.target.value),
							placeholder: "عنوان خبر",
							className: inputClass,
							required: true
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: newsCategory,
							onChange: (e) => setNewsCategory(e.target.value),
							placeholder: "دسته‌بندی (مثلاً انتشار نسخه)",
							className: inputClass
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: newsImage,
							onChange: (e) => setNewsImage(e.target.value),
							placeholder: "آدرس تصویر (اختیاری - HTTPS)",
							dir: "ltr",
							className: inputClass
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("textarea", {
							value: newsSummary,
							onChange: (e) => setNewsSummary(e.target.value),
							placeholder: "خلاصه کوتاه خبر",
							rows: 2,
							className: inputClass,
							required: true
						}),
						/* @__PURE__ */ import_jsx_runtime.jsx("textarea", {
							value: newsContent,
							onChange: (e) => setNewsContent(e.target.value),
							placeholder: "متن کامل خبر (پاراگراف‌ها را با یک خط خالی جدا کنید)",
							rows: 5,
							className: inputClass,
							required: true
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
								type: "checkbox",
								checked: newsPinned,
								onChange: (e) => setNewsPinned(e.target.checked),
								className: "accent-purple-500"
							}), "سنجاق کردن در بالای اخبار"]
						}),
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center gap-3",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
								type: "submit",
								disabled: busy,
								className: "inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx(Plus, { className: "w-4 h-4" }), busy ? "در حال ذخیره..." : editingNewsId ? "ذخیره ویرایش" : "انتشار خبر"]
							}), editingNewsId && /* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: clearNewsForm,
								className: "text-xs text-slate-400 hover:text-white cursor-pointer",
								children: "انصراف"
							})]
						})
					]
				}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "lg:col-span-7 divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119] h-fit",
					children: news.map((item) => /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "p-5 flex items-center justify-between gap-4",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "space-y-1 min-w-0",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("div", {
								className: "text-sm font-semibold text-white truncate",
								children: item.title
							}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "text-xs text-slate-400",
								children: [
									item.category,
									" · ",
									item.dateFa
								]
							})]
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center gap-3 shrink-0",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: () => {
									setEditingNewsId(item.id);
									setNewsTitle(item.title);
									setNewsCategory(item.category);
									setNewsSummary(item.summary);
									setNewsImage(item.imageUrl);
									setNewsContent(item.content.join("\n\n"));
									setNewsPinned(item.pinned);
								},
								className: "text-xs text-purple-400 hover:text-purple-300 cursor-pointer",
								children: "ویرایش"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								disabled: busy,
								onClick: () => handleDeleteNews(item.id),
								"aria-label": "حذف خبر",
								className: "text-slate-400 hover:text-red-400 disabled:opacity-40 cursor-pointer",
								children: /* @__PURE__ */ import_jsx_runtime.jsx(Trash2, { className: "w-4 h-4" })
							})]
						})]
					}, item.id))
				})]
			}),
			tab === "status" && /* @__PURE__ */ import_jsx_runtime.jsxs("form", {
				onSubmit: handleStatusSubmit,
				className: "max-w-xl rounded-2xl border border-white/[0.08] bg-[#111119] p-6 space-y-4",
				children: [
					/* @__PURE__ */ import_jsx_runtime.jsx("h2", {
						className: "text-base font-bold text-white",
						children: "وضعیت سرور و حالت نگهداری لانچر"
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
						className: "flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							type: "checkbox",
							checked: siteStatus.online,
							onChange: (e) => setSiteStatus((s) => ({
								...s,
								online: e.target.checked
							})),
							className: "accent-purple-500"
						}), "سرویس آنلاین است"]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
						className: "flex items-center gap-2.5 text-sm text-slate-200 cursor-pointer",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
							type: "checkbox",
							checked: siteStatus.maintenance,
							onChange: (e) => setSiteStatus((s) => ({
								...s,
								maintenance: e.target.checked
							})),
							className: "accent-purple-500"
						}), "فعال‌سازی حالت نگهداری (Maintenance Mode)"]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
						className: "block space-y-1.5",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
							className: "text-xs text-slate-300",
							children: "پیام حالت نگهداری"
						}), /* @__PURE__ */ import_jsx_runtime.jsx("textarea", {
							value: siteStatus.maintenanceMessage,
							onChange: (e) => setSiteStatus((s) => ({
								...s,
								maintenanceMessage: e.target.value
							})),
							rows: 3,
							placeholder: "در حال ارتقای سرورها هستیم...",
							className: inputClass
						})]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "grid grid-cols-1 sm:grid-cols-2 gap-3",
						children: [/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "block space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "text-xs text-slate-300",
								children: "آخرین نسخه"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								value: siteStatus.latestVersion,
								onChange: (e) => setSiteStatus((s) => ({
									...s,
									latestVersion: e.target.value
								})),
								dir: "ltr",
								className: inputClass
							})]
						}), /* @__PURE__ */ import_jsx_runtime.jsxs("label", {
							className: "block space-y-1.5",
							children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
								className: "text-xs text-slate-300",
								children: "حداقل نسخه مجاز"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
								value: siteStatus.minimumVersion,
								onChange: (e) => setSiteStatus((s) => ({
									...s,
									minimumVersion: e.target.value
								})),
								dir: "ltr",
								className: inputClass
							})]
						})]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
						className: "block space-y-1.5",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
							className: "text-xs text-slate-300",
							children: "زمان تخمینی بازگشت"
						}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
							value: siteStatus.estimatedReturn,
							onChange: (e) => setSiteStatus((s) => ({
								...s,
								estimatedReturn: e.target.value
							})),
							placeholder: "مثلاً ۳۰ دقیقه دیگر",
							className: inputClass
						})]
					}),
					/* @__PURE__ */ import_jsx_runtime.jsx("button", {
						type: "submit",
						disabled: busy,
						className: "px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-xs font-semibold text-white cursor-pointer",
						children: busy ? "در حال ذخیره..." : "ذخیره تنظیمات وضعیت"
					})
				]
			})
		]
	});
}
// src/website/WebsiteApp.tsx
function parseHashRoute() {
	const raw = window.location.hash.replace(/^#\/?/, "").trim();
	if (!raw || raw === "/") return { page: "home" };
	if (raw === "store") return { page: "store" };
	if (raw.startsWith("store/")) return {
		page: "store",
		productId: decodeURIComponent(raw.slice(6))
	};
	if (raw === "download") return { page: "download" };
	if (raw === "news") return { page: "news" };
	if (raw.startsWith("news/")) return {
		page: "news-detail",
		id: decodeURIComponent(raw.slice(5))
	};
	if (raw === "login") return {
		page: "auth",
		mode: "login"
	};
	if (raw === "register") return {
		page: "auth",
		mode: "register"
	};
	if (raw === "forgot") return {
		page: "auth",
		mode: "forgot"
	};
	if (raw === "dashboard") return {
		page: "dashboard",
		tab: "profile"
	};
	if (raw === "dashboard/inventory") return {
		page: "dashboard",
		tab: "inventory"
	};
	if (raw === "admin") return { page: "admin" };
	return { page: "home" };
}
function routeToHash(route) {
	switch (route.page) {
		case "home": return "#/";
		case "store": return route.productId ? `#/store/${encodeURIComponent(route.productId)}` : "#/store";
		case "download": return "#/download";
		case "news": return "#/news";
		case "news-detail": return `#/news/${encodeURIComponent(route.id)}`;
		case "auth": return `#/${route.mode || "login"}`;
		case "dashboard":
			if (route.tab === "inventory") return "#/dashboard/inventory";
			return "#/dashboard";
		case "admin": return "#/admin";
	}
}
function WebsiteApp() {
	const [route, setRoute] = import_react.useState(() => parseHashRoute());
	const [releases, setReleases] = import_react.useState([]);
	const [releasesSource, setReleasesSource] = import_react.useState("static");
	const [news, setNews] = import_react.useState([]);
	const [newsSource, setNewsSource] = import_react.useState("static");
	const [ghSession, setGhSession] = import_react.useState(() => loadSavedGitHubSession());
	const [apiToken, setApiToken] = import_react.useState(null);
	const [user, setUser] = import_react.useState(() => loadSavedGitHubSession()?.user || null);
	const [authReady, setAuthReady] = import_react.useState(() => !isAppwriteConfigured());
	const [pendingProductId, setPendingProductId] = import_react.useState(null);
	const loadPublicData = import_react.useCallback(async (activeGhSession) => {
		const session = activeGhSession !== void 0 ? activeGhSession : ghSession;
		if (session && !isAppwriteConfigured()) try {
			const [ghRels, ghNews] = await Promise.all([ghFetchReleases(session), ghFetchNews(session)]);
			setReleases(ghRels);
			setNews(ghNews);
			setReleasesSource("github");
			setNewsSource("github");
			return;
		} catch {}
		const [relRes, newsRes] = await Promise.all([fetchReleases(), fetchNews()]);
		setReleases(relRes.items);
		setReleasesSource(relRes.source);
		setNews(newsRes.items);
		setNewsSource(newsRes.source);
	}, [ghSession]);
	import_react.useEffect(() => {
		loadPublicData();
	}, [loadPublicData]);
	import_react.useEffect(() => {
		if (!isAppwriteConfigured()) {
			setAuthReady(true);
			return;
		}
		let cancelled = false;
		getCurrentAppwriteUser().then((awUser) => {
			if (cancelled) return;
			if (awUser) setUser(awUser);
			setAuthReady(true);
		});
		return () => {
			cancelled = true;
		};
	}, []);
	import_react.useEffect(() => {
		const onHash = () => setRoute(parseHashRoute());
		window.addEventListener("hashchange", onHash);
		return () => window.removeEventListener("hashchange", onHash);
	}, []);
	const navigate = import_react.useCallback((next, scrollToId) => {
		setRoute(next);
		const nextHash = routeToHash(next);
		if (window.location.hash !== nextHash) window.location.hash = nextHash;
		if (scrollToId) setTimeout(() => {
			document.getElementById(scrollToId)?.scrollIntoView({
				behavior: "smooth",
				block: "start"
			});
		}, 60);
		else window.scrollTo({
			top: 0,
			behavior: "smooth"
		});
	}, []);
	const handleRequireLoginForProduct = import_react.useCallback((productId) => {
		setPendingProductId(productId);
		navigate({
			page: "auth",
			mode: "login"
		});
	}, [navigate]);
	const returnToPendingOr = import_react.useCallback((fallback) => {
		if (pendingProductId) {
			const id = pendingProductId;
			setPendingProductId(null);
			navigate({
				page: "store",
				productId: id
			});
			return;
		}
		navigate(fallback);
	}, [pendingProductId, navigate]);
	const handleAppwriteAuth = (nextUser) => {
		clearStoreAuthCache();
		setUser(nextUser);
		loadPublicData(null);
		if (pendingProductId) {
			const id = pendingProductId;
			setPendingProductId(null);
			navigate({
				page: "store",
				productId: id
			});
		}
	};
	const handleGitHubLogin = (session) => {
		setGhSession(session);
		setUser(session.user);
		loadPublicData(session);
	};
	const handleApiLogin = (token, nextUser) => {
		clearStoreAuthCache();
		setApiToken(token);
		setUser(nextUser);
		if (pendingProductId) returnToPendingOr({
			page: "dashboard",
			tab: "profile"
		});
	};
	const handleLogout = async () => {
		clearStoreAuthCache();
		if (user?.provider === "appwrite") await signOutAppwrite();
		if (ghSession) {
			clearGitHubSession();
			setGhSession(null);
		}
		if (apiToken) {
			await authApi.logout(apiToken);
			setApiToken(null);
		}
		setUser(null);
		setPendingProductId(null);
		navigate({ page: "home" });
	};
	const latestRelease = releases.find((r) => r.isLatest) || releases[0] || null;
	const renderLoading = () => /* @__PURE__ */ import_jsx_runtime.jsx("div", {
		className: "max-w-md mx-auto px-5 py-24 text-center text-sm text-slate-400",
		children: "در حال بررسی وضعیت حساب کاربری..."
	});
	const renderAdminOrAuth = () => {
		if (!authReady) return renderLoading();
		if (user?.provider === "appwrite" || user?.provider === "api" || ghSession) return /* @__PURE__ */ import_jsx_runtime.jsx(AdminPage, {
			currentUser: user || ghSession.user,
			apiToken,
			ghSession: user?.provider === "github" ? ghSession : null,
			news,
			releases,
			releasesSource,
			newsSource,
			onReleasesChange: (next, src) => {
				setReleases(next);
				setReleasesSource(src);
			},
			onNewsChange: (next, src) => {
				setNews(next);
				setNewsSource(src);
			},
			onRefreshData: () => loadPublicData(),
			onLogout: handleLogout
		});
		return /* @__PURE__ */ import_jsx_runtime.jsx(AuthPage, {
			initialMode: "login",
			onAppwriteAuth: handleAppwriteAuth,
			onGitHubLogin: handleGitHubLogin,
			onApiLogin: handleApiLogin,
			onNavigate: navigate
		});
	};
	const renderPage = () => {
		switch (route.page) {
			case "home": return /* @__PURE__ */ import_jsx_runtime.jsx(HomePage, {
				latestRelease,
				news,
				onNavigate: navigate
			});
			case "store": return /* @__PURE__ */ import_jsx_runtime.jsx(StorePage, {
				user,
				apiToken,
				initialProductId: route.productId || null,
				onNavigate: navigate,
				onRequireLogin: handleRequireLoginForProduct
			});
			case "download": return /* @__PURE__ */ import_jsx_runtime.jsx(DownloadPage, {
				releases,
				source: releasesSource
			});
			case "news": return /* @__PURE__ */ import_jsx_runtime.jsx(NewsPage, {
				news,
				onNavigate: navigate
			});
			case "news-detail": {
				const article = news.find((n) => n.id === route.id || n.slug === route.id) || null;
				return /* @__PURE__ */ import_jsx_runtime.jsx(NewsDetailPage, {
					article,
					onNavigate: navigate
				});
			}
			case "auth":
				if (user) return /* @__PURE__ */ import_jsx_runtime.jsx(DashboardPage, {
					user,
					apiToken,
					repo: ghSession?.repo || null,
					news,
					onUserUpdated: setUser,
					onLogout: handleLogout,
					onNavigate: navigate
				});
				return /* @__PURE__ */ import_jsx_runtime.jsx(AuthPage, {
					initialMode: route.mode,
					onAppwriteAuth: handleAppwriteAuth,
					onGitHubLogin: handleGitHubLogin,
					onApiLogin: handleApiLogin,
					onNavigate: navigate
				});
			case "dashboard":
				if (!authReady) return renderLoading();
				if (!user) return /* @__PURE__ */ import_jsx_runtime.jsx(AuthPage, {
					initialMode: "login",
					onAppwriteAuth: handleAppwriteAuth,
					onGitHubLogin: handleGitHubLogin,
					onApiLogin: handleApiLogin,
					onNavigate: navigate
				});
				return /* @__PURE__ */ import_jsx_runtime.jsx(DashboardPage, {
					user,
					apiToken,
					initialTab: route.tab || "profile",
					repo: ghSession?.repo || null,
					news,
					onUserUpdated: setUser,
					onLogout: handleLogout,
					onNavigate: navigate
				});
			case "admin": return renderAdminOrAuth();
		}
	};
	return /* @__PURE__ */ import_jsx_runtime.jsx(WebsiteLayout, {
		route,
		onNavigate: navigate,
		user,
		latestVersion: latestRelease?.version || "1.0.0",
		children: renderPage()
	});
}
// src/website/main.tsx
import_client.createRoot(document.getElementById("root")).render(/* @__PURE__ */ import_jsx_runtime.jsx(WebsiteApp, {}));
