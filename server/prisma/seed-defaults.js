import "dotenv/config";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

const DEFAULT_RESOURCES = [
  { name: "Snooker 1", gameType: "SNOOKER", displayOrder: 1 },
  { name: "Snooker 2", gameType: "SNOOKER", displayOrder: 2 },
  { name: "Snooker 3", gameType: "SNOOKER", displayOrder: 3 },
  { name: "Pool 1", gameType: "POOL", displayOrder: 4 },
  { name: "Pool 2", gameType: "POOL", displayOrder: 5 },
  { name: "Pool 3", gameType: "POOL", displayOrder: 6 },
  { name: "PS5 Station 1", gameType: "PLAYSTATION", displayOrder: 7 },
  { name: "PS5 Station 2", gameType: "PLAYSTATION", displayOrder: 8 },
];

const DEFAULT_PACKAGES = [
  {
    code: "SNOOKER_60",
    gameType: "SNOOKER",
    name: "Snooker 60 min",
    durationMinutes: 60,
    maxPlayers: 4,
    basePrice: 300,
    displayOrder: 1,
  },
  {
    code: "SNOOKER_30",
    gameType: "SNOOKER",
    name: "Snooker 30 min",
    durationMinutes: 30,
    maxPlayers: 4,
    basePrice: 150,
    displayOrder: 2,
  },
  {
    code: "SNOOKER_SINGLES_20",
    gameType: "SNOOKER",
    name: "Singles (20 min)",
    durationMinutes: 20,
    maxPlayers: 2,
    basePrice: 100,
    displayOrder: 3,
  },
  {
    code: "SNOOKER_TRACE_30",
    gameType: "SNOOKER",
    name: "Trace (30 min)",
    durationMinutes: 30,
    maxPlayers: 3,
    basePrice: 150,
    displayOrder: 4,
  },
  {
    code: "SNOOKER_DOUBLES_30",
    gameType: "SNOOKER",
    name: "Doubles (30 min)",
    durationMinutes: 30,
    maxPlayers: 4,
    basePrice: 150,
    displayOrder: 5,
  },
  {
    code: "SNOOKER_RD_60",
    gameType: "SNOOKER",
    name: "RD (60 min)",
    durationMinutes: 60,
    maxPlayers: 4,
    basePrice: 300,
    extraPlayerCharge: 50,
    extraPlayerApplies: true,
    displayOrder: 6,
  },
  {
    code: "SNOOKER_RD_30",
    gameType: "SNOOKER",
    name: "RD (30 min)",
    durationMinutes: 30,
    maxPlayers: 4,
    basePrice: 150,
    extraPlayerCharge: 50,
    extraPlayerApplies: true,
    displayOrder: 7,
  },
  {
    code: "SNOOKER_SHUFFLE",
    gameType: "SNOOKER",
    name: "Shuffle (Per Frame / 15 min)",
    durationMinutes: 15,
    maxPlayers: null,
    basePrice: 100,
    isFrameBased: true,
    displayOrder: 8,
  },
  {
    code: "POOL_60",
    gameType: "POOL",
    name: "Pool 60 min",
    durationMinutes: 60,
    maxPlayers: null,
    basePrice: 250,
    displayOrder: 9,
  },
  {
    code: "POOL_30",
    gameType: "POOL",
    name: "Pool 30 min",
    durationMinutes: 30,
    maxPlayers: null,
    basePrice: 150,
    displayOrder: 10,
  },
  {
    code: "PS_SINGLE_30",
    gameType: "PLAYSTATION",
    name: "Single Controller · 30 min",
    durationMinutes: 30,
    controllerCount: 1,
    basePrice: 100,
    displayOrder: 11,
  },
  {
    code: "PS_SINGLE_60",
    gameType: "PLAYSTATION",
    name: "Single Controller · 60 min",
    durationMinutes: 60,
    controllerCount: 1,
    basePrice: 150,
    displayOrder: 12,
  },
  {
    code: "PS_DOUBLE_30",
    gameType: "PLAYSTATION",
    name: "Double Controller · 30 min",
    durationMinutes: 30,
    controllerCount: 2,
    basePrice: 150,
    displayOrder: 13,
  },
  {
    code: "PS_DOUBLE_60",
    gameType: "PLAYSTATION",
    name: "Double Controller · 60 min",
    durationMinutes: 60,
    controllerCount: 2,
    basePrice: 200,
    displayOrder: 14,
  },
];

