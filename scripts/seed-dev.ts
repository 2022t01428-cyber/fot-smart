/**
 * Development / pilot seeding script for FoT Smart Canteen.
 * Clearly marked for development & initial canteen setup only — never used as a fallback in production.
 * Usage: npx tsx scripts/seed-dev.ts
 */
import 'dotenv/config';
import { adminDb } from '../src/server/firebaseAdmin.ts';
import {
  DEFAULT_CANTEEN_ID,
  seedPilotCoreConfig,
  syncDisplayBoard,
} from '../src/server/services/settingsService.ts';
import { addDaysToColomboDate, getColomboToday } from '../src/shared/timeAndSlots.ts';
import type { Food, MealType } from '../src/shared/types.ts';

async function main() {
  const now = new Date().toISOString();
  await seedPilotCoreConfig('seed-dev');

  const sampleFoods: Omit<Food, 'createdAt' | 'updatedAt' | 'createdBy'>[] = [
    {
      id: 'food_string_hoppers',
      canteenId: DEFAULT_CANTEEN_ID,
      name: 'String Hoppers with Kiri Hodi & Pol Sambol',
      description: 'Freshly steamed white rice-flour string hoppers served with coconut milk gravy and spicy pol sambol.',
      categoryId: 'cat_breakfast',
      imageURL: '/src/assets/images/food_string_hoppers_1796910932266.jpg',
      ingredients: ['Rice flour', 'Coconut milk', 'Red chili', 'Curry leaves', 'Turmeric'],
      allergens: ['Coconut'],
      dietaryType: 'VEG',
      variants: [
        { variantId: 'v_10', name: '10 Pieces', unit: 'piece', amount: 10, priceMinor: 18000, isActive: true },
        { variantId: 'v_15', name: '15 Pieces', unit: 'piece', amount: 15, priceMinor: 25000, isActive: true },
      ],
      averageRating: 4.8,
      reviewCount: 0,
      isAvailable: true,
      isArchived: false,
    },
    {
      id: 'food_egg_hopper',
      canteenId: DEFAULT_CANTEEN_ID,
      name: 'Crispy Egg Hopper Set with Lunu Miris',
      description: 'Golden-edged fermented rice batter hopper with soft-set egg and caramelized onion lunu miris.',
      categoryId: 'cat_breakfast',
      imageURL: '/src/assets/images/food_egg_hoppers_1796910934426.jpg',
      ingredients: ['Rice flour', 'Coconut milk', 'Egg', 'Red onion', 'Chili flakes'],
      allergens: ['Egg', 'Coconut'],
      dietaryType: 'NON_VEG',
      variants: [
        { variantId: 'v_2', name: '2 Egg Hoppers', unit: 'piece', amount: 2, priceMinor: 22000, isActive: true },
      ],
      averageRating: 4.7,
      reviewCount: 0,
      isAvailable: true,
      isArchived: false,
    },
    {
      id: 'food_chicken_rice',
      canteenId: DEFAULT_CANTEEN_ID,
      name: 'Chicken Rice & Curry',
      description: 'Steamed samba rice with slow-cooked Sri Lankan chicken curry, parippu dhal, beetroot curry, and gotukola.',
      categoryId: 'cat_rice',
      imageURL: '/src/assets/images/food_chicken_rice_1796910932145.jpg',
      ingredients: ['Samba rice', 'Chicken', 'Red lentils', 'Beetroot', 'Coconut milk', 'Spices'],
      allergens: ['Coconut'],
      dietaryType: 'HALAL',
      variants: [
        { variantId: 'v_reg', name: 'Regular (350g)', unit: 'g', amount: 350, priceMinor: 35000, isActive: true },
        { variantId: 'v_lrg', name: 'Large (500g)', unit: 'g', amount: 500, priceMinor: 45000, isActive: true },
      ],
      averageRating: 4.9,
      reviewCount: 0,
      isAvailable: true,
      isArchived: false,
    },
    {
      id: 'food_veg_rice',
      canteenId: DEFAULT_CANTEEN_ID,
      name: 'Vegetarian Rice & 4 Curries',
      description: 'Nutritious campus rice packet with dhal, tempered potato, greens mallum, and crisp papadam.',
      categoryId: 'cat_rice',
      imageURL: '/src/assets/images/hero_canteen_lunch_1796910933122.jpg',
      ingredients: ['Red/White rice', 'Lentils', 'Potato', 'Gotukola', 'Papadam'],
      allergens: ['Coconut'],
      dietaryType: 'VEGAN',
      variants: [
        { variantId: 'v_reg', name: 'Regular (350g)', unit: 'g', amount: 350, priceMinor: 25000, isActive: true },
        { variantId: 'v_lrg', name: 'Large (500g)', unit: 'g', amount: 500, priceMinor: 32000, isActive: true },
      ],
      averageRating: 4.6,
      reviewCount: 0,
      isAvailable: true,
      isArchived: false,
    },
    {
      id: 'food_kottu',
      canteenId: DEFAULT_CANTEEN_ID,
      name: 'Chicken Kottu Roti',
      description: 'Griddle-chopped godamba roti tossed with roast chicken, egg, carrots, leeks, and curry gravy.',
      categoryId: 'cat_kottu',
      imageURL: '/src/assets/images/food_kottu_roti_1796910933146.jpg',
      ingredients: ['Wheat flour roti', 'Chicken', 'Egg', 'Leeks', 'Carrot', 'Gravy'],
      allergens: ['Gluten', 'Egg'],
      dietaryType: 'HALAL',
      variants: [
        { variantId: 'v_reg', name: 'Regular (400g)', unit: 'g', amount: 400, priceMinor: 45000, isActive: true },
        { variantId: 'v_full', name: 'Full (650g)', unit: 'g', amount: 650, priceMinor: 68000, isActive: true },
      ],
      averageRating: 4.8,
      reviewCount: 0,
      isAvailable: true,
      isArchived: false,
    },
    {
      id: 'food_milk_tea',
      canteenId: DEFAULT_CANTEEN_ID,
      name: 'Ceylon Milk Tea',
      description: 'Hot brewed up-country Ceylon BOP tea whisked with creamy milk.',
      categoryId: 'cat_beverages',
      imageURL: '/src/assets/images/food_milk_tea_1796910932062.jpg',
      ingredients: ['Ceylon tea', 'Milk', 'Sugar'],
      allergens: ['Dairy'],
      dietaryType: 'VEG',
      variants: [
        { variantId: 'v_cup', name: 'Cup (200ml)', unit: 'ml', amount: 200, priceMinor: 9000, isActive: true },
        { variantId: 'v_mug', name: 'Large Mug (350ml)', unit: 'ml', amount: 350, priceMinor: 14000, isActive: true },
      ],
      averageRating: 4.7,
      reviewCount: 0,
      isAvailable: true,
      isArchived: false,
    },
  ];

  for (const food of sampleFoods) {
    await adminDb.collection('foods').doc(food.id).set({
      ...food,
      createdAt: now,
      updatedAt: now,
      createdBy: 'seed-dev',
    });
  }

  const today = getColomboToday();
  const tomorrow = addDaysToColomboDate(today, 1);

  const mealAssignments: Record<MealType, string[]> = {
    BREAKFAST: ['food_string_hoppers', 'food_egg_hopper', 'food_milk_tea'],
    LUNCH: ['food_chicken_rice', 'food_veg_rice', 'food_milk_tea'],
    DINNER: ['food_kottu', 'food_veg_rice', 'food_milk_tea'],
  };

  for (const dateStr of [today, tomorrow]) {
    for (const meal of ['BREAKFAST', 'LUNCH', 'DINNER'] as MealType[]) {
      const menuId = `${dateStr}_${meal}`;
      await adminDb.collection('menus').doc(menuId).set({
        id: menuId,
        canteenId: DEFAULT_CANTEEN_ID,
        date: dateStr,
        meal,
        isPublished: true,
        updatedAt: now,
        updatedBy: 'seed-dev',
      });
      for (const fId of mealAssignments[meal]) {
        const food = sampleFoods.find((f) => f.id === fId)!;
        await adminDb.collection('menus').doc(menuId).collection('items').doc(fId).set({
          id: fId,
          foodId: fId,
          enabledVariantIds: food.variants.map((v) => v.variantId),
          priceOverrides: {},
          maxQuantity: 80,
          reservedQuantity: 0,
          isAvailable: true,
        });
      }
    }
  }

  await syncDisplayBoard(today, 'LUNCH');
  console.log(`Seeded FoT Smart Canteen development foods & menus for ${today} and ${tomorrow}.`);
}

main().catch((err) => {
  console.error('seed-dev failed:', err);
  process.exit(1);
});
