// ============================================================================
// Hybrid Local + Live Nutrition Search Service
// - Local USDA FoodData Central (Foundation + SR Legacy, ~8,200 whole foods):
//   /data/foods/usda.json (CC0 Public Domain, 100% offline, zero API key needed in browser)
// - Local Open Food Facts Popular Pack (~5,000 snacks, fast food, packaged, sauces, Lebanese):
//   /data/foods/packaged.json + /data/foods/thumbs/{barcode}.webp (ODbL / CC-BY-SA)
// - Live Open Food Facts API fallback (search + barcode) with 7-day localStorage cache
//   and browser Cache API photo caching (plift-food-media-v1) for offline reuse.
// ============================================================================

const OFF_USER_AGENT = "P-lift/1.0 (https://p-lift.web.app; contact@plift.app)";
const OFF_SEARCH_URL = "https://world.openfoodfacts.org/cgi/search.pl";
const OFF_BARCODE_BASE_URL = "https://world.openfoodfacts.org/api/v2/product";
const OFF_FIELDS =
  "code,product_name,product_name_en,brands,nutriments,image_front_small_url,serving_size,categories_tags";

const LOCAL_USDA_URL = "/data/foods/usda.json";
const LOCAL_PACKAGED_URL = "/data/foods/packaged.json";
const LOCAL_THUMBS_PREFIX = "/data/foods/thumbs/";
const LOCAL_CATS_PREFIX = "/data/foods/cats/";

const CACHE_STORAGE_KEY = "plift_food_search_cache_v1";
const FOOD_MEDIA_CACHE_NAME = "plift-food-media-v1";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_CACHE_ENTRIES = 80;
const REQUEST_TIMEOUT_MS = 10000;
const OFF_PAGE_SIZE = 12;

const BARCODE_RE = /^\d{8,14}$/;
const ALLOWED_OFF_IMAGE_HOST_RE = /^https:\/\/([a-z0-9-]+\.)*openfoodfacts\.(org|net)\//i;
const ALLOWED_LOCAL_IMAGE_RE = /^\/data\/foods\/(thumbs|cats)\/[a-zA-Z0-9_-]+\.webp$/i;

function parseFiniteNonNeg(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function toSafeNumber(value, decimals = 1) {
  const n = parseFiniteNonNeg(value);
  if (n === null) return 0;
  const factor = 10 ** decimals;
  return Math.round(n * factor) / factor;
}

function cleanText(value, maxLen = 120) {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, maxLen);
}

function sanitizeImageUrl(rawUrl) {
  if (typeof rawUrl !== "string") return null;
  let trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (ALLOWED_LOCAL_IMAGE_RE.test(trimmed)) return trimmed;
  if (trimmed.startsWith("http://")) {
    trimmed = "https://" + trimmed.slice(7);
  }
  if (!ALLOWED_OFF_IMAGE_HOST_RE.test(trimmed)) return null;
  return trimmed.slice(0, 500);
}

function isBarcodeQuery(query) {
  return BARCODE_RE.test(String(query || "").trim());
}

// --- Category Fallback Icon & Compressed Local WebP Photo Resolver ---

