"use strict";
// Cyberneum Plus membership: Paddle checkout, email sign-in, optional members-only gating.
// Server side lives in /api (Vercel functions). Billing config comes from /api/config.
(function () {
  // Sections that stay open to everyone when membership is enforced.
  const FREE_SECTIONS = ["privacy-tools"];
  const API = "/api";
  const state = { config: null, me: { signedIn: false, member: false }, billingVisible: false, gate: false, msg: "" };

  const ar = () => document.documentElement.lang === "ar";
  const t = (en, arText) => (ar() ? arText : en);
  const $ = (id) => document.getElementById(id);

  async function api(path, options) {
    const res = await fetch(API + path, {
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      ...options
    });
    let data = {};
    try { data = await res.json(); } catch {}
    return { ok: res.ok, status: res.status, data };
  }

  function testModeRequested() {
    const q = new URLSearchParams(location.search);
    if (q.has("_ptxn")) return true; // Paddle payment link: Paddle.js must load to open the checkout
    try {
      if (q.get("billing") === "test") sessionStorage.setItem("cplus_billing_test", "1");
      if (q.get("billing") === "off") sessionStorage.removeItem("cplus_billing_test");
      return sessionStorage.getItem("cplus_billing_test") === "1";
    } catch {
      return q.get("billing") === "test";
    }
  }

  function loadPaddle() {
    return new Promise((resolve, reject) => {
      if (window.Paddle) return resolve(window.Paddle);
      const s = document.createElement("script");
      s.src = "https://cdn.paddle.com/paddle/v2/paddle.js";
      s.onload = () => resolve(window.Paddle);
      s.onerror = () => reject(new Error("Paddle.js failed to load"));
      document.head.appendChild(s);
    });
  }

  let paddleReady = null;
  function initPaddle() {
    if (paddleReady) return paddleReady;
    paddleReady = loadPaddle().then((Paddle) => {
      if (state.config.environment === "sandbox") Paddle.Environment.set("sandbox");
      Paddle.Initialize({ token: state.config.clientToken, eventCallback: onPaddleEvent });
      return Paddle;
    });
    return paddleReady;
  }

  async function onPaddleEvent(event) {
    if (event.name !== "checkout.completed") return;
    const txn = event.data && event.data.transaction_id;
    setMsg(t("Payment received. Activating your membership…", "تم استلام الدفع. جارٍ تفعيل العضوية…"));
    for (let attempt = 0; attempt < 5 && txn; attempt++) {
      const r = await api("/auth/checkout-complete", { method: "POST", body: JSON.stringify({ transactionId: txn }) });
      if (r.ok && r.data.ok) {
        setMsg(t(r.data.message + " Open it on this device to unlock Plus.", "العضوية مفعّلة. أرسلنا رابط تسجيل الدخول إلى بريدك؛ افتحه على هذا الجهاز."));
        return;
      }
      await new Promise((ok) => setTimeout(ok, 3000));
    }
    setMsg(t("Payment received. Your sign-in link will arrive by email shortly. If it doesn't, use “Sign in” with the email you paid with.",
             "تم استلام الدفع. سيصلك رابط تسجيل الدخول بالبريد قريباً. إن لم يصل، استخدم «تسجيل الدخول» بالبريد الذي دفعت به."));
  }

  async function subscribe() {
    try {
      const Paddle = await initPaddle();
      const opts = {
        items: [{ priceId: state.config.priceId, quantity: 1 }],
        settings: { displayMode: "overlay", theme: "light", locale: ar() ? "ar" : "en" }
      };
      if (state.me.email) opts.customer = { email: state.me.email };
      Paddle.Checkout.open(opts);
    } catch (e) {
      setMsg(t("Checkout couldn't load. Please refresh and try again.", "تعذّر تحميل صفحة الدفع. حدّث الصفحة وحاول مرة أخرى."));
    }
  }

  async function requestLink(email) {
    setMsg(t("Sending…", "جارٍ الإرسال…"));
    const r = await api("/auth/request-link", { method: "POST", body: JSON.stringify({ email }) });
    if (r.ok) setMsg(t("If that email has an active membership, a sign-in link is on its way. It expires in 15 minutes.",
                       "إذا كان لهذا البريد عضوية نشطة فسيصلك رابط تسجيل الدخول. ينتهي خلال 15 دقيقة."));
    else setMsg(r.data.error || t("Something went wrong. Try again.", "حدث خطأ. حاول مرة أخرى."));
  }

  async function openPortal() {
    const r = await api("/portal", { method: "POST" });
    if (r.ok && r.data.url) location.href = r.data.url;
    else setMsg(r.data.error || t("Couldn't open billing. Try again.", "تعذّر فتح صفحة الفوترة."));
  }

  async function signOut() {
    await api("/logout", { method: "POST" });
    state.me = { signedIn: false, member: false };
    render();
  }

  function setMsg(m) {
    state.msg = m;
    const el = $("plus-member-msg");
    if (el) el.textContent = m;
  }

  // ---------- rendering ----------
  function renderHeader() {
    let box = $("plus-account");
    if (!box) {
      box = document.createElement("span");
      box.id = "plus-account";
      box.className = "plus-account";
      const nav = document.querySelector("header nav");
      if (nav) nav.prepend(box);
    }
    box.textContent = "";
    if (state.me.signedIn) {
      const who = document.createElement("small");
      who.textContent = state.me.member ? t("Member", "عضو") : t("Signed in", "مسجّل");
      who.title = state.me.email || "";
      const out = button(t("Sign out", "تسجيل الخروج"), signOut, "secondary");
      box.append(who, out);
    } else {
      const a = document.createElement("a");
      a.href = "#membership";
      a.textContent = t("Sign in", "تسجيل الدخول");
      box.append(a);
    }
  }

  function button(label, onClick, cls) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = label;
    if (cls) b.className = cls;
    b.addEventListener("click", onClick);
    return b;
  }

  function renderMembership() {
    const sec = document.querySelector("section.membership");
    if (!sec) return;
    sec.id = "membership";
    sec.textContent = "";
    const c = state.config;

    const eyebrow = document.createElement("p");
    eyebrow.className = "eyebrow";
    eyebrow.textContent = c.environment === "sandbox" ? t("MEMBERSHIP · TEST MODE", "العضوية · وضع الاختبار") : t("MEMBERSHIP", "العضوية");
    const h = document.createElement("h2");
    h.textContent = c.priceLabel;
    const p = document.createElement("p");
    p.textContent = t("One membership for all ten tools. Billed monthly by Paddle. Cancel any time.",
                      "عضوية واحدة لجميع الأدوات العشر. تُحصّل شهرياً عبر Paddle. يمكنك الإلغاء في أي وقت.");
    sec.append(eyebrow, h, p);

    if (c.environment === "sandbox") {
      const s = document.createElement("p");
      s.className = "plus-test-note";
      s.textContent = t("Test mode: no real money is charged. Use Paddle test card 4242 4242 4242 4242.",
                        "وضع الاختبار: لا تُخصم أي أموال حقيقية. استخدم بطاقة الاختبار 4242 4242 4242 4242.");
      sec.append(s);
    }

    const actions = document.createElement("div");
    actions.className = "app-actions";
    if (state.me.member) {
      const note = document.createElement("p");
      note.textContent = state.me.cancelScheduled
        ? t("Your membership is active until the end of this billing period, then it ends.", "عضويتك نشطة حتى نهاية فترة الفوترة الحالية ثم تنتهي.")
        : t("Your membership is active. Thank you!", "عضويتك نشطة. شكراً لك!");
      sec.append(note);
      actions.append(button(t("Manage billing or cancel", "إدارة الفوترة أو الإلغاء"), openPortal));
    } else {
      actions.append(button(t("Subscribe", "اشترك"), subscribe));
    }
    sec.append(actions);

    if (!state.me.member) {
      const form = document.createElement("form");
      form.id = "plus-signin";
      form.noValidate = false;
      const label = document.createElement("label");
      const span = document.createElement("span");
      span.textContent = t("Already a member? Get a sign-in link", "عضو بالفعل؟ احصل على رابط تسجيل الدخول");
      const input = document.createElement("input");
      input.type = "email";
      input.required = true;
      input.maxLength = 254;
      input.autocomplete = "email";
      input.placeholder = "you@example.com";
      if (state.me.email) input.value = state.me.email;
      label.append(span, input);
      const go = document.createElement("button");
      go.textContent = t("Email me a link", "أرسل الرابط");
      form.append(label, go);
      form.addEventListener("submit", (e) => { e.preventDefault(); requestLink(input.value); });
      sec.append(form);
    }

    const msg = document.createElement("p");
    msg.id = "plus-member-msg";
    msg.setAttribute("role", "status");
    msg.setAttribute("aria-live", "polite");
    msg.textContent = state.msg;
    sec.append(msg);

    const legal = document.createElement("p");
    legal.className = "plus-legal";
    legal.innerHTML = ar()
      ? 'تتم عملية الطلب عبر الموزّع Paddle.com وهو التاجر المسجّل لجميع طلباتنا. بالاشتراك فإنك توافق على <a href="../terms.html">شروط الخدمة</a> و<a href="../refund-policy.html">سياسة الاسترداد</a>.'
      : 'Our order process is conducted by our online reseller Paddle.com. Paddle.com is the Merchant of Record for all our orders. Paddle provides all customer service inquiries and handles returns. By subscribing you agree to our <a href="../terms.html">Terms of Service</a> and <a href="../refund-policy.html">Refund Policy</a>.';
    sec.append(legal);
  }

  function renderHeroNote() {
    const note = document.querySelector(".hero .muted");
    if (!note) return;
    note.removeAttribute("data-en");
    note.removeAttribute("data-ar");
    note.textContent = state.config.environment === "sandbox"
      ? t("Test mode · Sandbox payments only, no real charges", "وضع الاختبار · مدفوعات تجريبية فقط")
      : t(`Membership ${state.config.priceLabel}`, `العضوية ${state.config.priceLabel}`);
  }

  function renderDeviceNote() {
    const p = document.querySelector("#privacy-tools > p[data-en]") || document.querySelector("#privacy-tools > p.plus-device-note");
    if (!p) return;
    p.removeAttribute("data-en");
    p.removeAttribute("data-ar");
    p.className = "plus-device-note";
    p.textContent = t("Your tool data stays in this browser. Calendar and text exports are local files. Membership sign-in only stores your email and subscription status.",
                      "تبقى بيانات الأدوات في هذا المتصفح. الملفات المصدّرة محلية. تسجيل الدخول للعضوية يحفظ بريدك وحالة الاشتراك فقط.");
  }

  function renderGate() {
    const locked = state.gate && !state.me.member;
    document.querySelectorAll("main section.panel").forEach((sec) => {
      if (FREE_SECTIONS.includes(sec.id)) return;
      sec.classList.toggle("plus-locked", locked);
      sec.toggleAttribute("inert", locked);
      let cover = sec.previousElementSibling && sec.previousElementSibling.classList.contains("plus-lock-cover") ? sec.previousElementSibling : null;
      if (locked && !cover) {
        cover = document.createElement("div");
        cover.className = "plus-lock-cover";
        sec.before(cover);
      }
      if (cover) {
        cover.hidden = !locked;
        cover.textContent = "";
        if (locked) {
          const title = sec.querySelector("h2");
          const strong = document.createElement("strong");
          strong.textContent = (title ? title.textContent + " · " : "") + t("Members only", "للأعضاء فقط");
          const a = document.createElement("a");
          a.href = "#membership";
          a.className = "button";
          a.textContent = t("Subscribe or sign in", "اشترك أو سجّل الدخول");
          cover.append(strong, a);
        }
      }
    });
  }

  function render() {
    if (!state.billingVisible) return;
    renderHeroNote();
    renderDeviceNote();
    renderHeader();
    renderMembership();
    renderGate();
  }

  function handleReturnParams() {
    const q = new URLSearchParams(location.search);
    const s = q.get("signin");
    if (!s) return;
    if (s === "ok") setMsg(t("You're signed in.", "تم تسجيل الدخول."));
    if (s === "expired") setMsg(t("That sign-in link has expired or was already used. Request a new one below.", "انتهت صلاحية الرابط أو استُخدم. اطلب رابطاً جديداً أدناه."));
    q.delete("signin");
    history.replaceState(null, "", location.pathname + (q.toString() ? "?" + q : "") + location.hash);
    if (s === "expired") location.hash = "membership";
  }

  async function start() {
    const cfg = await api("/config");
    if (!cfg.ok || !cfg.data.configured) return; // billing not set up on this deployment: keep the free preview as is
    state.config = cfg.data;
    const testMode = testModeRequested();
    state.billingVisible = state.config.environment === "production" || testMode;
    if (!state.billingVisible) return;
    const gateTest = testMode && new URLSearchParams(location.search).get("gate") === "1";
    state.gate = state.config.enforceMembership || gateTest;
    handleReturnParams();
    const me = await api("/me");
    if (me.ok) state.me = me.data;
    render();
    document.addEventListener("cyberneum:language", render);
    initPaddle().catch(() => {});
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
