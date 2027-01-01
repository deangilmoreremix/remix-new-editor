// Customer testimonial videos. Each result is what that customer reported; keep the disclaimer with them.
const STORIES = [
  { id: 'charles', name: 'Charles Edgerton', result: '$10,480 a month on a 12-month RV company agreement' },
  { id: 'daniel', name: 'Daniel Isaiah Shalach', result: 'Clients paying $1,497 to $1,997 a month' },
  { id: 'terri', name: 'Terri Bork', result: '$1,494 a month from six insurance agents' },
  { id: 'jason', name: 'Jason Prunty', result: 'Almost 1,100 clicks in 2 days' },
  { id: 'mike', name: 'Mike Larouche', result: 'Two recurring deals at $2,000 a month' },
  { id: 'mark', name: 'Mark Graff', result: 'Offered $2,000 a month by a financial planning company' },
  { id: 'maya', name: 'Maya Swamy', result: 'Two orders at $399 each' },
  { id: 'louie', name: 'Louie Feher-Peiker', result: '$200 plus up to 12 room nights a year' },
  { id: 'kimberly', name: 'Kimberly Schick-Puddicombe', result: '$5,775 a month in recurring business' },
  { id: 'adam', name: 'Adam Kopacsy', result: '$179 agreed for a two-week personalization trial' }
];

export function CustomerStoriesSection() {
  const section = document.createElement('section');
  section.id = 'customer-stories';
  section.className = 'py-24 px-4 bg-[#020205]';
  section.setAttribute('aria-labelledby', 'customer-stories-title');
  section.innerHTML = `
    <div class="mx-auto max-w-6xl">
      <h2 id="customer-stories-title" class="text-center text-3xl md:text-5xl font-bold text-white">What customers reported after using personalized video</h2>
      <div class="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        ${STORIES.map((s) => `
          <figure class="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03]">
            <video class="aspect-video w-full bg-black" controls playsinline preload="none"
              poster="/testimonials/${s.id}.jpg" src="/testimonials/${s.id}.mp4" aria-label="${s.name}: ${s.result}">
              <track kind="captions" srclang="en" label="English" src="/testimonials/${s.id}.vtt">
            </video>
            <figcaption class="p-4">
              <div class="font-semibold text-white">${s.name}</div>
              <div class="text-sm text-gray-400">${s.result}</div>
            </figcaption>
          </figure>`).join('')}
      </div>
      <p class="mt-8 text-center text-sm text-gray-400">Results reported by customers using VideoRemix. They are not typical, and individual results vary.</p>
    </div>`;

  // One story at a time.
  const videos = Array.from(section.querySelectorAll('video'));
  videos.forEach((v) => v.addEventListener('play', () => videos.forEach((o) => { if (o !== v) o.pause(); })));
  section.cleanup = () => videos.forEach((v) => v.pause());
  return section;
}

export default CustomerStoriesSection;
