export const GGD_INDUSTRY_CATEGORIES = [
  'Agriculture',
  'Automobile',
  'Beauty & Salon',
  'Construction',
  'Digital Services',
  'Education & Training',
  'Events & Entertainment',
  'Fashion & Clothing',
  'Finance & Insurance',
  'Food & Restaurants',
  'Health & Pharmacy',
  'Hospitality & Hotels',
  'Logistics & Delivery',
  'POS & Fintech',
  'Professional Services',
  'Real Estate',
  'Retail & Shopping',
  'Technology & IT',
] as const;

export type IndustryCategoryName = (typeof GGD_INDUSTRY_CATEGORIES)[number];

export type IndustryIconKey =
  | 'sprout'
  | 'car'
  | 'scissors'
  | 'hammer'
  | 'globe'
  | 'graduation-cap'
  | 'music'
  | 'shirt'
  | 'landmark'
  | 'utensils'
  | 'heart-pulse'
  | 'hotel'
  | 'truck'
  | 'smartphone'
  | 'briefcase'
  | 'building'
  | 'shopping-bag'
  | 'cpu';

export interface HiddenBusinessIdea {
  id: string;
  title: string;
  tagline: string;
  leveragedAsset: string;
  effortLevel: 'Low Setup' | 'Weekend Launch' | 'Partner Model';
  startupCapitalNgn: number;
  volumeLabel: string;
  defaultVolume: number;
  minVolume: number;
  maxVolume: number;
  volumeStep: number;
  defaultPriceNgn: number;
  minPriceNgn: number;
  maxPriceNgn: number;
  priceStepNgn: number;
  defaultMarginPct: number;
  launchSteps: [string, string, string];
  syndicateHook: string;
  bannerAdHeadline: string;
  bannerAdOffer: string;
}

export interface IndustryPlaybook {
  id: string;
  name: IndustryCategoryName;
  iconKey: IndustryIconKey;
  sectorSummary: string;
  existingAssetAnchor: string;
  ideas: HiddenBusinessIdea[];
}

export interface NairaSimulationInput {
  volume: number;
  priceNgn: number;
  marginPct: number;
  startupCapitalNgn: number;
}

export interface NairaSimulationResult {
  grossMonthlyNgn: number;
  netMonthlyProfitNgn: number;
  annualExtraProfitNgn: number;
  paybackMonths: number | null;
}

export function formatNaira(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  return `₦${safe.toLocaleString('en-NG')}`;
}

export function calculateMonthlyNairaSimulation(
  input: NairaSimulationInput
): NairaSimulationResult {
  const volume = Number.isFinite(input.volume) && input.volume > 0 ? input.volume : 0;
  const priceNgn = Number.isFinite(input.priceNgn) && input.priceNgn > 0 ? input.priceNgn : 0;
  const clampedMargin = Number.isFinite(input.marginPct)
    ? Math.min(95, Math.max(5, input.marginPct))
    : 40;
  const startupCapitalNgn =
    Number.isFinite(input.startupCapitalNgn) && input.startupCapitalNgn > 0
      ? input.startupCapitalNgn
      : 0;

  const grossMonthlyNgn = Math.round(volume * priceNgn);
  const netMonthlyProfitNgn = Math.round(grossMonthlyNgn * (clampedMargin / 100));
  const annualExtraProfitNgn = netMonthlyProfitNgn * 12;
  const paybackMonths =
    netMonthlyProfitNgn > 0
      ? Number(Math.max(0.1, startupCapitalNgn / netMonthlyProfitNgn).toFixed(1))
      : null;

  return {
    grossMonthlyNgn,
    netMonthlyProfitNgn,
    annualExtraProfitNgn,
    paybackMonths,
  };
}

