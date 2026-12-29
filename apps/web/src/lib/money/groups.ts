/**
 * What money goes on: a few big groups, each with smaller ones inside, and the words and shops that
 * point to them. Everything here is plain data, so sorting a spending costs nothing and works offline.
 */

export interface MoneyGroup {
  name: string;
  subs: readonly string[];
}

export const GROUPS: readonly MoneyGroup[] = [
  { name: "Food and drinks", subs: ["Eating out", "Groceries", "Tea and snacks"] },
  { name: "Travel", subs: ["Petrol", "Cab and auto", "Bus, train and flight", "Parking and tolls"] },
  { name: "Home and bills", subs: ["Rent", "Electricity", "Water", "Gas", "Phone and internet", "Repairs", "House help"] },
  { name: "Shopping", subs: ["Clothes", "Electronics", "For the house"] },
  { name: "Health", subs: ["Medicine", "Doctor", "Gym"] },
  { name: "Study", subs: ["Fees", "Books and stationery", "Printing"] },
  { name: "Fun", subs: ["Films and shows", "Subscriptions", "Games", "Going out"] },
  { name: "Money matters", subs: ["Loan and EMI", "Insurance", "Tax", "Bank charges"] },
  { name: "People", subs: ["Gifts", "Family", "Giving"] },
  { name: "Other", subs: [] },
];
export const INCOME: readonly string[] = ["Salary", "Pocket money", "Freelance", "Sales", "Refund", "Interest", "Other"];

export interface Place {
  category: string;
  sub: string;
}

/** Categories the older Expenses tool wrote, shown under today's groups. The file keeps its own words. */
const OLD: Record<string, Place> = {
  food: { category: "Food and drinks", sub: "" },
  groceries: { category: "Food and drinks", sub: "Groceries" },
  bills: { category: "Home and bills", sub: "" },
  rent: { category: "Home and bills", sub: "Rent" },
};
export function placeOf(category: string, sub: string): Place {
  return OLD[category.trim().toLowerCase()] ?? { category: category.trim() || "Other", sub: sub.trim() };
}

/** Words that say what it was for. English, and Hindi as people type and say it. Longer ones are looked for first. */
const WORDS: Record<string, string> = {
  "Food and drinks>Eating out":
    "burger pizza biryani dosa idli thali lunch dinner breakfast brunch restaurant hotel food meal dhaba cafe momos noodles sandwich roll shawarma kebab paratha paneer chicken fries buffet canteen mess tiffin khana khane खाना बर्गर पिज़्ज़ा पिज्जा बिरयानी डोसा थाली लंच डिनर नाश्ता रेस्टोरेंट ढाबा",
  "Food and drinks>Groceries":
    "groceries grocery vegetables vegetable fruits fruit milk bread eggs rice atta flour dal oil sugar sabzi sabji doodh ration kirana supermarket mart paneer packet onions potatoes tomatoes सब्जी सब्ज़ी दूध राशन किराना फल आटा चावल दाल",
  "Food and drinks>Tea and snacks": "tea chai coffee snacks snack samosa vada pakora biscuit biscuits chips juice cold drink coke pepsi lassi ice cream icecream chocolate sweets mithai cake pani puri golgappa चाय कॉफी कॉफ़ी समोसा नमकीन मिठाई जूस",
  "Travel>Petrol": "petrol diesel fuel cng charging पेट्रोल डीज़ल डीजल",
  "Travel>Cab and auto": "cab taxi auto rickshaw riksha erickshaw bike ride ऑटो टैक्सी रिक्शा",
  "Travel>Bus, train and flight": "bus train metro flight ticket tickets railway travel बस ट्रेन मेट्रो टिकट",
  "Travel>Parking and tolls": "parking toll fastag पार्किंग टोल",
  "Home and bills>Rent": "rent kiraya room rent pg hostel किराया",
  "Home and bills>Electricity": "electricity power bill light bill bijli बिजली",
  "Home and bills>Water": "water bill water can water tanker पानी",
  "Home and bills>Gas": "gas cylinder lpg गैस सिलेंडर",
  "Home and bills>Phone and internet": "recharge mobile bill phone bill wifi broadband internet data pack dth रिचार्ज वाईफाई",
  "Home and bills>Repairs": "repair plumber electrician carpenter servicing service mistri मरम्मत",
  "Home and bills>House help": "maid cook cleaner driver bai laundry dhobi ironing कामवाली धोबी",
  "Shopping>Clothes": "clothes shirt tshirt t-shirt jeans shoes chappal sandals dress saree kurta jacket sweater kapde कपड़े जूते शर्ट",
  "Shopping>Electronics": "phone laptop charger earphones headphones cable mouse keyboard fan bulb battery मोबाइल चार्जर",
  "Shopping>For the house": "furniture utensils bedsheet curtain bucket cleaning detergent soap shampoo toiletries साबुन बर्तन",
  "Health>Medicine": "medicine medicines medical medicals pharmacy chemist tablets tablet syrup paracetamol dawai दवा दवाई",
  "Health>Doctor": "doctor hospital clinic dentist checkup lab test xray x-ray scan डॉक्टर अस्पताल",
  "Health>Gym": "gym yoga protein fitness जिम",
  "Study>Fees": "fees fee tuition coaching exam form school college course फीस फ़ीस ट्यूशन कोचिंग",
  "Study>Books and stationery": "book books notebook pen pens pencil stationery किताब कॉपी पेन",
  "Study>Printing": "print printing printout xerox photocopy फोटोकॉपी",
  "Fun>Films and shows": "movie movies film cinema show concert फिल्म मूवी",
  "Fun>Subscriptions": "subscription membership premium",
  "Fun>Games": "game games gaming cricket turf bowling",
  "Fun>Going out": "party trip picnic outing club bar beer पार्टी",
  "Money matters>Loan and EMI": "emi loan instalment installment लोन किस्त",
  "Money matters>Insurance": "insurance policy lic बीमा",
  "Money matters>Tax": "tax gst challan टैक्स",
  "Money matters>Bank charges": "bank charges annual charge penalty late fee",
  "People>Gifts": "gift gifts birthday wedding shagun तोहफा गिफ्ट",
  "People>Family": "mom dad mummy papa brother sister family ghar मम्मी पापा घर",
  "People>Giving": "donation charity temple mandir church gurudwara दान मंदिर",
};
const PHRASES = ["cold drink", "ice cream", "pani puri", "room rent", "power bill", "light bill", "water bill", "water can", "water tanker", "mobile bill", "phone bill", "data pack", "lab test", "exam form", "bank charges", "annual charge", "late fee"];