const FOOD_CATEGORIES = [
  {
    id: "lebanese",
    label: "Lebanese",
    re: /\b(manoushe|shawarma|tawouk|kafta|farrouj|falafel|hummus|moutabbal|baba ghanoush|labneh|foul medames|fattoush|tabbouleh|mjadara|mujaddara|riz w djej|kebbeh|kibbeh|warak enab|koussa|arayes|toum|knefeh|baklava|jallab|ayran|halloumi|batata harra|sujuk|makanek|fatteh|shanklish|mulukhiyah|bamia|sfiha|sambousek|fatayer|kaak|tahini|zaatar)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8 12h8M12 8v8"/></svg>`,
  },
  {
    id: "fastfood",
    label: "Fast Food",
    re: /\b(fast foods?|burger|cheeseburger|pizza|fries|french fries|nuggets?|hot dog|taco|burrito|kebab|mcdonald|burger king|kfc|wendy|subway|domino|popeyes|wing|wings|sandwich|wrap|ramen|pad thai)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11h16a2 2 0 0 1 0 4H4a2 2 0 0 1 0-4Z"/><path d="M5 11a7 7 0 0 1 14 0"/><path d="M5 15v2a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-2"/></svg>`,
  },
  {
    id: "meat",
    label: "Meat & Poultry",
    re: /\b(chickens?|turkeys?|beef|steaks?|sirloins?|ribeyes?|pork|lamb|veal|bison|ducks?|hams?|bacon|sausages?|meats?|poultry|briskets?|tenderloins?|wings?|thighs?|breasts?|ground)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15.4 15.63a7.875 6 135 1 1 6.23-6.23 4.5 3.43 135 0 0-6.23 6.23"/><path d="m8.29 12.71-2.6 2.6a2.5 2.5 0 1 0-1.65 4.65A2.5 2.5 0 1 0 8.7 18.3l2.59-2.59"/></svg>`,
  },
  {
    id: "seafood",
    label: "Fish & Seafood",
    re: /\b(salmon|tuna|cod|shrimps?|prawns?|fish(es)?|mackerel|sardines?|tilapia|trout|halibut|crabs?|lobsters?|oysters?|mussels?|squid|calamari|sushi|nigiri|seafood|anchov(y|ies))\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 12c.94-3.46 4.94-6 8.5-6 3.56 0 6.06 2.54 7 6-.94 3.47-3.44 6-7 6s-7.56-2.53-8.5-6Z"/><path d="M18 12v.5"/><path d="M16 17.93a9.77 9.77 0 0 1 0-11.86"/><path d="M7 10.67C7 8 5.58 5.97 2.73 5.5c-1 1.5-1 5 .23 6.5-1.24 1.5-1.24 5-.23 6.5C5.58 18.03 7 16 7 13.33"/></svg>`,
  },
  {
    id: "egg",
    label: "Eggs",
    re: /\b(eggs?|yolks?|omelettes?|omelets?|frittatas?)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22c4.5 0 7-3.5 7-8 0-5-3.5-12-7-12S5 9 5 14c0 4.5 2.5 8 7 8Z"/><circle cx="12" cy="14.5" r="2.5"/></svg>`,
  },
  {
    id: "dairy",
    label: "Dairy",
    re: /\b(milks?|yogurts?|yoghurts?|cheeses?|cheddar|mozzarella|parmesan|feta|cottage|skyr|kefir|butter|creams?|whey|casein|ghee|ricotta|brie)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2h8"/><path d="M9 2v2.789a4 4 0 0 1-.672 2.219l-.656.984A4 4 0 0 0 7 10.212V20a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-9.789a4 4 0 0 0-.672-2.219l-.656-.984A4 4 0 0 1 15 4.788V2"/><path d="M7 15a6.472 6.472 0 0 1 5 0 6.47 6.47 0 0 0 5 0"/></svg>`,
  },
  {
    id: "fruit",
    label: "Fruits",
    re: /\b(apples?|bananas?|berr(y|ies)|blueberr(y|ies)|strawberr(y|ies)|raspberr(y|ies)|blackberr(y|ies)|oranges?|mango(es)?|grapes?|peach(es)?|pears?|melons?|watermelons?|avocados?|dates?|lemons?|limes?|pineapples?|cherr(y|ies)|kiwis?|plums?|figs?|pomegranates?|apricots?|grapefruits?|fruits?)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20.94c1.5 0 2.75 1.06 4 1.06 3 0 6-8 6-12.22A4.91 4.91 0 0 0 17 5c-2.22 0-3.2 1.5-5 1.5S9.22 5 7 5a4.91 4.91 0 0 0-5 4.78C2 14 5 22 8 22c1.25 0 2.5-1.06 4-1.06Z"/><path d="M10 2c1 .5 2 2 2 5"/></svg>`,
  },
  {
    id: "vegetable",
    label: "Vegetables",
    re: /\b(potato(es)?|broccoli|spinach|carrots?|tomato(es)?|lettuce|cucumbers?|onions?|garlic|peppers?|zucchinis?|asparagus|cabbages?|mushrooms?|corn|cauliflower|kale|celery|salads?|vegetables?|veggies?|peas?|squash(es)?|pumpkins?|eggplants?|radish(es)?|beets?|artichokes?)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`,
  },
  {
    id: "grain",
    label: "Grains & Bread",
    re: /\b(rice|oats?|oatmeal|pastas?|breads?|wheat|flours?|quinoa|bagels?|tortillas?|cereals?|couscous|sourdough|noodles?|grains?|barley|pitas?|pancakes?|waffles?|toasts?|granola|buns?|rolls?|rye|buckwheat)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 22 16 8"/><path d="M3.47 12.53 5 11l1.53 1.53a3.5 3.5 0 0 1 0 4.94L5 19l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M7.47 8.53 9 7l1.53 1.53a3.5 3.5 0 0 1 0 4.94L9 15l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M11.47 4.53 13 3l1.53 1.53a3.5 3.5 0 0 1 0 4.94L13 11l-1.53-1.53a3.5 3.5 0 0 1 0-4.94Z"/><path d="M20 2h2v2a4 4 0 0 1-4 4h-2V6a4 4 0 0 1 4-4Z"/></svg>`,
  },
  {
    id: "nuts",
    label: "Nuts, Seeds & Legumes",
    re: /\b(lentils?|beans?|chickpeas?|tofu|edamame|peanuts?|almonds?|walnuts?|cashews?|pistachios?|hazelnuts?|pecans?|macadamias?|chia|flax(seed)?|seeds?|nuts?|soy|legumes?)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 22c4.4 0 8-3.6 8-8 0-4.4-3.6-9-8-12-4.4 3-8 7.6-8 12 0 4.4 3.6 8 8 8Z"/><path d="M12 2v20"/></svg>`,
  },
  {
    id: "oil",
    label: "Oils & Sauces",
    re: /\b(oils?|dressings?|sauces?|mayo|mayonnaise|ketchup|mustard|honey|syrups?|vinegars?|spices?|salt|jams?|preserves?|pesto|salsa|guacamole|harissa|sumac|seasonings?|condiments?|gravy)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.69l5.66 5.66a8 8 0 1 1-11.31 0z"/></svg>`,
  },
  {
    id: "beverage",
    label: "Beverages",
    re: /\b(coffees?|teas?|lattes?|espressos?|juices?|waters?|sodas?|colas?|drinks?|smoothies?|matcha|shakes?|beverages?|kombucha|ciders?)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 8h1a4 4 0 1 1 0 8h-1"/><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4Z"/><line x1="6" x2="6" y1="2" y2="4"/><line x1="10" x2="10" y1="2" y2="4"/><line x1="14" x2="14" y1="2" y2="4"/></svg>`,
  },
  {
    id: "snack",
    label: "Snacks & Sweets",
    re: /\b(chocolates?|cookies?|cakes?|bars?|chips?|crisps?|cand(y|ies)|ice cream|nutella|desserts?|biscuits?|crackers?|popcorn|snacks?|brownies?|donuts?|doughnuts?|wafers?|cocoa|pretzels?)\b/i,
    svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/></svg>`,
  },
];