const MENU_SECTIONS = [
  { name: "Chinese", type: "FOOD", displayOrder: 1 },
  { name: "Shakes", type: "BEVERAGE", displayOrder: 2 },
  { name: "Chiller/Mocktail", type: "BEVERAGE", displayOrder: 3 },
  { name: "Burger", type: "FOOD", displayOrder: 4 },
  { name: "Pizza", type: "FOOD", displayOrder: 5 },
  { name: "Pasta", type: "FOOD", displayOrder: 6 },
  { name: "Salad", type: "FOOD", displayOrder: 7 },
  { name: "Momo's", type: "SNACK", displayOrder: 8 },
  { name: "Dessert's", type: "SNACK", displayOrder: 9 },
  { name: "Small Bites", type: "SNACK", displayOrder: 10 },
  { name: "Fries", type: "SNACK", displayOrder: 11 },
  { name: "Sandwich", type: "FOOD", displayOrder: 12 },
  { name: "Maggi", type: "FOOD", displayOrder: 13 },
  { name: "Coffee", type: "BEVERAGE", displayOrder: 14 },
  { name: "Tea", type: "BEVERAGE", displayOrder: 15 },
  { name: "Beverage", type: "BEVERAGE", displayOrder: 16 },
];

const DEFAULT_EXPENSE_CATEGORIES = [
  "Kitchen Supplies",
  "Cigarette Stock",
  "Snooker & Cue Supplies",
  "PlayStation Games & Accessories",
  "Beverages & Cold Drinks",
  "Rent",
  "Electricity",
  "Internet & Wi-Fi",
  "Maintenance",
  "Cleaning",
  "Staff Expenses",
  "Marketing & Promotion",
  "Miscellaneous",
];

