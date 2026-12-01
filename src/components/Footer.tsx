import type { AppView } from '../types/index.ts';

interface FooterProps {
  onNavigate: (view: AppView) => void;
}

export function Footer({ onNavigate }: FooterProps) {
  return (
    <footer className="w-full bg-surface-container-low mt-auto border-t border-outline-variant/20">
      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-8 pb-8 border-b border-outline-variant/30">
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center gap-2">
              <div className="w-9 h-9 rounded-xl bg-primary-container flex items-center justify-center text-on-primary">
                <span className="material-symbols-outlined text-[20px]">lunch_dining</span>
              </div>
              <span className="text-xl tracking-tight font-extrabold text-on-surface">
                Crave<span className="text-primary-container">Hub</span>
              </span>
            </div>
            <p className="text-sm text-on-surface-variant max-w-sm leading-relaxed">
              Taste delivered lightning-fast across Bengaluru. Explore premier kitchens, track live courier routes on Google Maps, and ask our Places &amp; Routes Concierge anything.
            </p>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface">Explore</h4>
            <ul className="space-y-2 text-sm text-on-surface-variant">
              <li>
                <button type="button" onClick={() => onNavigate('explore')} className="hover:text-primary transition-colors cursor-pointer">
                  Top Restaurants
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('agent')} className="hover:text-primary transition-colors cursor-pointer">
                  Google Maps Concierge
                </button>
              </li>
              <li>
                <button type="button" onClick={() => onNavigate('offers')} className="hover:text-primary transition-colors cursor-pointer">
                  Deals &amp; Coupons
                </button>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface">Bengaluru Zones</h4>
            <ul className="space-y-2 text-sm text-on-surface-variant">
              <li>Koramangala 3rd–7th Block</li>
              <li>Indiranagar &amp; 100ft Rd</li>
              <li>Church Street &amp; MG Road</li>
              <li>HSR Layout &amp; Bellandur</li>
            </ul>
          </div>

          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-on-surface">Food Safety</h4>
            <ul className="space-y-2 text-sm text-on-surface-variant">
              <li>FSSAI Verified Kitchens</li>
              <li>Contactless Doorstep PIN</li>
              <li>Real-Time Route ETA</li>
            </ul>
          </div>
        </div>

        <div className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-on-surface-variant">
          <p>© {new Date().getFullYear()} CraveHub Bengaluru. All rights reserved.</p>
          <p>Live mapping &amp; routing powered by Google Maps Platform</p>
        </div>
      </div>
    </footer>
  );
}
