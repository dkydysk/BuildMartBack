/**
 * Demo catalog migrated from the storefront's original data.json.
 * `key` is a stable identifier used to link related products and image files.
 */
export interface SeedProduct {
  key: string;
  imageFile: string;
  title: string;
  description: string;
  price: number;
  rating: number;
  discount: number;
  category: string;
  stockQuantity: number;
  specifications: Record<string, string>;
  relatedKeys: string[];
}

export const SEED_PRODUCTS: SeedProduct[] = [
  {
    key: 'exterior-paint-set',
    imageFile: 'paint.jpg',
    title: 'Exterior Paint Set',
    description:
      'Professional-grade exterior paint set designed to withstand harsh weather conditions. This premium paint offers excellent coverage, durability, and color retention. Perfect for residential and commercial exterior surfaces.',
    price: 45.99,
    rating: 3.5,
    discount: 20,
    category: 'Paint & Coatings',
    stockQuantity: 120,
    specifications: {
      Volume: '5 gallons total',
      Type: '100% Acrylic Latex',
      Coverage: '400 sq ft per gallon',
      Finish: 'Satin',
      'Dry Time': '2-4 hours',
      Colors: 'Assorted neutral tones',
    },
    relatedKeys: [],
  },
  {
    key: 'plywood-sheets',
    imageFile: 'plywood.jpg',
    title: 'Plywood Sheets',
    description:
      'Versatile construction-grade plywood sheets suitable for a wide range of applications. These sheets are engineered for strength and dimensional stability, perfect for subfloors, roofing, walls, and general construction.',
    price: 52.99,
    rating: 4.5,
    discount: 0,
    category: 'Wood & Lumber',
    stockQuantity: 80,
    specifications: {
      Dimensions: "4' x 8'",
      Thickness: '3/4 inch',
      Grade: 'CDX',
      Plies: '7-ply construction',
      Exposure: 'Exterior grade',
      Veneer: 'Softwood',
    },
    relatedKeys: ['premium-lumber-planks'],
  },
  {
    key: 'premium-cement-bags',
    imageFile: 'cement.jpg',
    title: 'Premium Cement Bags',
    description:
      'High-quality Portland cement bags designed for heavy-duty construction projects. Our premium cement offers exceptional strength, durability, and workability. Ideal for foundations, structural work, and general concrete applications. Each bag contains precisely measured and tested cement that meets international quality standards.',
    price: 24.99,
    rating: 5,
    discount: 20,
    category: 'Cement & Concrete',
    stockQuantity: 500,
    specifications: {
      Weight: '50 lbs per bag',
      Type: 'Portland Cement Type I/II',
      'Compressive Strength': '3500 PSI at 28 days',
      'Setting Time': '2-4 hours initial set',
      Coverage: 'Approximately 0.45 cubic feet',
      'Storage Life': '6 months in sealed bag',
    },
    relatedKeys: [],
  },
  {
    key: 'premium-lumber-planks',
    imageFile: 'planks.jpg',
    title: 'Premium Lumber Planks',
    description:
      'Premium kiln-dried lumber planks perfect for all your woodworking and construction needs. These high-grade wooden planks are carefully selected for strength and appearance. Suitable for framing, decking, furniture making, and various carpentry projects.',
    price: 89.99,
    rating: 4.5,
    discount: 20,
    category: 'Wood & Lumber',
    stockQuantity: 200,
    specifications: {
      Dimensions: '2" x 6" x 8\'',
      'Wood Type': 'Douglas Fir',
      Grade: 'Premium Select',
      'Moisture Content': '15% kiln-dried',
      Treatment: 'Pressure-treated option available',
      Quantity: 'Sold individually',
    },
    relatedKeys: ['plywood-sheets'],
  },
  {
    key: 'red-clay-bricks',
    imageFile: 'bricks.jpg',
    title: 'Red Clay Bricks',
    description:
      'Traditional red clay bricks manufactured to the highest standards. These durable bricks are perfect for walls, patios, pathways, and architectural features. Fire-hardened for exceptional strength and weather resistance.',
    price: 0.89,
    rating: 4,
    discount: 0,
    category: 'Bricks & Blocks',
    stockQuantity: 10000,
    specifications: {
      Dimensions: '8" x 4" x 2.25"',
      Material: 'Fire-hardened clay',
      'Compressive Strength': '3000+ PSI',
      'Water Absorption': 'Less than 8%',
      Color: 'Classic red',
      Weight: '4.5 lbs per brick',
    },
    relatedKeys: [],
  },
  {
    key: 'steel-i-beams',
    imageFile: 'i-beams.jpg',
    title: 'Steel I-Beams',
    description:
      'Heavy-duty structural steel I-beams engineered for maximum load-bearing capacity. These professional-grade beams are essential for large construction projects, building frames, and structural support applications.',
    price: 349.99,
    rating: 5,
    discount: 20,
    category: 'Steel & Metal',
    stockQuantity: 25,
    specifications: {
      Length: '20 feet',
      Profile: 'W10x49',
      Material: 'ASTM A992 Grade 50 Steel',
      Weight: '980 lbs',
      'Yield Strength': '50 ksi',
      Finish: 'Mill finish',
    },
    relatedKeys: [],
  },
];

export const SEED_PROMO_CODES = [
  { code: 'SAVE10', discountPercentage: 10, isActive: true },
  // Kept inactive on purpose to demonstrate is_active validation.
  { code: 'WELCOME5', discountPercentage: 5, isActive: false },
];