const MENU_ITEMS = [
  // Chinese
  {
    sku: "CHI-01",
    section: "Chinese",
    name: "Veg Hakka Noodles",
    price: 210,
    isVeg: true,
  },
  {
    sku: "CHI-02",
    section: "Chinese",
    name: "Veg Fried Rice",
    price: 200,
    isVeg: true,
  },
  {
    sku: "CHI-03",
    section: "Chinese",
    name: "Chicken Chilly",
    price: 260,
    isVeg: false,
  },
  {
    sku: "CHI-04",
    section: "Chinese",
    name: "Chicken Hakka Noodles",
    price: 260,
    isVeg: false,
  },
  {
    sku: "CHI-05",
    section: "Chinese",
    name: "Chicken Shezwan Noodles",
    price: 260,
    isVeg: false,
  },
  {
    sku: "CHI-06",
    section: "Chinese",
    name: "Chicken Fried Rice",
    price: 250,
    isVeg: false,
  },
  // Shakes
  {
    sku: "SHK-01",
    section: "Shakes",
    name: "Chocolate Shake",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SHK-02",
    section: "Shakes",
    name: "Kitkat Shake",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SHK-03",
    section: "Shakes",
    name: "Oreo Shake",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SHK-04",
    section: "Shakes",
    name: "Hazelnut Shake",
    price: 160,
    isVeg: true,
  },
  {
    sku: "SHK-05",
    section: "Shakes",
    name: "Strawberry Shake",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SHK-06",
    section: "Shakes",
    name: "Blueberry Shake",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SHK-07",
    section: "Shakes",
    name: "Mango Shake",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SHK-08",
    section: "Shakes",
    name: "Vanilla Shake",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SHK-09",
    section: "Shakes",
    name: "Butter Scotch Shake",
    price: 140,
    isVeg: true,
  },
  // Chiller / Mocktail
  {
    sku: "CHL-01",
    section: "Chiller/Mocktail",
    name: "Blueheaven Mocktail",
    price: 150,
    isVeg: true,
  },
  {
    sku: "CHL-02",
    section: "Chiller/Mocktail",
    name: "Virgin Mojito",
    price: 120,
    isVeg: true,
  },
  {
    sku: "CHL-03",
    section: "Chiller/Mocktail",
    name: "Blueberry Mocktail",
    price: 180,
    isVeg: true,
  },
  {
    sku: "CHL-04",
    section: "Chiller/Mocktail",
    name: "Pinacolada Mocktail",
    price: 180,
    isVeg: true,
  },
  {
    sku: "CHL-05",
    section: "Chiller/Mocktail",
    name: "Watermelon Mocktail",
    price: 180,
    isVeg: true,
  },
  {
    sku: "CHL-06",
    section: "Chiller/Mocktail",
    name: "Kiwicrush Mocktail",
    price: 150,
    isVeg: true,
  },
  {
    sku: "CHL-07",
    section: "Chiller/Mocktail",
    name: "Basil Seeds Mocktail",
    price: 150,
    isVeg: true,
  },
  {
    sku: "CHL-08",
    section: "Chiller/Mocktail",
    name: "Strawberry Mocktail",
    price: 150,
    isVeg: true,
  },
  // Burger
  {
    sku: "BUR-01",
    section: "Burger",
    name: "Classic Burger",
    price: 120,
    isVeg: true,
  },
  {
    sku: "BUR-02",
    section: "Burger",
    name: "Spinach And Corn Burger",
    price: 150,
    isVeg: true,
  },
  {
    sku: "BUR-03",
    section: "Burger",
    name: "Paneer Burger",
    price: 175,
    isVeg: true,
  },
  {
    sku: "BUR-04",
    section: "Burger",
    name: "Egg Burger",
    price: 130,
    isVeg: false,
  },
  {
    sku: "BUR-05",
    section: "Burger",
    name: "Classic Chicken Burger",
    price: 160,
    isVeg: false,
  },
  {
    sku: "BUR-06",
    section: "Burger",
    name: "Chicken Peri Peri Burger",
    price: 190,
    isVeg: false,
  },
  {
    sku: "BUR-07",
    section: "Burger",
    name: "Chicken BBQ Burger",
    price: 190,
    isVeg: false,
  },
  {
    sku: "BUR-08",
    section: "Burger",
    name: "Chicken Tandoori Burger",
    price: 180,
    isVeg: false,
  },
  // Pizza
  {
    sku: "PIZ-01",
    section: "Pizza",
    name: "Classic Margarita",
    price: 180,
    isVeg: true,
  },
  {
    sku: "PIZ-02",
    section: "Pizza",
    name: "Cheese Corn Pizza",
    price: 210,
    isVeg: true,
  },
  {
    sku: "PIZ-03",
    section: "Pizza",
    name: "Veg Peri Peri Pizza",
    price: 220,
    isVeg: true,
  },
  {
    sku: "PIZ-04",
    section: "Pizza",
    name: "Veg Supreme",
    price: 240,
    isVeg: true,
  },
  {
    sku: "PIZ-05",
    section: "Pizza",
    name: "Classic Paneer Capsicum & Onion",
    price: 220,
    isVeg: true,
  },
  {
    sku: "PIZ-06",
    section: "Pizza",
    name: "Tandoori Paneer Pizza",
    price: 230,
    isVeg: true,
  },
  {
    sku: "PIZ-07",
    section: "Pizza",
    name: "Cafe 147 Veg Special Pizza",
    price: 180,
    isVeg: true,
  },
  {
    sku: "PIZ-08",
    section: "Pizza",
    name: "Chicken Tikka Pizza",
    price: 250,
    isVeg: false,
  },
  {
    sku: "PIZ-09",
    section: "Pizza",
    name: "Cheese Chicken Pizza",
    price: 240,
    isVeg: false,
  },
  {
    sku: "PIZ-10",
    section: "Pizza",
    name: "Chicken Shezwan Pizza",
    price: 250,
    isVeg: false,
  },
  {
    sku: "PIZ-11",
    section: "Pizza",
    name: "Chicken Roasted Pizza",
    price: 260,
    isVeg: false,
  },
  {
    sku: "PIZ-12",
    section: "Pizza",
    name: "Chicken Peri Peri Pizza",
    price: 240,
    isVeg: false,
  },
  {
    sku: "PIZ-13",
    section: "Pizza",
    name: "Chicken Tandoori Pizza",
    price: 250,
    isVeg: false,
  },
  {
    sku: "PIZ-14",
    section: "Pizza",
    name: "Cafe 147 BBQ Pizza",
    price: 260,
    isVeg: false,
  },
  // Pasta
  {
    sku: "PAS-01",
    section: "Pasta",
    name: "Pink Penne Pasta",
    price: 230,
    isVeg: true,
  },
  {
    sku: "PAS-02",
    section: "Pasta",
    name: "White Penne Pasta",
    price: 230,
    isVeg: true,
  },
  {
    sku: "PAS-03",
    section: "Pasta",
    name: "Alfredo Penne Pasta",
    price: 230,
    isVeg: true,
  },
  {
    sku: "PAS-04",
    section: "Pasta",
    name: "Creamy Mushroom Pasta",
    price: 250,
    isVeg: true,
  },
  {
    sku: "PAS-05",
    section: "Pasta",
    name: "Pink Spaghetti Pasta",
    price: 230,
    isVeg: true,
  },
  {
    sku: "PAS-06",
    section: "Pasta",
    name: "White Spaghetti Pasta",
    price: 230,
    isVeg: true,
  },
  {
    sku: "PAS-07",
    section: "Pasta",
    name: "Alfredo Spaghetti Pasta",
    price: 230,
    isVeg: true,
  },
  {
    sku: "PAS-08",
    section: "Pasta",
    name: "Mexican Chicken Pasta",
    price: 280,
    isVeg: false,
  },
  {
    sku: "PAS-09",
    section: "Pasta",
    name: "Chicken Pink Sauce Pasta",
    price: 260,
    isVeg: false,
  },
  {
    sku: "PAS-10",
    section: "Pasta",
    name: "Chicken Red Sauce Pasta",
    price: 260,
    isVeg: false,
  },
  {
    sku: "PAS-11",
    section: "Pasta",
    name: "Chicken White Sauce Pasta",
    price: 260,
    isVeg: false,
  },
  // Salad
  {
    sku: "SAL-01",
    section: "Salad",
    name: "Boiled Egg Salad",
    price: 170,
    isVeg: false,
  },
  {
    sku: "SAL-02",
    section: "Salad",
    name: "Russian Salad",
    price: 160,
    isVeg: true,
  },
  {
    sku: "SAL-03",
    section: "Salad",
    name: "Coleslaw Salad",
    price: 150,
    isVeg: true,
  },
  // Momo's
  {
    sku: "MOM-01",
    section: "Momo's",
    name: "Baked Cheesy Veg Momos",
    price: 140,
    isVeg: true,
  },
  {
    sku: "MOM-02",
    section: "Momo's",
    name: "Paneer Momos",
    price: 150,
    isVeg: true,
  },
  {
    sku: "MOM-03",
    section: "Momo's",
    name: "Mix Veg Momos",
    price: 140,
    isVeg: true,
  },
  // Dessert's
  {
    sku: "DES-01",
    section: "Dessert's",
    name: "Sizzling Brownie",
    price: 230,
    isVeg: true,
  },
  {
    sku: "DES-02",
    section: "Dessert's",
    name: "Waffle",
    price: 200,
    isVeg: true,
  },
  // Small Bites
  {
    sku: "SMB-01",
    section: "Small Bites",
    name: "Cheese Garlic Bread",
    price: 120,
    isVeg: true,
  },
  {
    sku: "SMB-02",
    section: "Small Bites",
    name: "Cheese Corn Ball",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SMB-03",
    section: "Small Bites",
    name: "Cheese Chilly Toast",
    price: 140,
    isVeg: true,
  },
  {
    sku: "SMB-04",
    section: "Small Bites",
    name: "Classic Mumbai Toast",
    price: 150,
    isVeg: true,
  },
  // Fries
  {
    sku: "FRY-01",
    section: "Fries",
    name: "Plain Fries",
    price: 110,
    isVeg: true,
  },
  {
    sku: "FRY-02",
    section: "Fries",
    name: "Cheese Fries",
    price: 130,
    isVeg: true,
  },
  {
    sku: "FRY-03",
    section: "Fries",
    name: "Peri Peri Fries",
    price: 130,
    isVeg: true,
  },
  {
    sku: "FRY-04",
    section: "Fries",
    name: "Veg Loaded Fries",
    price: 180,
    isVeg: true,
  },
  // Sandwich
  {
    sku: "SWD-01",
    section: "Sandwich",
    name: "Veg Grill Sandwich",
    price: 130,
    isVeg: true,
  },
  {
    sku: "SWD-02",
    section: "Sandwich",
    name: "Chocolate Sandwich",
    price: 160,
    isVeg: true,
  },
  {
    sku: "SWD-03",
    section: "Sandwich",
    name: "Cheese Corn Sandwich",
    price: 120,
    isVeg: true,
  },
  {
    sku: "SWD-04",
    section: "Sandwich",
    name: "Paneer Grill Sandwich",
    price: 160,
    isVeg: true,
  },
  {
    sku: "SWD-05",
    section: "Sandwich",
    name: "Club Sandwich",
    price: 150,
    isVeg: true,
  },
  {
    sku: "SWD-06",
    section: "Sandwich",
    name: "Egg Grill Sandwich",
    price: 150,
    isVeg: false,
  },
  {
    sku: "SWD-07",
    section: "Sandwich",
    name: "Chicken Tikka Sandwich",
    price: 180,
    isVeg: false,
  },
  {
    sku: "SWD-08",
    section: "Sandwich",
    name: "BBQ Chicken Sandwich",
    price: 150,
    isVeg: false,
  },
  {
    sku: "SWD-09",
    section: "Sandwich",
    name: "Chicken Sandwich",
    price: 160,
    isVeg: false,
  },
  {
    sku: "SWD-10",
    section: "Sandwich",
    name: "Cafe 147 Special Kheema Sandwich",
    price: 200,
    isVeg: false,
  },
  // Maggi
  {
    sku: "MAG-01",
    section: "Maggi",
    name: "Plain Maggi",
    price: 70,
    isVeg: true,
  },
  {
    sku: "MAG-02",
    section: "Maggi",
    name: "Masala Maggi",
    price: 90,
    isVeg: true,
  },
  {
    sku: "MAG-03",
    section: "Maggi",
    name: "Cheese Maggi",
    price: 110,
    isVeg: true,
  },
  {
    sku: "MAG-04",
    section: "Maggi",
    name: "Schezwan Maggi",
    price: 90,
    isVeg: true,
  },
  {
    sku: "MAG-05",
    section: "Maggi",
    name: "Italian Maggi",
    price: 90,
    isVeg: true,
  },
  {
    sku: "MAG-06",
    section: "Maggi",
    name: "Cafe 147 Special Maggi",
    price: 100,
    isVeg: true,
  },
  // Coffee
  {
    sku: "COF-01",
    section: "Coffee",
    name: "Hot Coffee",
    price: 60,
    isVeg: true,
  },
  {
    sku: "COF-02",
    section: "Coffee",
    name: "Espresso",
    price: 90,
    isVeg: true,
  },
  { sku: "COF-03", section: "Coffee", name: "Latte", price: 160, isVeg: true },
  {
    sku: "COF-04",
    section: "Coffee",
    name: "Cappuccino",
    price: 150,
    isVeg: true,
  },
  {
    sku: "COF-05",
    section: "Coffee",
    name: "Cold Coffee",
    price: 120,
    isVeg: true,
  },
  {
    sku: "COF-06",
    section: "Coffee",
    name: "Coffee Frappe",
    price: 150,
    isVeg: true,
  },
  {
    sku: "COF-07",
    section: "Coffee",
    name: "Hazelnut Cold Coffee",
    price: 150,
    isVeg: true,
  },
  {
    sku: "COF-08",
    section: "Coffee",
    name: "Americano",
    price: 110,
    isVeg: true,
  },
  // Tea
  {
    sku: "TEA-01",
    section: "Tea",
    name: "Regular Tea",
    price: 30,
    isVeg: true,
  },
  { sku: "TEA-02", section: "Tea", name: "Ginger Tea", price: 40, isVeg: true },
  { sku: "TEA-03", section: "Tea", name: "Green Tea", price: 40, isVeg: true },
  { sku: "TEA-04", section: "Tea", name: "Lemon Tea", price: 50, isVeg: true },
  {
    sku: "TEA-05",
    section: "Tea",
    name: "Peach Ice Tea",
    price: 80,
    isVeg: true,
  },
  {
    sku: "TEA-06",
    section: "Tea",
    name: "Lemon Ice Tea",
    price: 80,
    isVeg: true,
  },
  // Beverage
  {
    sku: "BEV-01",
    section: "Beverage",
    name: "Mineral Water",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-02",
    section: "Beverage",
    name: "Thumbs Up (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-03",
    section: "Beverage",
    name: "Coca Cola (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-04",
    section: "Beverage",
    name: "Mazaa (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-05",
    section: "Beverage",
    name: "Sprite (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-06",
    section: "Beverage",
    name: "Sting (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-07",
    section: "Beverage",
    name: "Bagira (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-08",
    section: "Beverage",
    name: "Fanta (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-09",
    section: "Beverage",
    name: "Limca (250 ML)",
    price: 30,
    isVeg: true,
  },
  {
    sku: "BEV-10",
    section: "Beverage",
    name: "Red Bull (Can)",
    price: 149,
    isVeg: true,
  },
  {
    sku: "BEV-11",
    section: "Beverage",
    name: "Monster (Can)",
    price: 175,
    isVeg: true,
  },
  {
    sku: "BEV-12",
    section: "Beverage",
    name: "Predator (Can)",
    price: 70,
    isVeg: true,
  },
  {
    sku: "BEV-13",
    section: "Beverage",
    name: "Bagira (Can)",
    price: 70,
    isVeg: true,
  },
];

