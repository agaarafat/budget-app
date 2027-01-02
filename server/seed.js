// Starter categories and items. Prices are left empty (null): each household enters its own.
// Item tuple: [name, defaultUnit, defaultQty, defaultPrice, frequency]
// frequency 'monthly' or 'yearly' lets the entry form pre-fill a whole list in one click;
// 'other' is for things bought now and then.

export const UNITS = [
  'kg', 'g', 'L', 'ml', 'pkt', 'piece', 'case', 'dozen', 'bottle',
  'box', 'roll', 'bag', 'each', 'month', 'year', 'can', 'jar',
];

export const INCOME_SOURCES = ['Salary', 'Uber', 'Rental income', 'Child benefit', 'Other'];

// One-time additions, for new and existing installs. Each block runs once (recorded in the config.db
// `meta` table), so anything you rename or remove in the app is never added back.
// Example: { key: '2027-xx-name', units: [], renames: [{ category, from, to }], categories: [{ name, after, items: [...] }] }
export const MIGRATIONS = [
  { key: '2026-12-clothing-beauty-subscriptions', categories: [
    { name: 'Beauty & Fashion', after: 'Personal Care', items: [
      ['Face Wash', 'bottle', 1, null, 'yearly'],
      ['Face Care (serum, masks)', 'piece', 1, null, 'yearly'],
      ['Sunscreen', 'bottle', 1, null, 'yearly'],
      ['Lip Care', 'piece', 1, null, 'yearly'],
      ['Hand & Nail Care', 'piece', 1, null, 'yearly'],
      ['Makeup & Remover', 'piece', 1, null, 'yearly'],
      ['Perfume & Deodorant', 'bottle', 1, null, 'yearly'],
      ['Shaving & Hair Removal', 'pkt', 1, null, 'yearly'],
      ['Haircut & Hairdressing', 'each', 1, null, 'monthly'],
      ['Hair Styling & Color', 'piece', 1, null, 'yearly'],
      ['Salon & Spa', 'each', 1, null, 'yearly'],
      ['Bags & Wallets', 'piece', 1, null, 'yearly'],
      ['Jewelry & Watches', 'piece', 1, null, 'yearly'],
      ['Sunglasses', 'piece', 1, null, 'yearly'],
      ['Fashion Accessories (belts, scarves, hair clips)', 'piece', 1, null, 'yearly'],
    ]},
    { name: 'Clothing & Footwear', after: 'Parenting', items: [
      ["Men's Clothing", 'piece', 1, null, 'other'],
      ["Women's Clothing", 'piece', 1, null, 'other'],
      ["Kids' Clothing", 'piece', 1, null, 'other'],
      ['Formal & Festive Wear', 'piece', 1, null, 'other'],
      ['Underwear & Socks', 'piece', 1, null, 'other'],
      ['Sleepwear', 'piece', 1, null, 'other'],
      ['Sportswear', 'piece', 1, null, 'other'],
      ['Swimwear', 'piece', 1, null, 'other'],
      ['Winter Jackets & Snowsuits', 'piece', 1, null, 'other'],
      ['Winter Boots', 'piece', 1, null, 'other'],
      ['Winter Accessories (gloves, hats, scarves)', 'piece', 1, null, 'other'],
      ['Shoes & Sneakers', 'piece', 1, null, 'other'],
      ['Sandals & Slippers', 'piece', 1, null, 'other'],
      ['Alterations & Dry Cleaning', 'piece', 1, null, 'other'],
    ]},
    { name: 'Subscriptions & Events', after: 'Lifestyle & Maintenance', items: [
      ['Netflix', 'month', 1, null, 'monthly'],
      ['Amazon Prime', 'month', 1, null, 'monthly'],
      ['Disney+', 'month', 1, null, 'monthly'],
      ['YouTube Premium', 'month', 1, null, 'monthly'],
      ['Music Streaming (Spotify, Apple Music)', 'month', 1, null, 'monthly'],
      ['Video Games & Game Subscriptions', 'month', 1, null, 'monthly'],
      ['Apps & Cloud Storage', 'month', 1, null, 'monthly'],
      ['News & Magazines', 'month', 1, null, 'monthly'],
      ['Gym Membership', 'month', 1, null, 'monthly'],
      ['Other Subscriptions', 'month', 1, null, 'monthly'],
      ['Event Tickets (concerts, sports, shows)', 'each', 1, null, 'yearly'],
    ]},
  ]},
  { key: '2027-01-household-items', categories: [
    { name: 'Household Items', after: 'Cleaning & Paper', items: [
      ['Floor Mats', 'piece', 1, null, 'other'],
      ['Carpets & Rugs', 'piece', 1, null, 'other'],
      ['Pillows', 'piece', 1, null, 'other'],
      ['Blankets & Comforters', 'piece', 1, null, 'other'],
      ['Bed Sheets & Pillowcases', 'piece', 1, null, 'other'],
      ['Mattresses & Mattress Covers', 'piece', 1, null, 'other'],
      ['Towels', 'piece', 1, null, 'other'],
      ['Curtains & Blinds', 'piece', 1, null, 'other'],
      ['Bathroom Accessories', 'piece', 1, null, 'other'],
      ['Cookware (pots, pans)', 'piece', 1, null, 'other'],
      ['Dishes, Glasses & Cutlery', 'piece', 1, null, 'other'],
      ['Kitchen Tools & Food Containers', 'piece', 1, null, 'other'],
      ['Small Appliances', 'piece', 1, null, 'other'],
      ['Furniture', 'piece', 1, null, 'other'],
      ['Storage & Organizers', 'piece', 1, null, 'other'],
      ['Lamps & Light Bulbs', 'piece', 1, null, 'other'],
      ['Home Decor', 'piece', 1, null, 'other'],
      ['Batteries & Extension Cords', 'piece', 1, null, 'other'],
      ['Tools & Hardware', 'piece', 1, null, 'other'],
    ]},
  ]},
];

