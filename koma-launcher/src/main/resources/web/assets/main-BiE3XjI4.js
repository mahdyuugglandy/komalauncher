import { a as Layers, c as Copy, d as require_client, f as require_react, i as Plus, l as Check, n as X, o as Download, p as __toESM, r as Trash2, s as Cpu, t as require_jsx_runtime, u as createLucideIcon } from "./src-qLzU0X5M.js";
// src/website/api.ts
var import_react = /* @__PURE__ */ __toESM(require_react(), 1);
var import_client = require_client();
var API_BASE = "".trim().replace(/\/+$/, "");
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
			error: "سرور بک‌اند متصل نیست (حالت استاتیک GitHub Pages فعال است)."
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
	const apiRes = await requestJson("/api/launcher/releases");
	if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) return {
		items: apiRes.data,
		source: "api"
	};
	try {
		const staticRes = await fetch("./data/releases.json", { cache: "no-cache" });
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
	const apiRes = await requestJson("/api/news");
	if (apiRes.ok && Array.isArray(apiRes.data) && apiRes.data.length > 0) return {
		items: apiRes.data,
		source: "api"
	};
	try {
		const staticRes = await fetch("./data/news.json", { cache: "no-cache" });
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
	checkAdminSetup: () => requestJson("/api/auth/admin-setup-status"),
	setupAdmin: (payload) => requestJson("/api/auth/setup-admin", {
		method: "POST",
		body: JSON.stringify(payload)
	}),
	register: (payload) => requestJson("/api/auth/register", {
		method: "POST",
		body: JSON.stringify(payload)
	}),
	login: (payload) => requestJson("/api/auth/login", {
		method: "POST",
		body: JSON.stringify(payload)
	}),
	logout: (token) => requestJson("/api/auth/logout", { method: "POST" }, token),
	me: (token) => requestJson("/api/auth/me", { method: "GET" }, token),
	forgotPassword: (email) => requestJson("/api/auth/forgot-password", {
		method: "POST",
		body: JSON.stringify({ email })
	}),
	updateProfile: (token, payload) => requestJson("/api/auth/profile", {
		method: "PUT",
		body: JSON.stringify(payload)
	}, token),
	changePassword: (token, payload) => requestJson("/api/auth/password", {
		method: "PUT",
		body: JSON.stringify(payload)
	}, token)
};
var adminApi = {
	createNews: (token, payload) => requestJson("/api/admin/news", {
		method: "POST",
		body: JSON.stringify(payload)
	}, token),
	updateNews: (token, id, payload) => requestJson(`/api/admin/news/${encodeURIComponent(id)}`, {
		method: "PUT",
		body: JSON.stringify(payload)
	}, token),
	deleteNews: (token, id) => requestJson(`/api/admin/news/${encodeURIComponent(id)}`, { method: "DELETE" }, token),
	createRelease: (token, payload) => requestJson("/api/admin/releases", {
		method: "POST",
		body: JSON.stringify(payload)
	}, token),
	deleteRelease: (token, id) => requestJson(`/api/admin/releases/${encodeURIComponent(id)}`, { method: "DELETE" }, token),
	listUsers: (token) => requestJson("/api/admin/users", { method: "GET" }, token),
	setUserRole: (token, id, role) => requestJson(`/api/admin/users/${encodeURIComponent(id)}/role`, {
		method: "PATCH",
		body: JSON.stringify({ role })
	}, token)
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
var ArrowRight = createLucideIcon("arrow-right", [["path", {
	d: "M5 12h14",
	key: "1ays0h"
}], ["path", {
	d: "m12 5 7 7-7 7",
	key: "xquz4c"
}]]);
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
var ShieldCheck = createLucideIcon("shield-check", [["path", {
	d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
	key: "oel41y"
}], ["path", {
	d: "m9 12 2 2 4-4",
	key: "dzmm74"
}]]);
/**
* @license lucide-react v0.546.0 - ISC
*
* This source code is licensed under the ISC license.
* See the LICENSE file in the root directory of this source tree.
*/
var Shield = createLucideIcon("shield", [["path", {
	d: "M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",
	key: "oel41y"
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
											mode: "register"
										}),
										className: "hover:text-white cursor-pointer",
										children: "ایجاد حساب جدید"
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
						children: ["توزیع رسمی از طریق GitHub Releases · ", source === "api" ? "متصل به API" : "حالت استاتیک"]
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
function AuthPage({ initialMode = "login", onAuthSuccess, onNavigate }) {
	const [mode, setMode] = import_react.useState(initialMode);
	const [setupRequired, setSetupRequired] = import_react.useState(false);
	const [backendOffline, setBackendOffline] = import_react.useState(false);
	const [identifier, setIdentifier] = import_react.useState("");
	const [username, setUsername] = import_react.useState("");
	const [email, setEmail] = import_react.useState("");
	const [password, setPassword] = import_react.useState("");
	const [confirmPassword, setConfirmPassword] = import_react.useState("");
	const [rememberMe, setRememberMe] = import_react.useState(true);
	const [loading, setLoading] = import_react.useState(false);
	const [error, setError] = import_react.useState("");
	const [success, setSuccess] = import_react.useState("");
	import_react.useEffect(() => {
		setMode(initialMode);
	}, [initialMode]);
	import_react.useEffect(() => {
		authApi.checkAdminSetup().then((res) => {
			if (res.backendOffline) setBackendOffline(true);
			else if (res.ok && res.data?.setupRequired) setSetupRequired(true);
		});
	}, []);
	const resetMessages = () => {
		setError("");
		setSuccess("");
	};
	const handleLogin = async (e) => {
		e.preventDefault();
		resetMessages();
		if (!identifier.trim() || !password) {
			setError("لطفاً ایمیل یا نام کاربری و رمز عبور را وارد کنید.");
			return;
		}
		setLoading(true);
		const res = await authApi.login({
			identifier: identifier.trim(),
			password,
			rememberMe
		});
		setLoading(false);
		if (!res.ok || !res.data) {
			setError(res.error || "ورود ناموفق بود.");
			return;
		}
		onAuthSuccess(res.data.token, res.data.user);
		onNavigate({ page: "dashboard" });
	};
	const handleRegister = async (e) => {
		e.preventDefault();
		resetMessages();
		if (username.trim().length < 3) {
			setError("نام کاربری باید حداقل ۳ کاراکتر باشد.");
			return;
		}
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
			setError("لطفاً یک نشانی ایمیل معتبر وارد کنید.");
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
		const res = await authApi.register({
			username: username.trim(),
			email: email.trim(),
			password,
			confirmPassword,
			rememberMe
		});
		setLoading(false);
		if (!res.ok || !res.data) {
			setError(res.error || "ثبت‌نام ناموفق بود.");
			return;
		}
		onAuthSuccess(res.data.token, res.data.user);
		onNavigate({ page: "dashboard" });
	};
	const handleForgot = async (e) => {
		e.preventDefault();
		resetMessages();
		if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())) {
			setError("لطفاً یک ایمیل معتبر وارد کنید.");
			return;
		}
		setLoading(true);
		const res = await authApi.forgotPassword(email.trim());
		setLoading(false);
		if (!res.ok || !res.data) {
			setError(res.error || "خطا در ارسال درخواست بازیابی.");
			return;
		}
		setSuccess(res.data.message);
	};
	const handleSetupAdmin = async (e) => {
		e.preventDefault();
		resetMessages();
		if (username.trim().length < 3 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()) || password.length < 8) {
			setError("نام کاربری (حداقل ۳ کاراکتر)، ایمیل معتبر و رمز عبور (حداقل ۸ کاراکتر) الزامی است.");
			return;
		}
		if (password !== confirmPassword) {
			setError("رمز عبور و تکرار آن یکسان نیستند.");
			return;
		}
		setLoading(true);
		const res = await authApi.setupAdmin({
			username: username.trim(),
			email: email.trim(),
			password
		});
		setLoading(false);
		if (!res.ok || !res.data) {
			setError(res.error || "ساخت حساب مدیر ناموفق بود.");
			return;
		}
		setSetupRequired(false);
		onAuthSuccess(res.data.token, res.data.user);
		onNavigate({ page: "admin" });
	};
	const inputClass = "w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500 focus:ring-1 focus:ring-purple-500";
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-md mx-auto px-5 py-16 space-y-6",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "text-center space-y-2",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
					className: "text-2xl sm:text-3xl font-bold text-white",
					children: mode === "register" ? "ساخت حساب کاربری" : mode === "forgot" ? "بازیابی رمز عبور" : mode === "setup-admin" ? "راه‌اندازی اولیه حساب مدیر" : "ورود به حساب کاربری"
				}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
					className: "text-sm text-slate-400",
					children: mode === "setup-admin" ? "برای فعال‌سازی پنل مدیریت، اولین حساب مدیر سرور را بسازید. این فرم پس از ثبت قفل می‌شود." : "برای دسترسی به پنل کاربری و مدیریت حساب KOMA وارد شوید."
				})]
			}),
			backendOffline && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 leading-relaxed",
				children: [
					"این سایت در حالت استاتیک (GitHub Pages) باز شده است و سرور بک‌اند به آن متصل نیست. صفحه دانلود و اخبار کاملاً فعال هستند و برای فعال‌کردن ثبت‌نام و ورود کافی است آدرس سرور API را در متغیر ",
					/* @__PURE__ */ import_jsx_runtime.jsx("span", {
						dir: "ltr",
						className: "font-mono",
						children: "VITE_API_BASE_URL"
					}),
					" قرار دهید."
				]
			}),
			setupRequired && mode !== "setup-admin" && !backendOffline && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "rounded-xl border border-purple-500/30 bg-purple-500/10 px-4 py-3 text-xs text-purple-200 flex items-center justify-between gap-3",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", { children: "هنوز حساب مدیر سرور ایجاد نشده است." }), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
					type: "button",
					onClick: () => {
						resetMessages();
						setMode("setup-admin");
					},
					className: "text-white underline whitespace-nowrap cursor-pointer font-semibold",
					children: "ساخت حساب مدیر"
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "rounded-2xl border border-white/[0.09] bg-[#111119] p-6 sm:p-7 space-y-5",
				children: [
					mode !== "setup-admin" && /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
						className: "grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#0B0B11] border border-white/[0.06]",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "button",
							onClick: () => {
								resetMessages();
								setMode("login");
							},
							className: `py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${mode === "login" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"}`,
							children: "ورود"
						}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
							type: "button",
							onClick: () => {
								resetMessages();
								setMode("register");
							},
							className: `py-2 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${mode === "register" ? "bg-purple-600 text-white" : "text-slate-400 hover:text-white"}`,
							children: "ثبت‌نام"
						})]
					}),
					error && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						role: "alert",
						className: "rounded-xl border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-200",
						children: error
					}),
					success && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
						role: "status",
						className: "rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-200",
						children: success
					}),
					mode === "login" && /* @__PURE__ */ import_jsx_runtime.jsxs("form", {
						onSubmit: handleLogin,
						className: "space-y-4",
						children: [
							/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
								className: "block space-y-1.5",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "text-xs font-medium text-slate-300",
									children: "ایمیل یا نام کاربری"
								}), /* @__PURE__ */ import_jsx_runtime.jsx("input", {
									type: "text",
									value: identifier,
									onChange: (e) => setIdentifier(e.target.value),
									placeholder: "example@email.com",
									autoComplete: "username",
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
							/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
								className: "flex items-center justify-between text-xs",
								children: [/* @__PURE__ */ import_jsx_runtime.jsxs("label", {
									className: "inline-flex items-center gap-2 text-slate-300 cursor-pointer",
									children: [/* @__PURE__ */ import_jsx_runtime.jsx("input", {
										type: "checkbox",
										checked: rememberMe,
										onChange: (e) => setRememberMe(e.target.checked),
										className: "accent-purple-500 rounded"
									}), "مرا به خاطر بسپار"]
								}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => {
										resetMessages();
										setMode("forgot");
									},
									className: "text-purple-400 hover:text-purple-300 cursor-pointer",
									children: "فراموشی رمز عبور؟"
								})]
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "submit",
								disabled: loading,
								className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer",
								children: loading ? "در حال ورود..." : "ورود به حساب"
							})
						]
					}),
					(mode === "register" || mode === "setup-admin") && /* @__PURE__ */ import_jsx_runtime.jsxs("form", {
						onSubmit: mode === "setup-admin" ? handleSetupAdmin : handleRegister,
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
								className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer",
								children: loading ? "در حال ثبت..." : mode === "setup-admin" ? "ایجاد حساب مدیر" : "تکمیل ثبت‌نام"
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
								className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-sm font-semibold text-white transition-colors cursor-pointer",
								children: loading ? "در حال ارسال..." : "ارسال درخواست بازیابی"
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
				]
			})
		]
	});
}
// src/website/pages/DashboardPage.tsx
function DashboardPage({ user, token, news, onUserUpdated, onLogout, onNavigate }) {
	const [username, setUsername] = import_react.useState(user.username);
	const [email, setEmail] = import_react.useState(user.email);
	const [profileMsg, setProfileMsg] = import_react.useState(null);
	const [savingProfile, setSavingProfile] = import_react.useState(false);
	const [currentPassword, setCurrentPassword] = import_react.useState("");
	const [newPassword, setNewPassword] = import_react.useState("");
	const [confirmPassword, setConfirmPassword] = import_react.useState("");
	const [pwdMsg, setPwdMsg] = import_react.useState(null);
	const [savingPwd, setSavingPwd] = import_react.useState(false);
	const handleSaveProfile = async (e) => {
		e.preventDefault();
		setProfileMsg(null);
		setSavingProfile(true);
		const res = await authApi.updateProfile(token, {
			username: username.trim(),
			email: email.trim()
		});
		setSavingProfile(false);
		if (!res.ok || !res.data) {
			setProfileMsg({
				type: "err",
				text: res.error || "خطا در ذخیره اطلاعات."
			});
			return;
		}
		onUserUpdated(res.data.user);
		setProfileMsg({
			type: "ok",
			text: res.data.message
		});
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
		const res = await authApi.changePassword(token, {
			currentPassword,
			newPassword,
			confirmPassword
		});
		setSavingPwd(false);
		if (!res.ok || !res.data) {
			setPwdMsg({
				type: "err",
				text: res.error || "خطا در تغییر رمز عبور."
			});
			return;
		}
		setCurrentPassword("");
		setNewPassword("");
		setConfirmPassword("");
		setPwdMsg({
			type: "ok",
			text: res.data.message
		});
	};
	const inputClass = "w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white focus:outline-none focus:border-purple-500";
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-5xl mx-auto px-5 sm:px-8 py-14 space-y-10",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/[0.08] pb-6",
				children: [/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "space-y-1",
					children: [/* @__PURE__ */ import_jsx_runtime.jsxs("p", {
						className: "text-xs text-slate-400",
						children: [
							"نقش حساب: ",
							user.role === "ADMIN" ? "مدیر سیستم" : "کاربر عادی",
							" · عضویت: ",
							user.createdAtFa
						]
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("h1", {
						className: "text-3xl font-bold text-white",
						children: ["خوش آمدید، ", user.username]
					})]
				}), /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
					className: "flex items-center gap-3",
					children: [user.role === "ADMIN" && /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: () => onNavigate({ page: "admin" }),
						className: "inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx(Shield, { className: "w-4 h-4" }), "پنل مدیریت"]
					}), /* @__PURE__ */ import_jsx_runtime.jsxs("button", {
						type: "button",
						onClick: onLogout,
						className: "inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-white/15 hover:bg-white/[0.06] text-xs font-medium text-slate-200 cursor-pointer",
						children: [/* @__PURE__ */ import_jsx_runtime.jsx(LogOut, { className: "w-4 h-4" }), "خروج از حساب"]
					})]
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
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
								value: email,
								onChange: (e) => setEmail(e.target.value),
								dir: "ltr",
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
// src/website/pages/AdminPage.tsx
function AdminPage({ token, currentUser, news, releases, onRefreshData }) {
	const [tab, setTab] = import_react.useState("news");
	const [users, setUsers] = import_react.useState([]);
	const [statusMsg, setStatusMsg] = import_react.useState(null);
	const [editingNewsId, setEditingNewsId] = import_react.useState(null);
	const [newsTitle, setNewsTitle] = import_react.useState("");
	const [newsCategory, setNewsCategory] = import_react.useState("اطلاعیه");
	const [newsSummary, setNewsSummary] = import_react.useState("");
	const [newsImage, setNewsImage] = import_react.useState("");
	const [newsContent, setNewsContent] = import_react.useState("");
	const [relVersion, setRelVersion] = import_react.useState("");
	const [relUrl, setRelUrl] = import_react.useState("");
	const [relSha256, setRelSha256] = import_react.useState("");
	const [relSizeLabel, setRelSizeLabel] = import_react.useState("");
	const [relMandatory, setRelMandatory] = import_react.useState(false);
	const [relChangelog, setRelChangelog] = import_react.useState("");
	const loadUsers = async () => {
		const res = await adminApi.listUsers(token);
		if (res.ok && Array.isArray(res.data)) setUsers(res.data);
		else if (!res.ok) setStatusMsg({
			type: "err",
			text: res.error || "خطا در دریافت لیست کاربران."
		});
	};
	import_react.useEffect(() => {
		if (tab === "users") loadUsers();
	}, [tab]);
	const clearNewsForm = () => {
		setEditingNewsId(null);
		setNewsTitle("");
		setNewsCategory("اطلاعیه");
		setNewsSummary("");
		setNewsImage("");
		setNewsContent("");
	};
	const handleNewsSubmit = async (e) => {
		e.preventDefault();
		setStatusMsg(null);
		const payload = {
			title: newsTitle.trim(),
			category: newsCategory.trim() || "اطلاعیه",
			summary: newsSummary.trim(),
			imageUrl: newsImage.trim(),
			content: newsContent.trim()
		};
		const res = editingNewsId ? await adminApi.updateNews(token, editingNewsId, payload) : await adminApi.createNews(token, payload);
		if (!res.ok) {
			setStatusMsg({
				type: "err",
				text: res.error || "خطا در ثبت خبر."
			});
			return;
		}
		clearNewsForm();
		await onRefreshData();
		setStatusMsg({
			type: "ok",
			text: editingNewsId ? "خبر با موفقیت ویرایش شد." : "خبر جدید منتشر شد."
		});
	};
	const handleDeleteNews = async (id) => {
		const res = await adminApi.deleteNews(token, id);
		if (!res.ok) {
			setStatusMsg({
				type: "err",
				text: res.error || "خطا در حذف خبر."
			});
			return;
		}
		await onRefreshData();
		setStatusMsg({
			type: "ok",
			text: "خبر حذف شد."
		});
	};
	const handleReleaseSubmit = async (e) => {
		e.preventDefault();
		setStatusMsg(null);
		const res = await adminApi.createRelease(token, {
			version: relVersion.trim(),
			downloadUrl: relUrl.trim(),
			sha256: relSha256.trim(),
			fileSizeLabel: relSizeLabel.trim(),
			mandatory: relMandatory,
			isLatest: true,
			changelog: relChangelog
		});
		if (!res.ok) {
			setStatusMsg({
				type: "err",
				text: res.error || "خطا در انتشار نسخه."
			});
			return;
		}
		setRelVersion("");
		setRelUrl("");
		setRelSha256("");
		setRelSizeLabel("");
		setRelMandatory(false);
		setRelChangelog("");
		await onRefreshData();
		setStatusMsg({
			type: "ok",
			text: "نسخه جدید منتشر شد."
		});
	};
	const handleDeleteRelease = async (id) => {
		const res = await adminApi.deleteRelease(token, id);
		if (!res.ok) {
			setStatusMsg({
				type: "err",
				text: res.error || "خطا در حذف نسخه."
			});
			return;
		}
		await onRefreshData();
		setStatusMsg({
			type: "ok",
			text: "نسخه حذف شد."
		});
	};
	const handleRoleToggle = async (u) => {
		const nextRole = u.role === "ADMIN" ? "USER" : "ADMIN";
		const res = await adminApi.setUserRole(token, u.id, nextRole);
		if (!res.ok) {
			setStatusMsg({
				type: "err",
				text: res.error || "خطا در تغییر دسترسی."
			});
			return;
		}
		await loadUsers();
		setStatusMsg({
			type: "ok",
			text: `نقش ${u.username} به ${nextRole === "ADMIN" ? "مدیر" : "کاربر عادی"} تغییر کرد.`
		});
	};
	const inputClass = "w-full px-3.5 py-2.5 rounded-xl bg-[#0B0B11] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-purple-500";
	if (currentUser.role !== "ADMIN") return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-xl mx-auto px-5 py-20 text-center space-y-3",
		children: [/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
			className: "text-2xl font-bold text-white",
			children: "عدم دسترسی"
		}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
			className: "text-sm text-slate-400",
			children: "این بخش فقط برای مدیران سیستم فعال است."
		})]
	});
	return /* @__PURE__ */ import_jsx_runtime.jsxs("div", {
		className: "max-w-6xl mx-auto px-5 sm:px-8 py-14 space-y-8",
		children: [
			/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
				className: "space-y-2",
				children: [/* @__PURE__ */ import_jsx_runtime.jsx("h1", {
					className: "text-3xl font-bold text-white",
					children: "پنل مدیریت KOMA"
				}), /* @__PURE__ */ import_jsx_runtime.jsx("p", {
					className: "text-sm text-slate-400",
					children: "تمامی درخواست‌های این بخش روی سرور با بررسی نقش مدیر احراز هویت می‌شوند."
				})]
			}),
			/* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "flex items-center gap-1 p-1 rounded-xl bg-[#111119] border border-white/[0.08] w-fit",
				children: [
					{
						id: "news",
						label: "مدیریت اخبار"
					},
					{
						id: "releases",
						label: "نسخه‌های لانچر"
					},
					{
						id: "users",
						label: "کاربران"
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
				className: `rounded-xl px-4 py-3 text-xs ${statusMsg.type === "ok" ? "bg-emerald-500/10 border border-emerald-500/30 text-emerald-200" : "bg-red-500/10 border border-red-500/30 text-red-200"}`,
				children: statusMsg.text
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
						/* @__PURE__ */ import_jsx_runtime.jsxs("div", {
							className: "flex items-center gap-3",
							children: [/* @__PURE__ */ import_jsx_runtime.jsxs("button", {
								type: "submit",
								className: "inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer",
								children: [/* @__PURE__ */ import_jsx_runtime.jsx(Plus, { className: "w-4 h-4" }), editingNewsId ? "ذخیره ویرایش" : "انتشار خبر"]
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
								},
								className: "text-xs text-purple-400 hover:text-purple-300 cursor-pointer",
								children: "ویرایش"
							}), /* @__PURE__ */ import_jsx_runtime.jsx("button", {
								type: "button",
								onClick: () => handleDeleteNews(item.id),
								"aria-label": "حذف خبر",
								className: "text-slate-400 hover:text-red-400 cursor-pointer",
								children: /* @__PURE__ */ import_jsx_runtime.jsx(Trash2, { className: "w-4 h-4" })
							})]
						})]
					}, item.id))
				})]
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
							onChange: (e) => setRelVersion(e.target.value),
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
							placeholder: "SHA-256 فایل نصب",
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
							className: "w-full py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-xs font-semibold text-white cursor-pointer",
							children: "ثبت و انتشار نسخه"
						})
					]
				}), /* @__PURE__ */ import_jsx_runtime.jsx("div", {
					className: "lg:col-span-7 divide-y divide-white/[0.07] rounded-2xl border border-white/[0.08] bg-[#111119] h-fit",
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
							onClick: () => handleDeleteRelease(rel.id),
							"aria-label": "حذف نسخه",
							className: "text-slate-400 hover:text-red-400 cursor-pointer shrink-0",
							children: /* @__PURE__ */ import_jsx_runtime.jsx(Trash2, { className: "w-4 h-4" })
						})]
					}, rel.id))
				})]
			}),
			tab === "users" && /* @__PURE__ */ import_jsx_runtime.jsx("div", {
				className: "overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#111119]",
				children: /* @__PURE__ */ import_jsx_runtime.jsxs("table", {
					className: "w-full text-sm text-right",
					children: [/* @__PURE__ */ import_jsx_runtime.jsx("thead", {
						className: "border-b border-white/[0.07] text-xs text-slate-400",
						children: /* @__PURE__ */ import_jsx_runtime.jsxs("tr", { children: [
							/* @__PURE__ */ import_jsx_runtime.jsx("th", {
								className: "py-3.5 px-4 font-medium",
								children: "نام کاربری"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("th", {
								className: "py-3.5 px-4 font-medium",
								children: "ایمیل"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("th", {
								className: "py-3.5 px-4 font-medium",
								children: "تاریخ عضویت"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("th", {
								className: "py-3.5 px-4 font-medium",
								children: "نقش"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("th", {
								className: "py-3.5 px-4 font-medium",
								children: "عملیات"
							})
						] })
					}), /* @__PURE__ */ import_jsx_runtime.jsx("tbody", {
						className: "divide-y divide-white/[0.06]",
						children: users.map((u) => /* @__PURE__ */ import_jsx_runtime.jsxs("tr", { children: [
							/* @__PURE__ */ import_jsx_runtime.jsx("td", {
								className: "py-3.5 px-4 text-white font-medium",
								children: u.username
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("td", {
								className: "py-3.5 px-4 text-slate-400 font-mono text-xs",
								dir: "ltr",
								children: u.email
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("td", {
								className: "py-3.5 px-4 text-slate-300",
								children: u.createdAtFa
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("td", {
								className: "py-3.5 px-4 text-slate-300",
								children: u.role === "ADMIN" ? "مدیر" : "کاربر"
							}),
							/* @__PURE__ */ import_jsx_runtime.jsx("td", {
								className: "py-3.5 px-4",
								children: u.id !== currentUser.id ? /* @__PURE__ */ import_jsx_runtime.jsx("button", {
									type: "button",
									onClick: () => handleRoleToggle(u),
									className: "text-xs text-purple-400 hover:text-purple-300 cursor-pointer",
									children: u.role === "ADMIN" ? "تغییر به کاربر" : "ارتقا به مدیر"
								}) : /* @__PURE__ */ import_jsx_runtime.jsx("span", {
									className: "text-xs text-slate-500",
									children: "حساب فعلی"
								})
							})
						] }, u.id))
					})]
				})
			})
		]
	});
}
// src/website/WebsiteApp.tsx
function parseHashRoute() {
	const raw = window.location.hash.replace(/^#\/?/, "").trim();
	if (!raw || raw === "/") return { page: "home" };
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
	if (raw === "dashboard") return { page: "dashboard" };
	if (raw === "admin") return { page: "admin" };
	return { page: "home" };
}
function routeToHash(route) {
	switch (route.page) {
		case "home": return "#/";
		case "download": return "#/download";
		case "news": return "#/news";
		case "news-detail": return `#/news/${encodeURIComponent(route.id)}`;
		case "auth": return `#/${route.mode || "login"}`;
		case "dashboard": return "#/dashboard";
		case "admin": return "#/admin";
	}
}
function WebsiteApp() {
	const [route, setRoute] = import_react.useState(() => parseHashRoute());
	const [releases, setReleases] = import_react.useState([]);
	const [releasesSource, setReleasesSource] = import_react.useState("static");
	const [news, setNews] = import_react.useState([]);
	const [token, setToken] = import_react.useState(null);
	const [user, setUser] = import_react.useState(null);
	const loadPublicData = import_react.useCallback(async () => {
		const [relRes, newsRes] = await Promise.all([fetchReleases(), fetchNews()]);
		setReleases(relRes.items);
		setReleasesSource(relRes.source);
		setNews(newsRes.items);
	}, []);
	import_react.useEffect(() => {
		loadPublicData();
	}, [loadPublicData]);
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
	const handleAuthSuccess = (nextToken, nextUser) => {
		setToken(nextToken);
		setUser(nextUser);
	};
	const handleLogout = async () => {
		if (token) await authApi.logout(token);
		setToken(null);
		setUser(null);
		navigate({ page: "home" });
	};
	const latestRelease = releases.find((r) => r.isLatest) || releases[0] || null;
	const renderPage = () => {
		switch (route.page) {
			case "home": return /* @__PURE__ */ import_jsx_runtime.jsx(HomePage, {
				latestRelease,
				news,
				onNavigate: navigate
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
			case "auth": return /* @__PURE__ */ import_jsx_runtime.jsx(AuthPage, {
				initialMode: route.mode,
				onAuthSuccess: handleAuthSuccess,
				onNavigate: navigate
			});
			case "dashboard":
				if (!user || !token) return /* @__PURE__ */ import_jsx_runtime.jsx(AuthPage, {
					initialMode: "login",
					onAuthSuccess: handleAuthSuccess,
					onNavigate: navigate
				});
				return /* @__PURE__ */ import_jsx_runtime.jsx(DashboardPage, {
					user,
					token,
					news,
					onUserUpdated: setUser,
					onLogout: handleLogout,
					onNavigate: navigate
				});
			case "admin":
				if (!user || !token) return /* @__PURE__ */ import_jsx_runtime.jsx(AuthPage, {
					initialMode: "login",
					onAuthSuccess: handleAuthSuccess,
					onNavigate: navigate
				});
				return /* @__PURE__ */ import_jsx_runtime.jsx(AdminPage, {
					token,
					currentUser: user,
					news,
					releases,
					onRefreshData: loadPublicData
				});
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
