import React, {useLayoutEffect, useMemo, useRef} from 'react';
import * as THREE from 'three';
import {DynamicVfxLightState} from '../types';

export interface DynamicVfxLightsProps {
  lights: DynamicVfxLightState[];
  maxLights?: number;
}

/**
 * Pre-mounted pool of pointLights updated deterministically in-place.
 * Zero mount/unmount churn across beats so WebGL2 shaders never recompile mid-clip.
 */
export const DynamicVfxLights: React.FC<DynamicVfxLightsProps> = ({
  lights,
  maxLights = 6,
}) => {
  const poolSize = Math.max(1, Math.min(12, Math.floor(maxLights)));
  const refs = useRef<Array<THREE.PointLight | null>>([]);
  const slotIndices = useMemo(
    () => Array.from({length: poolSize}, (_, i) => i),
    [poolSize],
  );
  const scratchColor = useMemo(() => new THREE.Color('#ffffff'), []);

  useLayoutEffect(() => {
    for (let i = 0; i < poolSize; i++) {
      const light = refs.current[i];
      if (!light) continue;
      const spec = i < lights.length ? lights[i] : undefined;
      if (!spec || spec.intensity <= 0.001) {
        light.intensity = 0;
        light.visible = false;
      } else {
        light.visible = true;
        light.position.set(spec.position[0], spec.position[1], spec.position[2]);
        scratchColor.set(spec.colorHex);
        light.color.copy(scratchColor);
        light.intensity = spec.intensity;
        light.distance = spec.distance > 0 ? spec.distance : 12;
        light.decay = spec.decay >= 0 ? spec.decay : 1.6;
      }
    }
  });

  return (
    <group name="dynamic_vfx_light_pool">
      {slotIndices.map((idx) => (
        <pointLight
          key={idx}
          ref={(el) => {
            refs.current[idx] = el;
          }}
          intensity={0}
          distance={12}
          decay={1.6}
          visible={false}
          castShadow={false}
        />
      ))}
    </group>
  );
};
