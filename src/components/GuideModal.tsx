import React from 'react';
import gameBanner from '../assets/images/aetheria_game_banner_1790511715234.jpg';

export interface GuideModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const GuideModal: React.FC<GuideModalProps> = ({ isOpen, onClose }) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 bg-black/65 backdrop-blur-sm flex items-center justify-center z-50 pointer-events-auto p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900/95 border border-white/15 px-5 py-4 rounded-2xl text-xs max-w-[390px] w-full text-slate-300 shadow-2xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <img
          src={gameBanner}
          alt="Aetheria 2.5D Realm"
          referrerPolicy="no-referrer"
          className="w-full rounded-lg mb-2.5 border border-white/15 block aspect-[16/9] object-cover"
        />
        <h3 className="mb-1.5 text-rose-500 text-xs font-bold flex justify-between items-center">
          <span>Divine Instructions</span>
          <button
            onClick={onClose}
            aria-label="Close guide"
            className="bg-transparent border-0 text-slate-400 hover:text-slate-200 cursor-pointer text-sm leading-none"
          >
            ✕
          </button>
        </h3>
        <div className="my-1">
          • <b>2.5D Isometric World &amp; Ecology:</b> Elevated terrain with growing forests (Sapling
          → Ancient), finite depleting ore mines, and wild herds stalked by settlement Hunters.
        </div>
        <div className="my-1">
          • <b>10 Epochs of Human History:</b> Advance from Stone Age tribes to Orbital civilizations
          via Civic Growth &amp; Scholar Knowledge Points, enacting historical Governments, Social
          Laws, and Era Crisis countermeasures inside <b>Chancellery (C)</b>.
        </div>
        <div className="my-1">
          • <b>Epoch Structures &amp; Upgrades (Lv 1–3):</b> Unlock Windmills, Inns, Libraries,
          Apothecaries, Citadels, Banks, Academies, Factories, Rail Depots, Research Labs, Radars,
          Nuclear Plants, Silos, Data Hubs &amp; Fusion Launchpads!
        </div>
        <div className="my-1">
          • <b>Atomic Deterrence &amp; Infrastructure:</b> Warhead enrichment unlocks at Epoch 8
          with a <b>Factory + Nuclear Plant + Uranium/Ore</b> (boosted by Labs &amp; Silos);
          MAD deterrence counters rival strikes while autonomous nukes fire only as a last resort.
        </div>
        <div className="my-1">
          • <b>Deep Diplomacy (W):</b> Scarcity Trade &amp; Non-Aggression Pacts, nuclear
          proliferation sanctions, ultimatums, Tributary Vassalage, and third-party Peace
          Mediation.
        </div>
        <div className="my-1">
          • <b>Naval Fleets &amp; Map Lenses (M):</b> Coastal Docks launch Era-scaled Warships
          (Longships → Frigates → Ironclads → Destroyers) that clash at sea, raid enemy barges,
          and bombard shores. Press <b>M</b> to cycle <b>Diplomacy</b>, <b>Epochs</b>,{' '}
          <b>Trade &amp; Sea</b>, <b>Density</b>, <b>Prosperity</b>, and <b>Creed</b> lenses.
        </div>
        <div className="my-1">
          • <b>Rail Convoys &amp; Radar SAM Defense:</b> Epoch 7+ Rail Depots dispatch clickable
          Steam Freight &amp; Electric Maglev trains (raidable in wartime), while Lv 1–3{' '}
          <b>Radar Stations</b> shoot down hostile aircraft, drones, and incoming missiles!
        </div>
        <div className="my-1">
          • <b>Divine Sculpting, Wonders &amp; Scenarios:</b> Shape worlds with{' '}
          <b>🏔️ Raise / 🕳️ Lower</b> terrain tools and <b>🏛️ Inspire Wonder</b>, toggle{' '}
          <b>🎧 Ambient</b> soundscapes &amp; warm night cityscapes, or launch any curated{' '}
          <b>Start Screen Scenario</b>.
        </div>
        <div className="my-1">
          • <b>Spectator Controls &amp; Summary:</b> Use <b>⚔️ Next Battle</b> to jump to active
          fronts, click any citizen, train, ship, warband, or beast to <b>Follow</b>, or open{' '}
          <b>🌌 Summary</b> to track Epochs, Great Wonders, and Hall of Legends.
        </div>
        <div className="my-1">
          • <b>Drag</b> or <b>Arrow Keys</b> (+<b>Shift</b> boost) to pan · <b>Scroll</b> or{' '}
          <b>+ / -</b> to zoom · <b>[ / ]</b> speed · <b>1-0</b> tools · <b>M</b> lenses ·{' '}
          <b>W</b> diplomacy · <b>Spacebar</b> pause
        </div>
      </div>
    </div>
  );
};

export default GuideModal;
