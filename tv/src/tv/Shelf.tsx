// A row of cards with a heading (Home, artist pages, search). The arrows move along it; moving
// down into another shelf lands on the card you were on there before. In a list that lines
// shelves up (snapToAlignment="item"), a shelf moves to the top as you move into it.
import type { ReactElement } from 'react';
import { FlatList, View } from 'react-native';

import type { Step } from '@/lib/reveal';
import { Reveal } from '@/ui/Reveal';
import { CardPlaceholder } from '~/tv/Card';
import { TVFocusGuideView } from '~/tv/platform';
import { TT, TV } from '~/tv/ui';

export function Shelf<T>({
  title,
  step,
  data,
  keyOf,
  render,
  edge,
  round,
  size = TV.card,
}: {
  title: string;
  /** Its turn in the page's ordered loading (lib/reveal.ts); always shown when left out. */
  step?: Step;
  data: readonly T[] | undefined;
  keyOf: (item: T, index: number) => string;
  render: (item: T, index: number) => ReactElement;
  /** Left inset (where the page's content starts). */
  edge: number;
  round?: boolean;
  size?: number;
}) {
  const shown = step ?? { show: data ? 'content' : 'placeholder', delay: 0, animate: false };
  return (
    <Reveal step={shown as Step} placeholder={<ShelfPlaceholder title={title} edge={edge} round={round} size={size} />}>
      <View
        scrollSnapAlign="start">
        <TT variant="heading" style={{ marginLeft: edge, marginBottom: 2 }}>
          {title}
        </TT>
        <TVFocusGuideView autoFocus>
          <FlatList
            horizontal
            data={data as T[]}
            keyExtractor={keyOf}
            renderItem={({ item, index }) => render(item, index)}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingLeft: edge, paddingRight: TV.edgeX, paddingTop: 16, paddingBottom: 14, gap: TV.gap }}
            initialNumToRender={8}
            windowSize={5}
            removeClippedSubviews={false}
          />
        </TVFocusGuideView>
      </View>
    </Reveal>
  );
}

function ShelfPlaceholder({ title, edge, round, size }: { title: string; edge: number; round?: boolean; size: number }) {
  return (
    <View>
      <TT variant="heading" style={{ marginLeft: edge, marginBottom: 2, opacity: 0.5 }}>
        {title}
      </TT>
      <View style={{ flexDirection: 'row', gap: TV.gap, paddingLeft: edge, paddingTop: 16, paddingBottom: 14, overflow: 'hidden' }}>
        {[0, 1, 2, 3, 4, 5].map((i) => (
          <CardPlaceholder key={i} size={size} round={round} />
        ))}
      </View>
    </View>
  );
}