export const HIDDEN_BUSINESS_INDUSTRIES: IndustryPlaybook[] = [
  {
    id: 'agriculture',
    name: 'Agriculture',
    iconKey: 'sprout',
    sectorSummary:
      'Turn farm output, cold-chain routes, and agro-byproducts into recurring city household packs.',
    existingAssetAnchor: 'Farm harvest, bulk sacks, delivery trips & off-grade produce',
    ideas: [
      {
        id: 'agri-estate-subscription',
        title: 'Estate Farm-Gate Food Basket Subscriptions',
        tagline: 'Bundle garri, local rice, palm oil, and beans directly for urban salary earners.',
        leveragedAsset: 'Existing harvest supply & weekly town transport runs',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 45000,
        volumeLabel: 'Households / month',
        defaultVolume: 35,
        minVolume: 5,
        maxVolume: 200,
        volumeStep: 5,
        defaultPriceNgn: 28000,
        minPriceNgn: 10000,
        maxPriceNgn: 85000,
        priceStepNgn: 1000,
        defaultMarginPct: 32,
        launchSteps: [
          'Package 3 fixed-price monthly food combos using your existing harvest inventory.',
          'Offer Friday estate drop-offs along your current market delivery route.',
          'Collect upfront monthly transfers via WhatsApp Broadcast and GGD Syndicate alerts.',
        ],
        syndicateHook:
          'Fresh farm-to-door monthly food baskets (Ofada rice, Ijebu garri & red oil) delivered straight to your estate every Friday. Message to book your slot!',
        bannerAdHeadline: 'Fresh Farm Food Baskets — Direct From Source, Zero Middleman Markup',
        bannerAdOffer: 'Save 18% on Monthly Estate Bundles · Friday Delivery',
      },
      {
        id: 'agri-waste-pellet-manure',
        title: 'Bagged Organic Manure & Poultry Litter Co-Product',
        tagline: 'Monetize crop residue, husks, and poultry droppings into urban gardener & fish-farm bags.',
        leveragedAsset: 'Daily farm waste already piled on site',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 25000,
        volumeLabel: '50kg Bags / month',
        defaultVolume: 90,
        minVolume: 10,
        maxVolume: 400,
        volumeStep: 5,
        defaultPriceNgn: 3500,
        minPriceNgn: 1500,
        maxPriceNgn: 10000,
        priceStepNgn: 250,
        defaultMarginPct: 72,
        launchSteps: [
          'Cure and dry poultry or livestock waste cleanly for 14 days to remove odour.',
          'Bag in branded 25kg/50kg woven sacks using idle farmhand hours.',
          'Pitch nearby horticulturists, estate landscapers, and vegetable growers.',
        ],
        syndicateHook:
          'Rich cured organic manure in sealed 50kg bags for estates, gardens & vegetable farms. Bulk pickup or dispatch available today!',
        bannerAdHeadline: 'Cured 50kg Organic Farm Manure — Boost Crop & Garden Yield Fast',
        bannerAdOffer: 'Wholesale Rates From 10+ Bags · Ready for Pickup',
      },
      {
        id: 'agri-dried-pepper-spice',
        title: 'Dehydrated Pepper, Ginger & Tomato Paste Jars',
        tagline: 'Convert bruised or peak-glut tomatoes and peppers into shelf-stable pantry jars.',
        leveragedAsset: 'Surplus harvest & off-grade fruits that usually spoil',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 60000,
        volumeLabel: 'Jars sold / month',
        defaultVolume: 140,
        minVolume: 20,
        maxVolume: 600,
        volumeStep: 10,
        defaultPriceNgn: 3200,
        minPriceNgn: 1500,
        maxPriceNgn: 8000,
        priceStepNgn: 250,
        defaultMarginPct: 54,
        launchSteps: [
          'Solar-dry or mill surplus peppers and tomatoes right at peak harvest.',
          'Seal in 250g tamper-evident jars with clean NAFDAC-ready labels.',
          'Cross-sell to busy Lagos/Abuja professionals and mini-marts.',
        ],
        syndicateHook:
          '100% pure stone-free dried pepper mix & sun-cured tomato jars — zero preservatives, 6-month shelf life. Order yours now!',
        bannerAdHeadline: 'Zero-Spoilage Pure Pepper & Ginger Spice Jars — Straight From Farm',
        bannerAdOffer: '3-Jar Family Pack + Doorstep Dispatch',
      },
      {
        id: 'agri-input-collective',
        title: 'Community Agro-Input & Soil-Test Agency Desk',
        tagline: 'Earn commission brokering certified seedlings, boosters, and knapsack rentals to neighbouring farmers.',
        leveragedAsset: 'Trust & foot traffic of neighbouring smallholders',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 30000,
        volumeLabel: 'Farmers served / month',
        defaultVolume: 45,
        minVolume: 10,
        maxVolume: 200,
        volumeStep: 5,
        defaultPriceNgn: 6500,
        minPriceNgn: 2000,
        maxPriceNgn: 25000,
        priceStepNgn: 500,
        defaultMarginPct: 40,
        launchSteps: [
          'Negotiate dealer discounts with verified seed and bio-fertilizer distributors.',
          'Pool neighbouring farmers’ pre-orders so you never hold dead inventory.',
          'Rent out your sprayers and moisture meters by the day for extra cash.',
        ],
        syndicateHook:
          'Farmers & agro-dealers: book certified seeds, sprayer rentals, and pooled fertilizer rates at wholesale cost without travelling to the city!',
        bannerAdHeadline: 'Certified Seeds & Farm Equipment Rental — Pooled Wholesale Rates',
        bannerAdOffer: 'Zero Middleman Fee · Same-Week Dispatch',
      },
    ],
  },
  {
    id: 'automobile',
    name: 'Automobile',
    iconKey: 'car',
    sectorSummary:
      'Turn waiting car owners, workshop bays, and scrap parts into high-margin recurring revenue.',
    existingAssetAnchor: 'Service bays, diagnostics tools, waiting drivers & scrap cores',
    ideas: [
      {
        id: 'auto-bolt-uber-retainer',
        title: 'Ride-Hailing Fleet Weekly Maintenance Club',
        tagline: 'Offer Bolt, Uber & InDrive drivers predictable weekly oil/brake check retainers.',
        leveragedAsset: 'Mechanic bays during quiet Monday–Wednesday mornings',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 35000,
        volumeLabel: 'Drivers on plan / month',
        defaultVolume: 30,
        minVolume: 5,
        maxVolume: 150,
        volumeStep: 5,
        defaultPriceNgn: 14000,
        minPriceNgn: 5000,
        maxPriceNgn: 40000,
        priceStepNgn: 1000,
        defaultMarginPct: 48,
        launchSteps: [
          'Create a ₦14,000/month Priority Care pass covering 2 express checkups, fluid top-ups & priority bay access.',
          'Sign up every ride-hailing driver visiting your street or junction.',
          'Send automated WhatsApp oil-change reminders 48 hours before due dates.',
        ],
        syndicateHook:
          'Bolt & Uber drivers: stop losing full days at the mechanic! Join our Monthly Priority Care Pass for 20-minute express checks & discounts.',
        bannerAdHeadline: 'Bolt & Uber Drivers: Zero-Queue Workshop Care From ₦14k/Month',
        bannerAdOffer: 'Free Computer Scan on First Visit',
      },
      {
        id: 'auto-mobile-ac-scan',
        title: 'Office-Park Mobile AC Regas & OBD-II Pre-Buy Inspection',
        tagline: 'Send one technician with your scanner and gas cylinder directly to office car parks.',
        leveragedAsset: 'Existing OBD-II scanner, AC manifold & skilled apprentice',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 50000,
        volumeLabel: 'Car checks / month',
        defaultVolume: 40,
        minVolume: 10,
        maxVolume: 160,
        volumeStep: 5,
        defaultPriceNgn: 18000,
        minPriceNgn: 8000,
        maxPriceNgn: 45000,
        priceStepNgn: 1000,
        defaultMarginPct: 64,
        launchSteps: [
          'Partner with corporate plazas or Tokunbo car buyers for on-site diagnostics.',
          'Charge a flat mobile convenience fee on top of AC gas or computer report.',
          'Deliver a clean WhatsApp PDF inspection checklist within 20 minutes.',
        ],
        syndicateHook:
          'Buying a Tokunbo car or need cold AC before traffic? Our mobile technician comes to your office/car lot with full OBD-II diagnostics!',
        bannerAdHeadline: 'Mobile AC Regas & Tokunbo Pre-Purchase Car Scan — We Come To You',
        bannerAdOffer: 'Instant PDF Fault Report · Same-Day Dispatch',
      },
      {
        id: 'auto-battery-core-buyback',
        title: 'Used Battery, Catalytic & Tyre Core Recovery Desk',
        tagline: 'Turn dead batteries and worn parts left in your workshop into guaranteed cashflow.',
        leveragedAsset: 'Scrap batteries, alternators & tyres customers leave behind',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 15000,
        volumeLabel: 'Units recovered / month',
        defaultVolume: 55,
        minVolume: 10,
        maxVolume: 250,
        volumeStep: 5,
        defaultPriceNgn: 8500,
        minPriceNgn: 3000,
        maxPriceNgn: 25000,
        priceStepNgn: 500,
        defaultMarginPct: 45,
        launchSteps: [
          'Offer motorists a ₦3,000–₦5,000 instant trade-in discount when they drop old batteries.',
          'Lock weekly off-take pricing with certified lead-acid and tyre recyclers.',
          'Accept dead cores from neighbouring mechanics for a per-unit margin.',
        ],
        syndicateHook:
          'Got dead car or inverter batteries sitting in your compound? Trade them in for instant cash or discount toward a fresh warranty battery!',
        bannerAdHeadline: 'Instant Cash Trade-In For Dead Car & Inverter Batteries',
        bannerAdOffer: 'Up to ₦12,000 Credit Toward New Warranty Battery',
      },
      {
        id: 'auto-waiting-lounge-detailing',
        title: 'Express Headlamp Restoration & Interior Steam Corner',
        tagline: 'Upsell 25-minute clarity & sanitizing packages while customers wait for mechanical jobs.',
        leveragedAsset: 'Customers already seated for 1–2 hours at your garage',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 40000,
        volumeLabel: 'Upsells / month',
        defaultVolume: 65,
        minVolume: 10,
        maxVolume: 250,
        volumeStep: 5,
        defaultPriceNgn: 7500,
        minPriceNgn: 3000,
        maxPriceNgn: 20000,
        priceStepNgn: 500,
        defaultMarginPct: 76,
        launchSteps: [
          'Train one wash-bay staff member on polymer headlamp clearing and vent steaming.',
          'Place a before/after photo stand right inside your customer waiting area.',
          'Offer 20% off when bundled with regular oil service.',
        ],
        syndicateHook:
          'Cloudy headlights at night? Restore crystal-clear beams + fresh AC vent sanitizing in 25 minutes flat while you wait!',
        bannerAdHeadline: '25-Min Crystal Headlamp Restoration & AC Vent Detox',
        bannerAdOffer: 'Bundle With Service & Save 20%',
      },
    ],
  },
  {
    id: 'beauty-salon',
    name: 'Beauty & Salon',
    iconKey: 'scissors',
    sectorSummary:
      'Convert chair time, hair-care expertise, and weekend owambe traffic into high-margin product & rental lines.',
    existingAssetAnchor: 'Booked chairs, loyal ladies, mirror space & styling skills',
    ideas: [
      {
        id: 'beauty-wig-revamp-drop',
        title: '48-Hour Wig Revamp, Tint & Frontal Maintenance Bar',
        tagline: 'Turn weekday morning downtime into high-margin wig laundry & lace customization.',
        leveragedAsset: 'Dryers, steamers, mannequins & stylists between walk-ins',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 30000,
        volumeLabel: 'Wigs revamped / month',
        defaultVolume: 48,
        minVolume: 10,
        maxVolume: 200,
        volumeStep: 4,
        defaultPriceNgn: 9500,
        minPriceNgn: 4000,
        maxPriceNgn: 25000,
        priceStepNgn: 500,
        defaultMarginPct: 78,
        launchSteps: [
          'Set 3 clear tiers: Wash & Silk Press, Lace Replacement, and Full Colour Revamp.',
          'Partner with 1 dispatch rider for office-to-salon wig pickup and drop-off.',
          'Post crisp 10-second before/after reels on WhatsApp Status & GGD.',
        ],
        syndicateHook:
          'Old wig looking stiff? Drop it off (or book rider pickup) and get it back bouncy, silky & freshly tinted in 48 hours!',
        bannerAdHeadline: '48-Hour Wig Laundry, Frontal Fix & Silk Revamp — Rider Pickup Available',
        bannerAdOffer: 'Revamp 2 Wigs, Get 1 Free Edge Treatment',
      },
      {
        id: 'beauty-private-label-oil',
        title: 'Salon-Branded Rosemary, Shea & Edge-Growth Oil Line',
        tagline: 'Bottle your proven salon hair-growth mix for every client leaving your chair.',
        leveragedAsset: 'Existing clients trusting your hair recommendations',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 55000,
        volumeLabel: 'Bottles sold / month',
        defaultVolume: 110,
        minVolume: 15,
        maxVolume: 500,
        volumeStep: 5,
        defaultPriceNgn: 4500,
        minPriceNgn: 2000,
        maxPriceNgn: 12000,
        priceStepNgn: 500,
        defaultMarginPct: 68,
        launchSteps: [
          'Buy dropper bottles in bulk (100ml) and formulate a consistent botanical blend.',
          'Apply the oil visibly during every braid/wash service so clients feel the quality.',
          'Display a neat counter stand at checkout with QR transfer pricing.',
        ],
        syndicateHook:
          'Thinning edges or dry scalp? Grab our salon-tested Botanical Rosemary & Chebe Growth Drops — visible fullness in 3 weeks!',
        bannerAdHeadline: 'Salon-Formulated Rosemary & Chebe Edge Elixir — Stop Breakage Fast',
        bannerAdOffer: 'Buy 2 Bottles & Get Free Scalp Massage Voucher',
      },
      {
        id: 'beauty-owambe-kit-rental',
        title: 'Bridal & Owambe Luxury Accessory + Gele Vault',
        tagline: 'Rent curated luxury handbags, hairpins, and pre-tied auto-geles instead of letting items sit.',
        leveragedAsset: 'Makeup/gele bookings happening every Friday & Saturday',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 75000,
        volumeLabel: 'Weekend rentals / month',
        defaultVolume: 28,
        minVolume: 5,
        maxVolume: 120,
        volumeStep: 2,
        defaultPriceNgn: 15000,
        minPriceNgn: 5000,
        maxPriceNgn: 45000,
        priceStepNgn: 1000,
        defaultMarginPct: 80,
        launchSteps: [
          'Stock 10 timeless pearl clutches, rhinestone hairpieces, and luxury auto-geles.',
          'Offer them as a ₦15,000 weekend rental add-on during makeup/gele appointments.',
          'Collect refundable caution deposits and inspect returns every Monday.',
        ],
        syndicateHook:
          'Saturday Owambe coming up? Rent luxury beaded auto-geles, crystal clutches & bridal hairpieces for a fraction of buying new!',
        bannerAdHeadline: 'Luxury Auto-Gele & Owambe Clutch Rentals — Slay Every Saturday Event',
        bannerAdOffer: 'Weekend Rental + Free Matching Earrings',
      },
    ],
  },
  {
    id: 'construction',
    name: 'Construction',
    iconKey: 'hammer',
    sectorSummary:
      'Monetize idle site machinery, leftover materials, and developer trust beyond single building contracts.',
    existingAssetAnchor: 'Power tools, scaffolding, site supervisors & offcut materials',
    ideas: [
      {
        id: 'const-weekend-tool-rental',
        title: 'Pro Scaffolding, Mixer & Hammer-Drill Weekend Hire',
        tagline: 'Rent out tools sitting idle between project phases to smaller artisans and landlords.',
        leveragedAsset: 'Existing site machinery & yard storage',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 20000,
        volumeLabel: 'Tool-days rented / month',
        defaultVolume: 42,
        minVolume: 8,
        maxVolume: 180,
        volumeStep: 2,
        defaultPriceNgn: 12000,
        minPriceNgn: 4000,
        maxPriceNgn: 40000,
        priceStepNgn: 1000,
        defaultMarginPct: 82,
        launchSteps: [
          'Engrave tool serial numbers and set clear daily hire rates + NIN verification.',
          'Circulate a simple WhatsApp rate card to local electricians, tilers, and foremen.',
          'Schedule pickup/return checks at 8am and 5pm from your existing storehouse.',
        ],
        syndicateHook:
          'Contractors & artisans: rent heavy-duty concrete mixers, scaffolding & rotary drills by the day at sharp yard rates!',
        bannerAdHeadline: 'Heavy-Duty Site Tools & Scaffolding Daily Hire — Ready For Pickup',
        bannerAdOffer: 'Rent 4 Days, Pay For 3 · Verified Artisans Welcome',
      },
      {
        id: 'const-leftover-finish-outlet',
        title: 'Surplus Tiles, Paint & Interlock Offcut Resale Yard',
        tagline: 'Turn leftover project boxes and unbroken pallets into cash for estate renovation jobs.',
        leveragedAsset: 'Surplus tiles, POP bags & paint buckets from closed sites',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 10000,
        volumeLabel: 'Lot bundles / month',
        defaultVolume: 22,
        minVolume: 4,
        maxVolume: 100,
        volumeStep: 2,
        defaultPriceNgn: 25000,
        minPriceNgn: 8000,
        maxPriceNgn: 80000,
        priceStepNgn: 1000,
        defaultMarginPct: 75,
        launchSteps: [
          'Sort leftover tiles, doors, and paint drums by batch and square meter coverage.',
          'List small-room "kitchen/toilet patch packs" at 30% below market price.',
          'Promote via GGD Banner Ads targeting landlords doing quick tenant turnarounds.',
        ],
        syndicateHook:
          'Renovating a BQ, shop, or bathroom? Grab genuine surplus Spanish/local tiles & paints at 30% off store price!',
        bannerAdHeadline: 'Discount Surplus Floor Tiles, Paint & Fittings — Up To 30% Off',
        bannerAdOffer: 'Ideal For Shops, BQs & Quick Renovations',
      },
      {
        id: 'const-solar-borehole-ready-kit',
        title: 'Pre-Handover Solar Conduit & Smart-Water Readiness Package',
        tagline: 'Upsell every building client a turnkey inverter-wiring and pressure-pump bundle before painting.',
        leveragedAsset: 'Active renovation & new-build homeowner clients',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 40000,
        volumeLabel: 'Sites upgraded / month',
        defaultVolume: 6,
        minVolume: 1,
        maxVolume: 30,
        volumeStep: 1,
        defaultPriceNgn: 145000,
        minPriceNgn: 50000,
        maxPriceNgn: 500000,
        priceStepNgn: 5000,
        defaultMarginPct: 34,
        launchSteps: [
          'Partner with a wholesale solar/pump vendor for contractor trade pricing.',
          'Include the "Energy & Water Readiness" option on page 2 of every building quote.',
          'Earn clean installation + equipment margin without waiting for extra bids.',
        ],
        syndicateHook:
          'Building or renovating? Add our clean pre-plaster Solar Inverter Conduit & Borehole Filtration bundle before wall painting!',
        bannerAdHeadline: 'Future-Proof Your Build: Clean Solar Wiring & Water Filtration Bundle',
        bannerAdOffer: 'Free Site Audit For Active Projects',
      },
    ],
  },
  {
    id: 'digital-services',
    name: 'Digital Services',
    iconKey: 'globe',
    sectorSummary:
      'Productize one-off freelance design, marketing, and tech tasks into predictable monthly retainers.',
    existingAssetAnchor: 'Past client list, templates, laptop setup & creative workflows',
    ideas: [
      {
        id: 'dig-whatsapp-catalog-automation',
        title: 'WhatsApp Business Storefront & Auto-Reply Setup Pack',
        tagline: 'Build product catalogs, quick-replies, and order forms for busy Nigerian offline shops.',
        leveragedAsset: 'Digital fluency & reusable Canva/WhatsApp templates',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 15000,
        volumeLabel: 'SMEs onboarded / month',
        defaultVolume: 18,
        minVolume: 3,
        maxVolume: 80,
        volumeStep: 1,
        defaultPriceNgn: 35000,
        minPriceNgn: 15000,
        maxPriceNgn: 100000,
        priceStepNgn: 2500,
        defaultMarginPct: 86,
        launchSteps: [
          'Package a 48-hour done-for-you setup: 20 catalog items, greeting script & Google Maps pin.',
          'Pitch beauty vendors, boutiques, and caterers already posting statuses manually.',
          'Add an optional ₦10,000/month catalog refresh retainer.',
        ],
        syndicateHook:
          'Stop typing prices 50 times a day! Get a pro WhatsApp Product Catalog, Google Maps pin & auto-reply flow built in 48 hours.',
        bannerAdHeadline: 'Turn Your WhatsApp Into An Auto-Selling Storefront In 48 Hours',
        bannerAdOffer: 'Includes Google Business Pin + 10 Promo Flyers',
      },
      {
        id: 'dig-monthly-flyer-reel-club',
        title: 'SME Monthly Promo Graphics & Short-Reel Subscription',
        tagline: 'Sell 12 branded flyers + 4 short status videos monthly to small brands on autopilot.',
        leveragedAsset: 'Reusable niche templates & existing design/editing tools',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 10000,
        volumeLabel: 'Retainer clients / month',
        defaultVolume: 20,
        minVolume: 4,
        maxVolume: 100,
        volumeStep: 2,
        defaultPriceNgn: 25000,
        minPriceNgn: 10000,
        maxPriceNgn: 75000,
        priceStepNgn: 2500,
        defaultMarginPct: 82,
        launchSteps: [
          'Design master brand kits for 5 local industries (food, real estate, fashion, logistics, salon).',
          'Batch-produce a full month of assets in 3 hours per client.',
          'Bundle GGD Banner Ad placement as a premium upsell.',
        ],
        syndicateHook:
          'Never run out of clean WhatsApp & IG promo flyers! Lock 12 custom designs + 4 status videos every month at one flat SME fee.',
        bannerAdHeadline: '12 Custom Business Flyers + 4 Status Reels Every Month — Zero Stress',
        bannerAdOffer: '48-Hour First Batch Delivery',
      },
      {
        id: 'dig-cac-brand-launch-box',
        title: 'CAC Business Name + Logo + Link-in-Bio Launch Bundle',
        tagline: 'Help side-hustlers formalize overnight with a single-invoice starter kit.',
        leveragedAsset: 'Existing clients starting new ventures',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 20000,
        volumeLabel: 'Launches / month',
        defaultVolume: 14,
        minVolume: 2,
        maxVolume: 60,
        volumeStep: 1,
        defaultPriceNgn: 48000,
        minPriceNgn: 25000,
        maxPriceNgn: 120000,
        priceStepNgn: 2500,
        defaultMarginPct: 48,
        launchSteps: [
          'Partner with an accredited CAC agent for fast business-name filings.',
          'Bundle logo, digital letterhead, and smart link page into one flat package.',
          'Cross-sell corporate bank-account readiness guidance.',
        ],
        syndicateHook:
          'Launch properly this week: CAC Registration + Clean Brand Logo + WhatsApp Order Link bundled into one affordable package!',
        bannerAdHeadline: 'Start Official: CAC Name + Pro Logo + Smart Bio Page In One Bundle',
        bannerAdOffer: 'Fast Filing · Built For Nigerian Hustlers',
      },
    ],
  },
  {
    id: 'education-training',
    name: 'Education & Training',
    iconKey: 'graduation-cap',
    sectorSummary:
      'Monetize empty classrooms after 3pm, teacher expertise, and past revision materials year-round.',
    existingAssetAnchor: 'Empty afternoon/weekend classrooms, lesson notes & parent base',
    ideas: [
      {
        id: 'edu-weekend-tech-jamb-clinic',
        title: 'Saturday Coding, JAMB CBT & Phonics Classroom Rentals',
        tagline: 'Use empty classrooms on evenings and Saturdays for paid mastery clinics.',
        leveragedAsset: 'Physical classrooms, desks, generator & security already paid for',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 40000,
        volumeLabel: 'Students enrolled / month',
        defaultVolume: 45,
        minVolume: 10,
        maxVolume: 250,
        volumeStep: 5,
        defaultPriceNgn: 12000,
        minPriceNgn: 4000,
        maxPriceNgn: 35000,
        priceStepNgn: 1000,
        defaultMarginPct: 62,
        launchSteps: [
          'Run a 4-Saturday Robotics/Excel or JAMB CBT Bootcamp from 9am to 1pm.',
          'Invite existing parents first via PTA WhatsApp announcements.',
          'Let external tutors revenue-share 60/40 if your own teachers want weekends off.',
        ],
        syndicateHook:
          'Weekend Kids Coding, Phonics & JAMB CBT Prep Clinic — small classes, real laptops, safe school premises. Limited seats!',
        bannerAdHeadline: 'Saturday Kids Coding & Exam Mastery Clinics — Enrolling Now',
        bannerAdOffer: '15% Sibling Discount · Safe Campus',
      },
      {
        id: 'edu-revision-vault-whatsapp',
        title: 'Recorded Revision Vault & Past-Question Audio Guides',
        tagline: 'Record your best teachers once and sell WhatsApp/Telegram access nationwide.',
        leveragedAsset: 'Existing lesson plans, mocks & top instructors',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 25000,
        volumeLabel: 'Digital passes / month',
        defaultVolume: 120,
        minVolume: 15,
        maxVolume: 800,
        volumeStep: 10,
        defaultPriceNgn: 3500,
        minPriceNgn: 1500,
        maxPriceNgn: 15000,
        priceStepNgn: 500,
        defaultMarginPct: 90,
        launchSteps: [
          'Record 25 concise 10-minute topic walkthroughs solving hard WAEC/IELTS/ICAN questions.',
          'Host privately with watermarked PDF mock sheets.',
          'Promote heavily through GGD Syndicate student & parent networks.',
        ],
        syndicateHook:
          'Pass WAEC/JAMB/ICAN faster: get 25 crystal-clear video breakdowns + solved past questions right on your phone!',
        bannerAdHeadline: 'Exam Revision Video Vault + Solved Mock Pack — Study Anywhere',
        bannerAdOffer: 'Instant Phone Access · One-Time Pass',
      },
      {
        id: 'edu-afterschool-homework-club',
        title: 'Working-Parents 3pm–6pm Supervised Homework & Meal Club',
        tagline: 'Solve working parents’ Lagos/Abuja traffic headache with safe late-afternoon supervision.',
        leveragedAsset: 'Existing school hall, supervisor staff & security till 6pm',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 30000,
        volumeLabel: 'Pupils on club / month',
        defaultVolume: 26,
        minVolume: 5,
        maxVolume: 120,
        volumeStep: 2,
        defaultPriceNgn: 22000,
        minPriceNgn: 8000,
        maxPriceNgn: 60000,
        priceStepNgn: 1000,
        defaultMarginPct: 58,
        launchSteps: [
          'Keep 2 teaching assistants on staggered 10am–6pm shifts to oversee homework.',
          'Partner with a hygienic caterer for a warm afternoon snack pack.',
          'Market directly to dual-income families in your neighbourhood.',
        ],
        syndicateHook:
          'Stuck in traffic till 6pm? Enrol your child in our Safe After-School Homework & Snack Club — assignments finished before pickup!',
        bannerAdHeadline: 'Safe After-School Homework Club (3pm–6pm) — Zero Stress For Working Parents',
        bannerAdOffer: 'Includes Warm Snack & Guided Study',
      },
    ],
  },
  {
    id: 'events-entertainment',
    name: 'Events & Entertainment',
    iconKey: 'music',
    sectorSummary:
      'Fill Monday–Thursday dry spells and capture extra margins on event gear, reels, and staffing.',
    existingAssetAnchor: 'Cameras, PA/LED gear, ushers & packed Saturday schedules',
    ideas: [
      {
        id: 'evt-weekday-dry-hire',
        title: 'Monday–Thursday Corporate & Church Gear Dry-Hire',
        tagline: 'Rent sound, lighting, stage risers & 360 booths during quiet mid-week days.',
        leveragedAsset: 'Event equipment sitting idle 5 days every week',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 15000,
        volumeLabel: 'Mid-week hires / month',
        defaultVolume: 14,
        minVolume: 2,
        maxVolume: 60,
        volumeStep: 1,
        defaultPriceNgn: 45000,
        minPriceNgn: 15000,
        maxPriceNgn: 200000,
        priceStepNgn: 5000,
        defaultMarginPct: 76,
        launchSteps: [
          'Create a 35%-off Monday–Thursday rate sheet for churches, campus events, and product launches.',
          'Bundle 1 junior sound/lighting tech so gear stays protected.',
          'Promote to HR teams and religious media coordinators.',
        ],
        syndicateHook:
          'Mid-week seminar, church program, or product launch? Get 35% off pro sound, LED & lighting gear Mon–Thu!',
        bannerAdHeadline: 'Pro Event Sound, Lights & 360 Booth — 35% Off Mon–Thu Mid-Week Hire',
        bannerAdOffer: 'Includes Setup Technician · Lagos & Environs',
      },
      {
        id: 'evt-same-day-reel-unit',
        title: 'Same-Day WhatsApp & Instagram Highlight Reel Upsell',
        tagline: 'Deliver a crisp 60-second vertical edit before the party ends so guests share immediately.',
        leveragedAsset: 'Event photographers/videographers already on location',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 20000,
        volumeLabel: 'Events upgraded / month',
        defaultVolume: 12,
        minVolume: 2,
        maxVolume: 50,
        volumeStep: 1,
        defaultPriceNgn: 55000,
        minPriceNgn: 20000,
        maxPriceNgn: 180000,
        priceStepNgn: 5000,
        defaultMarginPct: 74,
        launchSteps: [
          'Use an on-site mobile editor cutting smartphone/camera clips in CapCut during the reception.',
          'Send the viral vertical reel straight to the celebrant’s WhatsApp before 9pm.',
          'Offer it on every wedding, birthday, and corporate dinner invoice.',
        ],
        syndicateHook:
          'Don’t wait 6 weeks for event videos! Add our Same-Night Viral Highlight Reel & post your wedding/birthday before midnight.',
        bannerAdHeadline: 'Same-Night Event Highlight Reels — Delivered To Your Phone Before Party Ends',
        bannerAdOffer: 'Add To Any Booking · Instant Social Ready',
      },
      {
        id: 'evt-vendor-popup-market',
        title: 'Ticketed Brand Pop-Up & Side-Stall Curation',
        tagline: 'Sell 10–15 curated vendor tables inside concerts, sip-and-paints, or watch parties you host.',
        leveragedAsset: 'Your existing audience turnout & venue bookings',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 30000,
        volumeLabel: 'Vendor stalls / month',
        defaultVolume: 22,
        minVolume: 4,
        maxVolume: 100,
        volumeStep: 2,
        defaultPriceNgn: 25000,
        minPriceNgn: 10000,
        maxPriceNgn: 80000,
        priceStepNgn: 2500,
        defaultMarginPct: 80,
        launchSteps: [
          'Map out perimeter booth spaces around your next social/music/comedy event.',
          'Charge food, thrift, cocktail, and perfume vendors per table + give 2 promo mentions.',
          'Use GGD Banner Ads to fill stalls two weeks before event day.',
        ],
        syndicateHook:
          'Vendors: sell out to 400+ fun-seekers at our next Pop-Up & Live Night! Food, drinks, fashion & lifestyle tables open now.',
        bannerAdHeadline: 'Book Your Pop-Up Vendor Table — Reach 400+ Active Event Buyers',
        bannerAdOffer: 'Early-Bird Stall Slots · High Foot Traffic',
      },
    ],
  },
  {
    id: 'fashion-clothing',
    name: 'Fashion & Clothing',
    iconKey: 'shirt',
    sectorSummary:
      'Eliminate dead stock and turn fabric offcuts, tailoring skill, and showroom footfall into steady profits.',
    existingAssetAnchor: 'Sewing machines, fabric offcuts, walk-in shoppers & measurements',
    ideas: [
      {
        id: 'fash-offcut-accessories',
        title: 'Ankara & Adire Offcut Tote Bags, Laptop Sleeves & Bonnets',
        tagline: 'Turn floor scraps from custom tailoring into fast-selling gift items and corporate souvenirs.',
        leveragedAsset: 'Zero-cost leftover fabric scraps & apprentice sewing hours',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 25000,
        volumeLabel: 'Accessories sold / month',
        defaultVolume: 85,
        minVolume: 15,
        maxVolume: 400,
        volumeStep: 5,
        defaultPriceNgn: 4500,
        minPriceNgn: 2000,
        maxPriceNgn: 15000,
        priceStepNgn: 500,
        defaultMarginPct: 76,
        launchSteps: [
          'Batch-stitch matching Ankara laptop sleeves, satin-lined bonnets, and tote bags every Wednesday.',
          'Bundle a matching tote free or discounted when clients pick up bespoke outfits.',
          'Pitch HR/event planners looking for branded Nigerian conference souvenirs.',
        ],
        syndicateHook:
          'Handcrafted Ankara totes, padded laptop sleeves & silk-lined bonnets — bold Nigerian prints ready for gifting or bulk event orders!',
        bannerAdHeadline: 'Handcrafted Ankara Totes & Silk-Lined Bonnets — Retail & Event Souvenirs',
        bannerAdOffer: 'Bulk Event Orders From 20 Pieces',
      },
      {
        id: 'fash-express-alteration-club',
        title: '24-Hour Express Tailoring Fix & Steam-Press Membership',
        tagline: 'Serve busy bankers, tech workers, and online shoppers needing quick hem/zip/fitting fixes.',
        leveragedAsset: 'Existing industrial sewing machines & pressing irons',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 15000,
        volumeLabel: 'Alterations / month',
        defaultVolume: 75,
        minVolume: 15,
        maxVolume: 300,
        volumeStep: 5,
        defaultPriceNgn: 4000,
        minPriceNgn: 1500,
        maxPriceNgn: 15000,
        priceStepNgn: 500,
        defaultMarginPct: 84,
        launchSteps: [
          'Post a transparent 5-item menu: Trouser Hem, Dress Darting, Zip Swap, Suit Press, Button Fix.',
          'Partner with 3 Instagram RTW vendors whose buyers complain about sizing.',
          'Offer same-day turnaround for a small express fee.',
        ],
        syndicateHook:
          'Bought an outfit online that doesn’t fit right? Get pro 24-hour tailoring alterations & crisp steam-pressing without ruining the cut!',
        bannerAdHeadline: '24-Hour Express Clothing Alterations & Crisp Steam Press',
        bannerAdOffer: 'Fix 3 Outfits, Get 1 Hemming Free',
      },
      {
        id: 'fash-corporate-uniform-preorder',
        title: 'SME Branded Polo, Apron & Aso-Ebi Bulk Pre-Orders',
        tagline: 'Use your pattern library to produce 20–100 piece team uniforms on 70% upfront deposit.',
        leveragedAsset: 'Existing production line & embroidery/heat-press contacts',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 30000,
        volumeLabel: 'Bulk orders / month',
        defaultVolume: 6,
        minVolume: 1,
        maxVolume: 25,
        volumeStep: 1,
        defaultPriceNgn: 135000,
        minPriceNgn: 45000,
        maxPriceNgn: 600000,
        priceStepNgn: 5000,
        defaultMarginPct: 38,
        launchSteps: [
          'Prepare 3 sample uniform kits (Café Apron, Tech/Logistics Polo, Salon Tunic).',
          'Require 70% upfront payment so client money funds all fabric & print.',
          'Target restaurants, clinics, churches, and family Aso-Ebi groups.',
        ],
        syndicateHook:
          'Upgrade your team look! Branded staff polos, hospitality aprons & uniform Aso-Ebi sewn with neat embroidery — fast 7-day turnaround.',
        bannerAdHeadline: 'Custom Branded Staff Polos, Aprons & Aso-Ebi — 7-Day Production',
        bannerAdOffer: 'Free Logo Digitizing On 20+ Pieces',
      },
    ],
  },
  {
    id: 'finance-insurance',
    name: 'Finance & Insurance',
    iconKey: 'landmark',
    sectorSummary:
      'Layer recurring advisory retainers, micro-protection add-ons, and compliance packs onto client trust.',
    existingAssetAnchor: 'Financial credibility, KYC trust & salaried/SME customer base',
    ideas: [
      {
        id: 'fin-sme-bookkeeping-tax-desk',
        title: 'Monthly SME Bookkeeping & FIRS/LIRS Compliance Retainer',
        tagline: 'Turn tax-season panic into steady monthly income keeping small businesses bank-loan ready.',
        leveragedAsset: 'Financial literacy & accounting spreadsheets/software',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 20000,
        volumeLabel: 'SME retainers / month',
        defaultVolume: 16,
        minVolume: 3,
        maxVolume: 80,
        volumeStep: 1,
        defaultPriceNgn: 35000,
        minPriceNgn: 15000,
        maxPriceNgn: 120000,
        priceStepNgn: 2500,
        defaultMarginPct: 80,
        launchSteps: [
          'Offer weekly bank-statement categorization, profit P&L summary & monthly VAT/PAYE reminders.',
          'Pitch restaurants, boutiques, and agencies preparing for bank credit or grants.',
          'Deliver a crisp 1-page WhatsApp financial health scorecard every 1st Monday.',
        ],
        syndicateHook:
          'Avoid surprise tax penalties & know your true monthly profit! Subscribe to clean SME Bookkeeping + Monthly Tax Readiness from ₦35k.',
        bannerAdHeadline: 'Clean Monthly Bookkeeping & Tax Readiness For Nigerian SMEs',
        bannerAdOffer: 'First Month Audit Discount · Loan-Ready Books',
      },
      {
        id: 'fin-device-health-microcover',
        title: 'Phone Screen & Micro-Health Cover Referral Desk',
        tagline: 'Earn recurring commissions attaching micro-insurance policies to everyday phone/gadget or staff sales.',
        leveragedAsset: 'Existing customer advisory touchpoints',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 15000,
        volumeLabel: 'Policies issued / month',
        defaultVolume: 65,
        minVolume: 10,
        maxVolume: 400,
        volumeStep: 5,
        defaultPriceNgn: 4500,
        minPriceNgn: 1500,
        maxPriceNgn: 20000,
        priceStepNgn: 500,
        defaultMarginPct: 35,
        launchSteps: [
          'Onboard with licensed Nigerian insurtech API/agent portals (HMO micro-plans & gadget cover).',
          'Bundle a 1-tap health or screen protection option into client onboarding.',
          'Collect instant commission payouts on activations and renewals.',
        ],
        syndicateHook:
          'Protect your staff, shop & smartphone from unexpected bills with affordable monthly micro-health & screen cover plans!',
        bannerAdHeadline: 'Affordable Monthly Health & Smartphone Screen Protection — Instant Cover',
        bannerAdOffer: 'Plans From ₦1,500/Mo · Fast Digital Claims',
      },
      {
        id: 'fin-cooperative-esusu-admin',
        title: 'Digital Ajo / Cooperative Ledger & Payout Administration',
        tagline: 'Manage transparent thrift circles and staff cooperatives for a small management fee.',
        leveragedAsset: 'Community trust & financial administration systems',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 25000,
        volumeLabel: 'Active co-ops / month',
        defaultVolume: 10,
        minVolume: 2,
        maxVolume: 50,
        volumeStep: 1,
        defaultPriceNgn: 28000,
        minPriceNgn: 10000,
        maxPriceNgn: 100000,
        priceStepNgn: 2000,
        defaultMarginPct: 78,
        launchSteps: [
          'Set up verified digital ledgers, automated WhatsApp contribution receipts, and payout calendars.',
          'Target market associations, alumni groups, and 10–30 staff offices.',
          'Charge a flat 2% admin fee or monthly per-group management retainer.',
        ],
        syndicateHook:
          'Run your office or trader Ajo/Cooperative with zero Excel drama — automated receipts, clear payout tracking & transparent audit logs.',
        bannerAdHeadline: 'Transparent Digital Cooperative & Thrift Admin For Offices & Traders',
        bannerAdOffer: 'Automated Receipts & Zero Ledger Errors',
      },
    ],
  },
  {
    id: 'food-restaurants',
    name: 'Food & Restaurants',
    iconKey: 'utensils',
    sectorSummary:
      'Fill off-peak kitchen hours and turn signature flavours into packaged retail & office subscriptions.',
    existingAssetAnchor: 'Commercial kitchen, cooks, spice recipes & delivery riders',
    ideas: [
      {
        id: 'food-office-lunch-sub',
        title: 'Corporate Weekday Lunch & Protein Bowl Subscriptions',
        tagline: 'Lock Monday–Friday lunch budgets upfront from nearby bank, clinic, and tech staff.',
        leveragedAsset: 'Kitchen prep already cooking rice, swallows & proteins daily',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 30000,
        volumeLabel: 'Weekly subscribers / month',
        defaultVolume: 40,
        minVolume: 5,
        maxVolume: 200,
        volumeStep: 5,
        defaultPriceNgn: 24000,
        minPriceNgn: 10000,
        maxPriceNgn: 75000,
        priceStepNgn: 1000,
        defaultMarginPct: 44,
        launchSteps: [
          'Publish a rotating 5-day lunch menu with upfront 5-day or 20-day payment.',
          'Batch-dispatch all bowls to one office reception at 12:30pm to cut rider cost per meal.',
          'Give 1 free meal for every 5 colleagues referred.',
        ],
        syndicateHook:
          'Tired of expensive 1pm food delivery fees? Subscribe to fresh weekday office lunch packs delivered together at 12:30pm sharp!',
        bannerAdHeadline: 'Fresh Weekday Office Lunch Plans — Zero Individual Delivery Fees',
        bannerAdOffer: 'Save 20% On 20-Day Meal Passes',
      },
      {
        id: 'food-signature-sauce-jars',
        title: 'Bottled Ayamase, Ata-Dindin & Suya Spice Retail Jars',
        tagline: 'Jar the exact stew base and dry rubs diners already rave about so they buy them home.',
        leveragedAsset: 'Signature recipes & kitchen stove capacity before 11am',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 55000,
        volumeLabel: 'Jars sold / month',
        defaultVolume: 130,
        minVolume: 20,
        maxVolume: 600,
        volumeStep: 10,
        defaultPriceNgn: 4200,
        minPriceNgn: 1800,
        maxPriceNgn: 12000,
        priceStepNgn: 200,
        defaultMarginPct: 56,
        launchSteps: [
          'Slow-cook an extra batch of signature pepper sauce or smoky jollof base every Tuesday.',
          'Hot-fill into sterilized glass jars with attractive tamper bands.',
          'Display right beside your POS counter and push for diaspora gifting.',
        ],
        syndicateHook:
          'Take our restaurant flavour home! Ready-to-eat sealed Ayamase, Ata-Dindin & smoky Yaji spice jars now ready for pickup or dispatch.',
        bannerAdHeadline: 'Our Signature Pepper Sauce & Yaji Jars — Cook Restaurant Meals In 5 Mins',
        bannerAdOffer: 'Bundle 3 Jars & Save ₦1,500',
      },
      {
        id: 'food-midnight-cloud-brand',
        title: 'Late-Night Shawarma, Grill & Pasta Virtual Brand (7pm–11pm)',
        tagline: 'Run a second high-margin grill menu from your same kitchen after daytime restaurant hours.',
        leveragedAsset: 'Rent, freezers & kitchen already sitting silent after 7pm',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 45000,
        volumeLabel: 'Night orders / month',
        defaultVolume: 110,
        minVolume: 15,
        maxVolume: 500,
        volumeStep: 10,
        defaultPriceNgn: 6500,
        minPriceNgn: 2500,
        maxPriceNgn: 20000,
        priceStepNgn: 500,
        defaultMarginPct: 50,
        launchSteps: [
          'Keep the night menu focused on 4 fast-prep items (Shawarma, Loaded Fries, Peppered Wings, Pasta).',
          'Run WhatsApp-only + delivery app orders with 1 evening chef.',
          'Use geo-targeted GGD Banner Ads for neighbourhoods within 5km.',
        ],
        syndicateHook:
          'Craving hot shawarma, peppered wings & loaded fries tonight? Order from our 7pm–11pm Express Night Grill — piping hot dispatch!',
        bannerAdHeadline: '7pm–11pm Night Cravings: Hot Shawarma, Wings & Loaded Fries',
        bannerAdOffer: 'Free Drink On Night Orders Over ₦10k',
      },
    ],
  },
  {
    id: 'health-pharmacy',
    name: 'Health & Pharmacy',
    iconKey: 'heart-pulse',
    sectorSummary:
      'Shift from one-off drug dispensing to predictable chronic-care refills, screening corners, and corporate wellness.',
    existingAssetAnchor: 'Licensed pharmacy space, trusted pharmacists & patient trust',
    ideas: [
      {
        id: 'health-chronic-refill-concierge',
        title: 'Hypertension, Diabetes & Wellness Auto-Refill Club',
        tagline: 'Deliver monthly maintenance prescriptions automatically before patients miss a dose.',
        leveragedAsset: 'Existing walk-in patients buying repeat monthly medication',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 20000,
        volumeLabel: 'Subscribed patients / month',
        defaultVolume: 55,
        minVolume: 10,
        maxVolume: 300,
        volumeStep: 5,
        defaultPriceNgn: 16500,
        minPriceNgn: 5000,
        maxPriceNgn: 60000,
        priceStepNgn: 1000,
        defaultMarginPct: 36,
        launchSteps: [
          'Track refill due-dates in a simple WhatsApp calendar for every chronic-care buyer.',
          'Send a 3-day-prior polite reminder with 1-click rider delivery confirmation.',
          'Bundle quarterly blood-pressure or HbA1c checks free for loyal subscribers.',
        ],
        syndicateHook:
          'Never skip your BP, diabetes, or supplement refill! Join our Pharmacy Auto-Refill Care Club for sealed doorstep delivery every month.',
        bannerAdHeadline: 'Monthly Medication Auto-Refill & Free BP Tracking — Doorstep Delivery',
        bannerAdOffer: 'Genuine NAFDAC Stock · Pharmacist Support',
      },
      {
        id: 'health-walkin-vital-corner',
        title: '5-Minute BP, Glucose, BMI & Rapid Malaria Check Corner',
        tagline: 'Set up a clean 2-chair screening desk that generates instant walk-in fees and higher script trust.',
        leveragedAsset: 'Pharmacist/nurse presence & existing front-of-shop floor corner',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 45000,
        volumeLabel: 'Walk-in checks / month',
        defaultVolume: 150,
        minVolume: 20,
        maxVolume: 600,
        volumeStep: 10,
        defaultPriceNgn: 2500,
        minPriceNgn: 1000,
        maxPriceNgn: 10000,
        priceStepNgn: 250,
        defaultMarginPct: 72,
        launchSteps: [
          'Place a neat "Check Your BP & Blood Sugar in 5 Minutes" board at your entrance.',
          'Give customers a printed or WhatsApp Wellness Card tracking weekly readings.',
          'Recommend evidence-backed vitamins, glucometers, or doctor tele-consults when needed.',
        ],
        syndicateHook:
          'Know your numbers in 5 minutes! Walk in for quick BP, Blood Sugar & Malaria rapid screening — instant results with pharmacist guidance.',
        bannerAdHeadline: '5-Minute BP, Sugar & Rapid Health Check — Instant Pharmacist Guidance',
        bannerAdOffer: 'Walk-In Daily · Track Your Numbers',
      },
      {
        id: 'health-corporate-firstaid-retainer',
        title: 'Office, School & Factory First-Aid Box Restocking Plan',
        tagline: 'Supply and inspect workplace first-aid kits every quarter under an annual compliance retainer.',
        leveragedAsset: 'Wholesale pharmacy stock & commercial neighbourhood proximity',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 35000,
        volumeLabel: 'Corporate boxes / month',
        defaultVolume: 18,
        minVolume: 3,
        maxVolume: 90,
        volumeStep: 1,
        defaultPriceNgn: 22000,
        minPriceNgn: 8000,
        maxPriceNgn: 80000,
        priceStepNgn: 1000,
        defaultMarginPct: 45,
        launchSteps: [
          'Assemble standardized 25-item workplace safety kits matching regulatory inspection standards.',
          'Pitch every school, restaurant, gym, and factory within 5km of your store.',
          'Schedule quarterly expiry checks and automated restock billing.',
        ],
        syndicateHook:
          'Keep your school, office, or kitchen compliant & safe: we supply & restock complete First-Aid Boxes every month automatically.',
        bannerAdHeadline: 'Workplace & School First-Aid Box Supply + Auto Restocking',
        bannerAdOffer: 'Expiry-Checked Quarterly · Free Delivery',
      },
    ],
  },
  {
    id: 'hospitality-hotels',
    name: 'Hospitality & Hotels',
    iconKey: 'hotel',
    sectorSummary:
      'Turn vacant daytime rooms, lobby seating, and scenic corners into coworking, shoot-space, and shuttle income.',
    existingAssetAnchor: 'Empty daytime lounges, fast Wi-Fi, pool/rooftop & 24/7 power',
    ideas: [
      {
        id: 'hosp-daypass-cowork-power',
        title: '24/7 Power & Fiber Wi-Fi Remote Worker Day-Pass Lounge',
        tagline: 'Convert quiet weekday restaurant/lobby tables into productive work pods with coffee/lunch credit.',
        leveragedAsset: 'Existing generator power, AC, seating & internet already running',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 20000,
        volumeLabel: 'Day passes / month',
        defaultVolume: 95,
        minVolume: 15,
        maxVolume: 400,
        volumeStep: 5,
        defaultPriceNgn: 6500,
        minPriceNgn: 2500,
        maxPriceNgn: 20000,
        priceStepNgn: 500,
        defaultMarginPct: 78,
        launchSteps: [
          'Add 6 power extension strips to a quiet lounge wing and segment dedicated guest Wi-Fi.',
          'Price a ₦6,500 Work Day Pass (9am–6pm) including ₦2,500 kitchen/coffee voucher.',
          'Sell 10-day flex bundles to remote tech, media, and consulting workers nearby.',
        ],
        syndicateHook:
          'NEPA took light before your Zoom call? Work all day in our quiet AC hotel lounge with uninterrupted power, fast Wi-Fi & ₦2.5k coffee/lunch credit!',
        bannerAdHeadline: 'Work Without NEPA Stress: Hotel Coworking Day Pass + Lunch Credit',
        bannerAdOffer: '24/7 Power · Fast Wi-Fi · Quiet AC Zone',
      },
      {
        id: 'hosp-content-creator-shoot',
        title: 'Hourly Bridal, Fashion & Creator Photo-Shoot Slots',
        tagline: 'Monetize empty luxury suites, balconies, and poolsides between 11am checkout and 3pm check-in.',
        leveragedAsset: 'Aesthetic hotel rooms, stairs, pool & natural-light windows',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 10000,
        volumeLabel: 'Shoot slots / month',
        defaultVolume: 24,
        minVolume: 4,
        maxVolume: 100,
        volumeStep: 2,
        defaultPriceNgn: 28000,
        minPriceNgn: 10000,
        maxPriceNgn: 90000,
        priceStepNgn: 2000,
        defaultMarginPct: 88,
        launchSteps: [
          'Offer 2-hour mid-day creator/lookbook slots at a crisp hourly fee (zero overnight laundry cost!).',
          'Send a clean rate card to local photographers, stylists, and fashion brands.',
          'Require a refundable caution deposit and cap crew size at 5 people.',
        ],
        syndicateHook:
          'Photographers & Fashion Brands: book luxury hotel suites, poolsides & aesthetic balconies for crisp 2-hour lookbook or bridal shoots!',
        bannerAdHeadline: 'Book Aesthetic Hotel Suites & Poolsides For Hourly Brand Shoots',
        bannerAdOffer: 'Mid-Day Creator Slots · Zero Overnight Fee',
      },
      {
        id: 'hosp-airport-exec-shuttle',
        title: 'Guaranteed Airport Transfer & City Chauffeur Add-On',
        tagline: 'Capture high-margin airport pickup/drop-off fees instead of losing them to external taxis.',
        leveragedAsset: 'Existing incoming room bookings & vetted hotel driver pool',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 15000,
        volumeLabel: 'Airport trips / month',
        defaultVolume: 32,
        minVolume: 5,
        maxVolume: 120,
        volumeStep: 2,
        defaultPriceNgn: 30000,
        minPriceNgn: 12000,
        maxPriceNgn: 90000,
        priceStepNgn: 2000,
        defaultMarginPct: 40,
        launchSteps: [
          'Include a 1-tap "Add Safe Airport Pickup" checkbox inside every WhatsApp booking confirmation.',
          'Contract 3 reliable AC SUV/sedan drivers on fixed per-trip splits.',
          'Offer corporate guests full-day chauffeur packages for meetings.',
        ],
        syndicateHook:
          'Travelling in? Book stress-free vetted Airport Pickup & full-day AC car hire right alongside your room reservation!',
        bannerAdHeadline: 'Safe Vetted Airport Pickup & Executive City Rides — Book With Stay',
        bannerAdOffer: 'Fixed Transparent Rates · AC Vehicles',
      },
    ],
  },
  {
    id: 'logistics-delivery',
    name: 'Logistics & Delivery',
    iconKey: 'truck',
    sectorSummary:
      'Stop bikes and vans from running half-empty by layering parcel hubs, packaging supply, and return cargo.',
    existingAssetAnchor: 'Daily dispatch routes, office hub desk & return-trip space',
    ideas: [
      {
        id: 'log-ecom-fulfilment-shelf',
        title: 'Instagram Vendor Micro-Warehousing & Same-Day Fulfilment',
        tagline: 'Store fast-moving vendor stock at your central hub so orders dispatch in under 2 hours.',
        leveragedAsset: 'Spare office shelf space & dispatch riders already starting from your hub',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 35000,
        volumeLabel: 'Vendor stores / month',
        defaultVolume: 18,
        minVolume: 3,
        maxVolume: 80,
        volumeStep: 1,
        defaultPriceNgn: 25000,
        minPriceNgn: 10000,
        maxPriceNgn: 80000,
        priceStepNgn: 2500,
        defaultMarginPct: 74,
        launchSteps: [
          'Dedicate numbered shelf bins in your central office for 15–20 reliable online vendors.',
          'Charge a flat monthly shelf fee + discounted standard delivery per dropped parcel.',
          'Share daily end-of-day stock & COD remittance updates via WhatsApp.',
        ],
        syndicateHook:
          'Online vendors: stop losing sales to slow pickup! Store your best-sellers at our central hub for lightning 2-hour customer delivery.',
        bannerAdHeadline: 'Central Micro-Fulfilment Shelf — Deliver Customer Orders In 2 Hours',
        bannerAdOffer: 'Shelf Storage + Priority Dispatch Bundle',
      },
      {
        id: 'log-mailer-box-wholesale',
        title: 'Branded Poly-Mailer, Bubble Wrap & Box Stand For Shippers',
        tagline: 'Sell ready-to-seal packaging supplies on every pickup so vendors never delay riders.',
        leveragedAsset: 'Daily contact with e-commerce merchants shipping packages',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 50000,
        volumeLabel: 'Mailer packs / month',
        defaultVolume: 90,
        minVolume: 15,
        maxVolume: 400,
        volumeStep: 5,
        defaultPriceNgn: 4500,
        minPriceNgn: 1500,
        maxPriceNgn: 15000,
        priceStepNgn: 500,
        defaultMarginPct: 48,
        launchSteps: [
          'Stock 3 sizes of waterproof poly-mailers, kraft boxes, and fragility stickers.',
          'Have riders carry 5 starter packs in their box to sell right at vendor pickup.',
          'Offer 10% off delivery when vendors buy 100-piece packaging bundles.',
        ],
        syndicateHook:
          'Save your parcels from rain & transit damage! Order waterproof poly-mailers, carton boxes & fragile tape delivered by our rider.',
        bannerAdHeadline: 'Waterproof Poly-Mailers & Shipping Cartons — Delivered To Vendors',
        bannerAdOffer: 'Bundle 100 Mailers & Get Free Dispatch Credits',
      },
      {
        id: 'log-backhaul-return-cargo',
        title: 'Empty-Return Interstate & Outskirts Backhaul Matching',
        tagline: 'Sell discounted cargo space on return legs instead of burning fuel coming back empty.',
        leveragedAsset: 'Predictable daily/weekly return trips from major zones',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 10000,
        volumeLabel: 'Backhaul loads / month',
        defaultVolume: 28,
        minVolume: 5,
        maxVolume: 120,
        volumeStep: 2,
        defaultPriceNgn: 12000,
        minPriceNgn: 4000,
        maxPriceNgn: 45000,
        priceStepNgn: 1000,
        defaultMarginPct: 78,
        launchSteps: [
          'Post daily "Returning from Ikeja/Lekki/Abuja at 4pm — Empty Space Available" alerts.',
          'Offer wholesale shippers 25% off if they drop parcels at your return loading point.',
          'Track every consolidated waybill on a single sheet.',
        ],
        syndicateHook:
          'Sending cartons back into town today? Grab our 25% Discounted Return-Leg Cargo Slots before 4pm departure!',
        bannerAdHeadline: 'Save 25% On Return-Leg Bulk Cargo & Parcel Transport',
        bannerAdOffer: 'Verified Waybill · Daily Scheduled Routes',
      },
    ],
  },
  {
    id: 'pos-fintech',
    name: 'POS & Fintech',
    iconKey: 'smartphone',
    sectorSummary:
      'Transform thin cash-out commissions into high-margin neighbourhood service desks and micro-merchant hubs.',
    existingAssetAnchor: 'High daily street footfall, cash float & trusted kiosk counter',
    ideas: [
      {
        id: 'pos-utility-nin-support',
        title: 'NIN/BVN Slip, Data Reselling & Cable/Power Concierge Desk',
        tagline: 'Solve urgent digital errands for walk-in cash customers at ₦500–₦2,000 service fees.',
        leveragedAsset: 'Existing POS kiosk, smartphone/printer & daily queue traffic',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 25000,
        volumeLabel: 'Transactions / month',
        defaultVolume: 240,
        minVolume: 30,
        maxVolume: 1000,
        volumeStep: 10,
        defaultPriceNgn: 1200,
        minPriceNgn: 400,
        maxPriceNgn: 5000,
        priceStepNgn: 100,
        defaultMarginPct: 68,
        launchSteps: [
          'Put up a bold laminated sign listing "PHCN Tokens, DStv/GOtv, JAMB e-PIN, NIN Print & SME Data".',
          'Use wholesale VTU/utility APIs to earn both convenience fee and cashback margin.',
          'Cross-sell instantly to every person waiting for a POS withdrawal.',
        ],
        syndicateHook:
          'Fast NEPA tokens, cheap SME data, JAMB e-PINs & crisp plastic ID lamination right at your neighbourhood POS kiosk — zero queue!',
        bannerAdHeadline: 'Fast NEPA Tokens, Cheap SME Data & Digital Errands In 60 Seconds',
        bannerAdOffer: 'Instant Receipt · Trusted Local Desk',
      },
      {
        id: 'pos-parcel-pickup-point',
        title: 'Neighbourhood Parcel Drop-Off & Safe Pick-Up Locker Counter',
        tagline: 'Earn ₦400–₦800 per parcel holding packages for busy neighbours who are at work all day.',
        leveragedAsset: 'Secure kiosk open 8am–8pm daily with trusted operator',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 10000,
        volumeLabel: 'Parcels handled / month',
        defaultVolume: 160,
        minVolume: 20,
        maxVolume: 700,
        volumeStep: 10,
        defaultPriceNgn: 600,
        minPriceNgn: 300,
        maxPriceNgn: 2000,
        priceStepNgn: 100,
        defaultMarginPct: 90,
        launchSteps: [
          'Partner with 3 local dispatch riders & online buyers in your estate/street.',
          'Log incoming parcels with buyer phone number and release only via PIN/ID verification.',
          'Charge a flat ₦500–₦800 safe-keep pickup fee paid on collection.',
        ],
        syndicateHook:
          'Not home when dispatch arrives? Drop your parcels safely at our 8am–8pm neighbourhood POS Pick-Up Point for just ₦600!',
        bannerAdHeadline: 'Never Miss A Delivery Again: Safe Street Parcel Pick-Up Counter',
        bannerAdOffer: 'Open 8am–8pm Daily · PIN Verified Release',
      },
      {
        id: 'pos-paper-roll-accessory',
        title: 'POS Thermal Paper Rolls & Agent Terminal Stand Wholesale',
        tagline: 'Supply 10–30 fellow POS operators around your junction with thermal rolls, pouches & solar fans.',
        leveragedAsset: 'Direct street network of neighbouring POS operators',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 45000,
        volumeLabel: 'Packs sold / month',
        defaultVolume: 85,
        minVolume: 15,
        maxVolume: 400,
        volumeStep: 5,
        defaultPriceNgn: 3800,
        minPriceNgn: 1800,
        maxPriceNgn: 10000,
        priceStepNgn: 200,
        defaultMarginPct: 38,
        launchSteps: [
          'Buy wholesale cartons of 58mm thermal POS paper rolls and waterproof terminal covers.',
          'Deliver packs directly to operators within walking distance so they never close mid-day.',
          'Bundle power-banks and mini rechargeable umbrella fans on pay-small-small.',
        ],
        syndicateHook:
          'POS Agents: never run out of receipt paper at peak hours! Order crisp 58mm thermal rolls & terminal rain pouches delivered right to your stand.',
        bannerAdHeadline: 'Wholesale 58mm POS Paper Rolls & Rain Pouches — Street Delivery',
        bannerAdOffer: 'Bulk Pack Discounts · Same-Day Drop',
      },
    ],
  },
  {
    id: 'professional-services',
    name: 'Professional Services',
    iconKey: 'briefcase',
    sectorSummary:
      'Turn billable hours into scalable templates, virtual office retainers, and monthly advisory clubs.',
    existingAssetAnchor: 'Office address, legal/HR/consulting know-how & client archives',
    ideas: [
      {
        id: 'prof-contract-template-kit',
        title: 'Nigerian SME Legal, Employment & NDA Template Vault',
        tagline: 'Package your vetted agreements into self-serve editable packs for founders who cannot afford ₦250k retainers.',
        leveragedAsset: 'Existing vetted contracts already sitting on your hard drive',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 15000,
        volumeLabel: 'Vaults sold / month',
        defaultVolume: 40,
        minVolume: 5,
        maxVolume: 250,
        volumeStep: 5,
        defaultPriceNgn: 15000,
        minPriceNgn: 5000,
        maxPriceNgn: 50000,
        priceStepNgn: 1000,
        defaultMarginPct: 92,
        launchSteps: [
          'Sanitize 10 essential templates (Staff Offer, NDA, Vendor SLA, Tenancy, Freelance Contract).',
          'Add 2-minute plain-English Loom/PDF fill instructions for Nigerian law compliance.',
          'Upsell a 30-minute paid custom review call for complex deals.',
        ],
        syndicateHook:
          'Protect your business before trouble starts! Get 10 lawyer-vetted Nigerian Employment, NDA & Client Contract templates ready in Word/Docs.',
        bannerAdHeadline: '10 Vetted Nigerian SME Contract & HR Templates — Instant Download',
        bannerAdOffer: 'Save ₦200k+ In Legal Drafting Fees',
      },
      {
        id: 'prof-virtual-office-mail',
        title: 'Virtual Registered Business Address & Mail-Handling Plan',
        tagline: 'Sell prestigious corporate address access and mail scanning to remote founders working from home.',
        leveragedAsset: 'Your existing commercial office lease & receptionist desk',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 10000,
        volumeLabel: 'Active firms / month',
        defaultVolume: 25,
        minVolume: 4,
        maxVolume: 120,
        volumeStep: 1,
        defaultPriceNgn: 18000,
        minPriceNgn: 8000,
        maxPriceNgn: 50000,
        priceStepNgn: 1000,
        defaultMarginPct: 88,
        launchSteps: [
          'Offer registered business address use, courier/FIRS letter reception & WhatsApp photo scanning.',
          'Add 4 hours/month discounted boardroom access as a premium tier.',
          'Verify every client’s CAC & NIN cleanly at onboarding.',
        ],
        syndicateHook:
          'Need a verifiable Lagos/Abuja corporate address for bank & CAC filings? Subscribe to our Virtual Office & Mail-Scan plan from ₦18k/mo!',
        bannerAdHeadline: 'Prestigious Corporate Business Address & Mail Handling — From ₦18k/Mo',
        bannerAdOffer: 'Includes Meeting Room Access Option',
      },
      {
        id: 'prof-retainer-office-hours',
        title: 'Monthly Fractional Advisory & Compliance Check-In Club',
        tagline: 'Convert past one-off clients into low-touch monthly WhatsApp + 1-call retainers.',
        leveragedAsset: 'Past clients who occasionally message with "quick questions"',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 5000,
        volumeLabel: 'Monthly retainers',
        defaultVolume: 12,
        minVolume: 2,
        maxVolume: 50,
        volumeStep: 1,
        defaultPriceNgn: 60000,
        minPriceNgn: 20000,
        maxPriceNgn: 200000,
        priceStepNgn: 5000,
        defaultMarginPct: 90,
        launchSteps: [
          'Give past clients a clean ₦60,000/month Priority Advisory Pass (2 strategy calls + document checks).',
          'Set clear boundary rules: 24-hour WhatsApp response Monday–Friday.',
          'Eliminate unpaid "pick your brain" requests forever.',
        ],
        syndicateHook:
          'Keep an experienced business/compliance advisor on speed dial without full-time payroll — book our Monthly Priority Advisory Retainer.',
        bannerAdHeadline: 'On-Demand Executive Advisory & Contract Review — Flat Monthly Retainer',
        bannerAdOffer: '24-Hour Turnaround · Zero Payroll Overhead',
      },
    ],
  },
  {
    id: 'real-estate',
    name: 'Real Estate',
    iconKey: 'building',
    sectorSummary:
      'Capture recurring income after the keys are handed over—from shortlet staging to move-in utility bundles.',
    existingAssetAnchor: 'Vacant listings, new tenants, landlord contacts & property keys',
    ideas: [
      {
        id: 're-shortlet-staging-ops',
        title: 'Turnkey Shortlet Setup, Smart-Lock & Co-Hosting Management',
        tagline: 'Help diaspora or busy landlords convert empty apartments into high-yield Airbnb/shortlets.',
        leveragedAsset: 'Access to vacant residential units & landlord trust',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 40000,
        volumeLabel: 'Managed nights / month',
        defaultVolume: 60,
        minVolume: 10,
        maxVolume: 250,
        volumeStep: 5,
        defaultPriceNgn: 12000,
        minPriceNgn: 4000,
        maxPriceNgn: 40000,
        priceStepNgn: 1000,
        defaultMarginPct: 68,
        launchSteps: [
          'Offer landlords a 20% co-hosting management fee covering guest vetting, cleaning & restocking.',
          'Charge an upfront staging coordination fee to furnish/equip empty flats.',
          'Promote weekend staycations through GGD Banner Ads.',
        ],
        syndicateHook:
          'Landlords: don’t leave your apartment empty or stuck on low annual rent! Let us set up & manage high-yield Shortlet bookings for you.',
        bannerAdHeadline: 'Turn Empty Flats Into High-Yield Shortlets — Full Co-Hosting Management',
        bannerAdOffer: 'Guest Screening + Automated Weekly Payouts',
      },
      {
        id: 're-tenant-movein-utility-pack',
        title: 'New-Tenant Solar, Fiber Wi-Fi & Pest-Control Move-In Bundle',
        tagline: 'Earn clean referral/package commissions solving the first 3 headaches every new tenant faces.',
        leveragedAsset: 'Every renter or homebuyer collecting keys from your agency',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 10000,
        volumeLabel: 'Move-in bundles / month',
        defaultVolume: 14,
        minVolume: 2,
        maxVolume: 60,
        volumeStep: 1,
        defaultPriceNgn: 35000,
        minPriceNgn: 10000,
        maxPriceNgn: 120000,
        priceStepNgn: 2500,
        defaultMarginPct: 55,
        launchSteps: [
          'Negotiate partner commissions with a fumigation crew, inverter installer, and ISP agent.',
          'Present a neat "Move-In Ready Welcome Menu" right when rent payment clears.',
          'Coordinate all 3 services before the tenant’s furniture truck arrives.',
        ],
        syndicateHook:
          'Just got new apartment keys? Book our 1-Day Move-In Ready Pack: deep cleaning, fumigation, fiber Wi-Fi & inverter setup in 1 invoice!',
        bannerAdHeadline: 'Move-In Ready Pack: Cleaning, Fumigation & Fast Wi-Fi Before Unpacking',
        bannerAdOffer: 'Zero Agent Hassle · Same-Day Turnaround',
      },
      {
        id: 're-land-title-verification',
        title: 'Pre-Purchase Land Survey, Charting & Title Due-Diligence Desk',
        tagline: 'Monetize buyers who are scared of Omo-Onile or government acquisition before they pay millions.',
        leveragedAsset: 'Licensed surveyor/registry contacts & property buyer leads',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 20000,
        volumeLabel: 'Verifications / month',
        defaultVolume: 9,
        minVolume: 2,
        maxVolume: 40,
        volumeStep: 1,
        defaultPriceNgn: 65000,
        minPriceNgn: 25000,
        maxPriceNgn: 200000,
        priceStepNgn: 5000,
        defaultMarginPct: 48,
        launchSteps: [
          'Partner with an independent registered surveyor and property lawyer for 72-hour charting.',
          'Advertise verification-only services even to buyers inspecting lands from other agents.',
          'Convert clean reports into trusted future sales commissions.',
        ],
        syndicateHook:
          'Before you pay ₦1 for any land, verify! Get official Alausa/Registry charting, excision check & physical boundary inspection in 72 hours.',
        bannerAdHeadline: 'Verify Before You Buy Land: Official Charting & Title Check In 72 Hours',
        bannerAdOffer: 'Protect Millions · Independent Report',
      },
    ],
  },
  {
    id: 'retail-shopping',
    name: 'Retail & Shopping',
    iconKey: 'shopping-bag',
    sectorSummary:
      'Increase average basket value and monetize shopfront visibility with hampers, layaway, and wholesale boxes.',
    existingAssetAnchor: 'High-traffic shop counter, display shelves & loyal walk-ins',
    ideas: [
      {
        id: 'ret-checkout-gift-hampers',
        title: 'Pre-Packed Birthday, Get-Well & Seasonal Gift Hampers',
        tagline: 'Combine slow-moving high-margin items with bestsellers into ready-to-grab wrapped gift boxes.',
        leveragedAsset: 'Existing shelf stock & front-counter impulse visibility',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 30000,
        volumeLabel: 'Gift hampers / month',
        defaultVolume: 42,
        minVolume: 5,
        maxVolume: 200,
        volumeStep: 5,
        defaultPriceNgn: 18500,
        minPriceNgn: 7500,
        maxPriceNgn: 65000,
        priceStepNgn: 1000,
        defaultMarginPct: 46,
        launchSteps: [
          'Wrap 3 sample gift boxes (₦12k, ₦20k, ₦35k) with ribbons and printed note cards right at checkout.',
          'Take crisp photos for WhatsApp Status targeting busy corporate staff needing fast gifts.',
          'Offer corporate end-of-month staff birthday box contracts.',
        ],
        syndicateHook:
          'Need a classy birthday or appreciation gift fast? Grab our ready-wrapped Luxury Gift Boxes with custom note card & same-day dispatch!',
        bannerAdHeadline: 'Ready-To-Gift Birthday & Appreciation Hampers — Same-Day Dispatch',
        bannerAdOffer: 'Custom Note Included · From ₦12,000',
      },
      {
        id: 'ret-layaway-vip-club',
        title: 'Pay-Small-Small (3-Installment Layaway) VIP Shopping Club',
        tagline: 'Capture big-ticket buyers who have cashflow constraints without taking credit default risk.',
        leveragedAsset: 'Store inventory & trusted neighbourhood shoppers',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 10000,
        volumeLabel: 'Layaway orders / month',
        defaultVolume: 30,
        minVolume: 5,
        maxVolume: 150,
        volumeStep: 5,
        defaultPriceNgn: 45000,
        minPriceNgn: 15000,
        maxPriceNgn: 200000,
        priceStepNgn: 2500,
        defaultMarginPct: 34,
        launchSteps: [
          'Allow 40% lock-in deposit + two bi-weekly instalments; goods stay safely in store until 100% paid.',
          'Send gentle WhatsApp payment receipts and countdown reminders.',
          'Unlock 2x–3x larger ticket sales immediately with zero bad debt.',
        ],
        syndicateHook:
          'Lock today’s price before inflation! Reserve appliances, outfits & hampers with 40% down and finish balance over 30 days.',
        bannerAdHeadline: 'Lock Prices Today: Pay-Small-Small Layaway With 40% Deposit',
        bannerAdOffer: 'Zero Interest · Beat Price Increases',
      },
      {
        id: 'ret-kiosk-restock-box',
        title: 'Neighbouring Kiosk & Mini-Mart Curated Restock Box',
        tagline: 'Leverage your wholesale buying volume to supply 10–20 tiny street kiosks around you.',
        leveragedAsset: 'Your bulk supplier discounts & weekly stock deliveries',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 65000,
        volumeLabel: 'Kiosk boxes / month',
        defaultVolume: 36,
        minVolume: 6,
        maxVolume: 160,
        volumeStep: 2,
        defaultPriceNgn: 32000,
        minPriceNgn: 12000,
        maxPriceNgn: 100000,
        priceStepNgn: 2000,
        defaultMarginPct: 22,
        launchSteps: [
          'Assemble fast-moving starter packs (snacks, toiletries, drinks) saving kiosks a trip to main market.',
          'Deliver every Tuesday and Friday morning via a single keke/rider drop.',
          'Move higher inventory volume to unlock extra rebate tiers from distributors.',
        ],
        syndicateHook:
          'Street kiosks & mini-marts: skip morning market transport fare! Order fast-moving restock boxes delivered straight to your shop.',
        bannerAdHeadline: 'Wholesale Mini-Mart Restock Boxes — Direct Shop Delivery Twice Weekly',
        bannerAdOffer: 'Save Market Transport Costs',
      },
    ],
  },
  {
    id: 'technology-it',
    name: 'Technology & IT',
    iconKey: 'cpu',
    sectorSummary:
      'Replace unpredictable break-fix repairs with recurring SME uptime contracts, solar-internet care, and trade-ins.',
    existingAssetAnchor: 'Tech diagnostics gear, vendor contacts & commercial SME clients',
    ideas: [
      {
        id: 'tech-sme-uptime-retainer',
        title: 'Monthly SME Starlink, CCTV, POS & Network Care Retainer',
        tagline: 'Keep clinics, lounges, supermarkets, and offices online for a predictable monthly maintenance fee.',
        leveragedAsset: 'Existing IT troubleshooting skills & commercial client list',
        effortLevel: 'Low Setup',
        startupCapitalNgn: 25000,
        volumeLabel: 'SME sites / month',
        defaultVolume: 15,
        minVolume: 2,
        maxVolume: 60,
        volumeStep: 1,
        defaultPriceNgn: 45000,
        minPriceNgn: 20000,
        maxPriceNgn: 150000,
        priceStepNgn: 5000,
        defaultMarginPct: 78,
        launchSteps: [
          'Bundle 1 monthly preventive site visit (CCTV storage check, router/Starlink firmware, PC cleanup) + remote priority help.',
          'Pitch every business you previously installed CCTV or Wi-Fi for.',
          'Add quarterly inverter battery health diagnostics as a value anchor.',
        ],
        syndicateHook:
          'Never lose sales to dead CCTV or slow office Wi-Fi! Get monthly IT, Starlink & CCTV preventive care for your shop or office from ₦45k.',
        bannerAdHeadline: 'Zero-Downtime Office IT, CCTV & Starlink Monthly Maintenance',
        bannerAdOffer: '2-Hour Emergency Response · Fixed Monthly Fee',
      },
      {
        id: 'tech-refurb-tradein-desk',
        title: 'Verified Corporate Laptop Upgrade, SSD Boost & Trade-In Desk',
        tagline: 'Buy sluggish corporate laptops cheap, upgrade SSD/RAM in 30 mins, and resell with warranty.',
        leveragedAsset: 'Repair workbench, parts suppliers & student/freelancer buyers',
        effortLevel: 'Weekend Launch',
        startupCapitalNgn: 85000,
        volumeLabel: 'Upgrades & flips / month',
        defaultVolume: 24,
        minVolume: 4,
        maxVolume: 100,
        volumeStep: 2,
        defaultPriceNgn: 38000,
        minPriceNgn: 15000,
        maxPriceNgn: 120000,
        priceStepNgn: 2500,
        defaultMarginPct: 42,
        launchSteps: [
          'Offer "Make Your Slow Laptop 5x Faster in 45 Minutes" SSD + RAM upgrade packages.',
          'Accept clean old machines as trade-in credit toward higher-spec units.',
          'Issue a crisp 30-day warranty sticker to build unmatched buyer trust.',
        ],
        syndicateHook:
          'Laptop dragging? Don’t throw it away! Get a 45-minute NVMe SSD & RAM speed boost or trade in cleanly for a tested workhorse.',
        bannerAdHeadline: 'Make Your Laptop 5x Faster In 45 Mins — SSD Upgrade & Trade-In',
        bannerAdOffer: 'Data Preserved · 30-Day Hardware Warranty',
      },
      {
        id: 'tech-cyber-backup-kit',
        title: 'SME Cloud Backup, Microsoft 365 & WhatsApp Phishing Shield',
        tagline: 'Protect small companies from ransomware and staff laptop theft with automated cloud backups.',
        leveragedAsset: 'Cloud admin expertise & B2B buyer relationships',
        effortLevel: 'Partner Model',
        startupCapitalNgn: 15000,
        volumeLabel: 'Business seats / month',
        defaultVolume: 45,
        minVolume: 5,
        maxVolume: 250,
        volumeStep: 5,
        defaultPriceNgn: 8500,
        minPriceNgn: 3500,
        maxPriceNgn: 25000,
        priceStepNgn: 500,
        defaultMarginPct: 62,
        launchSteps: [
          'Configure automated Google Workspace / OneDrive backups + 2FA enforcement per staff device.',
          'Run a 20-minute staff WhatsApp/email scam awareness briefing on setup.',
          'Bill smoothly per staff seat every month or quarter.',
        ],
        syndicateHook:
          'One stolen laptop or phishing link shouldn’t wipe your company files! Set up automated Cloud Backups & 2FA protection for your team today.',
        bannerAdHeadline: 'Protect Your Business Data: Automated Cloud Backup & Staff 2FA Setup',
        bannerAdOffer: 'Audit & Setup In 24 Hours',
      },
    ],
  },
];

