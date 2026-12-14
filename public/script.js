const CONFIG = {
  apiUrl: "/api/products",
  authUrl: "/auth",
  limit: 10,
};

const DOM = {
  loginView: document.getElementById("login-view"),
  appView: document.getElementById("app-view"),
  loginForm: document.getElementById("login-form"),
  loginError: document.getElementById("login-error"),
  userName: document.getElementById("user-name"),
  logoutBtn: document.getElementById("logout-btn"),
  products: document.getElementById("products"),
  pageInfo: document.querySelector("#pagination .page-info"),
  prevBtn: document.querySelector("#pagination button:first-child"),
  nextBtn: document.querySelector("#pagination button:last-child"),
};

const state = {
  currentPage: 1,
  totalPages: 1,
};

const parseJwtPayload = (token) => {
  try {
    const base64Url = token.split(".")[1];
    const base64 = base64Url.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    return JSON.parse(atob(padded));
  } catch {
    return null;
  }
};

const showLogin = (errorMessage = "") => {
  localStorage.removeItem("token");
  DOM.appView.hidden = true;
  DOM.loginView.hidden = false;
  if (errorMessage) {
    DOM.loginError.textContent = errorMessage;
    DOM.loginError.hidden = false;
  } else {
    DOM.loginError.hidden = true;
  }
};

const showApp = (login) => {
  DOM.userName.textContent = login;
  DOM.loginView.hidden = true;
  DOM.appView.hidden = false;
  fetchProducts(1);
};

const createElement = (tag, className = "", text = "") => {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text) el.textContent = text;
  return el;
};

const formatPrice = (value) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);

const buildProductCard = (product) => {
  const isOutOfStock = product.stock_quantity === 0;
  const isFeatured = Boolean(product.is_featured);
  const hasSale = product.sale_price !== null && product.sale_price < product.price;

  const card = createElement("article", "product");
  if (isFeatured) card.classList.add("featured");
  if (isOutOfStock) card.classList.add("out-of-stock");

  const image = createElement("div", "product-image");
  if (isOutOfStock) {
    image.append(createElement("span", "tag tag-muted", "Sold out"));
  } else {
    if (isFeatured) image.append(createElement("span", "tag", "Featured"));
    if (hasSale) {
      const discount = Math.round((1 - product.sale_price / product.price) * 100);
      image.append(createElement("span", "tag tag-sale", `-${discount}%`));
    }
  }

  const body = createElement("div", "product-body");
  const title = createElement("h2", "product-title", product.name);
  const desc = createElement("p", "product-desc", product.description);
  const stockStatus = isOutOfStock ? "Out of stock" : `In stock: ${product.stock_quantity}`;
  const meta = createElement(
      "p",
      "product-meta",
      `★ ${product.rating_average} (${product.rating_count}) · ${stockStatus}`
  );

  const footer = createElement("div", "product-footer");
  const priceWrapper = createElement("p", "price");
  if (hasSale) {
    priceWrapper.append(
        createElement("span", "old-price", formatPrice(product.price)),
        " ",
        createElement("span", "sale", formatPrice(product.sale_price))
    );
  } else {
    priceWrapper.textContent = formatPrice(product.price);
  }

  const button = createElement("button", "btn btn-primary btn-sm", "Add to cart");
  button.disabled = isOutOfStock;
  footer.append(priceWrapper, button);
  body.append(title, desc, meta, footer);
  card.append(image, body);
  return card;
};

const updateUI = (products) => {
  DOM.products.replaceChildren(...products.map(buildProductCard));
  DOM.pageInfo.textContent = `Page ${state.currentPage} of ${state.totalPages}`;
  DOM.prevBtn.disabled = state.currentPage <= 1;
  DOM.nextBtn.disabled = state.currentPage >= state.totalPages;
};

const fetchProducts = async (page = 1) => {
  const token = localStorage.getItem("token");
  if (!token) return showLogin();

  try {
    const response = await fetch(`${CONFIG.apiUrl}?page=${page}&limit=${CONFIG.limit}`, {
      headers: { Authorization: `Bearer ${token}` },
    });

    if (response.status === 401) {
      return showLogin("Session expired. Please sign in again.");
    }

    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const { data, pagination } = await response.json();
    state.currentPage = pagination.page;
    state.totalPages = pagination.totalPages;
    updateUI(data);
  } catch (error) {
    console.error("Fetch error:", error);
    DOM.products.replaceChildren(
        createElement("p", "status error", "Failed to load products. Please try again later.")
    );
  }
};

DOM.loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  DOM.loginError.hidden = true;

  const formData = new FormData(DOM.loginForm);
  const login = formData.get("login");
  const password = formData.get("password");

  try {
    const res = await fetch(CONFIG.authUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ login, password }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      DOM.loginError.textContent = err.error || "Invalid login or password";
      DOM.loginError.hidden = false;
      return;
    }

    const { token } = await res.json();
    localStorage.setItem("token", token);
    DOM.loginForm.reset();
    showApp(login);
  } catch {
    DOM.loginError.textContent = "Server is unavailable";
    DOM.loginError.hidden = false;
  }
});

DOM.logoutBtn.addEventListener("click", () => showLogin());
DOM.prevBtn.addEventListener("click", () => fetchProducts(state.currentPage - 1));
DOM.nextBtn.addEventListener("click", () => fetchProducts(state.currentPage + 1));

const savedToken = localStorage.getItem("token");
const payload = savedToken ? parseJwtPayload(savedToken) : null;
if (payload && payload.exp * 1000 > Date.now()) {
  showApp(payload.login);
} else {
  showLogin();
}