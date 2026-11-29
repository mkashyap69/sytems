import { useState } from 'react';
import { View } from 'react-native';
import { Pip } from '../../features/characters/Pip';
import { PIP_CLIPS, PIP_FACES, type PipClip, type PipFace } from '../../features/characters/pipFaces';
import { Canvas } from '../../features/city/r3f';
import { Btn, Txt } from '../../features/ui/kit';
import { C } from '../../features/ui/theme';

/** Dev route: Pip large, with a button per clip and per face. */
export default function PipDev() {
  const [clip, setClip] = useState<PipClip>('idle');
  const [face, setFace] = useState<PipFace>('happy');
  const [ready, setReady] = useState(false);
  return (
    <View style={{ flex: 1, backgroundColor: '#DDEBF2' }}>
      <View style={{ flex: 1 }} testID="pip-stage">
        <Canvas shadows dpr={[1, 2]} camera={{ position: [0, 1.4, 5.6], fov: 38, near: 0.1, far: 50 }} onCreated={({ camera }) => camera.lookAt(0, 1.0, 0)} style={{ width: '100%', height: '100%' }}>
          <color attach="background" args={['#DDEBF2']} />
          <hemisphereLight args={['#FFFFFF', '#B8C4A8', 1.0]} />
          <directionalLight position={[-4, 8, 6]} intensity={1.5} castShadow />
          <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, -0.01, 0]}>
            <circleGeometry args={[3, 48]} />
            <meshStandardMaterial color="#F6F8F1" />
          </mesh>
          <Pip clip={clip} face={face} position={[0, 0.2, 0]} scale={1.2} onReady={() => setReady(true)} />
        </Canvas>
      </View>
      <View style={{ padding: 12, gap: 8, backgroundColor: C.card, borderTopWidth: 1, borderTopColor: C.line }}>
        <Txt testID="pip-state" style={{ fontWeight: '700' }}>{`${ready ? 'ready' : 'loading'} clip=${clip} face=${face}`}</Txt>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {PIP_CLIPS.map((c) => (
            <Btn key={c} testID={`clip-${c}`} small label={`Clip: ${c}`} tone={clip === c ? 'primary' : 'sand'} selected={clip === c} onPress={() => setClip(c)} />
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          {PIP_FACES.map((f) => (
            <Btn key={f} testID={`face-${f}`} small label={`Face: ${f}`} tone={face === f ? 'primary' : 'sand'} selected={face === f} onPress={() => setFace(f)} />
          ))}
        </View>
      </View>
    </View>
  );
}
