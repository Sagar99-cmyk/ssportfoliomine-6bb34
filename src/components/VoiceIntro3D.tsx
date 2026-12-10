import React, { Suspense, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Environment, Stars, ContactShadows } from '@react-three/drei';
import { GLTFModelLazy } from './GLTFModelLazy';
import * as THREE from 'three';

const AvatarModel: React.FC<{ isSpeaking: boolean }> = ({ isSpeaking }) => {
  const meshRef = useRef<THREE.Group>(null);

  useFrame((state) => {
    if (!meshRef.current) return;
    const t = state.clock.getElapsedTime();
    meshRef.current.position.y = Math.sin(t * 1.5) * 0.15;
    meshRef.current.rotation.y = t * 0.12;
    meshRef.current.rotation.z = Math.sin(t * 0.8) * 0.08;
    const pulse = 1 + (isSpeaking ? Math.sin(t * 4) * 0.06 : 0);
    meshRef.current.scale.setScalar(pulse);
  });

  return <GLTFModelLazy path="/models/sagar-avatar.glb" scale={[0.9, 0.9, 0.9]} ref={meshRef} />;
};

const Avatar3D: React.FC<{ isSpeaking: boolean }> = ({ isSpeaking }) => {
  const [webglOk, setWebglOk] = React.useState(true);

  React.useEffect(() => {
    try {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
      if (!gl) setWebglOk(false);
    } catch {
      setWebglOk(false);
    }
  }, []);

  if (!webglOk) {
    return (
      <div className="w-full h-full flex items-center justify-center text-xs text-slate-500 font-mono">
        3D preview unavailable
      </div>
    );
  }

  return (
    <Canvas shadows camera={{ position: [0, 0, 3.5] }} gl={{ antialias: true }}>
      <ambientLight intensity={0.5} />
      <pointLight position={[5, 5, 5]} intensity={1} color="#ff8a4c" />
      <pointLight position={[-5, -2, 5]} intensity={0.8} color="#22d3ee" />
      <OrbitControls makeDefault enablePan={false} enableZoom={false} autoRotate />
      <Environment preset="night" />
      <Stars radius={70} depth={35} count={250} factor={3} saturation={0} fade speed={1} />
      <Suspense fallback={null}>
        <AvatarModel isSpeaking={isSpeaking} />
      </Suspense>
      <ContactShadows opacity={0.4} scale={8} blur={1.5} far={3} />
    </Canvas>
  );
};

export default Avatar3D;
