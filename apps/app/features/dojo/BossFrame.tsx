// A boss level opens on the whiteboard: paper surface, marker tray, handwriting, and a banner from Wren.
import type { ReactNode } from 'react';
import { View } from 'react-native';
import { BoardScreen, Marker, PEN } from '../ui/board';
import { t } from '../i18n';

export function BossFrame({ title, children }: { title: string; children: ReactNode }) {
  return (
    <BoardScreen testID="boss-board">
      <View style={{ paddingHorizontal: 16, paddingTop: 10 }} testID="boss-banner">
        <View style={{ alignSelf: 'flex-start', backgroundColor: PEN.alert, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2 }}>
          <Marker style={{ fontWeight: '800', fontSize: 13, letterSpacing: 1 }}>{t('practice.bossFrame.bossInterviewYourResultCounts')}</Marker>
        </View>
        <Marker style={{ fontSize: 15 }}>{t('practice.bossFrame.wrenIsAtTheBoard', { title })}</Marker>
      </View>
      {children}
    </BoardScreen>
  );
}