const DEFAULT_FOOD_CATEGORY = {
  id: "general",
  label: "Food",
  svg: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h3Zm0 0v7"/></svg>`,
};

function getFoodCategoryIcon(food) {
  if (food?.group === "lebanese") return FOOD_CATEGORIES[0];
  if (food?.group === "fastfood") return FOOD_CATEGORIES[1];
  if (food?.group === "sauces") return FOOD_CATEGORIES.find((c) => c.id === "oil") || DEFAULT_FOOD_CATEGORY;
  const haystack = `${food?.name || ""} ${food?.brand || ""}`;
  for (const cat of FOOD_CATEGORIES) {
    if (cat.re.test(haystack)) return cat;
  }
  if (food?.group === "snacks") return FOOD_CATEGORIES.find((c) => c.id === "snack") || DEFAULT_FOOD_CATEGORY;
  return DEFAULT_FOOD_CATEGORY;
}

function getCategoryPhotoUrl(food) {
  const cat = getFoodCategoryIcon(food);
  return `${LOCAL_CATS_PREFIX}${cat.id}.webp`;
}

// --- Normalizers (Unified Food Schema) ---

function normalizeUsdaFood(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = cleanText(raw.description || raw.lowercaseDescription || "", 120);
  if (!name) return null;

  const nutrients = Array.isArray(raw.foodNutrients) ? raw.foodNutrients : [];
  const findNutrient = (ids, numbers) => {
    for (const id of ids) {
      const hit = nutrients.find(
        (n) => n && Number(n.nutrientId) === id && parseFiniteNonNeg(n.value ?? n.amount) !== null
      );
      if (hit) return parseFiniteNonNeg(hit.value ?? hit.amount);
    }
    for (const num of numbers) {
      const hit = nutrients.find(
        (n) =>
          n &&
          String(n.nutrientNumber ?? n.number) === num &&
          parseFiniteNonNeg(n.value ?? n.amount) !== null
      );
      if (hit) return parseFiniteNonNeg(hit.value ?? hit.amount);
    }
    return null;
  };

  const protein = toSafeNumber(findNutrient([1003], ["203"]), 1);
  const fat = toSafeNumber(findNutrient([1004], ["204"]), 1);
  const carbs = toSafeNumber(findNutrient([1005], ["205"]), 1);

  let kcalRaw = findNutrient([1008, 2047, 2048], ["208", "957", "958"]);
  if (kcalRaw === null) {
    const kjRaw = findNutrient([1062], ["268"]);
    if (kjRaw !== null) kcalRaw = kjRaw / 4.184;
  }
  let calories = toSafeNumber(kcalRaw, 0);
  if (calories === 0 && (protein > 0 || carbs > 0 || fat > 0)) {
    calories = Math.round(protein * 4 + carbs * 4 + fat * 9);
  }

  const fdcId = raw.fdcId != null ? String(raw.fdcId).replace(/[^a-zA-Z0-9_-]/g, "") : "";
  if (!fdcId) return null;

  return {
    id: `usda_${fdcId}`,
    name,
    brand: cleanText(raw.brandName || raw.brandOwner || "", 80) || null,
    calories,
    protein,
    carbs,
    fat,
    servingSize: "100g",
    imageUrl: null,
    source: "usda",
    barcode: cleanText(raw.gtinUpc || "", 32) || null,
  };
}

