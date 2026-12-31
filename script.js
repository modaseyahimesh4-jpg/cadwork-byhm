(() => {
  /**
   * STORE CONFIGURATION
   * ------------------------------------------------------------------------
   * 1) SHEET_CSV_URL: Paste your published Google Sheet CSV URL here so any
   *    row you add/edit in Google Sheets appears live on the website!
   *    In Google Sheets: File -> Share -> Publish to web -> Products tab -> CSV
   *
   * 2) WHATSAPP_NUMBER: Add your CAD work.byHM WhatsApp number with country
   *    code (no spaces or +), e.g. '919876543210'. While blank, checkout
   *    copies the full itemized order message and opens Instagram DM.
   */
  const CONFIG = {
    SHEET_CSV_URL: '',
    WHATSAPP_NUMBER: '',
    INSTAGRAM_URL: 'https://www.instagram.com/cadwork.byhm/',
    CART_STORAGE_KEY: 'cadwork_byhm_cart_v2',
  };

  let allProducts = [];
  let activeCategory = 'All';
  let searchQuery = '';
  let cart = loadCart();
  let activeModalProduct = null;

  /* Elements */
  const header = document.getElementById('site-header');
  const productGrid = document.getElementById('product-grid');
  const filterPills = document.getElementById('filter-pills');
  const searchInput = document.getElementById('search-input');
  const sourceDot = document.getElementById('source-dot');
  const sourceLabel = document.getElementById('source-label');

  const cartCountEl = document.getElementById('cart-count');
  const openCartBtn = document.getElementById('open-cart-btn');
  const closeCartBtn = document.getElementById('close-cart-btn');
  const drawerBackdrop = document.getElementById('drawer-backdrop');
  const cartDrawer = document.getElementById('cart-drawer');
  const cartItemsEl = document.getElementById('cart-items');
  const cartSubtotalEl = document.getElementById('cart-subtotal');
  const cartFooter = document.getElementById('cart-footer');
  const checkoutWhatsAppBtn = document.getElementById('checkout-whatsapp-btn');
  const checkoutIgLink = document.getElementById('checkout-ig-link');
  const orderHint = document.getElementById('order-hint');
  const custNameInput = document.getElementById('cust-name');
  const custCityInput = document.getElementById('cust-city');
  const custNoteInput = document.getElementById('cust-note');

  const quickModal = document.getElementById('quick-modal');
  const closeModalBtn = document.getElementById('close-modal-btn');
  const modalImage = document.getElementById('modal-image');
  const modalCategory = document.getElementById('modal-category');
  const modalTitle = document.getElementById('modal-title');
  const modalPrice = document.getElementById('modal-price');
  const modalOriginalPrice = document.getElementById('modal-original-price');
  const modalDiscountPill = document.getElementById('modal-discount-pill');
  const modalSize = document.getElementById('modal-size');
  const modalDesc = document.getElementById('modal-desc');
  const modalAddBtn = document.getElementById('modal-add-btn');
  const modalBuyNowBtn = document.getElementById('modal-buy-now-btn');

  const addCadQuoteBtn = document.getElementById('add-cad-quote-btn');
  const toastEl = document.getElementById('toast');

  let toastTimer = null;

  /* Sticky header elevation */
  window.addEventListener(
    'scroll',
    () => {
      header.classList.toggle('is-scrolled', window.scrollY > 10);
    },
    { passive: true }
  );

  /* Utility helpers */
  function formatINR(value) {
    const num = Number(value) || 0;
    return `₹${num.toLocaleString('en-IN')}`;
  }

  function showToast(message) {
    toastEl.textContent = message;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 2600);
  }

  function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = String(text ?? '');
    return div.innerHTML;
  }

  function loadCart() {
    try {
      const saved = JSON.parse(localStorage.getItem(CONFIG.CART_STORAGE_KEY) || '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CONFIG.CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      /* ignore storage errors */
    }
  }

  function isVisible(product) {
    if (product.show_on_site === undefined || product.show_on_site === '') return true;
    const val = String(product.show_on_site).trim().toLowerCase();
    return val !== 'no' && val !== 'false' && val !== '0' && val !== 'hidden';
  }

  function isInStock(product) {
    const val = String(product.in_stock ?? 'Yes').trim().toLowerCase();
    return val !== 'no' && val !== 'false' && val !== '0' && val !== 'out of stock';
  }

  function getDiscountInfo(product) {
    const price = Number(product.price) || 0;
    const original = Number(String(product.original_price ?? '').replace(/[^\d.]/g, '')) || 0;
    if (original > price && price > 0) {
      const percent = Math.round(((original - price) / original) * 100);
      return { original, percent };
    }
    return null;
  }

  /* RFC-4180 compliant CSV parser for published Google Sheets */
  function parseCSV(text) {
    const rows = [];
    let current = '';
    let row = [];
    let inQuotes = false;

    for (let i = 0; i < text.length; i += 1) {
      const ch = text[i];
      const next = text[i + 1];

      if (inQuotes) {
        if (ch === '"' && next === '"') {
          current += '"';
          i += 1;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          current += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(current);
        current = '';
      } else if (ch === '\n' || (ch === '\r' && next === '\n')) {
        row.push(current);
        rows.push(row);
        row = [];
        current = '';
        if (ch === '\r') i += 1;
      } else if (ch !== '\r') {
        current += ch;
      }
    }
    if (current.length > 0 || row.length > 0) {
      row.push(current);
      rows.push(row);
    }

    if (rows.length < 2) return [];
    const headers = rows[0].map((h) => h.trim().toLowerCase());
    return rows
      .slice(1)
      .filter((r) => r.some((cell) => cell.trim() !== ''))
      .map((r, idx) => {
        const obj = {};
        headers.forEach((h, col) => {
          obj[h] = (r[col] ?? '').trim();
        });
        obj.id = obj.id || `item-${idx + 1}`;
        obj.price = Number(String(obj.price || '0').replace(/[^\d.]/g, '')) || 0;
        obj.original_price = Number(String(obj.original_price || '').replace(/[^\d.]/g, '')) || 0;
        return obj;
      })
      .filter((item) => item.name);
  }

  /* Load products from Google Sheet CSV (if configured) with fallback to products.json */
  async function loadProducts() {
    if (CONFIG.SHEET_CSV_URL) {
      try {
        const res = await fetch(CONFIG.SHEET_CSV_URL, { cache: 'no-store' });
        if (!res.ok) throw new Error('Sheet fetch failed');
        const csvText = await res.text();
        const parsed = parseCSV(csvText).filter(isVisible);
        if (parsed.length > 0) {
          allProducts = parsed;
          sourceDot.classList.add('is-live');
          sourceLabel.textContent = 'Live from Google Sheet';
          rebuildCategoryPills();
          renderProducts();
          return;
        }
      } catch {
        /* fall through to local JSON backup */
      }
    }

    try {
      const res = await fetch('products.json');
      if (!res.ok) throw new Error('Fallback fetch failed');
      const data = await res.json();
      allProducts = Array.isArray(data) ? data.filter(isVisible) : [];
      sourceLabel.textContent = 'Studio Catalog';
    } catch {
      allProducts = [];
      sourceLabel.textContent = 'Catalog unavailable';
    }
    rebuildCategoryPills();
    renderProducts();
  }

  /* Dynamically include only visible categories */
  function rebuildCategoryPills() {
    const categories = ['All', ...new Set(allProducts.map((p) => p.category).filter(Boolean))];
    if (!categories.includes(activeCategory)) activeCategory = 'All';
    filterPills.innerHTML = categories
      .map(
        (cat) => `
          <button
            type="button"
            class="filter-pill ${cat === activeCategory ? 'is-active' : ''}"
            data-category="${escapeHtml(cat)}"
            role="tab"
            aria-selected="${cat === activeCategory ? 'true' : 'false'}"
          >${escapeHtml(cat)}</button>
        `
      )
      .join('');
  }

  /* Render filtered product grid */
  function renderProducts() {
    const q = searchQuery.trim().toLowerCase();
    const filtered = allProducts.filter((item) => {
      const matchCat = activeCategory === 'All' || item.category === activeCategory;
      const matchQuery =
        !q ||
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        String(item.description || '').toLowerCase().includes(q) ||
        String(item.size || '').toLowerCase().includes(q);
      return matchCat && matchQuery;
    });

    if (filtered.length === 0) {
      productGrid.innerHTML = `
        <div class="catalog-empty">
          <h3>No matching items found</h3>
          <p>Try another search term or switch back to <strong>All</strong> categories.</p>
        </div>
      `;
      return;
    }

    productGrid.innerHTML = filtered
      .map((item) => {
        const available = isInStock(item);
        const discount = getDiscountInfo(item);
        const badgeHtml = !available
          ? `<span class="product-badge is-soldout">Out of stock</span>`
          : item.badge
          ? `<span class="product-badge">${escapeHtml(item.badge)}</span>`
          : '';

        const priceHtml = discount
          ? `
            <div class="price-stack">
              <div class="price-top">
                <span class="product-price">${formatINR(item.price)}</span>
                <span class="price-original">${formatINR(discount.original)}</span>
              </div>
              <span class="discount-pill">${discount.percent}% OFF</span>
            </div>
          `
          : `<span class="product-price">${formatINR(item.price)}</span>`;

        return `
          <article class="product-card">
            <div class="product-media" data-open-id="${escapeHtml(item.id)}">
              <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
              ${badgeHtml}
            </div>
            <div class="product-body">
              <div class="product-meta-row">
                <span class="product-category">${escapeHtml(item.category)}</span>
                <span>${escapeHtml(item.size || '')}</span>
              </div>
              <h3 class="product-title" data-open-id="${escapeHtml(item.id)}">${escapeHtml(item.name)}</h3>
              <p class="product-desc">${escapeHtml(item.description || '')}</p>
              <div class="product-footer">
                ${priceHtml}
                <button
                  type="button"
                  class="add-btn"
                  data-add-id="${escapeHtml(item.id)}"
                  ${available ? '' : 'disabled'}
                >
                  ${available ? 'Add to Cart' : 'Sold Out'}
                </button>
              </div>
            </div>
          </article>
        `;
      })
      .join('');
  }

  /* Filter pill & search events */
  filterPills.addEventListener('click', (event) => {
    const pill = event.target.closest('.filter-pill');
    if (!pill) return;
    activeCategory = pill.dataset.category;
    filterPills.querySelectorAll('.filter-pill').forEach((btn) => {
      const selected = btn === pill;
      btn.classList.toggle('is-active', selected);
      btn.setAttribute('aria-selected', selected ? 'true' : 'false');
    });
    renderProducts();
  });

  searchInput.addEventListener('input', (event) => {
    searchQuery = event.target.value;
    renderProducts();
  });

  /* Product grid click delegation */
  productGrid.addEventListener('click', (event) => {
    const addBtn = event.target.closest('[data-add-id]');
    if (addBtn) {
      addToCart(addBtn.dataset.addId);
      return;
    }
    const openTrigger = event.target.closest('[data-open-id]');
    if (openTrigger) {
      openQuickView(openTrigger.dataset.openId);
    }
  });

  if (addCadQuoteBtn) {
    addCadQuoteBtn.addEventListener('click', () => {
      const cadItem = allProducts.find((p) => p.category === 'CAD Services' || p.id === 'cad-2d3d');
      if (cadItem) {
        addToCart(cadItem.id);
        openCart();
      } else {
        openCart();
      }
    });
  }

  /* Cart logic */
  function addToCart(productId) {
    const product = allProducts.find((p) => p.id === productId);
    if (!product || !isInStock(product)) return;

    const existing = cart.find((entry) => entry.id === product.id);
    if (existing) {
      existing.qty += 1;
    } else {
      cart.push({
        id: product.id,
        name: product.name,
        category: product.category,
        price: Number(product.price) || 0,
        size: product.size || '',
        image: product.image || '',
        qty: 1,
      });
    }
    saveCart();
    renderCart();
    showToast(`Added "${product.name}" to cart`);
  }

  function updateQty(productId, delta) {
    const idx = cart.findIndex((entry) => entry.id === productId);
    if (idx === -1) return;
    cart[idx].qty += delta;
    if (cart[idx].qty <= 0) {
      cart.splice(idx, 1);
    }
    saveCart();
    renderCart();
  }

  function removeItem(productId) {
    cart = cart.filter((entry) => entry.id !== productId);
    saveCart();
    renderCart();
  }

  function getCartTotal() {
    return cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  }

  function getCartCount() {
    return cart.reduce((sum, item) => sum + item.qty, 0);
  }

  function buildOrderMessage() {
    const lines = ['Hi CAD work.byHM! I would like to place an order:', ''];
    cart.forEach((item, index) => {
      const sizeText = item.size ? ` (${item.size})` : '';
      lines.push(`${index + 1}. ${item.name}${sizeText} x ${item.qty} = ${formatINR(item.price * item.qty)}`);
    });
    lines.push('', `Estimated Subtotal: ${formatINR(getCartTotal())}`);

    const name = custNameInput.value.trim();
    const city = custCityInput.value.trim();
    const note = custNoteInput.value.trim();
    if (name) lines.push(`Name: ${name}`);
    if (city) lines.push(`City/Area: ${city}`);
    if (note) lines.push(`Note: ${note}`);

    return lines.join('\n');
  }

  function renderCart() {
    const count = getCartCount();
    cartCountEl.textContent = String(count);

    if (cart.length === 0) {
      cartItemsEl.innerHTML = `
        <div class="cart-empty">
          <h3>Your cart is empty</h3>
          <p>Add A4 framed posters or custom CAD drafting services to get started.</p>
        </div>
      `;
      cartSubtotalEl.textContent = '₹0';
      cartFooter.style.opacity = '0.6';
      checkoutWhatsAppBtn.disabled = true;
      return;
    }

    cartFooter.style.opacity = '1';
    checkoutWhatsAppBtn.disabled = false;
    cartSubtotalEl.textContent = formatINR(getCartTotal());

    cartItemsEl.innerHTML = cart
      .map(
        (item) => `
          <div class="cart-item">
            <img src="${escapeHtml(item.image)}" alt="${escapeHtml(item.name)}" />
            <div class="cart-item-info">
              <h4>${escapeHtml(item.name)}</h4>
              <p class="cart-item-sub">${escapeHtml(item.size || item.category)}</p>
              <div class="cart-item-actions">
                <div class="qty-stepper">
                  <button type="button" class="qty-btn" data-qty-id="${escapeHtml(item.id)}" data-delta="-1" aria-label="Decrease quantity">−</button>
                  <span class="qty-value">${item.qty}</span>
                  <button type="button" class="qty-btn" data-qty-id="${escapeHtml(item.id)}" data-delta="1" aria-label="Increase quantity">+</button>
                </div>
                <span class="cart-item-price">${formatINR(item.price * item.qty)}</span>
              </div>
              <button type="button" class="remove-btn" data-remove-id="${escapeHtml(item.id)}">Remove</button>
            </div>
          </div>
        `
      )
      .join('');

    if (!CONFIG.WHATSAPP_NUMBER) {
      checkoutWhatsAppBtn.textContent = 'Copy Order Message';
      orderHint.textContent = 'Add your CAD work.byHM WhatsApp number in script.js to launch WhatsApp directly, or paste the copied order into @cadwork.byhm DM.';
    } else {
      checkoutWhatsAppBtn.textContent = 'Order on WhatsApp';
      orderHint.textContent = 'Prices and shipping are confirmed when we reply on WhatsApp.';
    }
  }

  cartItemsEl.addEventListener('click', (event) => {
    const qtyBtn = event.target.closest('[data-qty-id]');
    if (qtyBtn) {
      updateQty(qtyBtn.dataset.qtyId, Number(qtyBtn.dataset.delta));
      return;
    }
    const remBtn = event.target.closest('[data-remove-id]');
    if (remBtn) {
      removeItem(remBtn.dataset.removeId);
    }
  });

  async function copyOrderText() {
    const message = buildOrderMessage();
    try {
      await navigator.clipboard.writeText(message);
      showToast('Order summary copied!');
    } catch {
      window.prompt('Copy your order message below:', message);
    }
    return message;
  }

  checkoutWhatsAppBtn.addEventListener('click', async () => {
    if (cart.length === 0) return;
    const message = buildOrderMessage();
    if (CONFIG.WHATSAPP_NUMBER) {
      const waUrl = `https://wa.me/${CONFIG.WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    } else {
      await copyOrderText();
    }
  });

  checkoutIgLink.addEventListener('click', async () => {
    if (cart.length > 0) {
      await copyOrderText();
    }
  });

  function openCart() {
    drawerBackdrop.hidden = false;
    cartDrawer.hidden = false;
    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => {
      drawerBackdrop.classList.add('is-open');
      cartDrawer.classList.add('is-open');
    });
  }

  function closeCart() {
    drawerBackdrop.classList.remove('is-open');
    cartDrawer.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
    setTimeout(() => {
      drawerBackdrop.hidden = true;
      cartDrawer.hidden = true;
    }, 280);
  }

  openCartBtn.addEventListener('click', openCart);
  closeCartBtn.addEventListener('click', closeCart);
  drawerBackdrop.addEventListener('click', closeCart);

  /* Quick View Modal */
  function openQuickView(productId) {
    const product = allProducts.find((p) => p.id === productId);
    if (!product) return;
    activeModalProduct = product;
    const available = isInStock(product);
    const discount = getDiscountInfo(product);

    modalImage.src = product.image;
    modalImage.alt = product.name;
    modalCategory.textContent = product.category;
    modalTitle.textContent = product.name;
    modalPrice.textContent = formatINR(product.price);

    if (discount) {
      modalOriginalPrice.textContent = formatINR(discount.original);
      modalOriginalPrice.hidden = false;
      modalDiscountPill.textContent = `${discount.percent}% OFF`;
      modalDiscountPill.hidden = false;
    } else {
      modalOriginalPrice.hidden = true;
      modalDiscountPill.hidden = true;
    }

    modalSize.textContent = product.size || 'Standard';
    modalDesc.textContent = product.description || '';
    modalAddBtn.disabled = !available;
    modalAddBtn.textContent = available ? 'Add to Cart' : 'Out of Stock';
    modalBuyNowBtn.disabled = !available;

    quickModal.hidden = false;
    document.body.classList.add('no-scroll');
    requestAnimationFrame(() => quickModal.classList.add('is-open'));
  }

  function closeQuickView() {
    quickModal.classList.remove('is-open');
    document.body.classList.remove('no-scroll');
    setTimeout(() => {
      quickModal.hidden = true;
      activeModalProduct = null;
    }, 200);
  }

  closeModalBtn.addEventListener('click', closeQuickView);
  quickModal.addEventListener('click', (event) => {
    if (event.target === quickModal) closeQuickView();
  });

  modalAddBtn.addEventListener('click', () => {
    if (!activeModalProduct) return;
    addToCart(activeModalProduct.id);
    closeQuickView();
  });

  modalBuyNowBtn.addEventListener('click', () => {
    if (!activeModalProduct) return;
    addToCart(activeModalProduct.id);
    closeQuickView();
    openCart();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (quickModal.classList.contains('is-open')) closeQuickView();
      else if (cartDrawer.classList.contains('is-open')) closeCart();
    }
  });

  /* Init */
  renderCart();
  loadProducts();
})();
