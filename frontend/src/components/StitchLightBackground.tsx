import React from 'react';
import { ThreeDataBackground } from './ThreeDataBackground';

/**
 * Clean Light Mode atmospheric studio background without distracting 3D objects or waves.
 */
export const StitchLightBackground: React.FC = () => {
  return <ThreeDataBackground isDark={false} />;
};
