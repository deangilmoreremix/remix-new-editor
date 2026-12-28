/**
 * Industry test projects for the business-layout slice. Each entry is one realistic business with deliberately difficult data.
 * `difficulty` lists what is hard about it; `logo` is a shape (wide, extreme-wide, tall, extreme-tall, square, transparent, none) and `product`
 * a picture (landscape, portrait, none). Values are plain data: the runner (biz.mjs) renders every project at 16:9, 9:16, 1:1 and 4:5.
 */
const LONG_NAME = 'Henderson, Whitfield-Montgomery & Associates International Realty and Property Management Group of Greater Metropolitan Springfield'
const LONG_URL = 'https://www.averyveryverylongcompanynamedotcomforroofingandsiding.com/schedule-your-free-roof-inspection-appointment-today?utm_source=newsletter&utm_medium=email&gclid=EAIaIQobChMI'

export const INDUSTRIES = [
  { id: 'restaurant', industry: 'restaurants', layout: 'special-offer', logo: 'transparent', product: 'landscape', difficulty: ['accents', 'emoji', 'multi-line offer', 'transparent logo'],
    brand: { businessName: 'Café Zoë & Mañana 🍕', headline: 'Wood-fired pizza, made fresh daily', tagline: 'Crème brûlée · Açaí · Jalapeño', offer: '2 for 1 pizzas every Tuesday\n€9.99 lunch special\nKids eat free on Sundays', cta: 'Reserve a table', phone: '+33 1 42 68 53 00', website: 'cafezoe.fr/réservation' } },
  { id: 'real-estate', industry: 'real estate', layout: 'business-introduction', logo: 'extreme-wide', product: 'landscape', difficulty: ['very long name', 'long URL', 'extreme-wide logo'],
    brand: { businessName: LONG_NAME, headline: 'Find your dream home with Springfield\'s most trusted agents', offer: 'Free home valuation this month', cta: 'Book a viewing', phone: '+1 (413) 555-0100', website: LONG_URL, contactExtra: 'hello@hendersonwhitfield-realty.com   ·   @hendersonrealty' } },
  { id: 'automotive', industry: 'automotive', layout: 'product-showcase', logo: 'tall', product: 'landscape', difficulty: ['one-word name', 'big price', 'international phone', 'tall logo'],
    brand: { businessName: 'Zoom', headline: 'The all-new 2026 Roadster', tagline: 'Drive the future', offer: '$49,999 — save $5,000 today', cta: 'Book a test drive', phone: '+49 30 901820 ext. 4455', website: 'zoom.de' } },
  { id: 'fitness', industry: 'fitness', layout: 'special-offer', logo: 'none', product: 'portrait', difficulty: ['emoji', 'missing logo', 'portrait image'],
    brand: { businessName: '💪 IronCore 24/7', headline: 'No excuses. Just results.', offer: 'First month only $1', cta: 'Claim your free week', phone: '(555) 010-4444', website: 'ironcore.fit' } },
  { id: 'beauty', industry: 'beauty', layout: 'service-promotion', logo: 'wide', product: 'portrait', difficulty: ['accents', 'CJK mix', 'portrait image'],
    brand: { businessName: 'Séraphine Beauté Atelier', headline: 'Soins du visage & maquillage — 美容サロン', offer: 'Première visite −20 %', cta: 'Prenez rendez-vous', phone: '+33 6 12 34 56 78', website: 'seraphine-beaute.com/rendez-vous' } },
  { id: 'medical', industry: 'medical', layout: 'business-introduction', logo: 'square', product: 'none', difficulty: ['RTL', 'international phone', 'missing product image'],
    brand: { businessName: 'مركز النور الطبي المتخصص للعيون والأسنان', headline: 'رعاية صحية متكاملة لك ولعائلتك', offer: 'فحص مجاني لأول زيارة', cta: 'احجز موعدك الآن', phone: '+966 11 234 5678', website: 'alnoor-medical.sa' } },
  { id: 'dental', industry: 'dental', layout: 'business-introduction', logo: 'square', product: 'none', difficulty: ['CJK', 'missing product image'],
    brand: { businessName: '東京スマイル歯科クリニック', headline: '痛くない、安心の歯科治療をお約束します', offer: '初診の方限定 ホワイトニング50%オフ', cta: '無料カウンセリング予約', phone: '+81 3-1234-5678', website: 'tokyo-smile.jp' } },
  { id: 'roofing', industry: 'roofing', layout: 'business-introduction', logo: 'extreme-wide', product: 'landscape', difficulty: ['long URL', 'extreme-wide logo', 'long headline'],
    brand: { businessName: 'Summit Roofing', headline: 'Reliable roof repair and replacement for every home and every season of the year', offer: 'Free roof inspection', cta: 'Schedule your free estimate', phone: '+1 (555) 010-9999', website: LONG_URL } },
  { id: 'plumbing', industry: 'plumbing', layout: 'business-introduction', logo: 'none', product: 'none', difficulty: ['one-word name', 'missing website/phone/offer/logo/product'],
    brand: { businessName: 'Rooter', headline: 'Fast, friendly plumbing', cta: 'Call now' } },
  { id: 'hvac', industry: 'HVAC', layout: 'special-offer', logo: 'wide', product: 'landscape', difficulty: ['very long name', 'big price', 'multi-line offer'],
    brand: { businessName: 'The International Association of Certified Heating, Ventilation and Air Conditioning Contractors of Greater Springfield', headline: 'Comfort you can count on', offer: 'Save $2,500 on any new system\nFinancing from $59/month\n10-year parts and labour warranty', cta: 'Request your free in-home estimate', phone: '+1 (555) 010-2222', website: 'springfield-hvac-contractors.com' } },
  { id: 'landscaping', industry: 'landscaping', layout: 'service-promotion', logo: 'extreme-tall', product: 'portrait', difficulty: ['international phone', 'extreme-tall logo', 'portrait image'],
    brand: { businessName: 'GreenThumb Gardens', headline: 'Beautiful lawns, all year round', offer: 'Free garden design consultation', cta: 'Get a quote', phone: '+61 (0)2 9876 5432 ext 1234', website: 'greenthumb.com.au/quote' } },
  { id: 'ecommerce', industry: 'ecommerce', layout: 'product-showcase', logo: 'wide', product: 'landscape', difficulty: ['raw tokens', 'junk values', 'wide logo'],
    brand: { businessName: 'Nordic Home Store', headline: '{{firstname}}, your cart is waiting', tagline: 'undefined', offer: 'null', cta: 'Call undefined', phone: 'N/A', website: 'https://www.nordichome.store/?utm_source=ig&fbclid=IwAR0' } },
  { id: 'retail', industry: 'retail', layout: 'special-offer', logo: 'square', product: 'portrait', difficulty: ['big prices', 'emoji'],
    brand: { businessName: 'Megamart Outlet', headline: '🔥 Biggest sale of the year 🔥', offer: 'Up to 70% off\nFrom $1,299,999.00 → $899,999.00', cta: 'Shop now', phone: '1-800-555-0199', website: 'megamart.example/sale' } },
  { id: 'financial', industry: 'financial', layout: 'business-introduction', logo: 'wide', product: 'none', difficulty: ['very long name', 'accents', 'long URL'],
    brand: { businessName: 'Société Générale de Gestion Patrimoniale Müller-Østergaard & Partenaires', headline: 'Planification financière sur mesure', offer: 'Rendez-vous découverte offert', cta: 'Prendre rendez-vous', phone: '+41 44 123 45 67', website: LONG_URL } },
  { id: 'professional', industry: 'professional services', layout: 'business-introduction', logo: 'transparent', product: 'none', difficulty: ['RTL Hebrew', 'transparent logo'],
    brand: { businessName: "משרד עורכי דין כהן ושות'", headline: 'ייעוץ משפטי מקצועי לעסקים ולפרטיים', offer: 'פגישת ייעוץ ראשונה ללא עלות', cta: 'צרו קשר היום', phone: '+972 3-555-0123', website: 'cohen-law.co.il' } },
  { id: 'agency', industry: 'agencies', layout: 'business-introduction', logo: 'transparent', product: 'landscape', difficulty: ['one-word name', 'CJK + Latin mix', 'transparent logo'],
    brand: { businessName: 'NOVA', headline: 'Brand strategy × デザイン × 映像制作', tagline: 'We make brands unmissable', offer: 'Free 30-minute creative audit', cta: 'Start a project', phone: '+44 (0)20 7946 0958', website: 'nova.agency' } },
  { id: 'local-services', industry: 'local services', layout: 'business-introduction', logo: 'none', product: 'none', difficulty: ['almost every field missing'],
    brand: { businessName: "Dave's Handyman", cta: '' } },
]
// ASPECTS=4:3,21:9 runs only the two newer shapes (default: the standard four).
export const ASPECTS = process.env.ASPECTS ? process.env.ASPECTS.split(',') : ['16:9', '9:16', '1:1', '4:5']
