import React, { useState } from 'react';
import { MapPin, Navigation, Copy, Check, Clock, Phone, Building2, ExternalLink, ShieldCheck } from 'lucide-react';

export const OfficeLocationCard: React.FC = () => {
  const [copied, setCopied] = useState(false);
  const [showMapModal, setShowMapModal] = useState(false);

  const addressText = "23A Adebayo Doherty Road (also 23B), Junction with Admiralty Way, Lekki Phase 1, Lagos, Nigeria";
  const coordinates = { lat: 6.4474, lng: 3.4723 };

  const handleCopy = () => {
    navigator.clipboard.writeText(addressText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  const openDirections = () => {
    window.open(`https://www.google.com/maps/search/?api=1&query=23A+Adebayo+Doherty+Rd+Lekki+Phase+1+Lagos`, '_blank');
  };

  return (
    <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 text-white rounded-3xl p-6 md:p-8 shadow-2xl border border-indigo-500/20 relative overflow-hidden">
      {/* Decorative background glow */}
      <div className="absolute top-0 right-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute bottom-0 left-0 w-80 h-80 bg-blue-500/10 rounded-full blur-3xl pointer-events-none" />

      <div className="relative z-10">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div className="flex items-center space-x-3">
            <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-indigo-600 to-violet-500 flex items-center justify-center shadow-lg shadow-indigo-500/30">
              <Building2 className="w-6 h-6 text-white animate-pulse" />
            </div>
            <div>
              <div className="flex items-center space-x-2">
                <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 uppercase tracking-wider">
                  Global Headquarters
                </span>
                <span className="flex items-center text-xs text-emerald-400 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 mr-1.5 animate-ping" />
                  Open Now
                </span>
              </div>
              <h2 className="text-2xl font-bold tracking-tight mt-1 text-white">GGD Ad Network Office</h2>
            </div>
          </div>

          <div className="flex items-center space-x-3">
            <button
              onClick={handleCopy}
              className="flex items-center space-x-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-medium text-sm transition-all border border-white/10 shadow-sm active:scale-95"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4 text-indigo-300" />}
              <span>{copied ? 'Copied Address!' : 'Copy Address'}</span>
            </button>
            <button
              onClick={openDirections}
              className="flex items-center space-x-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white font-semibold text-sm transition-all shadow-lg shadow-indigo-600/30 active:scale-95"
            >
              <Navigation className="w-4 h-4" />
              <span>Get Directions</span>
            </button>
          </div>
        </div>

        {/* Address and details grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-6">
          {/* Address Details */}
          <div className="lg:col-span-2 bg-white/5 backdrop-blur-md rounded-2xl p-5 border border-white/10 flex flex-col justify-between">
            <div>
              <div className="flex items-start space-x-3 mb-4">
                <div className="p-2.5 rounded-xl bg-indigo-500/20 text-indigo-400 mt-0.5">
                  <MapPin className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-semibold text-lg text-white">23A Adebayo Doherty Road</h3>
                  <p className="text-indigo-200 text-sm mt-0.5">
                    (Also listed as <span className="font-semibold text-white">23B</span>), right at the junction with <span className="text-amber-300 font-semibold">Admiralty Way</span>, Lekki Phase 1, Lagos, Nigeria.
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/10 text-xs text-indigo-200">
                <div className="flex items-center space-x-2">
                  <Clock className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                  <span>Mon - Sat: 9:00 AM – 6:00 PM WAT</span>
                </div>
                <div className="flex items-center space-x-2">
                  <Phone className="w-4 h-4 text-indigo-400 flex-shrink-0" />
                  <span>+234 (0) 800 GGD NETWORK</span>
                </div>
              </div>
            </div>

            <div className="mt-4 pt-3 border-t border-white/10 flex items-center justify-between text-xs text-indigo-300">
              <span className="flex items-center">
                <ShieldCheck className="w-4 h-4 text-emerald-400 mr-1.5" />
                Verified Corporate Office & Visitor Center
              </span>
              <button
                onClick={() => setShowMapModal(true)}
                className="text-indigo-400 hover:text-indigo-200 underline font-medium flex items-center space-x-1"
              >
                <span>Expand Full Map</span>
                <ExternalLink className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Mini Interactive Map Preview */}
          <div className="relative rounded-2xl overflow-hidden border border-white/15 h-48 lg:h-auto bg-slate-950 shadow-inner group cursor-pointer" onClick={() => setShowMapModal(true)}>
            <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent z-10 pointer-events-none opacity-60" />
            
            {/* Embedded Live OpenStreetMap */}
            <iframe
              title="GGD Office Location Map"
              src="https://www.openstreetmap.org/export/embed.html?bbox=3.4680,6.4430,3.4770,6.4510&layer=mapnik&marker=6.4474,3.4723"
              className="w-full h-full border-0 filter contrast-125 opacity-85 group-hover:opacity-100 transition-opacity pointer-events-none"
              loading="lazy"
            />

            {/* Floating pin indicator badge */}
            <div className="absolute top-3 left-3 z-20 bg-slate-900/90 backdrop-blur-md px-3 py-1.5 rounded-lg border border-indigo-500/30 text-xs font-medium text-white shadow-lg flex items-center space-x-1.5">
              <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
              <span>Lekki Phase 1 HQ</span>
            </div>

            <div className="absolute inset-0 z-20 bg-indigo-950/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
              <span className="px-4 py-2 rounded-xl bg-indigo-600/90 text-white font-medium text-xs shadow-xl backdrop-blur-md transform translate-y-2 group-hover:translate-y-0 transition-transform">
                Click to Open Interactive Map
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Expanded Map Modal */}
      {showMapModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 md:p-6 animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-indigo-500/30 w-full max-w-4xl rounded-3xl overflow-hidden shadow-2xl flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-slate-950 border-b border-white/10 flex items-center justify-between">
              <div className="flex items-center space-x-3">
                <div className="w-9 h-9 rounded-xl bg-indigo-600 flex items-center justify-center">
                  <MapPin className="w-5 h-5 text-white" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-white">GGD Ad Network Headquarters</h3>
                  <p className="text-xs text-indigo-300">23A / 23B Adebayo Doherty Road, Junction with Admiralty Way, Lekki Phase 1</p>
                </div>
              </div>
              <button
                onClick={() => setShowMapModal(false)}
                className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors text-lg font-bold"
              >
                ✕
              </button>
            </div>

            <div className="relative flex-1 min-h-[400px] bg-slate-950">
              <iframe
                title="GGD Office Detailed Map"
                src="https://www.openstreetmap.org/export/embed.html?bbox=3.4650,6.4400,3.4800,6.4550&layer=mapnik&marker=6.4474,3.4723"
                className="w-full h-full border-0"
              />
            </div>

            <div className="px-6 py-4 bg-slate-950 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs text-slate-300 flex items-center space-x-2">
                <span className="font-semibold text-white">Landmark:</span>
                <span>Right at the junction with Admiralty Way, Lekki Phase 1, Lagos.</span>
              </div>
              <div className="flex items-center space-x-3 w-full sm:w-auto">
                <button
                  onClick={handleCopy}
                  className="flex-1 sm:flex-none px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-medium transition-colors"
                >
                  {copied ? 'Copied Address' : 'Copy Full Address'}
                </button>
                <button
                  onClick={openDirections}
                  className="flex-1 sm:flex-none px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors flex items-center justify-center space-x-1.5"
                >
                  <Navigation className="w-3.5 h-3.5" />
                  <span>Open in Google Maps</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
