// Starter list of the installed Windows version: common categories and items for any household, with a
// quantity of 1 and no prices. Same format as seed.js. Used only when the app starts with no data.
const m = (unit, ...names) => names.map((n) => [n, unit, 1, null, 'monthly']);
const y = (unit, ...names) => names.map((n) => [n, unit, 1, null, 'yearly']);
const o = (unit, ...names) => names.map((n) => [n, unit, 1, null, 'other']);

// One-time additions in seed.js that this list already covers.
export const INCLUDES = ['2026-12-clothing-beauty-subscriptions', '2027-01-household-items'];

export const INCOME_SOURCES = ['Salary', 'Government benefits', 'Rental income', 'Other'];

export const UNITS = [
  'kg', 'g', 'lb', 'L', 'ml', 'pkt', 'piece', 'case', 'dozen', 'bottle',
  'box', 'roll', 'bag', 'each', 'month', 'year', 'can', 'jar',
];

export const SEED = [
  { name: 'Meat & Poultry', items: m('kg', 'Beef', 'Chicken', 'Other Meat') },
  { name: 'Fish & Seafood', items: m('pkt', 'Fish', 'Seafood') },
  { name: 'Dairy & Eggs', items: [...m('L', 'Milk'), ...m('dozen', 'Eggs'), ...m('pkt', 'Cheese', 'Butter', 'Yogurt')] },
  { name: 'Fruits & Vegetables', items: [...m('each', 'Fruits', 'Vegetables'), ...m('bag', 'Potatoes', 'Onions')] },
  { name: 'Bread, Rice & Pasta', items: [...m('each', 'Bread'), ...m('bag', 'Rice'), ...m('pkt', 'Pasta'), ...m('box', 'Cereal')] },
  { name: 'Pantry & Snacks', items: [...m('bottle', 'Cooking Oil'), ...m('each', 'Spices & Sauces', 'Canned Food', 'Snacks', 'Coffee & Tea', 'Drinks')] },
  { name: 'Eating Out', items: m('each', 'Restaurants', 'Takeout & Delivery', 'Coffee Shops') },
  { name: 'Cleaning & Paper', items: [...m('pkt', 'Toilet Paper', 'Paper Towels'), ...m('bottle', 'Laundry Detergent', 'Dish Soap', 'Cleaning Products'), ...m('box', 'Garbage Bags')] },
  { name: 'Household Items', items: o('piece', 'Furniture', 'Appliances', 'Kitchen Items', 'Bedding & Towels', 'Home Decor', 'Tools & Hardware') },
  { name: 'Personal Care', items: [...m('each', 'Haircut'), ...m('bottle', 'Shampoo & Soap'), ...m('piece', 'Toothpaste & Toothbrush'), ...o('piece', 'Skin Care & Cosmetics')] },
  { name: 'Health', items: [...m('each', 'Medicine & Pharmacy'), ...y('each', 'Dentist', 'Eye Care', 'Doctor & Therapy')] },
  { name: 'Clothing & Footwear', items: o('piece', 'Clothing', 'Shoes', 'Winter Clothing', 'Winter Boots') },
  { name: 'Children', items: [...m('pkt', 'Diapers'), ...m('each', 'Baby Food & Formula'), ...m('month', 'Daycare', 'Kids Activities'), ...o('piece', 'Toys'), ...y('year', 'School Fees & Supplies')] },
  { name: 'Housing & Bills', items: [...m('month', 'Rent or Mortgage', 'Electricity', 'Heating & Water', 'Internet', 'Mobile Phone'), ...y('year', 'Home Insurance', 'Property Tax'), ...o('each', 'Home Repairs')] },
  { name: 'Transportation', items: [...m('each', 'Gas / Fuel', 'Taxi / Ride Share'), ...m('month', 'Public Transit', 'Car Payment', 'Parking'),
    ...y('year', 'Car Insurance', 'Car Registration', "Driver's License"), ...y('each', 'Car Maintenance & Repairs')] },
  { name: 'Subscriptions & Entertainment', items: [...m('month', 'Streaming (TV, Music)', 'Gym Membership', 'Other Subscriptions'), ...o('each', 'Movies & Events', 'Hobbies & Games', 'Books')] },
  { name: 'Travel & Gifts', items: [...y('each', 'Vacation'), ...o('each', 'Gifts', 'Donations')] },
  { name: 'Other', items: [...m('month', 'Bank Fees'), ...m('each', 'Pet Care', 'Miscellaneous')] },
];
