/**
 * ============================================================================
 * APP ENGINE — KEBON DURIAN MBAH MANTEN
 * Fitur: Katalog Dinamis, 4 Paket Hampers, Cart & Kalkulator Bobot,
 *        Checkout Siap-Colok Mayar.id (+ Fallback WA), Reservasi Dieng,
 *        dan Tracking Meta Pixel / TikTok Pixel / Google Tag.
 * ============================================================================
 */

(function () {
  const CFG = window.MBAH_MANTEN_CONFIG;
  if (!CFG) return;

  const state = {
    quantities: {},
    cart: [],
  };

  // Format Rupiah
  const formatIDR = (num) =>
    "Rp " + Math.round(num).toLocaleString("id-ID");

  // ==========================================================================
  // 1. ADS PIXEL INITIALIZATION & EVENT TRACKING
  // ==========================================================================
  function initPixels() {
    const { metaPixelId, tiktokPixelId, googleTagId } = CFG.tracking;

    // Meta Pixel
    if (metaPixelId) {
      !(function (f, b, e, v, n, t, s) {
        if (f.fbq) return;
        n = f.fbq = function () {
          n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments);
        };
        if (!f._fbq) f._fbq = n;
        n.push = n;
        n.loaded = !0;
        n.version = "2.0";
        n.queue = [];
        t = b.createElement(e);
        t.async = !0;
        t.src = v;
        s = b.getElementsByTagName(e)[0];
        s.parentNode.insertBefore(t, s);
      })(window, document, "script", "https://connect.facebook.net/en_US/fbevents.js");
      window.fbq("init", metaPixelId);
      window.fbq("track", "PageView");
    }

    // Google Tag (GA4 / Google Ads)
    if (googleTagId) {
      const s = document.createElement("script");
      s.async = true;
      s.src = `https://www.googletagmanager.com/gtag/js?id=${googleTagId}`;
      document.head.appendChild(s);
      window.dataLayer = window.dataLayer || [];
      window.gtag = function () {
        window.dataLayer.push(arguments);
      };
      window.gtag("js", new Date());
      window.gtag("config", googleTagId);
    }

    // TikTok Pixel
    if (tiktokPixelId) {
      !(function (w, d, t) {
        w.TiktokAnalyticsObject = t;
        var ttq = (w[t] = w[t] || []);
        ttq.methods = ["page", "track", "identify", "instances", "debug", "on", "off", "once", "ready", "alias", "group", "enableCookie", "disableCookie"];
        ttq.setAndDefer = function (t, e) {
          t[e] = function () {
            t.push([e].concat(Array.prototype.slice.call(arguments, 0)));
          };
        };
        for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);
        ttq.load = function (e) {
          var n = d.createElement("script");
          n.type = "text/javascript";
          n.async = !0;
          n.src = "https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=" + e + "&lib=" + t;
          var a = d.getElementsByTagName("script")[0];
          a.parentNode.insertBefore(n, a);
        };
        ttq.load(tiktokPixelId);
        ttq.page();
      })(window, document, "ttq");
    }
  }

  function trackEvent(eventName, payload = {}) {
    if (typeof window.fbq === "function") {
      window.fbq("track", eventName, payload);
    }
    if (typeof window.gtag === "function") {
      window.gtag("event", eventName, payload);
    }
    if (window.ttq && typeof window.ttq.track === "function") {
      window.ttq.track(eventName, payload);
    }
  }

  // ==========================================================================
  // 2. RENDER HERO SCARCITY & BRAND LINKS
  // ==========================================================================
  function renderMeta() {
    const { dailyQuotaKg, remainingQuotaKg, seasonLabel } = CFG.scarcity;
    const usedPercent = Math.min(95, Math.max(15, Math.round(((dailyQuotaKg - remainingQuotaKg) / dailyQuotaKg) * 100)));

    document.getElementById("topBarText").textContent =
      `${seasonLabel.toUpperCase()} • KUOTA TERBATAS ${dailyQuotaKg} KG/HARI • GARANSI 100% DIGANTI`;
    document.getElementById("quotaLimitText").textContent = `${dailyQuotaKg} kg / hari`;
    document.getElementById("quotaRemainText").textContent = `${remainingQuotaKg} kg tersisa hari ini`;
    document.getElementById("quotaBarFill").style.width = `${usedPercent}%`;

    document.getElementById("mapsLinkBtn").href = CFG.brand.googleMapsUrl;
    document.getElementById("footerWa").href = `https://wa.me/${CFG.brand.whatsappNumber}`;
    document.getElementById("footerIg").href = CFG.brand.instagramUrl;
    document.getElementById("footerTt").href = CFG.brand.tiktokUrl;
    ["heroGrabBtn", "shippingGrabBtn", "footerGrab", "modalGrabBtn"].forEach((id) => {
      const el = document.getElementById(id);
      if (el && CFG.brand.grabfoodUrl) el.href = CFG.brand.grabfoodUrl;
    });

    // Default date for Dieng reservation = today
    const dateInput = document.getElementById("resDate");
    if (dateInput) {
      dateInput.value = new Date().toISOString().split("T")[0];
    }
  }

  // ==========================================================================
  // 3. RENDER KATALOG 6 VARIAN DURIAN
  // ==========================================================================
  function renderProducts() {
    const grid = document.getElementById("productGrid");
    grid.innerHTML = "";

    CFG.products.forEach((p) => {
      state.quantities[p.id] = p.defaultQty;
      const subtotal = p.price * p.defaultQty;
      const weightText =
        p.unit === "kg"
          ? `Rata-rata ±${p.avgWeightKg} kg/buah (≈ ${formatIDR(p.estimatedFruitPrice)}/buah)`
          : `Bobot kisaran ±${p.avgWeightKg} kg per glundung pilihan`;

      const card = document.createElement("article");
      card.className = "product-card";
      card.innerHTML = `
        <div class="product-img-wrap">
          <img src="${p.image}" alt="${p.name}" style="object-position:${p.imagePos || "center center"};" loading="lazy" />
          <span class="card-badge badge-${p.badgeStyle}">${p.badge}</span>
        </div>
        <div class="product-body">
          <h3>${p.name}</h3>
          <div class="price-row">
            <span class="price-main">${formatIDR(p.price)}</span>
            <span class="price-unit">/ ${p.unit}</span>
          </div>
          <div class="weight-note">⚖️ ${weightText}</div>
          <p class="product-desc">${p.tasteProfile}</p>

          <div class="qty-control">
            <div class="qty-btns">
              <button type="button" class="qty-btn" data-action="dec" data-id="${p.id}" aria-label="Kurangi">−</button>
              <span class="qty-val" id="qty-${p.id}">${p.defaultQty} ${p.unit}</span>
              <button type="button" class="qty-btn" data-action="inc" data-id="${p.id}" aria-label="Tambah">+</button>
            </div>
            <span class="qty-subtotal" id="sub-${p.id}">${formatIDR(subtotal)}</span>
          </div>

          <div class="card-actions">
            <button type="button" class="btn btn-outline-dark btn-sm" data-add="${p.id}">+ Keranjang</button>
            <button type="button" class="btn btn-gold btn-sm" data-buy="${p.id}">Beli Langsung</button>
          </div>
        </div>
      `;
      grid.appendChild(card);
    });

    grid.addEventListener("click", (e) => {
      const decInc = e.target.closest("[data-action]");
      if (decInc) {
        const id = decInc.dataset.id;
        const prod = CFG.products.find((x) => x.id === id);
        if (!prod) return;
        let q = state.quantities[id];
        q = decInc.dataset.action === "inc" ? q + prod.stepQty : Math.max(prod.minQty, q - prod.stepQty);
        q = Math.round(q * 10) / 10;
        state.quantities[id] = q;
        document.getElementById(`qty-${id}`).textContent = `${q} ${prod.unit}`;
        document.getElementById(`sub-${id}`).textContent = formatIDR(q * prod.price);
        return;
      }

      const addBtn = e.target.closest("[data-add]");
      if (addBtn) {
        const prod = CFG.products.find((x) => x.id === addBtn.dataset.add);
        if (!prod) return;
        addToCart({
          id: prod.id,
          name: prod.name,
          unitPrice: prod.price,
          qty: state.quantities[prod.id],
          unit: prod.unit,
          type: "satuan",
        });
        addBtn.textContent = "✓ Ditambahkan";
        setTimeout(() => (addBtn.textContent = "+ Keranjang"), 1200);
        return;
      }

      const buyBtn = e.target.closest("[data-buy]");
      if (buyBtn) {
        const prod = CFG.products.find((x) => x.id === buyBtn.dataset.buy);
        if (!prod) return;
        addToCart({
          id: prod.id,
          name: prod.name,
          unitPrice: prod.price,
          qty: state.quantities[prod.id],
          unit: prod.unit,
          type: "satuan",
        });
        openCheckoutModal();
      }
    });
  }

  // ==========================================================================
  // 4. RENDER 4 PAKET HAMPERS
  // ==========================================================================
  function renderHampers() {
    const grid = document.getElementById("hampersGrid");
    grid.innerHTML = "";

    CFG.hampers.forEach((h) => {
      const card = document.createElement("article");
      card.className = `hamper-card ${h.featured ? "featured" : ""}`;
      card.innerHTML = `
        <div class="hamper-img">
          <img src="${h.image}" alt="${h.name}" loading="lazy" />
          <span class="card-badge ${h.featured ? "badge-gold" : "badge-emerald"}">${h.weightInfo}</span>
        </div>
        <div class="hamper-body">
          <span class="hamper-tier">${h.tier}</span>
          <h3>${h.name}</h3>
          <div class="hamper-price">
            <strong>${formatIDR(h.price)}</strong>
            <del>${formatIDR(h.normalPrice)}</del>
          </div>
          <ul class="hamper-list">
            ${h.items.map((item) => `<li>${item}</li>`).join("")}
          </ul>
          <button type="button" class="btn ${h.featured ? "btn-gold" : "btn-outline-light"}" style="width:100%;" data-hamper="${h.id}">
            Pesan ${h.name} →
          </button>
        </div>
      `;
      grid.appendChild(card);
    });

    grid.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-hamper]");
      if (!btn) return;
      const h = CFG.hampers.find((x) => x.id === btn.dataset.hamper);
      if (!h) return;
      addToCart({
        id: h.id,
        name: h.name,
        unitPrice: h.price,
        qty: 1,
        unit: "paket",
        type: "hampers",
      });
      openCheckoutModal();
    });
  }

  // ==========================================================================
  // 5. RENDER RUTE PENGIRIMAN
  // ==========================================================================
  function renderShippingRoutes() {
    const list = document.getElementById("shippingRoutesList");
    list.innerHTML = CFG.shippingRoutes
      .map(
        (r) => `
        <div class="route-item">
          <strong>${r.region} <span class="eta">⏱ ${r.eta}</span></strong>
          <p>${r.cities}</p>
        </div>
      `
      )
      .join("");
  }

  // ==========================================================================
  // 6. CART & MAYAR.ID CHECKOUT ENGINE
  // ==========================================================================
  function addToCart(item) {
    const existing = state.cart.find((c) => c.id === item.id);
    if (existing) {
      existing.qty = Math.round((existing.qty + item.qty) * 10) / 10;
    } else {
      state.cart.push({ ...item });
    }
    updateCartUI();
    trackEvent("AddToCart", {
      content_name: item.name,
      content_ids: [item.id],
      value: item.unitPrice * item.qty,
      currency: "IDR",
    });
  }

  function removeFromCart(id) {
    state.cart = state.cart.filter((c) => c.id !== id);
    updateCartUI();
  }

  function getCartTotal() {
    if (window.MbahMantenCore) {
      return window.MbahMantenCore.computeOrderTotals(state.cart, 0, 0).netIdr;
    }
    return state.cart.reduce((sum, item) => sum + Math.round(item.unitPrice * item.qty), 0);
  }

  function updateCartUI() {
    const totalCount = state.cart.length;
    document.getElementById("cartCount").textContent = totalCount;
    document.getElementById("mobileCartCount").textContent = totalCount;

    const listEl = document.getElementById("cartItemsList");
    if (state.cart.length === 0) {
      listEl.innerHTML = `<p style="text-align:center;color:var(--ink-500);padding:16px;">Keranjang masih kosong. Pilih varian durian atau paket hampers terlebih dahulu.</p>`;
    } else {
      listEl.innerHTML = state.cart
        .map((item) => {
          const lineSub = window.MbahMantenCore
            ? window.MbahMantenCore.computeLineSubtotal(item.unitPrice, item.qty, item.unit)
            : Math.round(item.qty * item.unitPrice);
          return `
          <div class="cart-row">
            <div>
              <strong>${item.name}</strong>
              <small>${item.qty} ${item.unit} × ${formatIDR(item.unitPrice)} = <strong>${formatIDR(lineSub)}</strong></small>
            </div>
            <button type="button" class="cart-remove" data-remove="${item.id}">Hapus</button>
          </div>
        `;
        })
        .join("");
    }

    document.getElementById("cartTotalDisplay").textContent = formatIDR(getCartTotal());

    // Reset inline QRIS view when editing cart
    const webQrisStep = document.getElementById("webQrisStep");
    const checkoutForm = document.getElementById("checkoutForm");
    if (webQrisStep && checkoutForm) {
      webQrisStep.style.display = "none";
      checkoutForm.style.display = "block";
    }

    // Prioritaskan QRIS Dinamis Instan Terbukukan -> Mayar.id -> WhatsApp
    const mayarUrl = resolveMayarLink();
    const payBtn = document.getElementById("payNowBtn");
    const statusNote = document.getElementById("paymentStatusNote");
    if (CFG.payment.instantQrisCheckout && window.MbahMantenCore && window.MbahMantenQR) {
      payBtn.textContent = "Bayar Instan via QRIS Dinamis →";
      statusNote.innerHTML = `⚡ <strong>QRIS Dinamis Terbukukan:</strong> Munculkan kode QRIS dengan nominal otomatis terkunci dan tercatat langsung di Pembukuan Resmi Mbah Manten.`;
    } else if (mayarUrl) {
      payBtn.textContent = "Bayar Otomatis via Mayar.id (QRIS / VA) →";
      statusNote.innerHTML = `✅ <strong>Mayar.id Aktif:</strong> Anda akan langsung diarahkan ke halaman bayar resmi QRIS / Virtual Account / E-Wallet.`;
    } else {
      payBtn.textContent = "Pesan Sekarang via WhatsApp (Respon Cepat) →";
      statusNote.innerHTML = `💬 <strong>Order via WhatsApp:</strong> Pesanan Anda langsung terkirim rapi ke Admin WhatsApp resmi (<strong>${CFG.brand.whatsappDisplay}</strong>) untuk konfirmasi stok, ongkir box bis/travel, &amp; pembayaran QRIS/Transfer.`;
    }
  }

  function resolveMayarLink() {
    if (!CFG.payment.mayarActive) return "";
    if (state.cart.length === 1) {
      const specific = CFG.payment.mayarLinks[state.cart[0].id];
      if (specific) return specific;
    }
    return CFG.payment.defaultMayarLink || "";
  }

  function buildWhatsAppOrderText(customer, invoiceId = "", paidViaQris = false) {
    const lines = [
      `Halo *Kebon Durian Mbah Manten* 🌳🥭`,
      paidViaQris
        ? `Saya sudah melakukan pembayaran *QRIS DINAMIS* dengan detail nota:`
        : `Saya ingin memesan durian premium:`,
      invoiceId ? `*No. Nota Pembukuan:* ${invoiceId}` : "",
      ``,
      `*Detail Pesanan:*`,
      ...state.cart.map((item, idx) => {
        const sub = window.MbahMantenCore
          ? window.MbahMantenCore.computeLineSubtotal(item.unitPrice, item.qty, item.unit)
          : Math.round(item.qty * item.unitPrice);
        return `${idx + 1}. ${item.name} — ${item.qty} ${item.unit} (${formatIDR(sub)})`;
      }),
      ``,
      `*Total Durian:* ${formatIDR(getCartTotal())} ${paidViaQris ? "(SUDAH SCAN QRIS)" : "(belum ongkir box bis/travel)"}`,
      `*Nama:* ${customer.name}`,
      `*No. WA:* ${customer.phone}`,
      `*Kota Tujuan:* ${customer.city}`,
      `*Pengiriman:* ${customer.method}`,
      customer.note ? `*Catatan:* ${customer.note}` : "",
      ``,
      paidViaQris
        ? `Mohon dicek mutasi QRIS untuk Nota *${invoiceId}* dan info jadwal pengiriman box ya. Terima kasih!`
        : `Mohon konfirmasi stok, ongkir box, dan pembayaran ya. Terima kasih!`,
    ].filter(Boolean);

    return encodeURIComponent(lines.join("\n"));
  }

  const modal = document.getElementById("checkoutModal");
  function openCheckoutModal() {
    updateCartUI();
    modal.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeCheckoutModal() {
    modal.classList.remove("open");
    document.body.style.overflow = "";
  }

  document.getElementById("openCartBtn").addEventListener("click", openCheckoutModal);
  document.getElementById("mobileCartBtn").addEventListener("click", openCheckoutModal);
  document.getElementById("closeModalBtn").addEventListener("click", closeCheckoutModal);
  modal.addEventListener("click", (e) => {
    if (e.target === modal) closeCheckoutModal();
  });

  document.getElementById("cartItemsList").addEventListener("click", (e) => {
    const rm = e.target.closest("[data-remove]");
    if (rm) removeFromCart(rm.dataset.remove);
  });

  function readCustomerForm() {
    return {
      name: document.getElementById("custName").value.trim(),
      phone: document.getElementById("custPhone").value.trim(),
      city: document.getElementById("custCity").value.trim(),
      method: document.getElementById("custMethod").value,
      note: document.getElementById("custNote").value.trim(),
    };
  }

  let pendingWebOrder = null;

  document.getElementById("checkoutForm").addEventListener("submit", (e) => {
    e.preventDefault();
    if (state.cart.length === 0) {
      alert("Silakan pilih minimal 1 varian durian atau paket hampers terlebih dahulu.");
      return;
    }

    const customer = readCustomerForm();
    const total = getCartTotal();
    trackEvent("InitiateCheckout", { value: total, currency: "IDR", num_items: state.cart.length });

    // Mode 1: Instant Dynamic QRIS + Dual Ledger Sync
    if (
      CFG.payment.instantQrisCheckout &&
      window.MbahMantenCore &&
      window.MbahMantenQR &&
      window.MbahMantenStorage
    ) {
      const Core = window.MbahMantenCore;
      const Store = window.MbahMantenStorage;
      const settings = Store.loadSettings();
      const invoiceId = Store.createInvoiceNumber("WEB");

      let baseQris = settings.qrisStaticBase || (CFG.pos && CFG.pos.qrisStaticBase) || "";
      let isDemo = false;
      if (baseQris) {
        try {
          Core.validateQrisPayload(baseQris);
        } catch (_) {
          baseQris = "";
        }
      }
      if (!baseQris) {
        baseQris = Core.buildDemoStaticQris("DURIAN MBAH MANTEN", "WONOSOBO");
        isDemo = true;
      }

      const dynamicPayload = Core.buildDynamicQris(baseQris, total, { billNumber: invoiceId });
      pendingWebOrder = { invoiceId, customer, total, isDemo };

      document.getElementById("webQrisInvoiceLabel").textContent = `No. Nota: ${invoiceId}${
        isDemo ? " (Simulasi QRIS)" : ""
      }`;
      document.getElementById("webQrisAmountLabel").textContent = formatIDR(total);
      document.getElementById("webQrisSvgBox").innerHTML = window.MbahMantenQR.toSvgString(dynamicPayload, {
        margin: 2,
      });

      document.getElementById("checkoutForm").style.display = "none";
      document.getElementById("webQrisStep").style.display = "block";
      return;
    }

    // Mode 2: Mayar.id or WhatsApp Fallback
    const mayarUrl = resolveMayarLink();
    if (mayarUrl) {
      window.open(mayarUrl, "_blank", "noopener");
    } else {
      const waUrl = `https://wa.me/${CFG.brand.whatsappNumber}?text=${buildWhatsAppOrderText(customer)}`;
      window.open(waUrl, "_blank", "noopener");
    }
  });

  const backFromWebQrisBtn = document.getElementById("backFromWebQrisBtn");
  if (backFromWebQrisBtn) {
    backFromWebQrisBtn.addEventListener("click", () => {
      document.getElementById("webQrisStep").style.display = "none";
      document.getElementById("checkoutForm").style.display = "block";
    });
  }

  const confirmWebQrisBtn = document.getElementById("confirmWebQrisBtn");
  if (confirmWebQrisBtn) {
    confirmWebQrisBtn.addEventListener("click", () => {
      if (!pendingWebOrder || !window.MbahMantenCore || !window.MbahMantenStorage) return;
      const totals = window.MbahMantenCore.computeOrderTotals(state.cart, 0, 0);
      window.MbahMantenStorage.recordTransaction({
        invoiceId: pendingWebOrder.invoiceId,
        locationCode: "WEB",
        locationName: "Website Online / Luar Kota",
        channel: "WEBSITE_QRIS",
        cashierName: "Checkout Web",
        customerName: pendingWebOrder.customer.name,
        customerPhone: pendingWebOrder.customer.phone,
        customerCity: pendingWebOrder.customer.city,
        items: totals.items,
        totalWeightGrams: totals.totalWeightGrams,
        totalWeightKg: totals.totalWeightKg,
        grossIdr: totals.grossIdr,
        discountIdr: 0,
        extraFeeIdr: 0,
        netIdr: totals.netIdr,
        paymentMethod: "QRIS",
        qrisMode: pendingWebOrder.isDemo ? "DEMO_WEB" : "DYNAMIC_WEB_QRIS",
        status: "paid",
        note: `${pendingWebOrder.customer.method}${
          pendingWebOrder.customer.note ? " | " + pendingWebOrder.customer.note : ""
        }`,
      });

      trackEvent("Purchase", { value: totals.netIdr, currency: "IDR" });
      const waUrl = `https://wa.me/${CFG.brand.whatsappNumber}?text=${buildWhatsAppOrderText(
        pendingWebOrder.customer,
        pendingWebOrder.invoiceId,
        true
      )}`;
      window.open(waUrl, "_blank", "noopener");

      state.cart = [];
      pendingWebOrder = null;
      closeCheckoutModal();
      updateCartUI();
    });
  }

  const waCheckoutBtn = document.getElementById("waCheckoutBtn");
  if (waCheckoutBtn) {
    waCheckoutBtn.addEventListener("click", () => {
      if (state.cart.length === 0) {
        alert("Silakan pilih minimal 1 varian durian atau paket hampers terlebih dahulu.");
        return;
      }
      const customer = readCustomerForm();
      if (!customer.name || !customer.city) {
        alert("Mohon isi Nama Penerima dan Kota Tujuan terlebih dahulu.");
        return;
      }
      trackEvent("Lead", { value: getCartTotal(), currency: "IDR" });
      const waUrl = `https://wa.me/${CFG.brand.whatsappNumber}?text=${buildWhatsAppOrderText(customer)}`;
      window.open(waUrl, "_blank", "noopener");
    });
  }

  // ==========================================================================
  // 7. FORM RESERVASI MAKAN DI KEBUN (WISATA DIENG)
  // ==========================================================================
  document.getElementById("diengReserveForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const name = document.getElementById("resName").value.trim();
    const phone = document.getElementById("resPhone").value.trim();
    const date = document.getElementById("resDate").value;
    const time = document.getElementById("resTime").value;
    const guests = document.getElementById("resGuests").value;
    const variant = document.getElementById("resVariant").value;
    const note = document.getElementById("resNote").value.trim();

    trackEvent("Lead", { content_name: "Reservasi Makan di Kebun Dieng" });

    const text = encodeURIComponent(
      [
        `Halo *Kebon Durian Mbah Manten* 🌳`,
        `Saya ingin *RESERVASI MAKAN DI BAWAH POHON* (Wisata Dieng / Wonosobo):`,
        ``,
        `*Nama:* ${name}`,
        `*No. WA:* ${phone}`,
        `*Tanggal:* ${date} | *Jam Tiba:* ${time} WIB`,
        `*Jumlah Tamu:* ${guests}`,
        `*Request Varian:* ${variant}`,
        note ? `*Catatan:* ${note}` : "",
        ``,
        `Mohon bantu sisihkan stok durian terbaik ya. Terima kasih!`,
      ]
        .filter(Boolean)
        .join("\n")
    );

    window.open(`https://wa.me/${CFG.brand.whatsappNumber}?text=${text}`, "_blank", "noopener");
  });

  // ==========================================================================
  // 8. SISTEM LOGIN / MEMBER (LOCALSTORAGE + AUTO-FILL CHECKOUT)
  // ==========================================================================
  const AUTH_KEY = "mbah_manten_member_v1";
  const loginModal = document.getElementById("loginModal");

  function getCurrentMember() {
    try {
      return JSON.parse(localStorage.getItem(AUTH_KEY) || "null");
    } catch {
      return null;
    }
  }

  function saveMember(member) {
    localStorage.setItem(AUTH_KEY, JSON.stringify(member));
    syncMemberUI();
  }

  function syncMemberUI() {
    const member = getCurrentMember();
    const label = document.getElementById("loginBtnLabel");
    const authWrap = document.getElementById("authFormsWrap");
    const profileWrap = document.getElementById("memberProfileWrap");

    if (member) {
      const firstName = (member.name || "Member").split(" ")[0];
      label.textContent = firstName;
      authWrap.style.display = "none";
      profileWrap.style.display = "block";
      document.getElementById("memberAvatar").textContent = firstName.charAt(0).toUpperCase();
      document.getElementById("memberNameDisplay").textContent = member.name;
      document.getElementById("memberMetaDisplay").textContent = `${member.phone || member.identifier} • ${member.city || "Indonesia"}`;
      document.getElementById("memberRoleDisplay").textContent = member.role || "Member Premium";

      // Auto-fill form Checkout & Reservasi Dieng
      if (member.name) {
        const cn = document.getElementById("custName");
        const rn = document.getElementById("resName");
        if (cn && !cn.value) cn.value = member.name;
        if (rn && !rn.value) rn.value = member.name;
      }
      if (member.phone) {
        const cp = document.getElementById("custPhone");
        const rp = document.getElementById("resPhone");
        if (cp && !cp.value) cp.value = member.phone;
        if (rp && !rp.value) rp.value = member.phone;
      }
      if (member.city) {
        const cc = document.getElementById("custCity");
        if (cc && !cc.value) cc.value = member.city;
      }
    } else {
      label.textContent = "Masuk";
      authWrap.style.display = "block";
      profileWrap.style.display = "none";
    }
  }

  function openLoginModal() {
    syncMemberUI();
    loginModal.classList.add("open");
    document.body.style.overflow = "hidden";
  }

  function closeLoginModal() {
    loginModal.classList.remove("open");
    document.body.style.overflow = "";
  }

  document.getElementById("openLoginBtn").addEventListener("click", openLoginModal);
  document.getElementById("closeLoginBtn").addEventListener("click", closeLoginModal);
  loginModal.addEventListener("click", (e) => {
    if (e.target === loginModal) closeLoginModal();
  });

  document.querySelectorAll("[data-auth-tab]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.authTab;
      document.querySelectorAll("[data-auth-tab]").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById("loginForm").style.display = target === "login" ? "block" : "none";
      document.getElementById("registerForm").style.display = target === "register" ? "block" : "none";
    });
  });

  document.getElementById("loginForm").addEventListener("submit", (e) => {
    e.preventDefault();
    const identifier = document.getElementById("loginIdentifier").value.trim();
    const isPhone = /^[0-9+\-\s]+$/.test(identifier);
    saveMember({
      name: isPhone ? "Member Mbah Manten" : identifier.split("@")[0],
      identifier,
      phone: isPhone ? identifier : "",
      city: "",
      role: "Member Premium",
    });
    trackEvent("CompleteRegistration", { status: "login" });
  });

  document.getElementById("registerForm").addEventListener("submit", (e) => {
    e.preventDefault();
    saveMember({
      name: document.getElementById("regName").value.trim(),
      phone: document.getElementById("regPhone").value.trim(),
      city: document.getElementById("regCity").value.trim(),
      role: document.getElementById("regRole").value,
    });
    trackEvent("CompleteRegistration", { status: "register" });
  });

  document.getElementById("quickWaLoginBtn").addEventListener("click", () => {
    const msg = encodeURIComponent("Halo Kebon Durian Mbah Manten, saya ingin daftar akun Reseller / Member Premium.");
    window.open(`https://wa.me/${CFG.brand.whatsappNumber}?text=${msg}`, "_blank", "noopener");
  });

  document.getElementById("goCheckoutFromProfile").addEventListener("click", () => {
    closeLoginModal();
    openCheckoutModal();
  });

  document.getElementById("logoutBtn").addEventListener("click", () => {
    localStorage.removeItem(AUTH_KEY);
    syncMemberUI();
  });

  // Boot
  initPixels();
  renderMeta();
  renderProducts();
  renderHampers();
  renderShippingRoutes();
  updateCartUI();
  syncMemberUI();
})();
