/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { TerrariumEngine } from './three/TerrariumEngine';
import { AmbientTerrariumAudio } from './audio/ambientAudio';
import { TerrariumHUD } from './components/TerrariumHUD';
import {
  DockTab,
  SpecimenInfo,
  TerrariumControlsState,
} from './types/terrarium';

const INITIAL_STATE: TerrariumControlsState = {
  timeOfDay: 15.2,
  autoCycle: false,
  cycleSpeed: 1,
  weatherMode: 'clear',
  humidity: 72,
  ventOpen: false,
  interactionMode: 'inspect',
  plantSpecies: 'fern',
  cameraPreset: 'overview',
  audioEnabled: false,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<TerrariumEngine | null>(null);
  const audioRef = useRef<AmbientTerrariumAudio | null>(null);

  const [state, setState] = useState<TerrariumControlsState>(INITIAL_STATE);
  const [activeTab, setActiveTab] = useState<DockTab>('lighting');
  const [dockCollapsed, setDockCollapsed] = useState(false);
  const [plantCount, setPlantCount] = useState(13);
  const [selectedSpecimen, setSelectedSpecimen] = useState<SpecimenInfo | null>(null);
  const [contextLost, setContextLost] = useState(false);

  // Initialize Three.js WebGL Engine once in isolated ref container
  useEffect(() => {
    const container = canvasMountRef.current;
    if (!container) return;

    const audio = new AmbientTerrariumAudio();
    audioRef.current = audio;

    const engine = new TerrariumEngine(container, INITIAL_STATE, {
      onSelectSpecimen: (spec) => setSelectedSpecimen(spec),
      onTimeTick: (hour) =>
        setState((prev) => ({
          ...prev,
          timeOfDay: hour,
        })),
      onPlantCountChange: (count) => setPlantCount(count),
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
      audio.dispose();
      audioRef.current = null;
    };
  }, []);

  // Sync state updates to 3D engine & procedural audio
  useEffect(() => {
    engineRef.current?.syncState(state);
    audioRef.current?.setEnabled(state.audioEnabled);
    audioRef.current?.update(state.weatherMode, state.ventOpen);
  }, [state]);

  // Keyboard shortcut 'H' to hide/show controls dock
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'h' || e.key === 'H') {
        setDockCollapsed((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleStatePatch = useCallback((patch: Partial<TerrariumControlsState>) => {
    setState((prev) => {
      const next = { ...prev, ...patch };
      // Adjust humidity naturally when picking weather presets unless humidity was explicitly dragged
      if (patch.weatherMode && patch.humidity === undefined) {
        if (patch.weatherMode === 'clear') next.humidity = 62;
        if (patch.weatherMode === 'mist') next.humidity = 88;
        if (patch.weatherMode === 'rain') next.humidity = 92;
        if (patch.weatherMode === 'storm') next.humidity = 96;
      }
      return next;
    });
  }, []);

  const handleMistBurst = useCallback(() => {
    engineRef.current?.triggerMistBurst();
    setState((prev) => ({
      ...prev,
      humidity: Math.min(100, prev.humidity + 12),
    }));
  }, []);

  const handleResetFlora = useCallback(() => {
    engineRef.current?.resetFlora();
  }, []);

  const handleRemoveSpecimen = useCallback((id: string) => {
    engineRef.current?.removeSpecimen(id);
  }, []);

  const handleFocusSpecimen = useCallback((id: string) => {
    engineRef.current?.focusOnSpecimen(id);
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#101614]">
      {/* Dedicated WebGL Mount Container (never touched by React child re-renders) */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full"
        aria-label="Interactive 3D Glass Terrarium Viewport"
      />

      {/* Semantic Floating DOM HUD Overlay */}
      <TerrariumHUD
        state={state}
        activeTab={activeTab}
        dockCollapsed={dockCollapsed}
        plantCount={plantCount}
        selectedSpecimen={selectedSpecimen}
        contextLost={contextLost}
        onChangeState={handleStatePatch}
        onSelectTab={setActiveTab}
        onToggleDock={() => setDockCollapsed((v) => !v)}
        onMistBurst={handleMistBurst}
        onResetFlora={handleResetFlora}
        onRemoveSpecimen={handleRemoveSpecimen}
        onFocusSpecimen={handleFocusSpecimen}
        onDismissSpecimen={() => setSelectedSpecimen(null)}
      />
    </main>
  );
}