function normalizeOpenFoodFactsProduct(raw) {
  if (!raw || typeof raw !== "object") return null;
  const name = cleanText(raw.product_name_en || raw.product_name || "", 120);
  if (!name) return null;

  const nut = raw.nutriments && typeof raw.nutriments === "object" ? raw.nutriments : {};
  const protein = toSafeNumber(nut.proteins_100g ?? nut.proteins, 1);
  const carbs = toSafeNumber(nut.carbohydrates_100g ?? nut.carbohydrates, 1);
  const fat = toSafeNumber(nut.fat_100g ?? nut.fat, 1);

  let kcalRaw = parseFiniteNonNeg(nut["energy-kcal_100g"]);
  if (kcalRaw === null) kcalRaw = parseFiniteNonNeg(nut["energy-kcal"]);
  if (kcalRaw === null) {
    const kj = parseFiniteNonNeg(nut["energy-kj_100g"]);
    if (kj !== null) {
      kcalRaw = kj / 4.184;
    } else {
      const energy = parseFiniteNonNeg(nut.energy_100g);
      if (energy !== null) {
        kcalRaw = String(nut.energy_unit || "").toLowerCase() === "kcal" ? energy : energy / 4.184;
      }
    }
  }

  let calories = toSafeNumber(kcalRaw, 0);
  if (calories === 0 && (protein > 0 || carbs > 0 || fat > 0)) {
    calories = Math.round(protein * 4 + carbs * 4 + fat * 9);
  }

  const barcode = cleanText(String(raw.code || raw._id || ""), 32) || null;
  const fallbackSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 32);
  const idPart = barcode || fallbackSlug;
  if (!idPart) return null;

  const rawBrand = cleanText(Array.isArray(raw.brands) ? raw.brands.join(", ") : raw.brands || "", 80);
  const brand = rawBrand ? rawBrand.split(",")[0].trim().slice(0, 80) || null : null;

  return {
    id: `off_${idPart}`,
    name,
    brand,
    calories,
    protein,
    carbs,
    fat,
    servingSize: "100g",
    imageUrl: sanitizeImageUrl(raw.image_front_small_url),
    source: "openfoodfacts",
    barcode,
  };
}

