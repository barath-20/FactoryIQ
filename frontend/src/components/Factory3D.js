import React, { useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Box, Sphere, Cylinder } from '@react-three/drei';
import * as THREE from 'three';

// Animated Factory Machine Component
function FactoryMachine({ position, color, isActive }) {
  const meshRef = useRef();
  const [hovered, setHovered] = useState(false);

  useFrame((state) => {
    if (meshRef.current && isActive) {
      meshRef.current.rotation.y += 0.01;
    }
  });

  return (
    <group position={position}>
      {/* Main machine body */}
      <Box
        ref={meshRef}
        args={[2, 1, 1]}
        onPointerOver={() => setHovered(true)}
        onPointerOut={() => setHovered(false)}
      >
        <meshStandardMaterial 
          color={hovered ? '#39ff14' : color} 
          emissive={hovered ? '#39ff14' : color}
          emissiveIntensity={hovered ? 0.3 : 0.1}
        />
      </Box>
      
      {/* Status indicator */}
      <Sphere args={[0.1]} position={[0, 0.7, 0]}>
        <meshStandardMaterial 
          color={isActive ? '#39ff14' : '#ff073a'}
          emissive={isActive ? '#39ff14' : '#ff073a'}
          emissiveIntensity={0.5}
        />
      </Sphere>
    </group>
  );
}

// Conveyor Belt Component
function ConveyorBelt({ start, end }) {
  const beltRef = useRef();
  
  useFrame(() => {
    if (beltRef.current) {
      beltRef.current.material.map.offset.x += 0.01;
    }
  });

  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();
  const center = new THREE.Vector3().addVectors(start, end).multiplyScalar(0.5);

  return (
    <Cylinder
      ref={beltRef}
      args={[0.2, 0.2, length]}
      position={center}
      rotation={[Math.PI / 2, 0, Math.atan2(direction.z, direction.x)]}
    >
      <meshStandardMaterial 
        color="#333333"
        emissive="#00f5ff"
        emissiveIntensity={0.1}
      />
    </Cylinder>
  );
}

// Main Factory3D Component
const Factory3D = () => {
  const machines = [
    { position: [-4, 0, -2], color: '#00f5ff', isActive: true },
    { position: [0, 0, -2], color: '#bf00ff', isActive: true },
    { position: [4, 0, -2], color: '#39ff14', isActive: false },
    { position: [-2, 0, 2], color: '#ffa500', isActive: true },
    { position: [2, 0, 2], color: '#ff073a', isActive: true },
  ];

  return (
    <Canvas
      camera={{ position: [8, 6, 8], fov: 60 }}
      style={{ background: 'transparent' }}
    >
      {/* Lighting */}
      <ambientLight intensity={0.3} />
      <pointLight position={[10, 10, 10]} intensity={1} color="#00f5ff" />
      <pointLight position={[-10, 10, -10]} intensity={0.5} color="#39ff14" />
      
      {/* Factory Floor */}
      <Box args={[20, 0.1, 10]} position={[0, -0.5, 0]}>
        <meshStandardMaterial 
          color="#1a1a2e"
          emissive="#00f5ff"
          emissiveIntensity={0.05}
        />
      </Box>

      {/* Factory Machines */}
      {machines.map((machine, index) => (
        <FactoryMachine
          key={index}
          position={machine.position}
          color={machine.color}
          isActive={machine.isActive}
        />
      ))}

      {/* Conveyor Belts */}
      <ConveyorBelt 
        start={new THREE.Vector3(-4, 0, -2)} 
        end={new THREE.Vector3(0, 0, -2)} 
      />
      <ConveyorBelt 
        start={new THREE.Vector3(0, 0, -2)} 
        end={new THREE.Vector3(4, 0, -2)} 
      />

      {/* Controls */}
      <OrbitControls 
        enablePan={true}
        enableZoom={true}
        enableRotate={true}
        autoRotate={true}
        autoRotateSpeed={0.5}
      />
    </Canvas>
  );
};

export default Factory3D;