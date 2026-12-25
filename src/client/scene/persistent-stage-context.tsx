import { createContext, useCallback, useState, type ComponentType, type ReactNode } from 'react';

export interface StageProps {
  mode: 'home' | 'race';
  frameloop: 'always' | 'demand';
  compact: boolean;
  lowQuality: boolean;
  resetKey?: number;
  retry: () => void;
  onFailure: () => void;
  onLost?: (lost: boolean) => void;
  children: ReactNode;
}
export type ActiveStage = StageProps & { slot: HTMLElement };
type StageHost = ComponentType<{ active: ActiveStage | null; generation: number }>;
type Registration = { Host: StageHost; active: ActiveStage | null; generation: number };

// The registering view brings the renderer in its lazy chunk. This module is
// safe to load on the entry / lobby path without loading Three or R3F.
export const StageContext = createContext<((Host: StageHost, slot: HTMLElement, props: StageProps | null) => void) | null>(null);

export function updateStage(previous: Registration | undefined, Host: StageHost, slot: HTMLElement,
  props: StageProps | null): Registration | undefined {
  // A delayed cleanup from the old view must never detach the new one.
  if (!props && previous?.active?.slot !== slot) return previous;
  const retry = props && previous?.active?.slot === slot && props.resetKey !== previous.active.resetKey;
  return { Host, active: props ? { ...props, slot } : null, generation: (previous?.generation ?? 0) + (retry ? 1 : 0) };
}

export function PersistentStageProvider({ children }: { children: ReactNode }) {
  const [registration, setRegistration] = useState<Registration>();
  const register = useCallback((Host: StageHost, slot: HTMLElement, props: StageProps | null) => {
    setRegistration(previous => updateStage(previous, Host, slot, props));
  }, []);
  const Host = registration?.Host;
  return <StageContext.Provider value={register}>
    {children}
    {Host && registration && <Host active={registration.active} generation={registration.generation} />}
  </StageContext.Provider>;
}
