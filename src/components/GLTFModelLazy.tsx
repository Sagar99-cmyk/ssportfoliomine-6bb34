import React from 'react';
import { useGLTF } from '@react-three/drei';
import type { Group } from 'three';

interface GLTFModelLazyProps {
  path: string;
  scale?: [number, number, number];
  ref?: React.Ref<Group>;
}

export const GLTFModelLazy: React.FC<GLTFModelLazyProps> = ({
  path,
  scale = [1, 1, 1],
  ref,
}) => {
  const gltf = useGLTF(path);

  return (
    <group ref={ref} dispose={null}>
      <primitive object={gltf.scene} scale={scale} />
    </group>
  );
};