export const SEED = [
  { name: 'Meat & Poultry', items: [
    ['Beef', 'kg', 6, null, 'monthly'],
    ['Beef Kima (minced)', 'kg', 1, null, 'monthly'],
    ['Chicken (whole)', 'piece', 5, null, 'monthly'],
    ['Chicken Breast', 'pkt', 2, null, 'monthly'],
    ['Chicken Legs', 'pkt', 1, null, 'monthly'],
  ]},
  { name: 'Fish', items: [
    ['Salmon', 'pkt', 3, null, 'monthly'],
    ['Mrigel', 'piece', 1, null, 'monthly'],
  ]},
  { name: 'Rice, Dal & Bread', items: [
    ['Rice', 'pkt', 1.5, null, 'monthly'],
    ['Dal (Lentils)', 'kg', 2, null, 'monthly'],
    ['Bread', 'pkt', 12, null, 'monthly'],
    ['Paratha', 'pkt', 1, null, 'monthly'],
  ]},
  { name: 'Dairy & Eggs', items: [
    ['Milk', 'pkt', 4, null, 'monthly'],
    ['Eggs', 'case', 5, null, 'monthly'],
  ]},
  { name: 'Vegetables & Fruits', items: [
    ['Onion', 'pkt', 2, null, 'monthly'],
    ['Potato', 'pkt', 2, null, 'monthly'],
    ['Vegetables', 'each', 1, null, 'monthly'],
    ['Fruits', 'each', 1, null, 'monthly'],
  ]},
  { name: 'Pantry & Snacks', items: [
    ['Oil', 'L', 5, null, 'monthly'],
    ['Spices', 'each', 1, null, 'monthly'],
    ['Snacks', 'each', 1, null, 'monthly'],
  ]},
  { name: 'Cleaning & Paper', items: [
    ['Kitchen Tissues', 'pkt', 1, null, 'yearly'],
    ['Toilet Tissues', 'pkt', 1, null, 'yearly'],
    ['Detergent', 'bottle', 1, null, 'yearly'],
    ['Dishwasher Detergent', 'box', 1, null, 'yearly'],
    ['Handwash', 'bottle', 1, null, 'yearly'],
    ['Facial Tissue', 'box', 1, null, 'yearly'],
    ['Harpic (Toilet Cleaner)', 'bottle', 1, null, 'yearly'],
    ['Wipes / Wet Tissue', 'pkt', 1, null, 'yearly'],
    ['Floor Cleaning Solution', 'bottle', 1, null, 'yearly'],
  ]},
  { name: 'Personal Care', items: [
    ['Lotion', 'bottle', 1, null, 'yearly'],
    ['Body Wash', 'bottle', 1, null, 'yearly'],
    ['Shampoo', 'bottle', 1, null, 'yearly'],
    ['Cream', 'jar', 1, null, 'yearly'],
    ['Toothpaste', 'piece', 1, null, 'yearly'],
    ['Toothbrush', 'piece', 1, null, 'yearly'],
  ]},
  { name: 'Kids', items: [
    ['Kids Bath', 'bottle', 1, null, 'yearly'],
    ['Kids Lotion & Cream', 'bottle', 1, null, 'yearly'],
    ['Toys', 'piece', 1, null, 'yearly'],
    ['Games', 'piece', 1, null, 'yearly'],
    ['Entertainment (movies, outings)', 'each', 1, null, 'monthly'],
    ['Sports & Activities (classes, camps)', 'month', 1, null, 'monthly'],
  ]},
  { name: 'Parenting', items: [
    ['Diapers', 'pkt', 2, null, 'monthly'],
    ['Baby Wipes', 'pkt', 2, null, 'monthly'],
    ['Baby Formula', 'can', 2, null, 'monthly'],
    ['Baby Cereal', 'box', 1, null, 'monthly'],
    ['Baby Snacks', 'pkt', 2, null, 'monthly'],
    ['Baby Food (jars / pouches)', 'jar', 10, null, 'monthly'],
    ['Baby Bottles & Nipples', 'piece', 1, null, 'yearly'],
    ['Baby Equipment (stroller, car seat, crib)', 'piece', 1, null, 'yearly'],
    ['Baby Toys', 'piece', 1, null, 'yearly'],
    ['Baby Clothes', 'piece', 1, null, 'yearly'],
  ]},
  { name: 'Housing & Bills', items: [
    ['Home Rent / Expenses', 'month', 12, null, 'yearly'],
    ['Electricity', 'year', 1, null, 'yearly'],
    ['Phone & Internet', 'year', 1, null, 'yearly'],
    ['Home & Life Insurance', 'year', 1, null, 'yearly'],
  ]},
  { name: 'Transportation', items: [
    ['Gas / Fuel', 'each', 1, null, 'monthly'],
    ['Car Insurance', 'year', 1, null, 'yearly'],
    ['Registration (SAAQ plate)', 'year', 1, null, 'yearly'],
    ["Driver's License", 'year', 1, null, 'yearly'],
    ['Car Payment / Lease', 'month', 1, null, 'monthly'],
    ['Maintenance & Oil Change', 'each', 1, null, 'yearly'],
    ['Tires & Seasonal Change', 'each', 1, null, 'yearly'],
    ['Repairs', 'each', 1, null, 'yearly'],
    ['Parking', 'month', 1, null, 'monthly'],
    ['Tolls', 'each', 1, null, 'monthly'],
    ['Car Wash', 'each', 1, null, 'monthly'],
    ['Public Transit (STM / OPUS)', 'month', 1, null, 'monthly'],
    ['Taxi / Ride Share', 'each', 1, null, 'monthly'],
    ['Other Car Expenses', 'year', 1, null, 'yearly'],
  ]},
  { name: 'School & Daycare', items: [
    ['School / Daycare', 'year', 1, null, 'yearly'],
  ]},
  { name: 'Lifestyle & Maintenance', items: [
    ['Social Events & Vacation', 'year', 1, null, 'yearly'],
    ['Extra (Replacement / Fixing)', 'year', 1, null, 'yearly'],
  ]},
  { name: 'Giving & Family', items: [
    ['Kurban', 'year', 1, null, 'yearly'],
    ['Zakat', 'year', 1, null, 'yearly'],
    ['Family Support', 'year', 1, null, 'yearly'],
    ['Donation', 'year', 1, null, 'yearly'],
  ]},
];
