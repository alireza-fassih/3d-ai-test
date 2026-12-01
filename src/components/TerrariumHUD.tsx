import React from 'react';
import {
  Camera,
  ChevronDown,
  ChevronUp,
  Cloud,
  CloudLightning,
  CloudRain,
  Crosshair,
  Droplets,
  Eye,
  Pause,
  Play,
  RotateCcw,
  Sprout,
  Sun,
  Trash2,
  Volume2,
  VolumeX,
  Wind,
  X,
} from 'lucide-react';
import {
  CameraPreset,
  DockTab,
  FloraSpecies,
  SpecimenInfo,
  TerrariumControlsState,
  WeatherMode,
} from '../types/terrarium';

interface TerrariumHUDProps {
  state: TerrariumControlsState;
  activeTab: DockTab;
  dockCollapsed: boolean;
  plantCount: number;
  selectedSpecimen: SpecimenInfo | null;
  contextLost: boolean;
  onChangeState: (patch: Partial<TerrariumControlsState>) => void;
  onSelectTab: (tab: DockTab) => void;
  onToggleDock: () => void;
  onMistBurst: () => void;
  onResetFlora: () => void;
  onRemoveSpecimen: (id: string) => void;
  onFocusSpecimen: (id: string) => void;
  onDismissSpecimen: () => void;
}

