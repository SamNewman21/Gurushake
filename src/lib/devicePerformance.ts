/**
 * Device capability and performance tier detection for Gurushake.
 * Dynamically scales particle density and simulation parameters
 * to guarantee fluid 60-120 FPS across all mobile hardware generations.
 */

export type DevicePerformanceTier = 'low' | 'standard' | 'high' | 'ultra';

export interface GurushakeDesktopBridge {
  isDesktop: boolean;
  platform: string;
  toggleFullscreen: () => Promise<boolean>;
  toggleAlwaysOnTop: () => Promise<boolean>;
  getWindowState: () => Promise<{ isFullscreen: boolean; isAlwaysOnTop: boolean }>;
  quitApp: () => Promise<void>;
  getSystemAudioPermission?: () => Promise<string>;
  openSystemAudioSettings?: () => Promise<void>;
  onWindowStateChange: (cb: (state: { isFullscreen: boolean; isAlwaysOnTop: boolean }) => void) => () => void;
}

declare global {
  interface Window {
    gurushakeDesktop?: GurushakeDesktopBridge;
  }
}

export interface DevicePerformanceProfile {
  tier: DevicePerformanceTier;
  isMobile: boolean;
  isDesktopApp?: boolean;
  minParticles: number;
  defaultParticles: number;
  maxParticles: number;
  stepParticles: number;
  tierBadge: string;
  tierDescription: string;
}

export function detectDevicePerformance(): DevicePerformanceProfile {
  if (typeof window === 'undefined') {
    return {
      tier: 'standard',
      isMobile: false,
      minParticles: 5000,
      defaultParticles: 20000,
      maxParticles: 40000,
      stepParticles: 2500,
      tierBadge: 'Standard',
      tierDescription: 'Standard performance profile',
    };
  }

  const isDesktopApp = Boolean(window.gurushakeDesktop?.isDesktop);
  const ua = navigator.userAgent || '';
  const hasTouch = 'ontouchstart' in window && (navigator.maxTouchPoints || 0) > 0;
  const isMobile = !isDesktopApp && (/iPhone|iPad|iPod|Android/i.test(ua) || (window.innerWidth <= 900 && hasTouch));
  
  // Hardware concurrency (CPU cores)
  const cores = navigator.hardwareConcurrency || 4;
  
  // Device memory in GB (where available, e.g. Android Chrome; Safari leaves undefined)
  const memory = (navigator as any).deviceMemory || (isMobile ? 4 : 8);


  // Detect older iOS devices or budget Android:
  // - Hardware concurrency <= 4 on mobile
  // - Low memory <= 3GB
  // - Specific legacy iPhone user agents or screen signatures (e.g. iPhone 6/7/8/SE 1st gen)
  const isOlderIPhone = /iPhone/i.test(ua) && (
    cores <= 4 || 
    (window.screen.height <= 667 && window.screen.width <= 375) // iPhone SE / 7 / 8 dimensions
  );
  
  const isLowEndMobile = isMobile && (isOlderIPhone || cores <= 4 || memory <= 3);

  if (isLowEndMobile) {
    return {
      tier: 'low',
      isMobile: true,
      isDesktopApp: false,
      minParticles: 3000,
      defaultParticles: 12000,
      maxParticles: 20000, // Capped at 20k to guarantee 60 FPS without overheating
      stepParticles: 1000,
      tierBadge: 'Smooth 60 FPS',
      tierDescription: 'Optimized for older phone hardware',
    };
  }

  if (isMobile) {
    return {
      tier: 'standard',
      isMobile: true,
      isDesktopApp: false,
      minParticles: 5000,
      defaultParticles: 18000,
      maxParticles: 35000, // Balanced fidelity for modern mobile GPUs
      stepParticles: 2500,
      tierBadge: 'High Fidelity',
      tierDescription: 'Optimized for modern mobile',
    };
  }

  // Native Desktop / Steam build or high-core workstation
  if (isDesktopApp) {
    return {
      tier: 'ultra',
      isMobile: false,
      isDesktopApp: true,
      minParticles: 10000,
      defaultParticles: 55000,
      maxParticles: 180000,
      stepParticles: 5000,
      tierBadge: 'Steam Desktop Ultra',
      tierDescription: 'Native desktop GPU physics resolution',
    };
  }

  // Desktop browser or workstation
  return {
    tier: 'high',
    isMobile: false,
    isDesktopApp: false,
    minParticles: 10000,
    defaultParticles: 45000,
    maxParticles: 150000,
    stepParticles: 5000,
    tierBadge: 'Ultra Fidelity',
    tierDescription: 'Full desktop physics resolution',
  };
}