export function filterIndustries(
  query: string,
  industries: IndustryPlaybook[] = HIDDEN_BUSINESS_INDUSTRIES
): IndustryPlaybook[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return industries;

  return industries.filter((industry) => {
    if (
      industry.name.toLowerCase().includes(normalized) ||
      industry.sectorSummary.toLowerCase().includes(normalized) ||
      industry.existingAssetAnchor.toLowerCase().includes(normalized)
    ) {
      return true;
    }

    return industry.ideas.some(
      (idea) =>
        idea.title.toLowerCase().includes(normalized) ||
        idea.tagline.toLowerCase().includes(normalized) ||
        idea.leveragedAsset.toLowerCase().includes(normalized)
    );
  });
}

export const HIDDEN_BUSINESS_PROMO_DRAFT_KEY = 'ggd_hidden_biz_promo_draft';

export interface HiddenBusinessPromoDraft {
  industryName: IndustryCategoryName;
  ideaTitle: string;
  headline: string;
  offer: string;
  syndicatePitch: string;
  projectedMonthlyProfitNgn: number;
  channel: 'both' | 'syndicate' | 'banner';
  createdAt: string;
}

export function buildCampaignBriefText(params: {
  industryName: IndustryCategoryName;
  idea: HiddenBusinessIdea;
  simulation: NairaSimulationResult;
  volume: number;
  priceNgn: number;
  marginPct: number;
  channel: 'both' | 'syndicate' | 'banner';
}): string {
  const { industryName, idea, simulation, volume, priceNgn, marginPct, channel } = params;
  const channelLabel =
    channel === 'both'
      ? 'GGD Syndicate + GGD Banner Ads'
      : channel === 'syndicate'
      ? 'GGD Syndicate Promoters'
      : 'GGD Banner Ads';

  return [
    `GGD AD NETWORK — CAMPAIGN BRIEF`,
    `Industry: ${industryName}`,
    `Hidden Business: ${idea.title}`,
    `Leveraged Asset: ${idea.leveragedAsset}`,
    `Promotion Channel: ${channelLabel}`,
    ``,
    `NAIRA REVENUE TARGET`,
    `- Target Volume: ${volume.toLocaleString('en-NG')} (${idea.volumeLabel})`,
    `- Unit Pricing: ${formatNaira(priceNgn)}`,
    `- Est. Net Margin: ${marginPct}%`,
    `- Projected Monthly Profit: ${formatNaira(simulation.netMonthlyProfitNgn)}`,
    `- Projected Annual Profit: ${formatNaira(simulation.annualExtraProfitNgn)}`,
    ``,
    `GGD BANNER AD CREATIVE`,
    `Headline: ${idea.bannerAdHeadline}`,
    `Offer Subline: ${idea.bannerAdOffer}`,
    ``,
    `GGD SYNDICATE WHATSAPP HOOK`,
    `${idea.syndicateHook}`,
  ].join('\n');
}