/** Shops, apps and companies, each with where its money usually goes. The key is how it's written in messages and bills. */
const SHOPS: [name: string, words: string, place: string][] = [
  ["McDonald's", "mcdonald mcdonalds mcdonald's mcd", "Food and drinks>Eating out"],
  ["KFC", "kfc", "Food and drinks>Eating out"],
  ["Domino's", "dominos domino's domino", "Food and drinks>Eating out"],
  ["Burger King", "burgerking burger-king", "Food and drinks>Eating out"],
  ["Pizza Hut", "pizzahut", "Food and drinks>Eating out"],
  ["Subway", "subway", "Food and drinks>Eating out"],
  ["Haldiram's", "haldiram haldirams haldiram's", "Food and drinks>Eating out"],
  ["Swiggy", "swiggy", "Food and drinks>Eating out"],
  ["Zomato", "zomato", "Food and drinks>Eating out"],
  ["Starbucks", "starbucks", "Food and drinks>Tea and snacks"],
  ["Chaayos", "chaayos", "Food and drinks>Tea and snacks"],
  ["Cafe Coffee Day", "ccd cafecoffeeday", "Food and drinks>Tea and snacks"],
  ["Blinkit", "blinkit grofers", "Food and drinks>Groceries"],
  ["Zepto", "zepto zeptonow", "Food and drinks>Groceries"],
  ["Instamart", "instamart", "Food and drinks>Groceries"],
  ["BigBasket", "bigbasket bbnow", "Food and drinks>Groceries"],
  ["DMart", "dmart d-mart", "Food and drinks>Groceries"],
  ["Reliance Smart", "reliancesmart reliancefresh", "Food and drinks>Groceries"],
  ["Uber", "uber", "Travel>Cab and auto"],
  ["Ola", "ola olacabs", "Travel>Cab and auto"],
  ["Rapido", "rapido", "Travel>Cab and auto"],
  ["IRCTC", "irctc", "Travel>Bus, train and flight"],
  ["redBus", "redbus", "Travel>Bus, train and flight"],
  ["IndiGo", "indigo goindigo", "Travel>Bus, train and flight"],
  ["MakeMyTrip", "makemytrip mmt", "Travel>Bus, train and flight"],
  ["Indian Oil", "indianoil iocl", "Travel>Petrol"],
  ["HP Petrol", "hpcl", "Travel>Petrol"],
  ["Bharat Petroleum", "bpcl", "Travel>Petrol"],
  ["Amazon", "amazon amzn", "Shopping>"],
  ["Flipkart", "flipkart", "Shopping>"],
  ["Meesho", "meesho", "Shopping>"],
  ["Myntra", "myntra", "Shopping>Clothes"],
  ["Ajio", "ajio", "Shopping>Clothes"],
  ["Zudio", "zudio", "Shopping>Clothes"],
  ["Croma", "croma", "Shopping>Electronics"],
  ["Jio", "jio jiofiber", "Home and bills>Phone and internet"],
  ["Airtel", "airtel", "Home and bills>Phone and internet"],
  ["Vi", "vodafone", "Home and bills>Phone and internet"],
  ["BSNL", "bsnl", "Home and bills>Phone and internet"],
  ["Apollo Pharmacy", "apollo apollopharmacy", "Health>Medicine"],
  ["PharmEasy", "pharmeasy", "Health>Medicine"],
  ["Tata 1mg", "1mg", "Health>Medicine"],
  ["Netflix", "netflix", "Fun>Subscriptions"],
  ["Spotify", "spotify", "Fun>Subscriptions"],
  ["YouTube", "youtube", "Fun>Subscriptions"],
  ["JioHotstar", "hotstar jiohotstar", "Fun>Subscriptions"],
  ["BookMyShow", "bookmyshow", "Fun>Films and shows"],
  ["PVR", "pvr inox pvrinox", "Fun>Films and shows"],
  ["LIC", "lic", "Money matters>Insurance"],
];