function normalizeSavedFood(item) {
  if (!item || typeof item !== "object" || typeof item.name !== "string") return null;
  const name = cleanText(item.name, 120);
  if (!name) return null;
  const calories = toSafeNumber(item.calories ?? item.kcal, 0);
  const protein = toSafeNumber(item.protein, 1);
  const carbs = toSafeNumber(item.carbs, 1);
  const fat = toSafeNumber(item.fat, 1);
  const source =
    item.source === "usda" || item.source === "openfoodfacts"
      ? item.source
      : String(item.id || "").startsWith("usda_")
      ? "usda"
      : String(item.id || "").startsWith("off_")
      ? "openfoodfacts"
      : "custom";

  return {
    id: typeof item.id === "string" && item.id.trim() ? item.id.trim().slice(0, 64) : `custom_${name}`,
    name,
    brand: typeof item.brand === "string" && item.brand.trim() ? item.brand.trim().slice(0, 80) : null,
    calories,
    protein,
    carbs,
    fat,
    servingSize:
      typeof item.servingSize === "string" && item.servingSize.trim()
        ? item.servingSize.trim()
        : source === "usda" || source === "openfoodfacts"
        ? "100g"
        : "1 serving",
    imageUrl: sanitizeImageUrl(item.imageUrl),
    source,
    barcode: typeof item.barcode === "string" && item.barcode.trim() ? item.barcode.trim().slice(0, 32) : null,
    isSaved: true,
  };
}

// --- Local Bundled Food Catalogs (USDA + Curated 5,000 Open Food Facts) ---

let localUsdaCache = null;
let localUsdaPromise = null;
let localPackagedCache = null;
let localPackagedPromise = null;

function hydrateUsdaRow(row) {
  // [id, name, calories, protein, carbs, fat, group]
  if (!Array.isArray(row) || row.length < 6) return null;
  const group = row[6] || "whole";
  const item = {
    id: String(row[0]),
    name: String(row[1]),
    brand: null,
    calories: toSafeNumber(row[2], 0),
    protein: toSafeNumber(row[3], 1),
    carbs: toSafeNumber(row[4], 1),
    fat: toSafeNumber(row[5], 1),
    servingSize: "100g",
    imageUrl: null,
    source: "usda",
    barcode: null,
    group,
  };
  item.imageUrl = getCategoryPhotoUrl(item);
  item._search = item.name.toLowerCase();
  return item;
}

function hydratePackagedRow(row) {
  // [id, name, brand, calories, protein, carbs, fat, group, barcode]
  if (!Array.isArray(row) || row.length < 9) return null;
  const barcode = String(row[8] || "");
  const name = String(row[1] || "");
  const brand = row[2] ? String(row[2]) : null;
  const group = row[7] || "packaged";
  const item = {
    id: String(row[0]),
    name,
    brand,
    calories: toSafeNumber(row[3], 0),
    protein: toSafeNumber(row[4], 1),
    carbs: toSafeNumber(row[5], 1),
    fat: toSafeNumber(row[6], 1),
    servingSize: "100g",
    imageUrl: barcode ? `${LOCAL_THUMBS_PREFIX}${barcode}.webp` : null,
    source: "openfoodfacts",
    barcode: barcode || null,
    group,
  };
  item._search = `${name} ${brand || ""} ${barcode}`.toLowerCase();
  return item;
}

async function loadLocalUsdaFoods() {
  if (localUsdaCache) return localUsdaCache;
  if (!localUsdaPromise) {
    localUsdaPromise = fetch(LOCAL_USDA_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const rows = Array.isArray(data?.items) ? data.items : [];
        localUsdaCache = rows.map(hydrateUsdaRow).filter(Boolean);
        return localUsdaCache;
      })
      .catch(() => {
        localUsdaPromise = null;
        return [];
      });
  }
  return localUsdaPromise;
}

async function loadLocalPackagedFoods() {
  if (localPackagedCache) return localPackagedCache;
  if (!localPackagedPromise) {
    localPackagedPromise = fetch(LOCAL_PACKAGED_URL)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const rows = Array.isArray(data?.items) ? data.items : [];
        localPackagedCache = rows.map(hydratePackagedRow).filter(Boolean);
        return localPackagedCache;
      })
      .catch(() => {
        localPackagedPromise = null;
        return [];
      });
  }
  return localPackagedPromise;
}

