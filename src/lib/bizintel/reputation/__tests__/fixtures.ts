import type { ReviewItem } from '../reputationIntel'

const mk = (n: number, text: string, extra: Partial<ReviewItem> = {}): ReviewItem => ({ id: `r${n}`, text, source: 'imported', ...extra })

export const MIXED_REVIEWS: ReviewItem[] = [
  mk(1, 'Fantastic haircut and the staff were so friendly. The stylist really listened to what I wanted.', { author: 'Ana P', rating: 5, permissionToQuote: true }),
  mk(2, 'Best balayage I have ever had. Lovely team, very welcoming, and the salon was spotless.', { author: 'Maria L', rating: 5, permissionToQuote: true }),
  mk(3, 'Loved my haircut. Friendly staff and great value for the price.', { author: 'Joe', rating: 5 }),
  mk(4, 'The haircut was good but I waited over an hour past my appointment time and nobody told me why. Terrible communication.', { author: 'Sam', rating: 3 }),
  mk(5, 'Waited 45 minutes after my booked time. The receptionist was rude and ignored my questions.', { author: 'Pat', rating: 1 }),
  mk(6, 'It was fine. Nothing special.', { rating: 3 }),
  mk(7, 'Overpriced for what you get, and the hidden fees on the bill were awful.', { rating: 2 }),
  mk(8, 'Wonderful colour treatment, the team explained everything clearly. Highly recommend the colour treatment.', { author: 'Dee', rating: 5, permissionToQuote: true }),
]

export const SARCASM_REVIEW: ReviewItem = mk(9, 'Oh great, another two hour wait. Thanks a lot for ruining my evening, really helpful.', { author: 'Lee', rating: 1, permissionToQuote: true })
