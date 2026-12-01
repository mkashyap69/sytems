// A boss level opens on the whiteboard: paper surface, marker tray, handwriting, and a banner from Wren.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { BoardScreen, Marker, PEN } from '../ui/board';

export function BossFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <BoardScreen testID="boss-board">
      <View style={{ paddingHorizontal: 16, paddingTop: 10 }} testID="boss-banner">
        <View style={{ alignSelf: 'flex-start', backgroundColor: PEN.alert, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Marker style={{ fontWeight: '800', fontSize: 13, letterSpacing: 1 }}>BOSS INTERVIEW: your result counts toward readiness</Marker>
        </View>
        <Marker style={{ fontSize: 15 }}>{`Wren is at the board with you. Seven doors, one system: ${title}.`}</Marker>
      </View>
      {children}
    </BoardScreen>
  );
}