async function loadAllLocalCatalogs() {
  const [usda, packaged] = await Promise.all([loadLocalUsdaFoods(), loadLocalPackagedFoods()]);
  return { usda, packaged };
}

function scoreLocalMatch(item, queryLower, tokens) {
  if (item.barcode && item.barcode === queryLower) return 1000;
  const nameLower = item.name.toLowerCase();
  const hay = item._search || nameLower;
  for (const tok of tokens) {
    if (!hay.includes(tok)) return 0;
  }
  let score = 10;
  if (nameLower === queryLower) score += 200;
  else if (nameLower.startsWith(queryLower)) score += 120;
  else if (nameLower.includes(queryLower)) score += 60;
  // Prefer concise, clean whole-food/product names when scores tie
  score += Math.max(0, 40 - Math.floor(nameLower.length / 3));
  return score;
}

function filterAndRankLocal(list, query, limit = 60) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return list.slice(0, limit);
  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = [];
  for (let i = 0; i < list.length; i++) {
    const item = list[i];
    const s = scoreLocalMatch(item, q, tokens);
    if (s > 0) scored.push({ item, s });
  }
  scored.sort((a, b) => b.s - a.s);
  return scored.slice(0, limit).map((x) => x.item);
}

async function searchLocalFoods(query, { sourceFilter = "all", group = null, limit = 60 } = {}) {
  const { usda, packaged } = await loadAllLocalCatalogs();
  const filterByGroup = (arr) => (group ? arr.filter((it) => it.group === group) : arr);

  const wantUsda = sourceFilter === "all" || sourceFilter === "usda";
  const wantOff = sourceFilter === "all" || sourceFilter === "openfoodfacts";

  const usdaMatches = wantUsda ? filterAndRankLocal(filterByGroup(usda), query, sourceFilter === "all" ? Math.ceil(limit / 2) : limit) : [];
  const offMatches = wantOff ? filterAndRankLocal(filterByGroup(packaged), query, sourceFilter === "all" ? Math.ceil(limit / 2) : limit) : [];

  // Show top USDA whole-food matches first, followed by Open Food Facts packaged matches
  return {
    items: [...usdaMatches, ...offMatches],
    usdaItems: usdaMatches,
    offItems: offMatches,
    totalLocalCount: usda.length + packaged.length,
  };
}

// --- Client-Side LocalStorage Cache (7-day TTL) + Cache API Photo Pre-caching ---

