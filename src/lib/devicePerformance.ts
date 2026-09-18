/**
 * Device capability and performance tier detection for Gurushake.
 * Dynamically scales particle density and simulation parameters
 * to guarantee fluid 60-120 FPS across all mobile hardware generations.
 */

export type DevicePerformanceTier = 'low' | 'standard' | 'high';

export interface DevicePerformanceProfile {
  tier: DevicePerformanceTier;
  isMobile: boolean;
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

  const ua = navigator.userAgent || '';
  const isMobile = window.innerWidth <= 900 || /iPhone|iPad|iPod|Android/i.test(ua);
  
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
      minParticles: 5000,
      defaultParticles: 18000,
      maxParticles: 35000, // Balanced fidelity for modern mobile GPUs
      stepParticles: 2500,
      tierBadge: 'High Fidelity',
      tierDescription: 'Optimized for modern mobile',
    };
  }

  // Desktop or high-power workstation
  return {
    tier: 'high',
    isMobile: false,
    minParticles: 5000,
    defaultParticles: 25000,
    maxParticles: 80000,
    stepParticles: 5000,
    tierBadge: 'Ultra Fidelity',
    tierDescription: 'Full desktop physics resolution',
  };
}
