export type WeatherMode = 'clear' | 'mist' | 'rain' | 'storm';

export type CameraPreset = 'overview' | 'canopy' | 'forestFloor' | 'macro';

export type FloraSpecies = 'fern' | 'succulent' | 'mushroom' | 'blossom';

export type InteractionMode = 'inspect' | 'plant';

export type DockTab = 'lighting' | 'weather' | 'flora' | 'camera';

export interface SpecimenInfo {
  id: string;
  commonName: string;
  latinName: string;
  category: string;
  notes: string;
  hydrationNeeds: string;
  userPlanted: boolean;
}

export interface TerrariumControlsState {
  timeOfDay: number; // 0 - 24 hours
  autoCycle: boolean;
  cycleSpeed: number; // 0.5x - 4x
  weatherMode: WeatherMode;
  humidity: number; // 20 - 100 %
  ventOpen: boolean;
  interactionMode: InteractionMode;
  plantSpecies: FloraSpecies;
  cameraPreset: CameraPreset;
  audioEnabled: boolean;
}

export const SPECIMEN_CATALOG: Record<
  FloraSpecies | 'driftwood' | 'slate' | 'moss' | 'pool',
  Omit<SpecimenInfo, 'id' | 'userPlanted'>
> = {
  fern: {
    commonName: 'Boston Sword Fern',
    latinName: 'Nephrolepis exaltata',
    category: 'Pteridophyte',
    notes: 'Arching pinnate fronds unfurl from a central fibrous rhizome and sway in humid drafts.',
    hydrationNeeds: 'High humidity · Indirect filtered light',
  },
  succulent: {
    commonName: 'Emerald Rosette',
    latinName: 'Echeveria elegans',
    category: 'Crassulaceae',
    notes: 'Waxy farina-coated leaves store moisture in tight spiral phyllotaxis near sunlit stones.',
    hydrationNeeds: 'Moderate moisture · Warm sunbeams',
  },
  mushroom: {
    commonName: 'Luminous Mycena',
    latinName: 'Mycena chlorophos',
    category: 'Fungi',
    notes: 'Saprotrophic bell caps release a soft emerald bioluminescence as dusk settles.',
    hydrationNeeds: 'Damp humus · Shaded understory',
  },
  blossom: {
    commonName: 'Woodland Bellflower',
    latinName: 'Campanula rotundifolia',
    category: 'Angiosperm',
    notes: 'Slender arching stems lift delicate five-lobed blossoms above the mossy floor.',
    hydrationNeeds: 'Balanced mist · Morning light',
  },
  driftwood: {
    commonName: 'Weathered Bogwood',
    latinName: 'Quercus suberosa',
    category: 'Hardscape',
    notes: 'Tannin-rich deadwood anchors epiphytic moss pads and shelters fungal mycelia.',
    hydrationNeeds: 'Retains surface dampness',
  },
  slate: {
    commonName: 'Stratified Moss Slate',
    latinName: 'Metamorphic Shale',
    category: 'Mineral',
    notes: 'Layered dark stone retains thermal warmth after sunset and frames the spring basin.',
    hydrationNeeds: 'Drainage anchor',
  },
  moss: {
    commonName: 'Cushion Moss Carpet',
    latinName: 'Leucobryum glaucum',
    category: 'Bryophyte',
    notes: 'Dense velvety hummocks absorb mist droplets and regulate soil evaporation.',
    hydrationNeeds: 'Continuous mist · 65–95% RH',
  },
  pool: {
    commonName: 'Spring Dew Basin',
    latinName: 'Micro-watershed',
    category: 'Hydrology',
    notes: 'Collects condensation runoff through charcoal and river-pebble strata.',
    hydrationNeeds: 'Self-cycling reservoir',
  },
};