export async function seedDefaults() {
  await prisma.businessSettings.upsert({
    where: { id: "default" },
    update: {},
    create: { id: "default", businessName: "Cafe 147", defaultOpeningCash: 0 },
  });

  for (const resource of DEFAULT_RESOURCES) {
    await prisma.gamingResource.upsert({
      where: { name: resource.name },
      update: {},
      create: resource,
    });
  }

  for (const pkg of DEFAULT_PACKAGES) {
    await prisma.gamingPackage.upsert({
      where: { code: pkg.code },
      update: {},
      create: pkg,
    });
  }

  for (let tableNumber = 1; tableNumber <= 15; tableNumber += 1) {
    const code = `TBL-${String(tableNumber).padStart(2, "0")}`;
    await prisma.cafeTable.upsert({
      where: { tableNumber },
      update: {},
      create: {
        tableNumber,
        name: `Table ${tableNumber}`,
        code,
        area: tableNumber <= 6 ? "Gaming Floor" : "Cafe Lounge",
        qrEnabled: true,
        isActive: true,
      },
    });
  }

  const sectionMap = {};
  for (const section of MENU_SECTIONS) {
    const category = await prisma.category.upsert({
      where: { name: section.name },
      update: {
        type: section.type,
        displayOrder: section.displayOrder,
        isActive: true,
        publicOrderEnabled: true,
      },
      create: {
        name: section.name,
        type: section.type,
        displayOrder: section.displayOrder,
        isActive: true,
        publicOrderEnabled: true,
      },
    });
    sectionMap[section.name] = category.id;
  }

  // Cigarettes live in a dedicated, QR-disabled category that stays out of the
  // menu management screen and is sold only at the counter/POS.
  await prisma.category.upsert({
    where: { name: "Cigarettes" },
    update: { type: "CIGARETTE", publicOrderEnabled: false },
    create: {
      name: "Cigarettes",
      type: "CIGARETTE",
      displayOrder: 99,
      isActive: true,
      publicOrderEnabled: false,
    },
  });

  for (const name of DEFAULT_EXPENSE_CATEGORIES) {
    await prisma.expenseCategory.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  await syncMenuProducts(sectionMap);
}

async function syncMenuProducts(sectionMap) {
  const menuSkus = new Set(MENU_ITEMS.map((item) => item.sku));

  // Remove previous menu items. Items already used in sales history are
  // archived instead of hard-deleted so bill/order history stays intact.
  // Cigarette stock is managed separately and is never touched here.
  const existingProducts = await prisma.product.findMany({
    include: {
      _count: { select: { billItems: true, orderItems: true } },
      category: { select: { type: true } },
    },
  });
  for (const product of existingProducts) {
    if (product.category?.type === "CIGARETTE") continue;
    if (product.sku && menuSkus.has(product.sku)) continue;
    if (product._count.billItems > 0 || product._count.orderItems > 0) {
      await prisma.product.update({
        where: { id: product.id },
        data: {
          isActive: false,
          publicOrderEnabled: false,
          counterOrderEnabled: false,
        },
      });
    } else {
      await prisma.product.delete({ where: { id: product.id } });
    }
  }

  // Hide legacy categories that are no longer menu sections. Empty ones are
  // removed; ones kept alive by archived sales history are deactivated.
  // The cigarette category is intentionally excluded so it survives re-seeds.
  const sectionNames = MENU_SECTIONS.map((section) => section.name);
  const staleCategories = await prisma.category.findMany({
    where: {
      name: { notIn: sectionNames },
      type: { not: "CIGARETTE" },
    },
    include: { _count: { select: { products: true } } },
  });
  for (const category of staleCategories) {
    if (category._count.products === 0) {
      await prisma.category.delete({ where: { id: category.id } });
    } else {
      await prisma.category.update({
        where: { id: category.id },
        data: { isActive: false, publicOrderEnabled: false },
      });
    }
  }

  // Add / refresh current menu items so dashboard and QR show the same menu.
  for (const item of MENU_ITEMS) {
    await prisma.product.upsert({
      where: { sku: item.sku },
      update: {
        categoryId: sectionMap[item.section],
        name: item.name,
        price: item.price,
        isVeg: item.isVeg,
        isActive: true,
        publicOrderEnabled: true,
        counterOrderEnabled: true,
      },
      create: {
        sku: item.sku,
        categoryId: sectionMap[item.section],
        name: item.name,
        price: item.price,
        isVeg: item.isVeg,
        publicOrderEnabled: true,
        counterOrderEnabled: true,
      },
    });
  }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, "/")}`) {
  seedDefaults()
    .then(() => {
      console.log(
        "Seeded Cafe 147 packages, 15 tables, resources, menu sections, expense categories, and menu items.",
      );
    })
    .catch((error) => {
      console.error("Default seed failed:", error);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