function readCacheStore() {
  if (typeof window === "undefined" || !window.localStorage) return {};
  try {
    const raw = window.localStorage.getItem(CACHE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
    const now = Date.now();
    const cleaned = {};
    for (const [k, entry] of Object.entries(parsed)) {
      if (
        entry &&
        typeof entry === "object" &&
        typeof entry.ts === "number" &&
        now - entry.ts < CACHE_TTL_MS &&
        Array.isArray(entry.items)
      ) {
        cleaned[k] = entry;
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

function writeCacheStore(store) {
  if (typeof window === "undefined" || !window.localStorage) return;
  try {
    const entries = Object.entries(store).sort((a, b) => (b[1]?.ts || 0) - (a[1]?.ts || 0));
    const trimmed = Object.fromEntries(entries.slice(0, MAX_CACHE_ENTRIES));
    window.localStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota or private-mode errors cleanly
  }
}

function makeCacheKey(provider, query) {
  return `${provider}:${String(query || "").trim().toLowerCase().replace(/\s+/g, " ")}`;
}

function getCachedSearch(provider, query) {
  const store = readCacheStore();
  const entry = store[makeCacheKey(provider, query)];
  if (!entry || Date.now() - entry.ts >= CACHE_TTL_MS) return null;
  return entry.items;
}

function setCachedSearch(provider, query, items) {
  if (!Array.isArray(items)) return;
  const store = readCacheStore();
  store[makeCacheKey(provider, query)] = { ts: Date.now(), items };
  writeCacheStore(store);
}

/**
 * Proactively pin a live Open Food Facts product image into Cache Storage
 * so logged/viewed foods keep their photo even when completely offline.
 */
function cacheFoodPhotoOffline(imageUrl) {
  if (
    typeof window === "undefined" ||
    !("caches" in window) ||
    typeof imageUrl !== "string" ||
    !ALLOWED_OFF_IMAGE_HOST_RE.test(imageUrl)
  ) {
    return;
  }
  window.caches
    .open(FOOD_MEDIA_CACHE_NAME)
    .then((cache) =>
      cache.match(imageUrl).then((hit) => {
        if (hit) return;
        return fetch(imageUrl, { mode: "no-cors" })
          .then((res) => {
            if (res) return cache.put(imageUrl, res);
          })
          .catch(() => {});
      })
    )
    .catch(() => {});
}

// --- Live Open Food Facts Network Fallback (for products & barcodes not in local pack) ---

async function fetchJsonWithTimeout(url, options = {}, externalSignal = null) {
  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) throw new DOMException("Aborted", "AbortError");
    externalSignal.addEventListener("abort", onExternalAbort, { once: true });
  }
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (res.status === 429 || res.status === 503) {
      const err = new Error("Service temporarily busy");
      err.code = "RATE_LIMIT";
      err.status = res.status;
      throw err;
    }
    if (res.status === 404) {
      const err = new Error("Not found");
      err.code = "NOT_FOUND";
      err.status = 404;
      throw err;
    }
    if (!res.ok) {
      const err = new Error(`Request failed (${res.status})`);
      err.code = "HTTP_ERROR";
      err.status = res.status;
      throw err;
    }
    const ct = String(res.headers.get("content-type") || "").toLowerCase();
    if (ct && !ct.includes("json")) {
      const err = new Error("Unexpected response format");
      err.code = "BAD_RESPONSE";
      throw err;
    }
    return await res.json();
  } catch (err) {
    if (err && err.name === "AbortError") {
      if (externalSignal && externalSignal.aborted) throw err;
      const timeoutErr = new Error("Request timed out");
      timeoutErr.code = "TIMEOUT";
      throw timeoutErr;
    }
    if (err && err.code) throw err;
    const netErr = new Error("Network unavailable");
    netErr.code = typeof navigator !== "undefined" && navigator.onLine === false ? "OFFLINE" : "NETWORK";
    throw netErr;
  } finally {
    clearTimeout(timer);
    if (externalSignal) externalSignal.removeEventListener("abort", onExternalAbort);
  }
}

async function lookupOpenFoodFactsBarcode(barcode, { signal = null } = {}) {
  const cleanCode = String(barcode || "").trim();
  const cached = getCachedSearch("barcode", cleanCode);
  if (cached) return { items: cached, fromCache: true };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const err = new Error("Offline");
    err.code = "OFFLINE";
    throw err;
  }

  const url = `${OFF_BARCODE_BASE_URL}/${encodeURIComponent(cleanCode)}.json?fields=${encodeURIComponent(OFF_FIELDS)}`;
  try {
    const data = await fetchJsonWithTimeout(
      url,
      { method: "GET", headers: { Accept: "application/json", "User-Agent": OFF_USER_AGENT } },
      signal
    );
    const items = [];
    if (data && data.status === 1 && data.product) {
      const normalized = normalizeOpenFoodFactsProduct({ ...data.product, code: data.code || cleanCode });
      if (normalized) items.push(normalized);
    }
    setCachedSearch("barcode", cleanCode, items);
    return { items, fromCache: false };
  } catch (err) {
    if (err && err.code === "NOT_FOUND") {
      setCachedSearch("barcode", cleanCode, []);
      return { items: [], fromCache: false };
    }
    throw err;
  }
}

async function searchOpenFoodFactsLive(query, { signal = null } = {}) {
  const cleanQuery = String(query || "").trim();
  if (isBarcodeQuery(cleanQuery)) {
    return lookupOpenFoodFactsBarcode(cleanQuery, { signal });
  }

  const cached = getCachedSearch("openfoodfacts", cleanQuery);
  if (cached) return { items: cached, fromCache: true };

  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    const err = new Error("Offline");
    err.code = "OFFLINE";
    throw err;
  }

  const params = new URLSearchParams({
    search_terms: cleanQuery,
    search_simple: "1",
    action: "process",
    json: "1",
    page_size: String(OFF_PAGE_SIZE),
    fields: OFF_FIELDS,
  });

  const data = await fetchJsonWithTimeout(
    `${OFF_SEARCH_URL}?${params.toString()}`,
    { method: "GET", headers: { Accept: "application/json", "User-Agent": OFF_USER_AGENT } },
    signal
  );

  const rawProducts = Array.isArray(data?.products) ? data.products : [];
  const seen = new Set();
  const normalized = [];
  for (const raw of rawProducts) {
    const item = normalizeOpenFoodFactsProduct(raw);
    if (!item || seen.has(item.id)) continue;
    seen.add(item.id);
    normalized.push(item);
  }

  setCachedSearch("openfoodfacts", cleanQuery, normalized);
  return { items: normalized, fromCache: false };
}