const place = (key: string): Place => {
  const [category = "Other", sub = ""] = key.split(">");
  return { category, sub };
};
const byWord = new Map<string, Place>();
for (const [key, words] of Object.entries(WORDS)) {
  let rest = ` ${words} `;
  for (const p of PHRASES)
    if (rest.includes(` ${p} `)) {
      byWord.set(p, place(key));
      rest = rest.replace(` ${p} `, " ");
    }
  for (const w of rest.trim().split(/\s+/)) if (!byWord.has(w)) byWord.set(w, place(key));
}
const byShop = new Map<string, { name: string; place: Place }>();
for (const [name, words, key] of SHOPS) for (const w of words.split(" ")) byShop.set(w, { name, place: place(key) });

const SPLIT = /[^\p{L}\p{M}\p{N}'-]+/u;
export const wordsOf = (text: string) => text.toLowerCase().split(SPLIT).filter(Boolean);

/** Known shops, wherever their name stands: "mcdonalds.42@ybl" and "at McDonald's" alike. */
export function shopIn(text: string): { name: string; place: Place } | null {
  const words = wordsOf(text);
  for (const w of words) {
    const hit = byShop.get(w) ?? byShop.get(w.replace(/'s$/, ""));
    if (hit) return hit;
  }
  for (let i = 0; i + 1 < words.length; i++) {
    const hit = byShop.get(words[i]! + words[i + 1]!);
    if (hit) return hit;
  }
  return null;
}

/** Where a few words say the money went. */
export function groupIn(text: string): Place | null {
  const words = wordsOf(text);
  for (let i = 0; i + 1 < words.length; i++) {
    const hit = byWord.get(`${words[i]} ${words[i + 1]}`);
    if (hit) return hit;
  }
  // The last word that means something wins: "coffee at the cinema" is said less often than "auto to college".
  for (const w of words) {
    const hit = byWord.get(w) ?? (w.length > 4 ? (byWord.get(w.replace(/s$/, "")) ?? byWord.get(w.replace(/es$/, ""))) : undefined);
    if (hit) return hit;
  }
  return null;
}

/** What a person taught Crate by moving an entry: a word or shop, and where it goes now. */
export type Taught = Record<string, Place>;
/** The part of an entry that a lesson is remembered by. */
export const lessonKey = (e: { shop: string; note: string }) => (e.shop || wordsOf(e.note).filter((w) => !/^\d/.test(w)).slice(0, 3).join(" ")).toLowerCase().trim();

export function sortInto(text: string, shop: string, taught: Taught = {}): Place {
  const known = taught[lessonKey({ shop, note: text })];
  if (known) return known;
  const words = new Set(wordsOf(`${text} ${shop}`));
  for (const [key, p] of Object.entries(taught)) if (key && !key.includes(" ") && words.has(key)) return p;
  // What it was says more than where: "groceries from Amazon".
  return groupIn(text) ?? shopIn(`${shop} ${text}`)?.place ?? { category: "Other", sub: "" };
}
