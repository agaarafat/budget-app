// Starter categories and items. Prices are left empty (null): each household enters its own.
// Item tuple: [name, defaultUnit, defaultQty, defaultPrice, frequency]
// frequency 'monthly' or 'yearly' lets the entry form pre-fill a whole list in one click.

export const UNITS = [
  'kg', 'g', 'L', 'ml', 'pkt', 'piece', 'case', 'dozen', 'bottle',
  'box', 'roll', 'bag', 'each', 'month', 'year', 'can', 'jar',
];

// One-time additions, for new and existing installs. Each block runs once (recorded in the config.db
// `meta` table), so anything you rename or remove in the app is never added back.
// Example: { key: '2027-xx-name', units: [], renames: [{ category, from, to }], categories: [{ name, after, items: [...] }] }
export const MIGRATIONS = [
  { key: '2026-12-clothing-beauty-subscriptions', categories: [
    { name: 'Beauty & Fashion', after: 'Personal Care', items: [
      ['Face Wash', 'year', 1, null, 'yearly'],
      ['Face Care (serum, masks)', 'year', 1, null, 'yearly'],
      ['Sunscreen', 'year', 1, null, 'yearly'],
      ['Lip Care', 'year', 1, null, 'yearly'],
      ['Hand & Nail Care', 'year', 1, null, 'yearly'],
      ['Makeup & Remover', 'year', 1, null, 'yearly'],
      ['Perfume & Deodorant', 'year', 1, null, 'yearly'],
      ['Shaving & Hair Removal', 'year', 1, null, 'yearly'],
      ['Haircut & Hairdressing', 'month', 1, null, 'monthly'],
      ['Hair Styling & Color', 'year', 1, null, 'yearly'],
      ['Salon & Spa', 'year', 1, null, 'yearly'],
      ['Bags & Wallets', 'year', 1, null, 'yearly'],
      ['Jewelry & Watches', 'year', 1, null, 'yearly'],
      ['Sunglasses', 'year', 1, null, 'yearly'],
      ['Fashion Accessories (belts, scarves, hair clips)', 'year', 1, null, 'yearly'],
    ]},
    { name: 'Clothing & Footwear', after: 'Parenting', items: [
      ["Men's Clothing", 'year', 1, null, 'yearly'],
      ["Women's Clothing", 'year', 1, null, 'yearly'],
      ["Kids' Clothing", 'year', 1, null, 'yearly'],
      ['Formal & Festive Wear', 'year', 1, null, 'yearly'],
      ['Underwear & Socks', 'year', 1, null, 'yearly'],
      ['Sleepwear', 'year', 1, null, 'yearly'],
      ['Sportswear', 'year', 1, null, 'yearly'],
      ['Swimwear', 'year', 1, null, 'yearly'],
      ['Winter Jackets & Snowsuits', 'year', 1, null, 'yearly'],
      ['Winter Boots', 'year', 1, null, 'yearly'],
      ['Winter Accessories (gloves, hats, scarves)', 'year', 1, null, 'yearly'],
      ['Shoes & Sneakers', 'year', 1, null, 'yearly'],
      ['Sandals & Slippers', 'year', 1, null, 'yearly'],
      ['Alterations & Dry Cleaning', 'year', 1, null, 'yearly'],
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
      ['Event Tickets (concerts, sports, shows)', 'year', 1, null, 'yearly'],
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
    ['Kitchen Tissues', 'year', 1, null, 'yearly'],
    ['Toilet Tissues', 'year', 1, null, 'yearly'],
    ['Detergent', 'year', 1, null, 'yearly'],
    ['Dishwasher Detergent', 'year', 1, null, 'yearly'],
    ['Handwash', 'year', 1, null, 'yearly'],
    ['Facial Tissue', 'year', 1, null, 'yearly'],
    ['Harpic (Toilet Cleaner)', 'year', 1, null, 'yearly'],
    ['Wipes / Wet Tissue', 'year', 1, null, 'yearly'],
    ['Floor Cleaning Solution', 'year', 1, null, 'yearly'],
  ]},
  { name: 'Personal Care', items: [
    ['Lotion', 'year', 1, null, 'yearly'],
    ['Body Wash', 'year', 1, null, 'yearly'],
    ['Shampoo', 'year', 1, null, 'yearly'],
    ['Cream', 'year', 1, null, 'yearly'],
    ['Toothpaste', 'year', 1, null, 'yearly'],
    ['Toothbrush', 'year', 1, null, 'yearly'],
  ]},
  { name: 'Kids', items: [
    ['Kids Bath', 'year', 1, null, 'yearly'],
    ['Kids Lotion & Cream', 'year', 1, null, 'yearly'],
    ['Toys', 'year', 1, null, 'yearly'],
    ['Games', 'year', 1, null, 'yearly'],
    ['Entertainment (movies, outings)', 'month', 1, null, 'monthly'],
    ['Sports & Activities (classes, camps)', 'month', 1, null, 'monthly'],
  ]},
  { name: 'Parenting', items: [
    ['Diapers', 'pkt', 2, null, 'monthly'],
    ['Baby Wipes', 'pkt', 2, null, 'monthly'],
    ['Baby Formula', 'can', 2, null, 'monthly'],
    ['Baby Cereal', 'box', 1, null, 'monthly'],
    ['Baby Snacks', 'pkt', 2, null, 'monthly'],
    ['Baby Food (jars / pouches)', 'jar', 10, null, 'monthly'],
    ['Baby Bottles & Nipples', 'year', 1, null, 'yearly'],
    ['Baby Equipment (stroller, car seat, crib)', 'year', 1, null, 'yearly'],
    ['Baby Toys', 'year', 1, null, 'yearly'],
    ['Baby Clothes', 'year', 1, null, 'yearly'],
  ]},
  { name: 'Housing & Bills', items: [
    ['Home Rent / Expenses', 'month', 12, null, 'yearly'],
    ['Electricity', 'year', 1, null, 'yearly'],
    ['Phone & Internet', 'year', 1, null, 'yearly'],
    ['Home & Life Insurance', 'year', 1, null, 'yearly'],
  ]},
  { name: 'Transportation', items: [
    ['Gas / Fuel', 'month', 1, null, 'monthly'],
    ['Car Insurance', 'year', 1, null, 'yearly'],
    ['Registration (SAAQ plate)', 'year', 1, null, 'yearly'],
    ["Driver's License", 'year', 1, null, 'yearly'],
    ['Car Payment / Lease', 'month', 1, null, 'monthly'],
    ['Maintenance & Oil Change', 'year', 1, null, 'yearly'],
    ['Tires & Seasonal Change', 'year', 1, null, 'yearly'],
    ['Repairs', 'year', 1, null, 'yearly'],
    ['Parking', 'month', 1, null, 'monthly'],
    ['Tolls', 'month', 1, null, 'monthly'],
    ['Car Wash', 'month', 1, null, 'monthly'],
    ['Public Transit (STM / OPUS)', 'month', 1, null, 'monthly'],
    ['Taxi / Ride Share', 'month', 1, null, 'monthly'],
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