/**
 * Combined search:
 * 1. Instant local search across bundled USDA (~8,200) + local Open Food Facts (~5,000)
 * 2. Live Open Food Facts fallback for packaged foods / barcodes not already satisfied locally
 */
async function searchFoodsLive(query, { filter = "all", group = null, signal = null, includeLiveOff = true } = {}) {
  const cleanQuery = String(query || "").trim();
  if (!cleanQuery) {
    return { items: [], usdaItems: [], offItems: [], errors: [], fromCache: false, fromLocal: true, isBarcode: false };
  }

  const barcodeMode = isBarcodeQuery(cleanQuery);
  const localRes = await searchLocalFoods(cleanQuery, {
    sourceFilter: barcodeMode && filter === "all" ? "openfoodfacts" : filter,
    group,
    limit: 48,
  });

  const errors = [];
  let liveOffItems = [];
  let liveFromCache = false;

  const shouldQueryLiveOff =
    includeLiveOff &&
    filter !== "usda" &&
    (barcodeMode ? localRes.offItems.length === 0 : localRes.offItems.length < 12);

  if (shouldQueryLiveOff) {
    try {
      const liveRes = await searchOpenFoodFactsLive(cleanQuery, { signal });
      liveOffItems = liveRes.items;
      liveFromCache = liveRes.fromCache;
    } catch (err) {
      if (err && err.name === "AbortError" && signal && signal.aborted) throw err;
      errors.push({
        source: "openfoodfacts",
        code: err?.code || "NETWORK",
        message: err?.message || "Open Food Facts error",
      });
    }
  }

  // Deduplicate preserving order: USDA whole foods first, then local packaged, then live Open Food Facts
  const seenIds = new Set();
  const seenBarcodes = new Set();
  const merged = [];
  const push = (item) => {
    if (!item || seenIds.has(item.id)) return;
    if (item.barcode && seenBarcodes.has(item.barcode)) return;
    seenIds.add(item.id);
    if (item.barcode) seenBarcodes.add(item.barcode);
    merged.push(item);
  };

  localRes.usdaItems.forEach(push);
  localRes.offItems.forEach(push);
  liveOffItems.forEach(push);

  return {
    items: merged,
    usdaItems: localRes.usdaItems,
    offItems: [...localRes.offItems, ...liveOffItems],
    errors,
    fromCache: liveFromCache && liveOffItems.length > 0,
    fromLocal: localRes.items.length > 0,
    isBarcode: barcodeMode,
  };
}

export {
  OFF_USER_AGENT,
  CACHE_STORAGE_KEY,
  CACHE_TTL_MS,
  FOOD_MEDIA_CACHE_NAME,
  isBarcodeQuery,
  normalizeUsdaFood,
  normalizeOpenFoodFactsProduct,
  normalizeSavedFood,
  loadLocalUsdaFoods,
  loadLocalPackagedFoods,
  loadAllLocalCatalogs,
  searchLocalFoods,
  getCachedSearch,
  setCachedSearch,
  cacheFoodPhotoOffline,
  lookupOpenFoodFactsBarcode,
  searchOpenFoodFactsLive,
  searchFoodsLive,
  getFoodCategoryIcon,
  getCategoryPhotoUrl,
};