function formatTime24(hours: number): string {
  const normalized = ((hours % 24) + 24) % 24;
  const hh = Math.floor(normalized);
  const mm = Math.floor((normalized - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function estimateTemperatureC(hour: number, weather: WeatherMode): string {
  const solarCurve = Math.sin(((hour - 9) / 24) * Math.PI * 2);
  let base = 21.2 + solarCurve * 3.6;
  if (weather === 'mist') base -= 1.4;
  if (weather === 'rain') base -= 2.3;
  if (weather === 'storm') base -= 3.1;
  return base.toFixed(1);
}

const WEATHER_OPTIONS: Array<{ id: WeatherMode; label: string; icon: React.ReactNode }> = [
  { id: 'clear', label: 'Clear', icon: <Sun className="w-3.5 h-3.5" /> },
  { id: 'mist', label: 'Mist', icon: <Cloud className="w-3.5 h-3.5" /> },
  { id: 'rain', label: 'Rain', icon: <CloudRain className="w-3.5 h-3.5" /> },
  { id: 'storm', label: 'Storm', icon: <CloudLightning className="w-3.5 h-3.5" /> },
];

const TIME_PRESETS: Array<{ label: string; hour: number }> = [
  { label: 'Dawn', hour: 6.3 },
  { label: 'Noon', hour: 12.5 },
  { label: 'Dusk', hour: 18.6 },
  { label: 'Night', hour: 23.0 },
];

const SPECIES_OPTIONS: Array<{ id: FloraSpecies; label: string }> = [
  { id: 'fern', label: 'Fern' },
  { id: 'succulent', label: 'Succulent' },
  { id: 'mushroom', label: 'Mushroom' },
  { id: 'blossom', label: 'Bellflower' },
];

const CAMERA_OPTIONS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'canopy', label: 'Canopy' },
  { id: 'forestFloor', label: 'Floor' },
  { id: 'macro', label: 'Macro' },
];

export const TerrariumHUD: React.FC<TerrariumHUDProps> = ({
  state,
  activeTab,
  dockCollapsed,
  plantCount,
  selectedSpecimen,
  contextLost,
  onChangeState,
  onSelectTab,
  onToggleDock,
  onMistBurst,
  onResetFlora,
  onRemoveSpecimen,
  onFocusSpecimen,
  onDismissSpecimen,
}) => {
  const timeText = formatTime24(state.timeOfDay);
  const tempText = estimateTemperatureC(state.timeOfDay, state.weatherMode);

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex flex-col justify-between">
      {/* Top-Left Title & Quiet Unboxed Microclimate Metadata */}
      <header className="flex items-start justify-between px-5 pt-4">
        <div className="pointer-events-auto">
          <div className="flex items-baseline gap-3">
            <h1 className="font-display text-2xl font-medium tracking-tight text-[#f3f0e8] whitespace-nowrap">
              Wardian
            </h1>
            <div className="hidden sm:flex items-center gap-2 text-xs text-[#c2ccc5] font-mono-tabular">
              <span>{timeText}</span>
              <span aria-hidden="true">·</span>
              <span>{tempText}°C</span>
              <span aria-hidden="true">·</span>
              <span>{Math.round(state.humidity)}% RH</span>
              <span aria-hidden="true">·</span>
              <span>{plantCount} Flora</span>
            </div>
          </div>
          {state.interactionMode === 'plant' && (
            <p className="mt-1 text-xs text-[#84c99b]">
              Click on the soil inside the glass to plant a {state.plantSpecies}
            </p>
          )}
        </div>
      </header>

      {/* WebGL Context Lost Banner */}
      {contextLost && (
        <div className="pointer-events-auto mx-auto rounded-lg border border-amber-400/30 bg-[#18201d] px-4 py-2.5 text-sm text-amber-100">
          Graphics context paused — restoring 3D terrarium view…
        </div>
      )}

      {/* Specimen Botanical Inspection Card (Top-Left below header, never covering center) */}
      {selectedSpecimen && (
        <aside
          aria-label="Selected specimen details"
          className="pointer-events-auto absolute top-16 left-5 w-72 rounded-xl border border-[#f0ede6]/15 bg-[#121815]/94 p-4 text-[#f0ede6] shadow-xl"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="text-[11px] text-[#84c99b]">{selectedSpecimen.category}</div>
              <h2 className="font-display text-base font-medium leading-snug text-[#f4f1ea]">
                {selectedSpecimen.commonName}
              </h2>
              <p className="text-xs italic text-[#a8b5ad]">{selectedSpecimen.latinName}</p>
            </div>
            <button
              type="button"
              onClick={onDismissSpecimen}
              aria-label="Close specimen card"
              className="rounded-md p-1 text-[#9ca8a1] hover:bg-[#f0ede6]/10 hover:text-[#f0ede6] transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <p className="mt-2.5 text-xs leading-relaxed text-[#cfd6d1]">
            {selectedSpecimen.notes}
          </p>
          <p className="mt-2 text-[11px] text-[#98a69d]">{selectedSpecimen.hydrationNeeds}</p>
          <div className="mt-3 flex items-center gap-2 pt-2.5 border-t border-[#f0ede6]/10">
            <button
              type="button"
              onClick={() => onFocusSpecimen(selectedSpecimen.id)}
              className="flex items-center gap-1.5 rounded-md bg-[#f0ede6]/10 px-2.5 py-1.5 text-xs font-medium text-[#f0ede6] hover:bg-[#f0ede6]/18 transition-colors whitespace-nowrap"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Focus
            </button>
            {selectedSpecimen.userPlanted && (
              <button
                type="button"
                onClick={() => onRemoveSpecimen(selectedSpecimen.id)}
                className="flex items-center gap-1.5 rounded-md bg-rose-500/15 px-2.5 py-1.5 text-xs font-medium text-rose-200 hover:bg-rose-500/25 transition-colors whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Remove
              </button>
            )}
          </div>
        </aside>
      )}

      {/* Collapsible Unified Bottom Control Dock */}
      <div
        className="pointer-events-auto fixed left-1/2 bottom-5 w-[min(740px,94vw)] transition-transform duration-300 ease-out"
        style={{
          transform: dockCollapsed
            ? 'translate(-50%, calc(100% + 24px))'
            : 'translate(-50%, 0)',
        }}
      >
        {/* Collapse / Expand Tab Attached to Top Edge of Dock */}
        <div className="flex justify-center mb-1.5">
          <button
            type="button"
            onClick={onToggleDock}
            title="Toggle controls (H)"
            style={{
              transform: dockCollapsed ? 'translateY(-48px)' : 'translateY(0)',
            }}
            className="flex items-center gap-1.5 rounded-lg border border-[#f0ede6]/14 bg-[#121815]/92 px-3 py-1 text-xs font-medium text-[#cfd6d1] hover:text-[#f5f2eb] hover:border-[#f0ede6]/28 transition-all whitespace-nowrap"
          >
            {dockCollapsed ? (
              <>
                <ChevronUp className="w-3.5 h-3.5" />
                <span>Show Controls</span>
              </>
            ) : (
              <>
                <ChevronDown className="w-3.5 h-3.5" />
                <span>Hide Controls</span>
              </>
            )}
          </button>
        </div>

        {/* Main Solid/RGBA Dock Body (No backdrop-filter over WebGL) */}
        <div className="rounded-xl border border-[#f0ede6]/14 bg-[#121815]/92 shadow-2xl overflow-hidden">
          {/* Tab Bar + Quick Audio Toggle */}
          <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[#f0ede6]/10">
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'lighting', label: 'Lighting', icon: <Sun className="w-3.5 h-3.5" /> },
                  { id: 'weather', label: 'Weather', icon: <CloudRain className="w-3.5 h-3.5" /> },
                  { id: 'flora', label: 'Flora', icon: <Sprout className="w-3.5 h-3.5" /> },
                  { id: 'camera', label: 'Camera', icon: <Camera className="w-3.5 h-3.5" /> },
                ] as Array<{ id: DockTab; label: string; icon: React.ReactNode }>
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => onSelectTab(tab.id)}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'bg-[#84c99b]/18 text-[#9fe0b4]'
                        : 'text-[#b5c0b9] hover:text-[#f0ede6] hover:bg-[#f0ede6]/8'
                    }`}
                  >
                    {tab.icon}
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => onChangeState({ audioEnabled: !state.audioEnabled })}
                aria-label={state.audioEnabled ? 'Mute ambient sound' : 'Enable ambient sound'}
                className={`flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  state.audioEnabled
                    ? 'bg-[#84c99b]/18 text-[#9fe0b4]'
                    : 'text-[#a5b0a9] hover:text-[#f0ede6] hover:bg-[#f0ede6]/8'
                }`}
              >
                {state.audioEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">{state.audioEnabled ? 'Sound On' : 'Sound'}</span>
              </button>
            </div>
          </div>

          {/* Active Tab Controls */}
          <div className="px-4 py-3">
            {activeTab === 'lighting' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* 24h Solar Scrubber */}
                <div className="flex items-center gap-3 flex-1 min-w-[220px]">
                  <button
                    type="button"
                    onClick={() => onChangeState({ autoCycle: !state.autoCycle })}
                    aria-label={state.autoCycle ? 'Pause day-night cycle' : 'Play day-night cycle'}
                    className="flex h-8 w-8 items-center justify-center rounded-md bg-[#f0ede6]/10 text-[#f0ede6] hover:bg-[#f0ede6]/18 transition-colors shrink-0"
                  >
                    {state.autoCycle ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                  </button>
                  <div className="flex-1">
                    <div className="flex justify-between text-[11px] text-[#aeb9b2] mb-1">
                      <span>Time of Day</span>
                      <span className="font-mono-tabular text-[#f0ede6]">{timeText}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={23.95}
                      step={0.05}
                      value={state.timeOfDay}
                      onChange={(e) =>
                        onChangeState({ timeOfDay: parseFloat(e.target.value), autoCycle: false })
                      }
                      aria-label="Time of day"
                      className="wardian-slider w-full"
                    />
                  </div>
                </div>

                {/* Quick Solar Presets */}
                <div className="flex items-center gap-1 bg-[#f0ede6]/5 p-1 rounded-lg">
                  {TIME_PRESETS.map((p) => {
                    const isNear = Math.abs(state.timeOfDay - p.hour) < 1.2;
                    return (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() => onChangeState({ timeOfDay: p.hour, autoCycle: false })}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          isNear
                            ? 'bg-[#84c99b] text-[#111814]'
                            : 'text-[#c2ccc5] hover:text-[#f0ede6] hover:bg-[#f0ede6]/8'
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'weather' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Weather Mode Selector */}
                <div className="flex items-center gap-1 bg-[#f0ede6]/5 p-1 rounded-lg">
                  {WEATHER_OPTIONS.map((w) => {
                    const active = state.weatherMode === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onChangeState({ weatherMode: w.id })}
                        className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#84c99b] text-[#111814]'
                            : 'text-[#c2ccc5] hover:text-[#f0ede6] hover:bg-[#f0ede6]/8'
                        }`}
                      >
                        {w.icon}
                        <span>{w.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Humidity Slider */}
                <div className="flex-1 min-w-[140px]">
                  <div className="flex justify-between text-[11px] text-[#aeb9b2] mb-1">
                    <span>Humidity</span>
                    <span className="font-mono-tabular text-[#f0ede6]">{Math.round(state.humidity)}%</span>
                  </div>
                  <input
                    type="range"
                    min={20}
                    max={100}
                    step={1}
                    value={state.humidity}
                    onChange={(e) => onChangeState({ humidity: parseFloat(e.target.value) })}
                    aria-label="Humidity"
                    className="wardian-slider w-full"
                  />
                </div>

                {/* Mist Burst & Vent Lid */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={onMistBurst}
                    className="flex items-center gap-1.5 rounded-md bg-[#f0ede6]/10 px-3 py-1.5 text-xs font-medium text-[#f0ede6] hover:bg-[#f0ede6]/18 transition-colors whitespace-nowrap"
                  >
                    <Droplets className="w-3.5 h-3.5 text-[#84c99b]" />
                    <span>Mist</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeState({ ventOpen: !state.ventOpen })}
                    className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      state.ventOpen
                        ? 'bg-[#84c99b] text-[#111814]'
                        : 'bg-[#f0ede6]/10 text-[#f0ede6] hover:bg-[#f0ede6]/18'
                    }`}
                  >
                    <Wind className="w-3.5 h-3.5" />
                    <span>{state.ventOpen ? 'Close Vent' : 'Open Vent'}</span>
                  </button>
                </div>
              </div>
            )}

            {activeTab === 'flora' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                {/* Inspect vs Plant Toggle */}
                <div className="flex items-center gap-1 bg-[#f0ede6]/5 p-1 rounded-lg">
                  <button
                    type="button"
                    onClick={() => onChangeState({ interactionMode: 'inspect' })}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      state.interactionMode === 'inspect'
                        ? 'bg-[#84c99b] text-[#111814]'
                        : 'text-[#c2ccc5] hover:text-[#f0ede6]'
                    }`}
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>Inspect</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onChangeState({ interactionMode: 'plant' })}
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                      state.interactionMode === 'plant'
                        ? 'bg-[#84c99b] text-[#111814]'
                        : 'text-[#c2ccc5] hover:text-[#f0ede6]'
                    }`}
                  >
                    <Sprout className="w-3.5 h-3.5" />
                    <span>Plant</span>
                  </button>
                </div>

                {/* Species Picker */}
                <div className="flex items-center gap-1 bg-[#f0ede6]/5 p-1 rounded-lg">
                  {SPECIES_OPTIONS.map((sp) => {
                    const active = state.plantSpecies === sp.id;
                    return (
                      <button
                        key={sp.id}
                        type="button"
                        onClick={() =>
                          onChangeState({ plantSpecies: sp.id, interactionMode: 'plant' })
                        }
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          active && state.interactionMode === 'plant'
                            ? 'bg-[#84c99b]/25 text-[#a8e8be]'
                            : active
                              ? 'bg-[#f0ede6]/12 text-[#f0ede6]'
                              : 'text-[#b5c0b9] hover:text-[#f0ede6]'
                        }`}
                      >
                        {sp.label}
                      </button>
                    );
                  })}
                </div>

                {/* Reset Flora */}
                <button
                  type="button"
                  onClick={onResetFlora}
                  className="flex items-center gap-1.5 rounded-md bg-[#f0ede6]/10 px-3 py-1.5 text-xs font-medium text-[#cfd6d1] hover:bg-[#f0ede6]/18 hover:text-[#f0ede6] transition-colors whitespace-nowrap"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            )}

            {activeTab === 'camera' && (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-1 bg-[#f0ede6]/5 p-1 rounded-lg">
                  {CAMERA_OPTIONS.map((cam) => {
                    const active = state.cameraPreset === cam.id;
                    return (
                      <button
                        key={cam.id}
                        type="button"
                        onClick={() => onChangeState({ cameraPreset: cam.id })}
                        className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                          active
                            ? 'bg-[#84c99b] text-[#111814]'
                            : 'text-[#c2ccc5] hover:text-[#f0ede6] hover:bg-[#f0ede6]/8'
                        }`}
                      >
                        {cam.label}
                      </button>
                    );
                  })}
                </div>

                <p className="text-xs text-[#9aa89f]">
                  Drag to orbit · Scroll to zoom · Click flora to inspect
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
